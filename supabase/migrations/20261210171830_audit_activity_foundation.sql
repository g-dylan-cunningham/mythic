-- Shared activity foundation. Existing records stay explicitly legacy/incomplete.
-- No task state, production workflow writer, or existing history is rewritten.
create schema audit_private;
revoke all on schema audit_private from public, anon, authenticated;

alter table public.audit_logs
  add column domain text,
  add column related_domains text[] not null default '{}',
  add column source_surface text not null default 'unknown',
  add column actor_type text not null default 'unknown',
  add column group_id uuid,
  add column event_version integer not null default 0,
  add constraint audit_domain_known check (domain is null or domain in ('delivery','apparel','production','tasks','accounts','shipping')),
  add constraint audit_related_domains_known check (related_domains <@ array['delivery','apparel','production','tasks','accounts','shipping']::text[]),
  add constraint audit_actor_known check (actor_type in ('human','system','integration','unknown'));
create index audit_logs_domain_time_idx on public.audit_logs(domain, created_at desc, id desc);
create index audit_logs_source_time_idx on public.audit_logs(source_surface, created_at desc, id desc);
create index audit_logs_related_domains_idx on public.audit_logs using gin(related_domains);
create index audit_logs_entity_time_idx on public.audit_logs(entity_type, entity_id, created_at desc, id desc);
create index audit_logs_job_time_idx on public.audit_logs((metadata->>'job_id'), created_at desc, id desc) where event_version=1;
create index audit_logs_job_membership_idx on public.audit_logs using gin((metadata->'job_ids')) where event_version=1;
create index audit_logs_actor_time_idx on public.audit_logs(actor_user_id, created_at desc, id desc);
create index audit_logs_group_idx on public.audit_logs(group_id) where group_id is not null;
revoke update, delete, truncate, references, trigger on public.audit_logs from anon, authenticated, service_role;

-- Source is declared context, never an authorization predicate. Server Actions
-- supply fixed surface names. Direct DB/API writes are still audited as unknown.
-- The actor always comes from auth.uid(), never a submitted employee ID.
create function audit_private.prepare_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare headers jsonb; source text; grouping text; actor public.profiles;
begin
  headers:=coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
  source:=headers->>'x-mythic-source';
  if source=any(array['delivery_desk','driver_checklist','customer_profile','order_details','admin','integration']) then
    new.source_surface:=source;
  else new.source_surface:='unknown'; end if;
  grouping:=coalesce(headers->>'x-mythic-action-id',nullif(current_setting('mythic.audit_group',true),''));
  if grouping is null or grouping !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then grouping:=gen_random_uuid()::text; end if;
  perform set_config('mythic.audit_group',grouping,true);
  new.group_id:=grouping::uuid;
  if new.actor_type<>'system' then
    new.actor_user_id:=auth.uid();
    new.actor_type:=case when auth.uid() is not null then 'human' when coalesce(auth.jwt()->>'role','')='service_role' then 'integration' else 'unknown' end;
  end if;
  select * into actor from public.profiles where id=coalesce(new.actor_user_id,auth.uid());
  new.metadata:=new.metadata||jsonb_strip_nulls(jsonb_build_object(
    'actor_name',case when new.actor_type='system' then 'System' else actor.full_name end,
    'actor_department',actor.department,'actor_role',actor.role,
    'initiated_by',case when new.actor_type='system' then auth.uid() end,
    'initiator_name',case when new.actor_type='system' then actor.full_name end));
  if new.domain is null and new.action like 'apparel.%' then new.domain:='apparel'; end if;
  if new.event_version=1 then new.created_at:=clock_timestamp(); end if;
  return new;
end;
$$;
revoke all on function audit_private.prepare_event() from public,anon,authenticated;
create trigger audit_context before insert on public.audit_logs for each row execute function audit_private.prepare_event();

create function audit_private.diff(p_before jsonb,p_after jsonb,p_fields text[]) returns jsonb
language sql immutable security invoker set search_path='' as $$
  select coalesce(jsonb_object_agg(k,jsonb_build_object('before',p_before->k,'after',p_after->k)),'{}')
  from unnest(p_fields) k where coalesce(p_before->k,'null'::jsonb) is distinct from coalesce(p_after->k,'null'::jsonb);
$$;
revoke all on function audit_private.diff(jsonb,jsonb,text[]) from public,anon,authenticated;

