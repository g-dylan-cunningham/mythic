-- A route is an individual departure. Preserve all existing route/stop IDs.
alter table public.delivery_routes drop constraint delivery_routes_delivery_date_key;
alter table public.delivery_routes
  add column run_name text not null default 'Delivery run' check (length(btrim(run_name)) between 1 and 100),
  add column departure_time time without time zone not null default '10:00';
create index delivery_routes_day_departure_idx on public.delivery_routes(delivery_date, departure_time, id);

-- Atomic bulk moves (and undo). Invoker permissions keep the existing RLS model.
create function public.delivery_move_jobs(p_moves jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare ids uuid[]; total integer; result jsonb;
begin
  if not delivery_private.active_account() then raise exception 'Active account required' using errcode='42501'; end if;
  if jsonb_typeof(p_moves) is distinct from 'array' then raise exception 'Invalid selection' using errcode='22023'; end if;
  total := jsonb_array_length(p_moves);
  select array_agg(distinct x.id) into ids from jsonb_to_recordset(p_moves) as x(id uuid, route_id uuid, updated_at timestamptz);
  if total < 1 or total > 100 or cardinality(ids) <> total or array_position(ids,null) is not null then
    raise exception 'Select between 1 and 100 distinct jobs' using errcode='22023';
  end if;
  -- All planning RPCs use the same short transaction lock, then ordered row locks.
  perform pg_advisory_xact_lock(hashtext('mythic.delivery_planning'));
  perform s.id from public.delivery_stops s where s.id=any(ids) order by s.id for update;
  if (select count(*) from public.delivery_stops s where s.id=any(ids) and s.archived_at is null) <> total then
    raise exception 'A selected job is no longer available' using errcode='40001';
  end if;
  if exists(select 1 from public.delivery_stops s join jsonb_to_recordset(p_moves) as x(id uuid, route_id uuid, updated_at timestamptz) on x.id=s.id
    where x.updated_at is null or s.updated_at <> x.updated_at) then
    raise exception 'A selected job changed. Refresh before moving it' using errcode='40001';
  end if;
  if exists(select 1 from public.delivery_proofs p where p.stop_id=any(ids)) then
    raise exception 'Completed jobs stay with their original run' using errcode='23514';
  end if;
  if exists(select 1 from jsonb_to_recordset(p_moves) as x(id uuid, route_id uuid, updated_at timestamptz)
    left join public.delivery_routes r on r.id=x.route_id
    where x.route_id is not null and (r.id is null or r.delivery_date < (now() at time zone 'America/Chicago')::date)) then
    raise exception 'Choose a run today or later' using errcode='23514';
  end if;
  if exists(select 1 from public.delivery_stops s join jsonb_to_recordset(p_moves) as x(id uuid, route_id uuid, updated_at timestamptz) on x.id=s.id
    where x.route_id is not null and (
      (s.stop_type='delivery' and nullif(btrim(s.address),'') is null) or
      (nullif(btrim(s.address),'') is not null and (s.place_id is null or s.zone is null or s.round_trip_miles is null or s.round_trip_minutes is null or s.address_error is not null)) or
      (s.source_kind='printavo' and (s.address is null or exists(select 1 from public.delivery_requests q where q.order_id=s.printavo_order_id and (q.status='pending' or q.selection='pickup'))))
    )) then raise exception 'Resolve the destination or customer preference first' using errcode='23514'; end if;
  with changed as (
    update public.delivery_stops s set route_id=x.route_id, route_position=null, loaded=false
    from jsonb_to_recordset(p_moves) as x(id uuid, route_id uuid, updated_at timestamptz)
    where s.id=x.id and s.route_id is distinct from x.route_id
    returning s.id,s.route_id,s.updated_at
  ) select coalesce(jsonb_agg(to_jsonb(changed)), '[]'::jsonb) into result from changed;
  return result;
end;
$$;
revoke all on function public.delivery_move_jobs(jsonb) from public,anon;
grant execute on function public.delivery_move_jobs(jsonb) to authenticated;

create function public.delivery_edit_run(p_id uuid, p_expected timestamptz, p_date date, p_name text, p_departure time,
  p_driver text, p_salesperson text, p_notes text)
returns void language plpgsql security invoker set search_path = '' as $$
declare previous public.delivery_routes;
begin
  if not delivery_private.active_account() then raise exception 'Active account required' using errcode='42501'; end if;
  if p_date is null or p_date < (now() at time zone 'America/Chicago')::date or p_departure is null or
     p_name is null or length(btrim(p_name)) not between 1 and 100 or length(coalesce(p_driver,''))>150 or
     length(coalesce(p_salesperson,''))>150 or length(coalesce(p_notes,''))>2000 then
    raise exception 'Check the run date and details' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('mythic.delivery_planning'));
  select * into previous from public.delivery_routes where id=p_id for update;
  if previous.id is null or p_expected is null or previous.updated_at<>p_expected then
    raise exception 'This run changed. Refresh before saving' using errcode='40001';
  end if;
  perform s.id from public.delivery_stops s where s.route_id=p_id order by s.id for update;
  if p_date<>previous.delivery_date and exists(select 1 from public.delivery_stops s join public.delivery_proofs p on p.stop_id=s.id where s.route_id=p_id) then
    raise exception 'A run with completed jobs cannot change day. Move its unfinished jobs instead' using errcode='23514';
  end if;
  update public.delivery_routes set delivery_date=p_date,run_name=btrim(p_name),departure_time=p_departure,
    driver_name=nullif(btrim(p_driver),''),salesperson_name=nullif(btrim(p_salesperson),''),vehicle_notes=nullif(btrim(p_notes),'') where id=p_id;
  if p_date<>previous.delivery_date then
    update public.delivery_stops set loaded=false where route_id=p_id and archived_at is null;
  end if;
