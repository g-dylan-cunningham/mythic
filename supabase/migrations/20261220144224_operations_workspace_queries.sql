-- Small authenticated workspace queries. Source snapshots, vendor cadence and
-- write permissions are unchanged. Classification mirrors operations-orders.ts.
create function printavo_private.workspace_number(value text) returns numeric
language sql immutable set search_path='' as $$
  select case when btrim(value) ~ '^-?[0-9]+([.][0-9]+)?$' then btrim(value)::numeric end;
$$;
create function printavo_private.workspace_day(value text) returns date
language plpgsql immutable set search_path='' as $$
begin
  if value is null or value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}($|T)' then return null; end if;
  return substring(value,1,10)::date;
exception when datetime_field_overflow or invalid_datetime_format then return null;
end;
$$;
create function printavo_private.workspace_stage(p_id numeric)
returns table(stage_label text,stage_group text,stage_rank integer)
language sql immutable set search_path='' as $$
  select coalesce(v.label,'Stage needs review'),coalesce(v.grp,'review'),coalesce(v.rank,6)
  from (select 1) base left join (values
    (37017,'Quote','quotes',8),
    (475424,'Quote received','quotes',8),
    (338710,'Quote sent','quotes',8),
    (475399,'Quote follow-up','quotes',8),
    (475400,'Quote follow-up','quotes',8),
    (475401,'Quote follow-up','quotes',8),
    (475398,'Archived quote','history',9),
    (51702,'Lost quote','history',9),
    (49377,'Quote on hold','quotes',8),
    (340042,'Credit','internal',9),
    (353542,'Template','internal',9),
    (56087,'Payment requested','preproduction',0),
    (475421,'Payment follow-up','preproduction',0),
    (475422,'Payment follow-up','preproduction',0),
    (475423,'Payment follow-up','preproduction',0),
    (475420,'Mockups needed','preproduction',1),
    (54331,'Awaiting details','preproduction',1),
    (340040,'Design in progress','preproduction',1),
    (347279,'Art approval pending','preproduction',1),
    (475403,'Art approval follow-up','preproduction',1),
    (475404,'Art approval follow-up','preproduction',1),
    (475405,'Art approval follow-up','preproduction',1),
    (51465,'Presale','review',6),
    (353341,'Event','review',6),
    (120802,'Apparel & scheduling','apparel',2),
    (37024,'Ready for production','production',3),
    (492558,'In production','production',3),
    (533873,'Fulfillment ready','fulfillment',4),
    (49527,'Awaiting pickup','fulfillment',4),
    (557892,'Local delivery','fulfillment',4),
    (557893,'Delivery issue','fulfillment',4),
    (340408,'Closeout · payment terms','closeout',5),
    (346056,'Closeout · payment needed','closeout',5),
    (343971,'Picked up · payment due','closeout',5),
    (343972,'Payment overdue','closeout',5),
    (49208,'Complete','history',9),
    (492697,'Accounting review','closeout',5)
  ) v(id,label,grp,rank) on v.id=p_id;
$$;
revoke all on function printavo_private.workspace_number(text),printavo_private.workspace_day(text),printavo_private.workspace_stage(numeric) from public,anon,authenticated;

