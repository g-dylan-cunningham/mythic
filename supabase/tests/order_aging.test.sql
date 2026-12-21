begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
insert into auth.users(id,email) values ('ed201220-0000-4000-8000-000000000501','aging-staff@example.invalid');
update profiles set role='staff',authority_level='junior_employee' where id='ed201220-0000-4000-8000-000000000501';
insert into api_raw_payloads(source,source_entity_type,source_entity_id,payload)
select 'printavo','order',(889230000+n)::text,jsonb_build_object(
  'id',889230000+n,'order_nickname','Aging QA '||age,'orderstatus_id',37024,
  'due_date',((now() at time zone 'America/Chicago')::date-age)::text||'T23:30:00-05:00',
  'stats',jsonb_build_object('paid',true),'amount_outstanding',0)
from unnest(array[-1,0,1,6,7,8,14,29,30,31]) with ordinality ages(age,n);
insert into api_raw_payloads(source,source_entity_type,source_entity_id,payload)
select 'printavo','order',(889230100+n)::text,jsonb_build_object(
  'id',889230100+n,'order_nickname','Aging QA excluded '||n,'orderstatus_id',status,
  'due_date',case when status=37024 then null else ((now() at time zone 'America/Chicago')::date-90)::text end)
from unnest(array[49208,37017,37024]) with ordinality statuses(status,n);
set local role authenticated;
select set_config('request.jwt.claim.sub','ed201220-0000-4000-8000-000000000501',true);
select is((operations_workspace_page(p_query=>'Aging QA',p_due=>'aging',p_min_overdue_days=>7)->>'total_matching')::int,6,'Follow-up includes the seventh day and all older active orders');
select is((operations_workspace_page(p_query=>'Aging QA',p_due=>'older',p_min_overdue_days=>30)->>'total_matching')::int,2,'Older-open includes the thirtieth day and excludes day 29');
select is((operations_workspace_page(p_query=>'Aging QA',p_due=>'aging',p_min_overdue_days=>14)->>'total_matching')::int,4,'A changed threshold takes effect without changing database business constants');
select is((operations_workspace_page(p_query=>'Aging QA',p_due=>'older',p_min_overdue_days=>35)->>'total_matching')::int,0,'Older-open also respects a changed configured threshold');
select is((operations_workspace_page(p_filter=>'history',p_query=>'Aging QA',p_due=>'older',p_min_overdue_days=>30)->>'total_matching')::int,0,'Closed work is excluded even when its due date is older');
select is((operations_workspace_page(p_filter=>'quotes',p_query=>'Aging QA',p_due=>'aging',p_min_overdue_days=>7)->>'total_matching')::int,0,'Quotes do not enter the open-order review tiers');
select is((operations_workspace_page(p_filter=>'candidates',p_query=>'Aging QA',p_due=>'aging',p_payment=>'paid',p_min_overdue_days=>7)->>'total_matching')::int,6,'Delivery candidates use the same overdue threshold');
select is((operations_workspace_page(p_query=>'Aging QA',p_due=>'overdue')->>'total_matching')::int,8,'All past-due option still includes orders fewer than seven days overdue');
select is((operations_workspace_page(p_query=>'Aging QA',p_due=>'today')->>'total_matching')::int,1,'Due dates preserve their source calendar date against the Tulsa current day');
select is((operations_workspace_page(p_query=>'Aging QA',p_due=>'none')->>'total_matching')::int,1,'Orders without due dates stay out of the overdue tiers');
select throws_ok($$select operations_workspace_page(p_due=>'aging')$$,'22023',null,'Review tiers require a threshold rather than a hidden database default');
select throws_ok($$select operations_workspace_page(p_due=>'older',p_min_overdue_days=>0)$$,'22023',null,'Zero-day review thresholds are rejected');
select throws_ok($$select operations_workspace_page(p_due=>'aging',p_min_overdue_days=>-1)$$,'22023',null,'Negative review thresholds are rejected');
select throws_ok($$select operations_workspace_page(p_due=>'older',p_min_overdue_days=>36501)$$,'22023',null,'Out-of-range thresholds are rejected');
select * from finish();
rollback;
