begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
insert into auth.users(id,email) values
 ('ed201220-0000-4000-8000-000000000401','workspace-sales@example.invalid'),
 ('ed201220-0000-4000-8000-000000000402','workspace-customer@example.invalid'),
 ('ed201220-0000-4000-8000-000000000403','workspace-inactive@example.invalid');
update profiles set role='staff',authority_level='junior_employee',full_name='Workspace Salesperson' where id='ed201220-0000-4000-8000-000000000401';
update profiles set role='customer' where id='ed201220-0000-4000-8000-000000000402';
update profiles set is_active=false where id='ed201220-0000-4000-8000-000000000403';
insert into api_raw_payloads(source,source_entity_type,source_entity_id,fetched_at,payload)
select 'printavo','order',(889220000+n)::text,now(),jsonb_build_object('id',889220000+n,'visual_id',n,'order_nickname','Workspace QA bulk '||n,
  'orderstatus_id',37024,'orderstatus',jsonb_build_object('id',37024,'name','Ready For Production'),
  'due_date',((now() at time zone 'America/Chicago')::date+2)::text||'T00:00:00-05:00','stats',jsonb_build_object('paid',true),'amount_paid',10,'amount_outstanding',0,
  'user_id',301,'user',jsonb_build_object('name','Workspace Salesperson','email','workspace-sales@example.invalid'),
  'customer',jsonb_build_object('company','Workspace Company','full_name','Workspace Contact','email','contact@example.invalid','phone','9185550100'),
  'private_notes','NEVER-EXPOSE-WORKSPACE-PRIVATE','lineitems_attributes',jsonb_build_array(jsonb_build_object('category','Printed Apparel','style_number','5000','total_quantities',2,'unit_cost',987)))
from generate_series(1,510)n;
insert into api_raw_payloads(source,source_entity_type,source_entity_id,fetched_at,payload) values
 ('printavo','order','889221001',now()-interval '2 years','{"id":889221001,"order_nickname":"Workspace QA old %_ literal","orderstatus_id":56087,"orderstatus":{"id":56087,"name":"Payment Requested"},"stats":{"paid":true},"amount_outstanding":0,"amount_paid":10,"due_date":"2024-01-01","user_id":302,"user":{"name":"Another salesperson"}}'),
 ('printavo','order','889221002',now(),'{"id":889221002,"order_nickname":"Workspace QA unpaid","orderstatus_id":37024,"amount_outstanding":25,"stats":{"paid":false},"due_date":"2026-02-30"}'),
 ('printavo','order','889221003',now(),'{"id":889221003,"order_nickname":"Workspace QA quote","orderstatus_id":37017,"stats":{"paid":true}}'),
 ('printavo','order','889221004',now(),'{"id":889221004,"order_nickname":"Workspace QA pickup","orderstatus_id":49527,"stats":{"paid":true}}'),
 ('printavo','order','889221005',now(),'{"id":889221005,"order_nickname":"Workspace QA closed","orderstatus_id":49208,"stats":{"paid":true}}'),
 ('printavo','order','889221006',now(),'{"id":889221006,"order_nickname":"Workspace QA pending","orderstatus_id":37024,"stats":{"paid":true}}'),
 ('printavo','order','889221007',now(),'{"id":889221007,"order_nickname":"Workspace QA scheduled","orderstatus_id":37024,"stats":{"paid":true}}'),
 ('printavo','order','889221008',now(),'{"id":889221008,"order_nickname":"Workspace QA shipping","orderstatus_id":999999,"orderstatus":{"id":999999,"name":"Complete - Ready to ship"},"stats":{"paid":true}}'),
 ('printavo','order','889221009',now(),'{"id":889221009,"order_nickname":"Workspace QA conflicting payment","orderstatus_id":37024,"stats":{"paid":true},"amount_outstanding":15}');
insert into delivery_requests(order_id,order_type,visual_id,customer_id,customer_name) values(889221006,'Invoice','pending','qa','Workspace pending');
insert into delivery_routes(id,delivery_date,run_qualifier) values('ed201220-0000-4000-8000-000000000411',(now() at time zone 'America/Chicago')::date+3,'QA');
insert into delivery_stops(id,source_kind,source_id,printavo_order_id,overview,route_id,stop_type) values('ed201220-0000-4000-8000-000000000412','printavo','889221007',889221007,'Workspace scheduled','ed201220-0000-4000-8000-000000000411','delivery');
insert into printavo_private.order_checks(order_id,last_checked_at) values(889221001,now());
insert into sync_runs(id,source,status,started_at,finished_at,records_seen,metadata) values
 ('ed201220-0000-4000-8000-000000000421','printavo_orders','succeeded',now()+interval '1 hour',now()+interval '1 hour',25,'{"trigger":"manual","result":{"coverage_limited":true}}'),
 ('ed201220-0000-4000-8000-000000000422','printavo_orders','succeeded',now()+interval '2 hours',now()+interval '2 hours',1,'{"trigger":"order"}');
insert into api_raw_payloads(source,source_entity_type,source_entity_id,payload) values('printavo','order','889221010','{"id":889221010,"order_nickname":"Workspace unknown paid","stats":{"paid":true}}');
create temp table workspace_results(name text,value jsonb);
grant all on workspace_results to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','ed201220-0000-4000-8000-000000000401',true);
insert into workspace_results values
 ('active',operations_workspace_page('active','Workspace QA')),
 ('lastpage',operations_workspace_page('active','Workspace QA',9999)),
 ('old',operations_workspace_page('active','old %_ literal')),
 ('mine',operations_workspace_page('active','Workspace QA',1,'mine')),
 ('paid',operations_workspace_page('candidates','Workspace QA',1,'all','all','unscheduled','paid')),
 ('all_candidates',operations_workspace_page('candidates','Workspace QA',1,'all','all','unscheduled','all')),
 ('no_date',operations_workspace_page('active','Workspace QA unpaid',1,'all','none')),
 ('scheduled',operations_workspace_page('active','Workspace QA',1,'all','all','scheduled'));
