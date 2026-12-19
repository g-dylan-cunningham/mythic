-- One shared lease for manual and scheduled ingestion. Source snapshots remain
-- append-only, but unchanged JSON is not stored again on every scheduled check.
create schema printavo_private;
revoke all on schema printavo_private from public,anon,authenticated;
grant usage on schema printavo_private to authenticated,service_role;
create table printavo_private.fetch_state (
  singleton boolean primary key default true check(singleton),
  run_id uuid references public.sync_runs(id) on delete set null,
  lease uuid, lease_expires_at timestamptz, last_started_at timestamptz, not_before timestamptz,
  records_seen integer not null default 0, records_stored integer not null default 0
);
insert into printavo_private.fetch_state(singleton) values(true);
create table printavo_private.fetch_slots(slot text primary key,started_at timestamptz not null default now());
alter table printavo_private.fetch_state enable row level security;
alter table printavo_private.fetch_slots enable row level security;
revoke all on all tables in schema printavo_private from public,anon,authenticated,service_role;

create function printavo_private.can_fetch() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(auth.jwt()->>'role'='service_role',false)
    or exists(select 1 from public.profiles where id=auth.uid() and is_active and role in ('owner','admin'));
$$;
revoke all on function printavo_private.can_fetch() from public,anon,authenticated;

