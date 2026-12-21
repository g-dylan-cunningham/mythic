-- Shared request permits are server-only. Saved-order reads never contact Printavo.
alter table printavo_private.fetch_state add column covered_through timestamptz;
create table printavo_private.order_checks(order_id bigint primary key, last_started_at timestamptz, last_checked_at timestamptz);
create table printavo_private.request_state(singleton boolean primary key default true check(singleton), next_allowed_at timestamptz, cooldown_until timestamptz);
insert into printavo_private.request_state(singleton) values(true);
alter table printavo_private.order_checks enable row level security;
alter table printavo_private.request_state enable row level security;
revoke all on printavo_private.order_checks,printavo_private.request_state from public,anon,authenticated,service_role;

create function printavo_private.request_permit(p_cooldown_ms integer default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare state printavo_private.request_state; remaining integer;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'Worker credential required' using errcode='42501'; end if;
  if p_cooldown_ms is null or p_cooldown_ms not between 0 and 86400000 then raise exception 'Invalid cooldown' using errcode='22023'; end if;
  select * into state from printavo_private.request_state where singleton for update;
  if p_cooldown_ms>0 then
    update printavo_private.request_state set cooldown_until=greatest(cooldown_until,clock_timestamp()+p_cooldown_ms*interval '1 millisecond') where singleton;
    return jsonb_build_object('granted',false,'wait_ms',p_cooldown_ms);
  end if;
  remaining:=greatest(0,ceil(extract(epoch from (greatest(state.next_allowed_at,state.cooldown_until)-clock_timestamp()))*1000)::integer);
  if remaining>0 then return jsonb_build_object('granted',false,'wait_ms',remaining); end if;
  update printavo_private.request_state set next_allowed_at=clock_timestamp()+interval '1100 milliseconds' where singleton;
  return jsonb_build_object('granted',true,'wait_ms',0);
end;
$$;
revoke all on function printavo_private.request_permit(integer) from public,anon,authenticated;
grant execute on function printavo_private.request_permit(integer) to service_role;
create function public.printavo_request_permit(p_cooldown_ms integer default 0) returns jsonb
language sql security invoker set search_path='' as $$ select printavo_private.request_permit(p_cooldown_ms); $$;
revoke all on function public.printavo_request_permit(integer) from public,anon,authenticated;
grant execute on function public.printavo_request_permit(integer) to service_role;

create or replace function printavo_private.begin_fetch(p_slot text,p_origin text,p_options jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare state printavo_private.fetch_state; run uuid; token uuid:=gen_random_uuid();
begin
  if not printavo_private.can_fetch() or p_origin not in ('manual','scheduled','order') or p_origin is null
    or (p_origin='scheduled' and coalesce(auth.jwt()->>'role','')<>'service_role') then
    raise exception 'Printavo sync access required' using errcode='42501';
  end if;
  if (p_origin='scheduled' and (p_slot is null or p_slot !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$'))
    or (p_origin in ('manual','order') and p_slot is not null) or p_options is null or jsonb_typeof(p_options)<>'object' or octet_length(p_options::text)>2000 then
    raise exception 'Invalid fetch context' using errcode='22023';
  end if;
  if p_origin='order' and (coalesce(p_options->>'order_id','') !~ '^[1-9][0-9]{0,14}$' or not exists(
    select 1 from public.api_raw_payloads where source='printavo' and source_entity_type='order' and source_entity_id=p_options->>'order_id')) then
    raise exception 'Saved order required' using errcode='22023';
  end if;
  select * into state from printavo_private.fetch_state where singleton for update;
  if p_slot is not null and exists(select 1 from printavo_private.fetch_slots where slot=p_slot) then return jsonb_build_object('skip_reason','already_checked'); end if;
  if state.not_before>clock_timestamp() or exists(select 1 from printavo_private.request_state where singleton and cooldown_until>clock_timestamp()) then return jsonb_build_object('skip_reason','vendor_cooldown'); end if;
  if state.lease_expires_at>clock_timestamp() then return jsonb_build_object('skip_reason','running'); end if;
  if p_origin<>'order' and state.last_started_at>clock_timestamp()-interval '1 minute' then return jsonb_build_object('skip_reason','cooldown'); end if;
  if p_origin='order' and exists(select 1 from printavo_private.order_checks where order_id=(p_options->>'order_id')::bigint
    and last_started_at>clock_timestamp()-interval '1 minute') then return jsonb_build_object('skip_reason','cooldown'); end if;
  if state.lease is not null then
    update public.sync_runs set status='failed',finished_at=clock_timestamp(),error_code='fetch_lease_expired',
      error_message='The previous fetch did not finish before its lease expired.',records_seen=state.records_seen,records_upserted=state.records_stored
      where id=state.run_id and status='running';
  end if;
  insert into public.sync_runs(source,status,metadata)
    values('printavo_orders','running',jsonb_build_object('strategy','ingestion_only','trigger',p_origin,'slot',p_slot,'options',p_options)) returning id into run;
  -- Pin the initial lower bound before any HTTP request. A failed/capped
  -- bootstrap must retry this same window, never slide forward with the clock.
  if p_origin='scheduled' and state.covered_through is null then
    state.covered_through:=(select started_at from public.sync_runs where id=run)
      -case when p_options#>>'{coverage,initialLookbackHours}' ~ '^[0-9]{1,3}$' then greatest(1,least(720,(p_options#>>'{coverage,initialLookbackHours}')::integer)) else 48 end * interval '1 hour';
  end if;
  update printavo_private.fetch_state set run_id=run,lease=token,lease_expires_at=clock_timestamp()+interval '10 minutes',covered_through=state.covered_through,
    last_started_at=case when p_origin='order' then last_started_at else clock_timestamp() end,records_seen=0,records_stored=0 where singleton;
  if p_slot is not null then insert into printavo_private.fetch_slots(slot) values(p_slot); end if;
  if p_origin='order' then
    insert into printavo_private.order_checks(order_id,last_started_at) values((p_options->>'order_id')::bigint,clock_timestamp())
    on conflict(order_id) do update set last_started_at=excluded.last_started_at;
  end if;
  return jsonb_build_object('run_id',run,'lease',token,'started_at',(select started_at from public.sync_runs where id=run),'coverage_since',state.covered_through);
end;
$$;
revoke all on function printavo_private.begin_fetch(text,text,jsonb) from public,anon,authenticated;
grant execute on function printavo_private.begin_fetch(text,text,jsonb) to authenticated,service_role;

create or replace function printavo_private.store_page(p_run uuid,p_lease uuid,p_orders jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare state printavo_private.fetch_state; item jsonb; previous jsonb; stored integer:=0;
begin
  if not printavo_private.can_fetch() then raise exception 'Printavo sync access required' using errcode='42501'; end if;
  select * into state from printavo_private.fetch_state where singleton for update;
  if state.run_id is distinct from p_run or state.lease is distinct from p_lease or p_lease is null or state.lease_expires_at<clock_timestamp() then
    raise exception 'Fetch lease unavailable' using errcode='40001';
  end if;
  if p_orders is null or jsonb_typeof(p_orders)<>'array' or jsonb_array_length(p_orders)>100 or octet_length(p_orders::text)>5000000 then raise exception 'Invalid order page' using errcode='22023'; end if;
  for item in select value from jsonb_array_elements(p_orders) loop
    if jsonb_typeof(item)<>'object' or jsonb_typeof(item->'id')<>'number' or coalesce(item->>'id','') !~ '^[1-9][0-9]{0,14}$' then raise exception 'Invalid order identity' using errcode='22023'; end if;
    select r.payload into previous from public.api_raw_payloads r where r.source='printavo' and r.source_entity_type='order'
      and r.source_entity_id=item->>'id' order by r.fetched_at desc,r.id desc limit 1;
    if exists(select 1 from public.sync_runs where id=p_run and metadata->>'trigger'='order'
      and metadata#>>'{options,order_id}' is distinct from item->>'id') then raise exception 'Different order returned' using errcode='22023'; end if;
    insert into printavo_private.order_checks(order_id,last_checked_at) values((item->>'id')::bigint,clock_timestamp())
      on conflict(order_id) do update set last_checked_at=excluded.last_checked_at;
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

create or replace function printavo_private.finish_fetch(p_run uuid,p_lease uuid,p_succeeded boolean,p_details jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare state printavo_private.fetch_state;
begin
  if not printavo_private.can_fetch() then raise exception 'Printavo sync access required' using errcode='42501'; end if;
  select * into state from printavo_private.fetch_state where singleton for update;
  if state.run_id is distinct from p_run or state.lease is distinct from p_lease or p_lease is null then return false; end if;
  if p_succeeded is null or p_details is null or jsonb_typeof(p_details)<>'object' or octet_length(p_details::text)>2000 then raise exception 'Invalid fetch result' using errcode='22023'; end if;
  update public.sync_runs set status=case when p_succeeded then 'succeeded' else 'failed' end,finished_at=clock_timestamp(),
    records_seen=state.records_seen,records_upserted=state.records_stored,
    error_code=case when p_succeeded then null else 'printavo_ingestion_failed' end,
    error_message=case when p_succeeded then null else 'Printavo sync failed. Saved orders were preserved; the next scheduled check or manual fetch can retry.' end,
    metadata=metadata||jsonb_build_object('result',p_details) where id=p_run;
  update printavo_private.fetch_state set lease=null,lease_expires_at=null,
    covered_through=case when p_succeeded and p_details->>'coverage_complete'='true'
      and exists(select 1 from public.sync_runs where id=p_run and metadata->>'trigger'='scheduled')
      then (select started_at from public.sync_runs where id=p_run) else covered_through end,
    not_before=case when p_details->>'retry_after_ms' ~ '^[0-9]{1,12}$' then clock_timestamp()+least((p_details->>'retry_after_ms')::bigint,86400000)*interval '1 millisecond' else not_before end where singleton;
  return true;
end;
$$;
revoke all on function printavo_private.finish_fetch(uuid,uuid,boolean,jsonb) from public,anon,authenticated;
grant execute on function printavo_private.finish_fetch(uuid,uuid,boolean,jsonb) to authenticated,service_role;


-- Audit only a safe projection, never full payloads, addresses, comments,
-- credentials, arbitrary notes, or line-item costs.
create function printavo_private.audit_order_fields(p_order jsonb) returns jsonb
language sql immutable security invoker set search_path='' as $$
  select jsonb_build_object(
    'status_id',coalesce(p_order#>'{orderstatus,id}',p_order->'orderstatus_id'),
    'status_name',p_order#>'{orderstatus,name}','paid',p_order#>'{stats,paid}',
    'amount_paid',p_order->'amount_paid','amount_outstanding',p_order->'amount_outstanding',
    'order_total',p_order->'order_total','due_date',p_order->'due_date',
    'order_name',p_order->'order_nickname',
    'line_count',case when jsonb_typeof(p_order->'lineitems_attributes')='array' then jsonb_array_length(p_order->'lineitems_attributes') end,
    'garment_flags',case when jsonb_typeof(p_order->'lineitems_attributes')='array' then
      (select coalesce(jsonb_object_agg(flag,n),'{}'::jsonb) from (
        select case when value->>'goods_status' in ('need_ordering','ordered','in') then value->>'goods_status' else 'not_recorded' end as flag,count(*) as n
        from jsonb_array_elements(p_order->'lineitems_attributes') group by 1
      ) counts) end);
$$;
revoke all on function printavo_private.audit_order_fields(jsonb) from public,anon,authenticated;

create function printavo_private.audit_snapshot() returns trigger
language plpgsql security definer set search_path='' as $$
declare previous jsonb; before_fields jsonb; after_fields jsonb; changes jsonb;
begin
  if new.source<>'printavo' or new.source_entity_type<>'order' then return new; end if;
  select payload into previous from public.api_raw_payloads
    where source='printavo' and source_entity_type='order' and source_entity_id=new.source_entity_id and id<>new.id
    order by fetched_at desc,id desc limit 1;
  if previous is not distinct from new.payload then return new; end if;
  before_fields:=case when previous is not null then printavo_private.audit_order_fields(previous) else '{}'::jsonb end;
  after_fields:=printavo_private.audit_order_fields(new.payload);
  changes:=audit_private.diff(before_fields,after_fields,array['status_id','status_name','paid','amount_paid','amount_outstanding','order_total','due_date','order_name','line_count','garment_flags']);
  if new.sync_run_id is not null then perform set_config('mythic.audit_group',new.sync_run_id::text,true); end if;
  insert into public.audit_logs(action,entity_type,entity_id,domain,event_version,metadata)
    values(case when previous is null then 'printavo.order_imported' else 'printavo.order_updated' end,'printavo_orders',new.source_entity_id,'orders',1,
      jsonb_strip_nulls(jsonb_build_object('order_id',new.source_entity_id,'visual_id',new.payload->>'visual_id',
        'label',left(coalesce(nullif(new.payload->>'order_nickname',''),'Printavo order #'||new.source_entity_id),250),
        'snapshot_id',new.id,'sync_run_id',new.sync_run_id,
        'reason',case when previous is null then 'First saved from Printavo.' when changes='{}'::jsonb then 'Other saved Printavo fields changed.' else 'Changes detected when Mythic checked Printavo; intermediate Printavo edits may not be captured.' end))
      ||jsonb_build_object('changes',changes));
  return new;
end;
$$;
revoke all on function printavo_private.audit_snapshot() from public,anon,authenticated;
create trigger printavo_snapshot_audit after insert on public.api_raw_payloads for each row execute function printavo_private.audit_snapshot();

create function printavo_private.audit_fetch() returns trigger
language plpgsql security definer set search_path='' as $$
declare imported integer; updated integer; summary text;
begin
  if new.source<>'printavo_orders' then return new; end if;
  if tg_op='UPDATE' and old.status is not distinct from new.status then return new; end if;
  select count(*) filter(where action='printavo.order_imported'),count(*) filter(where action='printavo.order_updated') into imported,updated
    from public.audit_logs where event_version=1 and metadata->>'sync_run_id'=new.id::text and action in ('printavo.order_imported','printavo.order_updated');
  summary:=case new.metadata->>'trigger' when 'scheduled' then 'Scheduled' when 'order' then 'Single-order' when 'manual' then 'Manual' else 'Printavo' end||' fetch: '||new.records_seen||' checked · '||imported||' newly imported · '||updated||' updated · '||greatest(0,new.records_seen-new.records_upserted)||' unchanged.';
  if new.status='failed' then summary:=summary||' Fetch did not finish; saved orders were preserved.'; end if;
  if new.metadata#>>'{result,coverage_complete}'='false' then summary:=summary||' Scheduled coverage is incomplete; checkpoint preserved.'; end if;
  perform set_config('mythic.audit_group',new.id::text,true);
  insert into public.audit_logs(action,entity_type,entity_id,domain,event_version,metadata)
    values(case new.status when 'running' then 'printavo.fetch_started' when 'succeeded' then 'printavo.fetch_completed' else 'printavo.fetch_failed' end,
      'sync_runs',new.id::text,'orders',1,
      jsonb_strip_nulls(jsonb_build_object('label','Printavo fetch','reason',summary,'sync_run_id',new.id,
        'order_id',new.metadata#>>'{options,order_id}','checked',new.records_seen,'new_orders',imported,'updated_orders',updated,
        'unchanged',greatest(0,new.records_seen-new.records_upserted),'coverage_complete',new.metadata#>'{result,coverage_complete}')));
  return new;
end;
$$;
revoke all on function printavo_private.audit_fetch() from public,anon,authenticated;
create trigger printavo_fetch_audit after insert or update of status on public.sync_runs for each row execute function printavo_private.audit_fetch();
create index audit_logs_printavo_run_idx on public.audit_logs((metadata->>'sync_run_id')) where event_version=1 and action in ('printavo.order_imported','printavo.order_updated');

-- Commercial Printavo events remain limited to owner/admin; staff retain their
-- existing comment and delivery activity, with no payment-field leakage.
create or replace function order_private.read_activity(p_order_id bigint,p_page integer default 1,p_include_delivery boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; more boolean;
begin
  if not order_private.can_access_order(p_order_id) then raise exception 'Internal saved-order access required' using errcode='42501'; end if;
  if p_page is null or p_page not between 1 and 10000 or p_include_delivery is null then raise exception 'Invalid page' using errcode='22023'; end if;
  with matching as (
    select a.* from public.audit_logs a where a.event_version=1
      and (a.domain='orders' and (a.entity_type='order_comments' or a.action like 'printavo.%' and printavo_private.can_fetch()) or p_include_delivery and a.domain='delivery')
      and a.metadata->>'order_id'=p_order_id::text
    union
    select a.* from public.audit_logs a join public.delivery_stops s on s.printavo_order_id=p_order_id
      and (a.metadata->>'job_id'=s.id::text or a.metadata->'job_ids' @> jsonb_build_array(s.id))
      where p_include_delivery and a.event_version=1 and a.domain='delivery'
  ), chunk as materialized (
    select a.id,a.created_at,a.action,a.source_surface,a.actor_type,a.group_id,a.domain,a.related_domains,
      case when a.action like 'printavo.%' then 'printavo' when a.domain='orders' then 'comments' else 'delivery' end as category,
      jsonb_strip_nulls(jsonb_build_object('label',a.metadata->'label','job_id',a.metadata->'job_id','order_id',p_order_id::text,
        'comment_id',a.metadata->'comment_id','actor_name',a.metadata->'actor_name','actor_department',a.metadata->'actor_department',
        'initiator_name',a.metadata->'initiator_name','reason',a.metadata->'reason','visual_id',a.metadata->'visual_id',
        'previous_run_label',a.metadata->'previous_run_label','next_run_label',a.metadata->'next_run_label'))
        -- Preserve explicit null before/after values inside field changes.
        ||case when jsonb_typeof(a.metadata->'changes')='object' then jsonb_build_object('changes',a.metadata->'changes') else '{}'::jsonb end as metadata
    from matching a order by a.created_at desc,a.id desc limit 26 offset (p_page-1)*25
  ), page as (select * from chunk order by created_at desc,id desc limit 25)
  select coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from page),'[]'),(select count(*)>25 from chunk) into result,more;
  return jsonb_build_object('events',result,'hasMore',more,'page',p_page);
end;
$$;
revoke all on function order_private.read_activity(bigint,integer,boolean) from public,anon,authenticated;
grant execute on function order_private.read_activity(bigint,integer,boolean) to authenticated;

notify pgrst,'reload schema';

create or replace function public.printavo_fetch_report(
  p_scope text default 'latest', p_run_id uuid default null,
  p_page integer default 1, p_timezone text default 'America/Chicago'
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb; day_start timestamptz; day_end timestamptz;
begin
  if p_scope is null or p_scope not in ('latest','today') or p_page is null or p_page<1 or p_page>10000
    or p_timezone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=p_timezone) then
    raise exception 'Invalid fetch report filter' using errcode='22023';
  end if;
  day_start := date_trunc('day',now() at time zone p_timezone) at time zone p_timezone;
  day_end := (date_trunc('day',now() at time zone p_timezone)+interval '1 day') at time zone p_timezone;
  with recent as materialized (
    select r.id,r.started_at,r.finished_at,r.status,r.records_seen,r.records_upserted,
      case when r.error_message is not null then 'This fetch did not finish. Saved orders were preserved.' end as error_message,
      case when r.metadata->>'trigger' in ('manual','scheduled') then r.metadata->>'trigger' when r.metadata->>'trigger'='order' then 'single order' else 'earlier fetch' end as trigger,
      r.metadata#>'{result,coverage_limited}'='true'::jsonb as coverage_limited,
      r.metadata#>'{result,coverage_complete}'='true'::jsonb as coverage_complete
    from public.sync_runs r where r.source='printavo_orders'
    order by r.started_at desc,r.id desc limit 8
  ), latest as (select id from recent order by started_at desc,id desc limit 1), selected as (
    select r.id,r.started_at,r.finished_at,r.status,r.records_seen,r.records_upserted,
      case when r.error_message is not null then 'This fetch did not finish. Saved orders were preserved.' end as error_message,
      case when r.metadata->>'trigger' in ('manual','scheduled') then r.metadata->>'trigger' when r.metadata->>'trigger'='order' then 'single order' else 'earlier fetch' end as trigger,
      r.metadata#>'{result,coverage_limited}'='true'::jsonb as coverage_limited,
      r.metadata#>'{result,coverage_complete}'='true'::jsonb as coverage_complete
    from public.sync_runs r where r.source='printavo_orders' and r.id=coalesce(p_run_id,(select id from latest))
  ), scoped as materialized (
    select r.id,r.source_entity_id,r.fetched_at,r.sync_run_id,r.payload
    from public.api_raw_payloads r
    where r.source='printavo' and r.source_entity_type='order'
      and r.source_entity_id ~ '^[1-9][0-9]{0,14}$'
      and case when p_scope='latest' then r.sync_run_id=(select id from selected)
        else r.fetched_at>=day_start and r.fetched_at<day_end end
  ), identities as (
    select distinct on (source_entity_id) source_entity_id,id,fetched_at
    from scoped order by source_entity_id,fetched_at,id
  ), changes as materialized (
    select i.source_entity_id,
      case when previous.id is null then 'new'
        when exists(select 1 from scoped s where s.source_entity_id=i.source_entity_id and s.payload is distinct from previous.payload) then 'updated'
        else 'unchanged' end as change_kind
    from identities i left join lateral (
      select r.id,r.payload from public.api_raw_payloads r
      where r.source='printavo' and r.source_entity_type='order' and r.source_entity_id=i.source_entity_id
        and (r.fetched_at,r.id)<(i.fetched_at,i.id)
      order by r.fetched_at desc,r.id desc limit 1
    ) previous on true
  ), newest as (
    select distinct on (s.source_entity_id) s.* from scoped s order by s.source_entity_id,s.fetched_at desc,s.id desc
  ), page_rows as (
    select n.source_entity_id::bigint as order_id,
      coalesce(nullif(n.payload->>'visual_id',''),n.source_entity_id) as order_number,
      coalesce(nullif(n.payload->>'order_nickname',''),'Printavo order #'||n.source_entity_id) as name,
      coalesce(nullif(n.payload#>>'{customer,company}',''),nullif(n.payload#>>'{customer,full_name}',''),nullif(n.payload#>>'{customer,name}','')) as customer,
      n.fetched_at,n.sync_run_id,c.change_kind,n.sync_run_id=(select id from latest) as latest_fetch
    from newest n join changes c using(source_entity_id)
    order by n.fetched_at desc,n.id desc limit 25 offset (p_page-1)*25
  ) select jsonb_build_object(
    'scope',p_scope,'day',to_char(day_start at time zone p_timezone,'YYYY-MM-DD'),
    'latest_run_id',(select id from latest),'selected_run',(select to_jsonb(s) from selected s),
    'runs',coalesce((select jsonb_agg(to_jsonb(r) order by started_at desc,id desc) from recent r),'[]'::jsonb),
    'stats',jsonb_build_object(
      'checks',case when p_scope='latest' then coalesce((select records_seen from selected),0)
        else (select coalesce(sum(records_seen),0) from public.sync_runs where source='printavo_orders' and started_at>=day_start and started_at<day_end) end,
      'new_orders',(select count(*) from changes where change_kind='new'),
      'updated_orders',(select count(*) from changes where change_kind='updated'),
      'unchanged_orders',(select count(*) from changes where change_kind='unchanged'),
      'unchanged_checks',case when p_scope='latest' then coalesce((select greatest(0,records_seen-records_upserted) from selected),0)
        else (select coalesce(sum(greatest(0,records_seen-records_upserted)),0) from public.sync_runs where source='printavo_orders' and started_at>=day_start and started_at<day_end) end,
      'saved_snapshots',(select count(*) from scoped)),
    'orders',coalesce((select jsonb_agg(to_jsonb(p)) from page_rows p),'[]'::jsonb),
    'total_orders',(select count(*) from changes),'page',p_page,'page_size',25
  ) into result;
  return result;
end;
$$;
revoke all on function public.printavo_fetch_report(text,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.printavo_fetch_report(text,uuid,integer,text) to authenticated;
comment on function public.printavo_fetch_report(text,uuid,integer,text) is 'Paged fetch results and bounded history under source RLS; compares saved JSON to distinguish new, changed, and legacy identical snapshots.';
notify pgrst,'reload schema';
