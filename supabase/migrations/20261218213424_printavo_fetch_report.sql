-- Compact, read-only fetch results. No source payloads leave this RPC and all
-- reads retain the caller's commercial-data RLS.
create index api_raw_payloads_printavo_fetch_idx
  on public.api_raw_payloads(sync_run_id,fetched_at desc,id desc)
  where source='printavo' and source_entity_type='order';
create index api_raw_payloads_printavo_day_idx
  on public.api_raw_payloads(fetched_at desc,id desc)
  where source='printavo' and source_entity_type='order';

create function public.printavo_fetch_report(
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
      case when r.metadata->>'trigger' in ('manual','scheduled') then r.metadata->>'trigger' else 'earlier fetch' end as trigger,
      r.metadata#>'{result,coverage_limited}'='true'::jsonb as coverage_limited
    from public.sync_runs r where r.source='printavo_orders'
    order by r.started_at desc,r.id desc limit 8
  ), latest as (select id from recent order by started_at desc,id desc limit 1), selected as (
    select r.id,r.started_at,r.finished_at,r.status,r.records_seen,r.records_upserted,
      case when r.error_message is not null then 'This fetch did not finish. Saved orders were preserved.' end as error_message,
      case when r.metadata->>'trigger' in ('manual','scheduled') then r.metadata->>'trigger' else 'earlier fetch' end as trigger,
      r.metadata#>'{result,coverage_limited}'='true'::jsonb as coverage_limited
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