end;
$$;
revoke all on function public.delivery_edit_run(uuid,timestamptz,date,text,time,text,text,text) from public,anon;
grant execute on function public.delivery_edit_run(uuid,timestamptz,date,text,time,text,text,text) to authenticated;

-- Preserve historical assignments even if a client bypasses the planning UI.
create function delivery_private.guard_completed_assignment() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if (new.route_id is distinct from old.route_id or new.archived_at is distinct from old.archived_at) and
    exists(select 1 from public.delivery_proofs p where p.stop_id=old.id) then
    raise exception 'Completed jobs stay with their original run' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function delivery_private.guard_completed_assignment() from public,anon,authenticated;
create trigger delivery_completed_assignment before update of route_id,archived_at on public.delivery_stops
  for each row execute function delivery_private.guard_completed_assignment();

create function delivery_private.guard_completed_run_date() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.delivery_date<>old.delivery_date and exists(
    select 1 from public.delivery_stops s join public.delivery_proofs p on p.stop_id=s.id where s.route_id=old.id
  ) then raise exception 'A run with completed jobs keeps its original day' using errcode='23514'; end if;
  return new;
end;
$$;
revoke all on function delivery_private.guard_completed_run_date() from public,anon,authenticated;
create trigger delivery_completed_run_date before update of delivery_date on public.delivery_routes
  for each row execute function delivery_private.guard_completed_run_date();

-- Reuse the existing audit trail, recording only the fields needed by planners.
create or replace function delivery_private.audit_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare before_row jsonb; after_row jsonb; detail jsonb;
begin
  if tg_op<>'INSERT' then before_row:=to_jsonb(old); end if;
  if tg_op<>'DELETE' then after_row:=to_jsonb(new); end if;
  detail:=jsonb_build_object('previous_route_id',before_row->'route_id','route_id',after_row->'route_id');
  if tg_table_name='delivery_stops' then
    detail:=detail||jsonb_build_object('label',coalesce(after_row->>'overview',before_row->>'overview'),
      'previous_run_label',(select r.delivery_date::text||' · '||r.run_name||' · '||to_char(r.departure_time,'HH24:MI') from public.delivery_routes r where r.id::text=before_row->>'route_id'),
      'next_run_label',(select r.delivery_date::text||' · '||r.run_name||' · '||to_char(r.departure_time,'HH24:MI') from public.delivery_routes r where r.id::text=after_row->>'route_id'));
  elsif tg_table_name='delivery_routes' then
    detail:=detail||jsonb_build_object('label',coalesce(after_row->>'run_name',before_row->>'run_name'),
      'previous_date',before_row->'delivery_date','delivery_date',after_row->'delivery_date',
      'previous_departure',before_row->'departure_time','departure_time',after_row->'departure_time');
  end if;
  insert into public.audit_logs(actor_user_id,action,entity_type,entity_id,metadata)
    values(auth.uid(),'delivery_desk.'||lower(tg_op),tg_table_name,coalesce(after_row->>'id',before_row->>'id'),detail);
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function delivery_private.audit_change() from public,anon,authenticated;

-- A narrow, authenticated read adapter; general audit_logs access stays owner/admin.
create function public.delivery_schedule_changes()
returns table(id uuid,created_at timestamptz,label text,actor text,previous_run text,next_run text)
language plpgsql security definer set search_path='' as $$
begin
  if not delivery_private.active_account() then raise exception 'Active account required' using errcode='42501'; end if;
  return query select a.id,a.created_at,coalesce(a.metadata->>'label','Delivery job'),coalesce(p.full_name,'Planner'),
    case when a.entity_type='delivery_routes' then concat(a.metadata->>'previous_date',' ',a.metadata->>'previous_departure')
      else coalesce(a.metadata->>'previous_run_label',to_char(old_run.delivery_date,'YYYY-MM-DD')||' · '||old_run.run_name,'Unscheduled') end,
    case when a.entity_type='delivery_routes' then concat(a.metadata->>'delivery_date',' ',a.metadata->>'departure_time')
      else coalesce(a.metadata->>'next_run_label',to_char(new_run.delivery_date,'YYYY-MM-DD')||' · '||new_run.run_name,'Unscheduled') end
  from public.audit_logs a
  left join public.profiles p on p.id=a.actor_user_id
  left join public.delivery_routes old_run on old_run.id::text=a.metadata->>'previous_route_id'
  left join public.delivery_routes new_run on new_run.id::text=a.metadata->>'route_id'
  where a.action='delivery_desk.update' and (
    (a.entity_type='delivery_stops' and a.metadata->>'previous_route_id' is distinct from a.metadata->>'route_id') or
    (a.entity_type='delivery_routes' and (a.metadata->>'previous_date' is distinct from a.metadata->>'delivery_date' or
      a.metadata->>'previous_departure' is distinct from a.metadata->>'departure_time')))
  order by a.created_at desc,a.id desc limit 100;
end;
$$;
revoke all on function public.delivery_schedule_changes() from public,anon;
grant execute on function public.delivery_schedule_changes() to authenticated;
notify pgrst,'reload schema';