-- One meaningful event per row mutation, with field diffs; no unchanged-save
-- noise. Bulk operations share group_id. No tokens, legacy blobs or media keys.
create or replace function delivery_private.audit_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare b jsonb; a jsonb; fields text[]; changes jsonb; detail jsonb; event text; area text:='delivery';
  job public.delivery_stops; jobs jsonb; old_label text; next_label text; actor_kind text:='unknown';
begin
  if tg_op<>'INSERT' then b:=to_jsonb(old); end if;
  if tg_op<>'DELETE' then a:=to_jsonb(new); end if;
  if tg_table_name='delivery_stops' then
    fields:=array['overview','customer_name','visual_id','address','place_id','zone','address_error','round_trip_miles','round_trip_minutes','fee_label','route_id','route_position','stop_type','loaded','carton_count','item_quantity','time_window','contact_name','contact_phone','driver_instructions','salesperson_name','other_details','archived_at'];
    select * into job from public.delivery_stops where id=coalesce(a->>'id',b->>'id')::uuid;
    if tg_op='DELETE' then job:=old; end if;
    event:=case when tg_op='INSERT' then 'job_created' when tg_op='DELETE' then 'job_deleted'
      when (a->'archived_at') is distinct from (b->'archived_at') then case when a->>'archived_at' is null then 'job_restored' else 'job_archived' end
      when (a->'route_id') is distinct from (b->'route_id') then case when a->>'route_id' is null then 'job_unscheduled' when b->>'route_id' is null then 'job_scheduled' else 'job_moved' end
      when (a->'address') is distinct from (b->'address') then case when a->>'address' is null then 'address_removed' when b->>'address' is null then 'address_added' else 'address_changed' end
      when (a->'loaded') is distinct from (b->'loaded') then case when a->>'loaded'='true' then 'job_loaded' else 'loading_cleared' end
      when (a->'address_error') is distinct from (b->'address_error') and a->>'address_error' is not null then 'address_verification_failed'
      when (a->'place_id') is distinct from (b->'place_id') or (a->'zone') is distinct from (b->'zone') or
        (a->'address_error') is distinct from (b->'address_error') or (a->'round_trip_miles') is distinct from (b->'round_trip_miles') or
        (a->'round_trip_minutes') is distinct from (b->'round_trip_minutes') then 'address_verified'
      else 'job_updated' end;
  elsif tg_table_name='delivery_routes' then
    fields:=array['delivery_date','run_name','departure_time','driver_name','salesperson_name','vehicle_notes','driver_profile_id','salesperson_profile_id'];
    select coalesce(jsonb_agg(s.id),'[]') into jobs from public.delivery_stops s where s.route_id=coalesce(a->>'id',b->>'id')::uuid;
    event:=case when tg_op='INSERT' then 'run_created' when tg_op='DELETE' then 'run_deleted'
      when (a->'delivery_date') is distinct from (b->'delivery_date') then 'run_rescheduled' else 'run_updated' end;
    -- Subsequent loading resets in delivery_edit_run inherit this explanation.
    if event='run_rescheduled' then perform set_config('mythic.loading_reset_run',a->>'id',true); end if;
  elsif tg_table_name='delivery_proofs' then
    fields:=array['customer_name','visual_id','address','delivery_method','delivery_person_name','recipient_name','notes','delivered_at','has_photo','has_signature'];
    b:=b||jsonb_build_object('has_photo',b->>'photo_key' is not null,'has_signature',b->>'signature_key' is not null);
    a:=a||jsonb_build_object('has_photo',a->>'photo_key' is not null,'has_signature',a->>'signature_key' is not null);
    select * into job from public.delivery_stops where id=coalesce(a->>'stop_id',b->>'stop_id')::uuid;
    event:=case when tg_op='INSERT' then 'job_completed' when tg_op='DELETE' then 'completion_removed' else 'completion_updated' end;
  elsif tg_table_name='delivery_locations' then
    fields:=array['name','address','place_id']; event:='favorite_'||case tg_op when 'INSERT' then 'created' when 'DELETE' then 'removed' else 'updated' end;
  else
    -- Existing shipping/request audit triggers retain safe, bounded coverage.
    fields:=array['status','selection','address','place_id','zone','miles','minutes','contact_name','phone','instructions','printavo_updated','has_printavo_error','decision','active','carrier','service','planned_ship_date','estimated_arrival','requested_in_hands_date','notification_sent_at','has_notification_error','printavo_synced_at','sent_at'];
    b:=b||jsonb_build_object('has_printavo_error',b->>'printavo_error' is not null,'has_notification_error',b->>'notification_error' is not null);
    a:=a||jsonb_build_object('has_printavo_error',a->>'printavo_error' is not null,'has_notification_error',a->>'notification_error' is not null);
    area:=case when tg_table_name='delivery_requests' then 'delivery' else 'shipping' end;
    event:=tg_table_name||'_'||lower(tg_op);
  end if;
  changes:=audit_private.diff(b,a,fields);
  if tg_op='UPDATE' and changes='{}'::jsonb then return new; end if;
  select r.delivery_date::text||' · '||r.run_name||' · '||to_char(r.departure_time,'HH24:MI') into old_label from public.delivery_routes r where r.id::text=b->>'route_id';
  select r.delivery_date::text||' · '||r.run_name||' · '||to_char(r.departure_time,'HH24:MI') into next_label from public.delivery_routes r where r.id::text=a->>'route_id';
  detail:=jsonb_strip_nulls(jsonb_build_object('label',coalesce(a->>'overview',b->>'overview',a->>'run_name',b->>'run_name',a->>'name',b->>'name',a->>'customer_name',b->>'customer_name',tg_table_name),
    'job_id',job.id,'job_ids',jobs,'order_id',coalesce(job.printavo_order_id::text,a->>'order_id',b->>'order_id'),
    'visual_id',coalesce(job.visual_id,a->>'visual_id',b->>'visual_id'),'previous_route_id',b->'route_id','route_id',coalesce(a->'route_id',to_jsonb(job.route_id)),
    'previous_run_label',old_label,'next_run_label',next_label,
    'previous_date',b->'delivery_date','delivery_date',a->'delivery_date','previous_departure',b->'departure_time','departure_time',a->'departure_time'));
  -- Preserve explicit JSON nulls inside diffs (added/removed field values).
  detail:=detail||jsonb_build_object('changes',changes);
  if event in ('job_moved','job_unscheduled','job_scheduled') and b->>'loaded'='true' and a->>'loaded'='false' then
    detail:=detail||jsonb_build_object('reason','Loading cleared because the job changed runs.');
  elsif event='loading_cleared' and nullif(current_setting('mythic.loading_reset_run',true),'')=a->>'route_id' then
    actor_kind:='system'; detail:=detail||jsonb_build_object('reason','Loading cleared because the run changed day.');
  end if;
  insert into public.audit_logs(actor_user_id,actor_type,action,entity_type,entity_id,domain,related_domains,metadata,event_version)
  values(case when actor_kind='system' then null else auth.uid() end,actor_kind,area||'.'||event,tg_table_name,coalesce(a->>'id',b->>'id'),area,
    -- An order reference alone does not prove it is apparel work. Only tag a
    -- confirmed relationship; future modules can extend this controlled rule.
    case when exists(select 1 from public.apparel_vendor_line_mappings m where m.printavo_order_id=(detail->>'order_id')::bigint) then array['apparel']::text[] else '{}'::text[] end,detail,1);
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function delivery_private.audit_change() from public,anon,authenticated;