select is((select (value->>'total_matching')::int from workspace_results where name='active'),517,'All active matches counted beyond 500 records');
select is((select jsonb_array_length(value->'rows') from workspace_results where name='active'),25,'Only a compact page is returned');
select is((select (value->>'page')::int from workspace_results where name='lastpage'),21,'Out-of-range pages clamp to the final page');
select is((select jsonb_array_length(value->'rows') from workspace_results where name='lastpage'),17,'Remaining records are accessible on the last page');
select is((select (value->>'total_matching')::int from workspace_results where name='old'),1,'An older active order outside the newest 500 is searchable, with literal wildcards');
select ok((select value#>>'{rows,0,last_checked_at}' is not null and (value#>>'{rows,0,fetched_at}')::timestamptz<now()-interval '1 year' from workspace_results where name='old'),'Check time is separate from unchanged snapshot age');
select is((select (value->>'total_matching')::int from workspace_results where name='mine'),510,'My orders uses the assigned salesperson, matched by exact account email');
select is((select value->>'my_owner' from workspace_results where name='mine'),'301','Owner identity comes from the authenticated profile');
select ok((select value::text not like '%NEVER-EXPOSE%' and value::text not like '%unit_cost%' from workspace_results where name='mine'),'Workspace omits notes, costs and full source payloads');
select is((select value#>>'{rows,0,payload,customer,company}' from workspace_results where name='mine'),'Workspace Company','Company remains separate from contact');
select is((select value#>>'{rows,0,payload,customer,full_name}' from workspace_results where name='mine'),'Workspace Contact','Contact remains separate from salesperson');
select is((select (value->>'total_matching')::int from workspace_results where name='paid'),511,'Paid candidates exclude scheduled, pickup, quote, closed, shipping, pending choice and conflicting payment');
select is((select (value->>'total_matching')::int from workspace_results where name='all_candidates'),513,'Optional unpaid candidates include advance-planning orders');
select is((select (value->>'total_matching')::int from workspace_results where name='no_date'),1,'Invalid due dates remain discoverable without throwing');
select is((select (value->>'total_matching')::int from workspace_results where name='scheduled'),1,'Delivery filter uses actual saved scheduling state');
select is((select value#>>'{rows,0,delivery,run_id}' from workspace_results where name='scheduled'),'ed201220-0000-4000-8000-000000000411','Scheduled rows link to the existing run identity');
select is((select value#>>'{sync,last_collection_success,records_seen}' from workspace_results where name='active'),'25','Single-order refresh does not advance the collection summary');
select is((select value#>>'{sync,latest_collection,coverage_limited}' from workspace_results where name='active'),'true','Bounded collection coverage remains explicit');
select ok(operations_order_details(889220001)::text not like '%lineitems_attributes%','Detail entry still does not fetch apparel');
select is(operations_order_details(889220001)#>>'{customer,email}','contact@example.invalid','Contact actions use the saved customer contact');
select is((select count(*)::int from latest_printavo_order_payloads),0,'Workspace permission does not grant raw order access');
select is((operations_workspace_page('candidates','Workspace unknown paid',1,'all','all','unscheduled','paid')->>'total_matching')::int,1,'Paid unknown-status orders remain discoverable for review');
select ok(operations_set_my_owner('302'),'Employees can choose their personal Printavo salesperson filter');
select is((operations_workspace_page('active','Workspace QA',1,'mine')->>'total_matching')::int,1,'An explicit personal association selects assigned orders, not the creator');
select ok(operations_set_my_owner(null),'Personal filter association can be cleared');
select is((operations_workspace_page('active','Workspace QA',1,'mine')->>'total_matching')::int,510,'Clearing an association restores unambiguous account matching');
select throws_ok($$select operations_set_my_owner('not-a-real-owner')$$,'22023',null,'Personal associations must select a saved salesperson');
select throws_ok($$select * from printavo_private.employee_order_owners$$,'42501',null,'Personal association table is not exposed directly');
select throws_ok($$select operations_workspace_page('unknown')$$,'22023',null,'Unknown stage filters rejected');
select throws_ok($$select operations_workspace_page('active','',0)$$,'22023',null,'Invalid page rejected');
select throws_ok($$select operations_workspace_page('active','',1,'all','bad')$$,'22023',null,'Invalid due filter rejected');
select throws_ok($$select * from printavo_private.workspace_facts$$,'42501',null,'Private scalar facts are not directly exposed');
select set_config('request.jwt.claim.sub','ed201220-0000-4000-8000-000000000402',true);
select throws_ok($$select operations_workspace_page()$$,'42501',null,'Customers cannot query the employee workspace');
select throws_ok($$select operations_set_my_owner('301')$$,'42501',null,'Customers cannot set an employee association');
select set_config('request.jwt.claim.sub','ed201220-0000-4000-8000-000000000403',true);
select throws_ok($$select operations_workspace_page()$$,'42501',null,'Inactive users cannot query the workspace');
set local role anon;
select throws_ok($$select operations_workspace_page()$$,'42501',null,'Anonymous workspace execution denied');
reset role;
select * from finish();
rollback;