create function printavo_private.begin_fetch(p_slot text,p_origin text,p_options jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare state printavo_private.fetch_state; run uuid; token uuid:=gen_random_uuid();
begin
  if not printavo_private.can_fetch() or p_origin not in ('manual','scheduled') or p_origin is null
    or (p_origin='scheduled' and coalesce(auth.jwt()->>'role','')<>'service_role') then
    raise exception 'Printavo fetching access required' using errcode='42501';
  end if;
  if (p_origin='scheduled' and (p_slot is null or p_slot !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$'))
    or (p_origin='manual' and p_slot is not null) or p_options is null or jsonb_typeof(p_options)<>'object' or octet_length(p_options::text)>2000 then
    raise exception 'Invalid fetch context' using errcode='22023';
  end if;
  select * into state from printavo_private.fetch_state where singleton for update;
  if p_slot is not null and exists(select 1 from printavo_private.fetch_slots where slot=p_slot) then return jsonb_build_object('skip_reason','already_checked'); end if;
  if state.not_before>clock_timestamp() then return jsonb_build_object('skip_reason','vendor_cooldown'); end if;
  if state.lease_expires_at>clock_timestamp() then return jsonb_build_object('skip_reason','running'); end if;
  if state.last_started_at>clock_timestamp()-interval '1 minute' then return jsonb_build_object('skip_reason','cooldown'); end if;
  if state.lease is not null then
    update public.sync_runs set status='failed',finished_at=clock_timestamp(),error_code='fetch_lease_expired',
      error_message='The previous fetch did not finish before its lease expired.',records_seen=state.records_seen,records_upserted=state.records_stored
      where id=state.run_id and status='running';
  end if;
  insert into public.sync_runs(source,status,metadata)
    values('printavo_orders','running',jsonb_build_object('strategy','ingestion_only','trigger',p_origin,'slot',p_slot,'options',p_options)) returning id into run;
  update printavo_private.fetch_state set run_id=run,lease=token,lease_expires_at=clock_timestamp()+interval '10 minutes',
    last_started_at=clock_timestamp(),records_seen=0,records_stored=0 where singleton;
  if p_slot is not null then insert into printavo_private.fetch_slots(slot) values(p_slot); end if;
  return jsonb_build_object('run_id',run,'lease',token);
end;
$$;
revoke all on function printavo_private.begin_fetch(text,text,jsonb) from public,anon,authenticated;
grant execute on function printavo_private.begin_fetch(text,text,jsonb) to authenticated,service_role;

create function printavo_private.store_page(p_run uuid,p_lease uuid,p_orders jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare state printavo_private.fetch_state; item jsonb; previous jsonb; stored integer:=0;
begin
  if not printavo_private.can_fetch() then raise exception 'Printavo fetching access required' using errcode='42501'; end if;
  select * into state from printavo_private.fetch_state where singleton for update;
  if state.run_id is distinct from p_run or state.lease is distinct from p_lease or p_lease is null or state.lease_expires_at<clock_timestamp() then
    raise exception 'Fetch lease unavailable' using errcode='40001';
  end if;
  if p_orders is null or jsonb_typeof(p_orders)<>'array' or jsonb_array_length(p_orders)>100 or octet_length(p_orders::text)>5000000 then raise exception 'Invalid order page' using errcode='22023'; end if;
  for item in select value from jsonb_array_elements(p_orders) loop
    if jsonb_typeof(item)<>'object' or jsonb_typeof(item->'id')<>'number' or coalesce(item->>'id','') !~ '^[1-9][0-9]{0,14}$' then raise exception 'Invalid order identity' using errcode='22023'; end if;
    select r.payload into previous from public.api_raw_payloads r where r.source='printavo' and r.source_entity_type='order'
      and r.source_entity_id=item->>'id' order by r.fetched_at desc,r.id desc limit 1;
    if previous is distinct from item then
      insert into public.api_raw_payloads(source,source_entity_type,source_entity_id,payload,fetched_at,sync_run_id)
        values('printavo','order',item->>'id',item,clock_timestamp(),p_run);
      stored:=stored+1;
    end if;
  end loop;
  update printavo_private.fetch_state set records_seen=records_seen+jsonb_array_length(p_orders),records_stored=records_stored+stored where singleton;
  return jsonb_build_object('stored',stored);
end;
$$;
revoke all on function printavo_private.store_page(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function printavo_private.store_page(uuid,uuid,jsonb) to authenticated,service_role;

create function printavo_private.finish_fetch(p_run uuid,p_lease uuid,p_succeeded boolean,p_details jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare state printavo_private.fetch_state;
begin
  if not printavo_private.can_fetch() then raise exception 'Printavo fetching access required' using errcode='42501'; end if;
  select * into state from printavo_private.fetch_state where singleton for update;
  if state.run_id is distinct from p_run or state.lease is distinct from p_lease or p_lease is null then return false; end if;
  if p_succeeded is null or p_details is null or jsonb_typeof(p_details)<>'object' or octet_length(p_details::text)>2000 then raise exception 'Invalid fetch result' using errcode='22023'; end if;
  update public.sync_runs set status=case when p_succeeded then 'succeeded' else 'failed' end,finished_at=clock_timestamp(),
    records_seen=state.records_seen,records_upserted=state.records_stored,
    error_code=case when p_succeeded then null else 'printavo_ingestion_failed' end,
    error_message=case when p_succeeded then null else 'Printavo fetching failed. Saved orders were preserved; the next scheduled check or manual fetch can retry.' end,
    metadata=metadata||jsonb_build_object('result',p_details) where id=p_run;
  update printavo_private.fetch_state set lease=null,lease_expires_at=null,
    not_before=case when p_details->>'retry_after_ms' ~ '^[0-9]{1,12}$' then clock_timestamp()+least((p_details->>'retry_after_ms')::bigint,86400000)*interval '1 millisecond' else not_before end where singleton;
  return true;
end;
$$;
revoke all on function printavo_private.finish_fetch(uuid,uuid,boolean,jsonb) from public,anon,authenticated;
grant execute on function printavo_private.finish_fetch(uuid,uuid,boolean,jsonb) to authenticated,service_role;

create function public.printavo_begin_fetch(p_slot text,p_origin text,p_options jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select printavo_private.begin_fetch(p_slot,p_origin,p_options); $$;
create function public.printavo_store_fetch_page(p_run uuid,p_lease uuid,p_orders jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select printavo_private.store_page(p_run,p_lease,p_orders); $$;
create function public.printavo_finish_fetch(p_run uuid,p_lease uuid,p_succeeded boolean,p_details jsonb) returns boolean
language sql security invoker set search_path='' as $$ select printavo_private.finish_fetch(p_run,p_lease,p_succeeded,p_details); $$;
revoke all on function public.printavo_begin_fetch(text,text,jsonb),public.printavo_store_fetch_page(uuid,uuid,jsonb),public.printavo_finish_fetch(uuid,uuid,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.printavo_begin_fetch(text,text,jsonb),public.printavo_store_fetch_page(uuid,uuid,jsonb),public.printavo_finish_fetch(uuid,uuid,boolean,jsonb) to authenticated,service_role;
notify pgrst,'reload schema';