-- Preserve the existing schedule reader while semantic action names roll out.
create or replace function public.delivery_schedule_changes()
returns table(id uuid,created_at timestamptz,label text,actor text,previous_run text,next_run text)
language plpgsql security definer set search_path='' as $$
begin
  if not delivery_private.active_account() then raise exception 'Active account required' using errcode='42501'; end if;
  return query select a.id,a.created_at,coalesce(a.metadata->>'label','Delivery job'),coalesce(a.metadata->>'actor_name',p.full_name,'Unknown'),
    case when a.entity_type='delivery_routes' then concat(a.metadata->>'previous_date',' ',a.metadata->>'previous_departure') else coalesce(a.metadata->>'previous_run_label','Unscheduled') end,
    case when a.entity_type='delivery_routes' then concat(a.metadata->>'delivery_date',' ',a.metadata->>'departure_time') else coalesce(a.metadata->>'next_run_label','Unscheduled') end
  from public.audit_logs a left join public.profiles p on p.id=a.actor_user_id
  where a.action in ('delivery_desk.update','delivery.job_scheduled','delivery.job_moved','delivery.job_unscheduled','delivery.run_rescheduled','delivery.run_updated') and (
    (a.entity_type='delivery_stops' and a.metadata->>'previous_route_id' is distinct from a.metadata->>'route_id') or
    (a.entity_type='delivery_routes' and (a.metadata->>'previous_date' is distinct from a.metadata->>'delivery_date' or a.metadata->>'previous_departure' is distinct from a.metadata->>'departure_time')))
  order by a.created_at desc,a.id desc limit 100;
