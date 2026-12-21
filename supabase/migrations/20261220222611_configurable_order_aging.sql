-- Threshold values live in apps/web/config/order-desk.ts. The application sends
-- the selected minimum with its existing paginated read; SQL has no tier defaults.
-- Replace the old signatures so PostgREST sees one unambiguous function.
drop function public.operations_workspace_page(text,text,integer,text,text,text,text);
drop function printavo_private.workspace_page(text,text,integer,text,text,text,text);

create function printavo_private.workspace_page(
  p_filter text default 'active',p_query text default '',p_page integer default 1,
  p_owner text default 'all',p_due text default 'all',p_delivery text default 'all',p_payment text default 'all',p_min_overdue_days integer default null
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; needle text; today date:=(now() at time zone 'America/Chicago')::date;
  my_owner text; matches integer; viewer_email text; viewer_name text;
begin
  if not printavo_private.can_read_orders() then raise exception 'Employee order access required' using errcode='42501'; end if;
  if p_filter is null or p_filter not in ('active','balance','preproduction','apparel','production','fulfillment','quotes','history','candidates')
    or p_query is null or length(p_query)>150 or p_page is null or p_page not between 1 and 10000
    or p_owner is null or length(p_owner)>350 or p_due is null or p_due not in ('all','today','week','overdue','aging','older','none')
    or (p_min_overdue_days is not null and p_min_overdue_days not between 1 and 36500)
    or (p_due in ('aging','older') and p_min_overdue_days is null)
    or p_delivery is null or p_delivery not in ('all','unscheduled','scheduled','completed')
    or p_payment is null or p_payment not in ('all','paid','unpaid') then raise exception 'Invalid order filters' using errcode='22023'; end if;
  select lower(btrim(email)),lower(btrim(full_name)) into viewer_email,viewer_name from public.profiles where id=auth.uid();
  -- An explicit personal filter association wins; it does not assign orders.
  select e.owner_key into my_owner from printavo_private.employee_order_owners e
    where e.profile_id=auth.uid() and exists(select 1 from printavo_private.workspace_facts f where f.owner_key=e.owner_key);
  if my_owner is null then
    -- Prefer an exact email match. Name fallback must identify one distinct owner.
    select min(owner_key),count(distinct owner_key) into my_owner,matches from printavo_private.workspace_facts
      where nullif(owner_email,'')=nullif(viewer_email,'');
    if matches<>1 then
      select min(owner_key),count(distinct owner_key) into my_owner,matches from printavo_private.workspace_facts
        where nullif(lower(btrim(owner_name)),'')=nullif(viewer_name,'');
      if matches<>1 then my_owner:=null; end if;
    end if;
  end if;
  needle:='%'||replace(replace(replace(lower(btrim(p_query)),'\','\\'),'%','\%'),'_','\_')||'%';
  with facts as materialized (select * from printavo_private.workspace_facts),
  scoped as materialized (
    select f.* from facts f
    where f.search_text like needle
      and (p_owner='all' or p_owner='mine' and f.owner_key=my_owner or p_owner='unassigned' and f.owner_key is null or p_owner not in ('all','mine','unassigned') and f.owner_key=p_owner)
      and case p_due when 'today' then due_day=today when 'week' then due_day between today and today+6
        when 'overdue' then due_day<today
        when 'aging' then active and due_day<=today-p_min_overdue_days
        when 'older' then active and due_day<=today-p_min_overdue_days when 'none' then due_day is null else true end
      and case p_delivery when 'unscheduled' then delivery_state in ('none','unscheduled') when 'scheduled' then delivery_state in ('scheduled','loaded') when 'completed' then delivery_state='completed' else true end
      and case p_payment when 'paid' then is_paid when 'unpaid' then not is_paid else true end
      and (p_filter<>'candidates' or (active and delivery_state in ('none','unscheduled') and not preference_blocked
        and coalesce(status_id not in (49527,343971),true) and coalesce(status_name !~* '(shipping|shipped|ready to ship|courier)',true)))
  ), matching as materialized (
    select * from scoped where case p_filter when 'active' then active when 'balance' then open_balance
      when 'history' then not active and stage_group<>'quotes' when 'candidates' then true else stage_group=p_filter end
  ), page_rows as (
    select * from matching order by stage_rank,due_day nulls last,order_id limit 25
      offset (least(p_page,greatest(1,ceil((select count(*) from matching)/25.0)::integer))-1)*25
  ), projected as (
    select f.order_id as printavo_order_id,f.fetched_at,f.last_checked_at,
      s.summary||jsonb_build_object('customer',jsonb_build_object('company',f.company,'full_name',f.contact_name,'email',f.contact_email,'phone',f.contact_phone),
        'user',jsonb_build_object('name',f.owner_name)) as payload,
      jsonb_build_object('state',f.delivery_state,'job_id',f.job_id,'run_id',f.route_id,'date',f.delivery_date,'run_name',f.run_name,'preference',f.preference) as delivery,
      f.owner_key,f.stage_rank,f.due_day
    from page_rows f join public.latest_printavo_operation_summaries s on s.printavo_order_id=f.order_id
  ) select jsonb_build_object(
    'rows',coalesce((select jsonb_agg(to_jsonb(p)-'stage_rank'-'due_day' order by stage_rank,due_day nulls last,printavo_order_id) from projected p),'[]'::jsonb),
    'total_saved',(select count(*) from facts),'total_matching',(select count(*) from matching),
    'page',least(p_page,greatest(1,ceil((select count(*) from matching)/25.0)::integer)),'page_size',25,
    'counts',jsonb_build_object('active',(select count(*) from scoped where active),'balance',(select count(*) from scoped where open_balance),
      'preproduction',(select count(*) from scoped where stage_group='preproduction'),'apparel',(select count(*) from scoped where stage_group='apparel'),
      'production',(select count(*) from scoped where stage_group='production'),'fulfillment',(select count(*) from scoped where stage_group='fulfillment'),
      'quotes',(select count(*) from scoped where stage_group='quotes'),'history',(select count(*) from scoped where not active and stage_group<>'quotes')),
    'owners',coalesce((select jsonb_agg(jsonb_build_object('key',owner_key,'name',owner_name) order by owner_name,owner_key)
      from (select owner_key,min(owner_name) as owner_name from facts where owner_key is not null group by owner_key order by min(owner_name),owner_key limit 250) owners),'[]'::jsonb),
    'my_owner',my_owner,
    'sync',jsonb_build_object(
      'latest_collection',(select printavo_private.workspace_run(r) from public.sync_runs r where source='printavo_orders' and r.metadata->>'trigger' is distinct from 'order' order by started_at desc,id desc limit 1),
      'last_collection_success',(select printavo_private.workspace_run(r) from public.sync_runs r where source='printavo_orders' and status='succeeded' and r.metadata->>'trigger' is distinct from 'order' order by started_at desc,id desc limit 1),
      'latest_scheduled',(select printavo_private.workspace_run(r) from public.sync_runs r where source='printavo_orders' and r.metadata->>'trigger'='scheduled' order by started_at desc,id desc limit 1),
      'covered_through',(select covered_through from printavo_private.fetch_state where singleton),
      'older_checks',(select count(*) from facts where coalesce(last_checked_at,fetched_at)<now()-interval '7 days'))
  ) into result;
  return result;
end;
$$;
revoke all on function printavo_private.workspace_page(text,text,integer,text,text,text,text,integer) from public,anon,authenticated;
grant execute on function printavo_private.workspace_page(text,text,integer,text,text,text,text,integer) to authenticated;
create function public.operations_workspace_page(p_filter text default 'active',p_query text default '',p_page integer default 1,p_owner text default 'all',p_due text default 'all',p_delivery text default 'all',p_payment text default 'all',p_min_overdue_days integer default null)
returns jsonb language sql stable security invoker set search_path='' as $$ select printavo_private.workspace_page(p_filter,p_query,p_page,p_owner,p_due,p_delivery,p_payment,p_min_overdue_days); $$;
revoke all on function public.operations_workspace_page(text,text,integer,text,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.operations_workspace_page(text,text,integer,text,text,text,text,integer) to authenticated;

notify pgrst, 'reload schema';