-- Scalars only: counts/filtering do not expand apparel JSON or return snapshots.
create view printavo_private.workspace_facts with (security_invoker=true) as
with base as (
  select r.printavo_order_id as order_id,r.fetched_at,
    left(coalesce(nullif(r.payload->>'visual_id',''),r.printavo_order_id::text),100) as order_number,
    left(coalesce(nullif(r.payload->>'order_nickname',''),'Printavo order #'||r.printavo_order_id),500) as order_name,
    left(coalesce(nullif(r.payload#>>'{customer,company}',''),nullif(r.payload#>>'{customer,full_name}',''),nullif(r.payload#>>'{customer,name}',''),'Printavo customer'),500) as company,
    left(coalesce(nullif(r.payload#>>'{customer,full_name}',''),nullif(r.payload#>>'{customer,name}','')),500) as contact_name,
    left(nullif(r.payload#>>'{customer,email}',''),320) as contact_email,
    left(coalesce(nullif(r.payload#>>'{customer,phone}',''),nullif(r.payload#>>'{customer,phone_number}','')),100) as contact_phone,
    left(nullif(r.payload#>>'{user,name}',''),150) as owner_name,
    lower(btrim(r.payload#>>'{user,email}')) as owner_email,
    case when coalesce(r.payload->>'user_id','') ~ '^[1-9][0-9]{0,14}$' then r.payload->>'user_id'
      when nullif(btrim(r.payload#>>'{user,email}'),'') is not null then 'email:'||lower(btrim(r.payload#>>'{user,email}'))
      when nullif(btrim(r.payload#>>'{user,name}'),'') is not null then 'name:'||lower(btrim(r.payload#>>'{user,name}')) end as owner_key,
    printavo_private.workspace_number(coalesce(r.payload#>>'{orderstatus,id}',r.payload->>'orderstatus_id')) as status_id,
    left(r.payload#>>'{orderstatus,name}',150) as status_name,
    printavo_private.workspace_day(r.payload->>'due_date') as due_day,
    printavo_private.workspace_number(r.payload->>'amount_paid') as amount_paid,
    printavo_private.workspace_number(r.payload->>'amount_outstanding') as balance,
    coalesce(r.payload#>'{stats,paid}'='true'::jsonb,false) as paid_flag,
    c.last_checked_at,s.id as job_id,s.route_id,rt.delivery_date,rt.run_name,
    case when pf.id is not null then 'completed' when s.archived_at is not null then 'archived'
      when s.loaded then 'loaded' when s.route_id is not null then 'scheduled' when s.id is not null then 'unscheduled' else 'none' end as delivery_state,
    coalesce(pr.selection='pickup' or pr.status='pending',false) as preference_blocked,
    case when pr.selection='pickup' then 'pickup' when pr.status='pending' then 'pending' else pr.selection end as preference
  from public.latest_printavo_order_payloads r
  left join printavo_private.order_checks c on c.order_id=r.printavo_order_id
  left join public.delivery_stops s on s.printavo_order_id=r.printavo_order_id
  left join public.delivery_routes rt on rt.id=s.route_id
  left join public.delivery_proofs pf on pf.stop_id=s.id
  left join public.delivery_requests pr on pr.order_id=r.printavo_order_id
), classified as (
  select b.*,st.*,
    coalesce(st.stage_group='quotes' or b.status_id in (475398,51702),false) as quote_record,
    st.stage_group='internal' as internal_record
  from base b cross join lateral printavo_private.workspace_stage(b.status_id) st
), payment as (
  select c.*,coalesce(balance>0 and not quote_record and not internal_record,false) as open_balance,
    not quote_record and not internal_record and not coalesce(balance>0,false) and
      (paid_flag or coalesce(amount_paid>0 and balance<=0,false)) as is_paid
  from classified c
)
select p.*,
  stage_group not in ('quotes','history','internal') or status_id=49208 and open_balance as active,
  lower(concat_ws(' ',order_number,order_name,company,contact_name,owner_name,status_name,stage_label)) as search_text
from payment p;
revoke all on printavo_private.workspace_facts from public,anon,authenticated,service_role;

create function printavo_private.workspace_run(r public.sync_runs) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('started_at',r.started_at,'finished_at',r.finished_at,'status',r.status,'records_seen',r.records_seen,
    'origin',case when r.metadata->>'trigger' in ('manual','scheduled','order') then r.metadata->>'trigger' else 'earlier' end,
    'coverage_limited',r.metadata#>'{result,coverage_limited}','coverage_complete',r.metadata#>'{result,coverage_complete}');
$$;
revoke all on function printavo_private.workspace_run(public.sync_runs) from public,anon,authenticated;

-- Personal filter association, never an order assignment or authorization grant.
create table printavo_private.employee_order_owners (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  owner_key text not null check(length(owner_key) between 1 and 350)
);
alter table printavo_private.employee_order_owners enable row level security;
revoke all on printavo_private.employee_order_owners from public,anon,authenticated,service_role;
create function printavo_private.set_my_owner(p_owner_key text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not printavo_private.can_read_orders() then raise exception 'Employee order access required' using errcode='42501'; end if;
  if p_owner_key is null then delete from printavo_private.employee_order_owners where profile_id=auth.uid(); return true; end if;
  if length(p_owner_key)>350 or not exists(select 1 from printavo_private.workspace_facts where owner_key=p_owner_key) then raise exception 'Choose a saved Printavo salesperson' using errcode='22023'; end if;
  insert into printavo_private.employee_order_owners(profile_id,owner_key) values(auth.uid(),p_owner_key)
    on conflict(profile_id) do update set owner_key=excluded.owner_key;
  return true;
end;
$$;
revoke all on function printavo_private.set_my_owner(text) from public,anon,authenticated;
grant execute on function printavo_private.set_my_owner(text) to authenticated;
create function public.operations_set_my_owner(p_owner_key text) returns boolean
language sql security invoker set search_path='' as $$ select printavo_private.set_my_owner(p_owner_key); $$;
revoke all on function public.operations_set_my_owner(text) from public,anon,authenticated;
grant execute on function public.operations_set_my_owner(text) to authenticated;

create function printavo_private.workspace_page(
  p_filter text default 'active',p_query text default '',p_page integer default 1,
  p_owner text default 'all',p_due text default 'all',p_delivery text default 'all',p_payment text default 'all'
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; needle text; today date:=(now() at time zone 'America/Chicago')::date;
  my_owner text; matches integer; viewer_email text; viewer_name text;
begin
  if not printavo_private.can_read_orders() then raise exception 'Employee order access required' using errcode='42501'; end if;
  if p_filter is null or p_filter not in ('active','balance','preproduction','apparel','production','fulfillment','quotes','history','candidates')
    or p_query is null or length(p_query)>150 or p_page is null or p_page not between 1 and 10000
    or p_owner is null or length(p_owner)>350 or p_due is null or p_due not in ('all','today','week','overdue','older','none')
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
        when 'overdue' then due_day<today when 'older' then due_day<today-30 and active when 'none' then due_day is null else true end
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
revoke all on function printavo_private.workspace_page(text,text,integer,text,text,text,text) from public,anon,authenticated;
grant execute on function printavo_private.workspace_page(text,text,integer,text,text,text,text) to authenticated;
create function public.operations_workspace_page(p_filter text default 'active',p_query text default '',p_page integer default 1,p_owner text default 'all',p_due text default 'all',p_delivery text default 'all',p_payment text default 'all')
returns jsonb language sql stable security invoker set search_path='' as $$ select printavo_private.workspace_page(p_filter,p_query,p_page,p_owner,p_due,p_delivery,p_payment); $$;
revoke all on function public.operations_workspace_page(text,text,integer,text,text,text,text) from public,anon,authenticated;
grant execute on function public.operations_workspace_page(text,text,integer,text,text,text,text) to authenticated;

-- Enrich the existing exact-order projection without loading apparel on entry.
create or replace function printavo_private.order_details(p_order_id bigint,p_lines boolean default false) returns jsonb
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
    select jsonb_build_object('printavo_order_id',r.printavo_order_id,'fetched_at',r.fetched_at,
      'last_checked_at',(select c.last_checked_at from printavo_private.order_checks c where c.order_id=p_order_id)) || jsonb_strip_nulls(jsonb_build_object(
      'id',r.payload->'id','visual_id',r.payload->'visual_id','order_nickname',r.payload->'order_nickname','due_date',r.payload->'due_date',
      'orderstatus_id',r.payload->'orderstatus_id','amount_paid',r.payload->'amount_paid','amount_outstanding',r.payload->'amount_outstanding',
      'updated_at',r.payload->'updated_at','customer',jsonb_build_object('name',r.payload#>'{customer,name}','full_name',r.payload#>'{customer,full_name}','company',r.payload#>'{customer,company}','email',r.payload#>'{customer,email}',
        'phone',coalesce(r.payload#>'{customer,phone}',r.payload#>'{customer,phone_number}')),
      'user',jsonb_build_object('name',r.payload#>'{user,name}'),'orderstatus',jsonb_build_object('id',r.payload#>'{orderstatus,id}','name',r.payload#>'{orderstatus,name}'),
      'stats',jsonb_build_object('paid',r.payload#>'{stats,paid}'))) into result
    from public.latest_printavo_order_payloads r where r.printavo_order_id=p_order_id;
  end if;
  return result;
end;
$$;

notify pgrst,'reload schema';
