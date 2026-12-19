-- Small homepage projection; source snapshots and their RLS remain unchanged.
-- Keep the same TypeScript apparel classification: only its input facts cross
-- the DB boundary, including nonzero size quantities used as a total fallback.
create view public.latest_printavo_operation_summaries
with (security_invoker=true) as
select p.printavo_order_id,p.fetched_at,p.sort_at,
  jsonb_strip_nulls(jsonb_build_object(
    'id',p.payload->'id',
    'visual_id',p.payload->'visual_id',
    'order_nickname',p.payload->'order_nickname',
    'due_date',p.payload->'due_date',
    'orderstatus_id',p.payload->'orderstatus_id',
    'amount_paid',p.payload->'amount_paid',
    'amount_outstanding',p.payload->'amount_outstanding',
    'updated_at',p.payload->'updated_at',
    'customer',jsonb_build_object('name',p.payload#>'{customer,name}','full_name',p.payload#>'{customer,full_name}','company',p.payload#>'{customer,company}'),
    'user',jsonb_build_object('name',p.payload#>'{user,name}'),
    'orderstatus',jsonb_build_object('id',p.payload#>'{orderstatus,id}','name',p.payload#>'{orderstatus,name}'),
    'stats',jsonb_build_object('paid',p.payload#>'{stats,paid}'),
    'lineitems_attributes',coalesce((
      select jsonb_agg(coalesce((
        select jsonb_object_agg(k,v) from jsonb_each(item) as facts(k,v)
        where k in ('category', 'color', 'goods_status', 'style_description', 'style_number', 'total_quantities', 'size')
          or (k in ('size_6m', 'size_12m', 'size_18m', 'size_24m', 'size_2t', 'size_3t', 'size_4t', 'size_5t', 'size_yxs', 'size_ys', 'size_ym', 'size_yl', 'size_yxl', 'size_xs', 'size_s', 'size_m', 'size_l', 'size_xl', 'size_2xl', 'size_3xl', 'size_4xl', 'size_5xl', 'size_6xl', 'size_other') and v not in ('null'::jsonb,'0'::jsonb,'"0"'::jsonb,'""'::jsonb))
      ),'{}'::jsonb) order by position)
      from jsonb_array_elements(case when jsonb_typeof(p.payload->'lineitems_attributes')='array'
        then p.payload->'lineitems_attributes' else '[]'::jsonb end) with ordinality as items(item,position)
    ),'[]'::jsonb)
  )) as summary
from public.latest_printavo_order_payloads p;
revoke all on public.latest_printavo_operation_summaries from public,anon;
grant select on public.latest_printavo_operation_summaries to authenticated;
comment on view public.latest_printavo_operation_summaries is 'Compact homepage facts with original snapshot RLS; no full line items, addresses, or vendor URLs.';

-- List, count, and sync indicators share a single authenticated request.
create function public.operations_order_overview() returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'rows',coalesce((select jsonb_agg(to_jsonb(orders)) from (
      select printavo_order_id,summary as payload,fetched_at
      from public.latest_printavo_operation_summaries order by sort_at desc,printavo_order_id desc limit 501
    ) orders),'[]'::jsonb),
    'total_saved',(select count(*) from public.latest_printavo_order_payloads),
    'latest_run',(select jsonb_build_object('started_at',r.started_at,'finished_at',r.finished_at,'status',r.status,'records_seen',r.records_seen,
      'coverage_limited',r.metadata#>'{result,coverage_limited}') from public.sync_runs r where source='printavo_orders' order by started_at desc,id desc limit 1),
    'last_success',(select jsonb_build_object('started_at',r.started_at,'finished_at',r.finished_at,'status',r.status,'records_seen',r.records_seen,
      'coverage_limited',r.metadata#>'{result,coverage_limited}') from public.sync_runs r where source='printavo_orders' and status='succeeded' order by started_at desc,id desc limit 1)
  );
$$;
revoke all on function public.operations_order_overview() from public,anon,authenticated;
grant execute on function public.operations_order_overview() to authenticated;
notify pgrst,'reload schema';
