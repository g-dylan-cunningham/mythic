-- Employee order reads are separate from vendor fetching. Raw snapshots keep
-- their existing RLS; only explicit display fields cross these private adapters.
create or replace function printavo_private.can_read_orders() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and is_active and role in ('owner','admin','staff'));
$$;
revoke all on function printavo_private.can_read_orders() from public,anon,authenticated;

create or replace function printavo_private.can_fetch() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(auth.jwt()->>'role'='service_role',false)
    or exists(select 1 from public.profiles where id=auth.uid() and is_active and
      (role in ('owner','admin') or role='staff' and authority_level in ('senior_employee','junior_manager','senior_manager','director')));
$$;
revoke all on function printavo_private.can_fetch() from public,anon,authenticated;

create function printavo_private.order_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not printavo_private.can_read_orders() then raise exception 'Employee order access required' using errcode='42501'; end if;
  return (select jsonb_build_object(
    'rows',coalesce((select jsonb_agg(to_jsonb(orders)) from (
      select printavo_order_id,summary as payload,fetched_at
      from public.latest_printavo_operation_summaries order by sort_at desc,printavo_order_id desc limit 501
    ) orders),'[]'::jsonb),
    'total_saved',(select count(*) from public.latest_printavo_order_payloads),
    'latest_run',(select jsonb_build_object('started_at',r.started_at,'finished_at',r.finished_at,'status',r.status,'records_seen',r.records_seen,
      'coverage_limited',r.metadata#>'{result,coverage_limited}') from public.sync_runs r where source='printavo_orders' order by started_at desc,id desc limit 1),
    'last_success',(select jsonb_build_object('started_at',r.started_at,'finished_at',r.finished_at,'status',r.status,'records_seen',r.records_seen,
      'coverage_limited',r.metadata#>'{result,coverage_limited}') from public.sync_runs r where source='printavo_orders' and status='succeeded' order by started_at desc,id desc limit 1)
  ));
end;
$$;
revoke all on function printavo_private.order_overview() from public,anon,authenticated;
grant execute on function printavo_private.order_overview() to authenticated;
create or replace function public.operations_order_overview() returns jsonb
language sql stable security invoker set search_path='' as $$ select printavo_private.order_overview(); $$;

create function printavo_private.order_details(p_order_id bigint,p_lines boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not printavo_private.can_read_orders() then raise exception 'Employee order access required' using errcode='42501'; end if;
  if p_order_id is null or p_order_id not between 1 and 9007199254740991 or p_lines is null then raise exception 'Invalid order' using errcode='22023'; end if;
  if p_lines then
    select jsonb_build_object('printavo_order_id',r.printavo_order_id,'fetched_at',r.fetched_at,
      'lineitems_attributes',coalesce((select jsonb_agg(coalesce((select jsonb_object_agg(k,v) from jsonb_each(item) as fields(k,v)
        where k in ('id','category','color','goods_status','style_description','style_number','total_quantities','size',
          'size_6m','size_12m','size_18m','size_24m','size_2t','size_3t','size_4t','size_5t','size_yxs','size_ys','size_ym','size_yl','size_yxl',
          'size_xs','size_s','size_m','size_l','size_xl','size_2xl','size_3xl','size_4xl','size_5xl','size_6xl','size_other')),'{}'::jsonb) order by position)
        from jsonb_array_elements(case when jsonb_typeof(r.payload->'lineitems_attributes')='array' then r.payload->'lineitems_attributes' else '[]'::jsonb end)
          with ordinality as items(item,position)),'[]'::jsonb)) into result
    from public.latest_printavo_order_payloads r where r.printavo_order_id=p_order_id;
  else
    select jsonb_build_object('printavo_order_id',r.printavo_order_id,'fetched_at',r.fetched_at) || jsonb_strip_nulls(jsonb_build_object(
      'id',r.payload->'id','visual_id',r.payload->'visual_id','order_nickname',r.payload->'order_nickname','due_date',r.payload->'due_date',
      'orderstatus_id',r.payload->'orderstatus_id','amount_paid',r.payload->'amount_paid','amount_outstanding',r.payload->'amount_outstanding',
      'updated_at',r.payload->'updated_at','customer',jsonb_build_object('name',r.payload#>'{customer,name}','full_name',r.payload#>'{customer,full_name}','company',r.payload#>'{customer,company}'),
      'user',jsonb_build_object('name',r.payload#>'{user,name}'),'orderstatus',jsonb_build_object('id',r.payload#>'{orderstatus,id}','name',r.payload#>'{orderstatus,name}'),
      'stats',jsonb_build_object('paid',r.payload#>'{stats,paid}'))) into result
    from public.latest_printavo_order_payloads r where r.printavo_order_id=p_order_id;
  end if;
  return result;
end;
$$;
revoke all on function printavo_private.order_details(bigint,boolean) from public,anon,authenticated;
grant execute on function printavo_private.order_details(bigint,boolean) to authenticated;
create function public.operations_order_details(p_order_id bigint,p_lines boolean default false) returns jsonb
language sql stable security invoker set search_path='' as $$ select printavo_private.order_details(p_order_id,p_lines); $$;
revoke all on function public.operations_order_details(bigint,boolean) from public,anon,authenticated;
grant execute on function public.operations_order_details(bigint,boolean) to authenticated;

-- Fetch reporting is available to the same senior employees who can fetch.
create or replace function printavo_private.fetch_report(
  p_scope text default 'latest', p_run_id uuid default null,
  p_page integer default 1, p_timezone text default 'America/Chicago'
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; day_start timestamptz; day_end timestamptz;
begin
  if not printavo_private.can_fetch() then raise exception 'Printavo sync access required' using errcode='42501'; end if;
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

revoke all on function printavo_private.fetch_report(text,uuid,integer,text) from public,anon,authenticated;
grant execute on function printavo_private.fetch_report(text,uuid,integer,text) to authenticated;
create or replace function public.printavo_fetch_report(p_scope text default 'latest',p_run_id uuid default null,p_page integer default 1,p_timezone text default 'America/Chicago')
returns jsonb language sql stable security invoker set search_path='' as $$ select printavo_private.fetch_report(p_scope,p_run_id,p_page,p_timezone); $$;

-- Fetch summary events have no field diff. Keep genuine null before/after values.
create or replace function public.review_audit_activity(p_query text default '',p_actor uuid default null,p_domain text default '',p_source text default '',p_from timestamptz default null,p_to timestamptz default null,p_page integer default 1)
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
        ||case when a.event_version=1 and jsonb_typeof(a.metadata->'changes')='object' then jsonb_build_object('changes',a.metadata->'changes') else '{}'::jsonb end as metadata
    from public.audit_logs a left join public.profiles p on p.id=a.actor_user_id
    where (p_actor is null or a.actor_user_id=p_actor) and (p_domain='' or a.domain=p_domain or p_domain=any(a.related_domains))
      and (p_source='' or a.source_surface=p_source) and (p_from is null or a.created_at>=p_from) and (p_to is null or a.created_at<p_to)
      and concat_ws(' ',a.action,a.entity_id,a.metadata->>'label',p.full_name) ilike needle
  ), page as (select * from matching order by created_at desc,id desc limit 25 offset (p_page-1)*25)
  select jsonb_build_object('events',coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from page),'[]'),'count',(select count(*) from matching)) into result;
  return result;
end;
$$;
create or replace function order_private.read_activity(p_order_id bigint,p_page integer default 1,p_include_delivery boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; more boolean;
begin
  if not order_private.can_access_order(p_order_id) then raise exception 'Internal saved-order access required' using errcode='42501'; end if;
  if p_page is null or p_page not between 1 and 10000 or p_include_delivery is null then raise exception 'Invalid page' using errcode='22023'; end if;
  with matching as (
    select a.* from public.audit_logs a where a.event_version=1
      and (a.domain='orders' and (a.entity_type='order_comments' or a.action like 'printavo.%' and printavo_private.can_read_orders()) or p_include_delivery and a.domain='delivery')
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


-- A run has a schedule-derived name and an optional qualifier. Preserve legacy
-- custom names as qualifiers, dropping the obsolete generated date-only name.
alter table public.delivery_routes add column run_qualifier text not null default '';
create function delivery_private.run_qualifier(p_name text) returns text
language sql immutable set search_path='' as $$
  select btrim(regexp_replace(regexp_replace(coalesce(p_name,''),
    '^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), [A-Za-z]{3} [0-9]{1,2}, [0-9]{4}( · )?', '', 'i'),
    '^(Daily Run [0-9]{1,2}/[0-9]{1,2}/[0-9]{2,4}|Delivery run)$','','i'));
$$;
revoke all on function delivery_private.run_qualifier(text) from public,anon,authenticated;
create function delivery_private.name_run() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op='INSERT' then
    if new.run_qualifier='' then new.run_qualifier:=delivery_private.run_qualifier(new.run_name); end if;
  elsif new.run_qualifier is not distinct from old.run_qualifier and new.run_name is distinct from old.run_name then
    new.run_qualifier:=delivery_private.run_qualifier(new.run_name);
  end if;
  new.run_qualifier:=btrim(new.run_qualifier);
  new.run_name:=to_char(new.delivery_date,'FMDay, Mon FMDD, YYYY')||case when new.run_qualifier<>'' then ' · '||new.run_qualifier else '' end;
  return new;
end;
$$;
revoke all on function delivery_private.name_run() from public,anon,authenticated;
-- The invoker trigger only changes NEW; its pure helper needs caller execution.
grant execute on function delivery_private.run_qualifier(text) to authenticated,service_role;
create trigger delivery_run_name before insert or update of delivery_date,run_name,run_qualifier on public.delivery_routes
for each row execute function delivery_private.name_run();
update public.delivery_routes set run_qualifier=delivery_private.run_qualifier(run_name);
alter table public.delivery_routes add constraint delivery_run_qualifier_length check(length(run_qualifier)<=60);
notify pgrst,'reload schema';