end;
$$;

create function audit_private.internal_account() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and is_active and role in ('owner','admin','staff'));
$$;
revoke all on function audit_private.internal_account() from public,anon,authenticated;

-- Safe shared reader for job tracking. General audit access remains owner/admin.
create function public.tracking_delivery_jobs(p_query text default '',p_state text default '',p_page integer default 1)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; needle text;
begin
  if not audit_private.internal_account() then raise exception 'Internal account required' using errcode='42501'; end if;
  if p_page is null or p_page not between 1 and 10000 or p_state not in ('','unscheduled','scheduled','loaded','completed','archived') or length(p_query)>150 then raise exception 'Invalid search' using errcode='22023'; end if;
  needle:='%'||replace(replace(replace(coalesce(p_query,''),'\','\\'),'%','\%'),'_','\_')||'%';
  with jobs as (
    select s.id,coalesce(nullif(btrim(s.overview),''),s.customer_name,'Delivery job') as overview,s.customer_name,s.visual_id,s.printavo_order_id,s.address,s.zone,s.address_error,s.loaded,s.archived_at,s.route_id,
      r.run_name,r.delivery_date,r.departure_time,r.driver_name,p.id as proof_id,p.delivered_at,
      greatest(s.updated_at,r.updated_at,p.delivered_at) as updated_at,
      case when p.id is not null then 'completed' when s.archived_at is not null then 'archived' when s.loaded then 'loaded' when s.route_id is not null then 'scheduled' else 'unscheduled' end as status
    from public.delivery_stops s left join public.delivery_routes r on r.id=s.route_id left join public.delivery_proofs p on p.stop_id=s.id
    where concat_ws(' ',s.overview,s.customer_name,s.visual_id,s.printavo_order_id::text,s.address,r.driver_name,p.recipient_name) ilike needle
  ), filtered as materialized (select * from jobs where p_state='' or status=p_state), page as (
    select * from filtered order by updated_at desc,id desc limit 25 offset (p_page-1)*25
  ) select jsonb_build_object('jobs',coalesce((select jsonb_agg(to_jsonb(page) order by updated_at desc,id desc) from page),'[]'), 'count',(select count(*) from filtered)) into result;
  return result;
end;
$$;
revoke all on function public.tracking_delivery_jobs(text,text,integer) from public,anon;
grant execute on function public.tracking_delivery_jobs(text,text,integer) to authenticated;

create function public.tracking_delivery_job(p_id uuid,p_page integer default 1)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare job jsonb; events jsonb; total bigint;
begin
  if not audit_private.internal_account() then raise exception 'Internal account required' using errcode='42501'; end if;
  if p_page is null or p_page not between 1 and 10000 then raise exception 'Invalid page' using errcode='22023'; end if;
  select to_jsonb(safe) into job from (
    select s.id,coalesce(nullif(btrim(s.overview),''),s.customer_name,'Delivery job') as overview,s.customer_name,s.visual_id,s.printavo_order_id,s.address,s.zone,s.address_error,s.loaded,s.archived_at,s.created_at,s.updated_at,
      s.carton_count,s.time_window,s.contact_name,s.contact_phone,s.driver_instructions,s.other_details,s.route_id,
      r.run_name,r.delivery_date,r.departure_time,r.driver_name,p.id as proof_id,p.delivered_at,p.recipient_name,p.notes as completion_notes,
      p.delivery_person_name,p.photo_key is not null or p.signature_key is not null as has_proof_media,
      case when p.id is not null then 'completed' when s.archived_at is not null then 'archived' when s.loaded then 'loaded' when s.route_id is not null then 'scheduled' else 'unscheduled' end as status
    from public.delivery_stops s left join public.delivery_routes r on r.id=s.route_id left join public.delivery_proofs p on p.stop_id=s.id where s.id=p_id
  ) safe;
  if job is null then return null; end if;
  with matching as materialized (
    select a.id,a.created_at,a.action,a.source_surface,a.actor_type,a.group_id,a.domain,a.related_domains,a.metadata
    from public.audit_logs a where a.event_version=1 and a.domain='delivery' and
      (a.metadata->>'job_id'=p_id::text or a.metadata->'job_ids' @> jsonb_build_array(p_id))
  ), page as (select * from matching order by created_at desc,id desc limit 25 offset (p_page-1)*25)
  select coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from page),'[]'),(select count(*) from matching) into events,total;
  return jsonb_build_object('job',job,'events',events,'count',total);
end;
$$;
revoke all on function public.tracking_delivery_job(uuid,integer) from public,anon;
grant execute on function public.tracking_delivery_job(uuid,integer) to authenticated;

-- Future task integration: the retained production writer keeps its operational
-- history. Link its ID as metadata.production_event_id when mirroring a shared
-- audit event. This private adapter normalizes both sources and deduplicates that
-- link. It is intentionally not exposed through the delivery launch's readers.
create view audit_private.activity_events with (security_invoker=true) as
select a.id,a.created_at,a.actor_user_id,a.action,a.entity_type,a.entity_id,a.domain,a.related_domains,a.source_surface,a.actor_type,a.group_id,a.event_version,a.metadata,'audit_logs'::text as record_source
from public.audit_logs a
union all
select e.id,e.created_at,e.actor_user_id,'production.'||e.event_type,'production_jobs',e.production_job_id::text,'production',array['tasks']::text[],'unknown',
  case when e.source in ('printavo_sync','zapier_webhook') then 'integration' when e.source='system' then 'system' when e.actor_user_id is not null then 'human' else 'unknown' end,
  null::uuid,0,jsonb_build_object('production_event_id',e.id,'production_job_id',e.production_job_id,'production_task_id',e.production_task_id,'original_source',e.source,
    'reason',e.reason,'from_state',e.from_state_label_snapshot,'to_state',e.to_state_label_snapshot),'production_job_events'
from public.production_job_events e where not exists(select 1 from public.audit_logs a where a.metadata->>'production_event_id'=e.id::text);
revoke all on audit_private.activity_events from public,anon,authenticated;

-- App-wide audit review is separate from staff job tracking. Retained task data
-- stays out of the launch reader; enabling its adapter is a later scoped change.
create function public.review_audit_activity(p_query text default '',p_actor uuid default null,p_domain text default '',p_source text default '',p_from timestamptz default null,p_to timestamptz default null,p_page integer default 1)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; needle text;
begin
  if not exists(select 1 from public.profiles where id=auth.uid() and is_active and role in ('owner','admin')) then raise exception 'Owner or admin required' using errcode='42501'; end if;
  if p_page is null or p_page not between 1 and 10000 or length(p_query)>150 or length(p_domain)>30 or length(p_source)>50 or (p_from is not null and p_to is not null and p_from>=p_to) then raise exception 'Invalid filters' using errcode='22023'; end if;
  needle:='%'||replace(replace(replace(coalesce(p_query,''),'\','\\'),'%','\%'),'_','\_')||'%';
  with matching as materialized (
    select a.id,a.created_at,a.actor_user_id,a.action,a.entity_type,a.entity_id,a.domain,a.related_domains,a.source_surface,a.actor_type,a.group_id,a.event_version,
      -- Allowlisted display metadata only. Never expose arbitrary legacy payloads.
      jsonb_strip_nulls(jsonb_build_object('label',a.metadata->'label','job_id',a.metadata->'job_id','job_ids',a.metadata->'job_ids',
        'actor_name',coalesce(a.metadata->'actor_name',to_jsonb(p.full_name)),'actor_department',a.metadata->'actor_department',
        'initiator_name',a.metadata->'initiator_name','reason',a.metadata->'reason',
        'previous_run_label',a.metadata->'previous_run_label','next_run_label',a.metadata->'next_run_label'))
        ||case when a.event_version=1 then jsonb_build_object('changes',a.metadata->'changes') else '{}'::jsonb end as metadata
    from public.audit_logs a left join public.profiles p on p.id=a.actor_user_id
    where (p_actor is null or a.actor_user_id=p_actor) and (p_domain='' or a.domain=p_domain or p_domain=any(a.related_domains))
      and (p_source='' or a.source_surface=p_source) and (p_from is null or a.created_at>=p_from) and (p_to is null or a.created_at<p_to)
      and concat_ws(' ',a.action,a.entity_id,a.metadata->>'label',p.full_name) ilike needle
  ), page as (select * from matching order by created_at desc,id desc limit 25 offset (p_page-1)*25)
  select jsonb_build_object('events',coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from page),'[]'),'count',(select count(*) from matching)) into result;
  return result;
end;
$$;
revoke all on function public.review_audit_activity(text,uuid,text,text,timestamptz,timestamptz,integer) from public,anon;
grant execute on function public.review_audit_activity(text,uuid,text,text,timestamptz,timestamptz,integer) to authenticated;
notify pgrst,'reload schema';
