begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
insert into auth.users(id,email) values
 ('ed201220-0000-4000-8000-000000000001','employee-junior@example.invalid'),
 ('ed201220-0000-4000-8000-000000000002','employee-senior@example.invalid'),
 ('ed201220-0000-4000-8000-000000000003','employee-customer@example.invalid'),
 ('ed201220-0000-4000-8000-000000000004','employee-inactive@example.invalid'),
 ('ed201220-0000-4000-8000-000000000005','employee-owner@example.invalid');
update profiles set role='staff',authority_level='junior_employee' where id='ed201220-0000-4000-8000-000000000001';
update profiles set role='staff',authority_level='senior_employee' where id='ed201220-0000-4000-8000-000000000002';
update profiles set role='customer' where id='ed201220-0000-4000-8000-000000000003';
update profiles set role='staff',authority_level='senior_employee',is_active=false where id='ed201220-0000-4000-8000-000000000004';
update profiles set role='owner' where id='ed201220-0000-4000-8000-000000000005';
insert into api_raw_payloads(source,source_entity_type,source_entity_id,payload) values('printavo','order','889201220',
 '{"id":889201220,"visual_id":"201220","order_nickname":"Employee order QA","amount_outstanding":25,"customer":{"name":"QA customer","email":"PRIVATE-EMAIL"},"private_notes":"PRIVATE-NOTES","lineitems_attributes":[{"id":7,"style_number":"5000","total_quantities":3,"unit_cost":999}]}');
update printavo_private.fetch_state set lease=null,lease_expires_at=null,not_before=null,last_started_at=null;
create temp table employee_claim(value jsonb);
grant all on employee_claim to authenticated;
set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated"}',true);
select set_config('request.jwt.claim.sub','ed201220-0000-4000-8000-000000000001',true);
select ok(exists(select 1 from jsonb_array_elements(operations_order_overview()->'rows') r where r->>'printavo_order_id'='889201220'),'Junior employees can read the Order Desk');
select is(operations_order_details(889201220)->>'amount_outstanding','25','Junior employees can read saved payment facts');
select ok(not (operations_order_details(889201220) ? 'lineitems_attributes'),'Initial details omit line items');
select is(operations_order_details(889201220,true)#>>'{lineitems_attributes,0,total_quantities}','3','Junior employees can load line items separately');
select ok(operations_order_details(889201220,true)::text not like '%unit_cost%' and operations_order_details(889201220)::text not like '%PRIVATE-NOTES%','Order adapters omit internal payload fields');
select is((select count(*)::int from latest_printavo_order_payloads),0,'Junior readers do not gain raw payload access');
select throws_ok($$select printavo_begin_fetch(null,'manual','{}')$$,'42501',null,'Junior employees cannot fetch');
select throws_ok($$select printavo_fetch_report()$$,'42501',null,'Junior employees cannot open fetch reports');
select throws_ok($$select printavo_request_permit()$$,'42501',null,'Junior employees cannot acquire a vendor request slot');
select set_config('request.jwt.claim.sub','ed201220-0000-4000-8000-000000000002',true);
select lives_ok($$select printavo_fetch_report()$$,'Senior employees can read fetch results');
insert into employee_claim values(printavo_begin_fetch(null,'manual','{}'));
select ok((select value ? 'lease' from employee_claim),'Senior employees can claim a manual fetch');
select ok(printavo_finish_fetch((select (value->>'run_id')::uuid from employee_claim),(select (value->>'lease')::uuid from employee_claim),true,'{}'),'Senior employees can finish the fetch');
select throws_ok($$select printavo_begin_fetch('2099-12-21T08:00','scheduled','{}')$$,'42501',null,'Senior employees cannot impersonate the cron worker');
select is((select count(*)::int from latest_printavo_order_payloads),0,'Senior fetching does not broaden raw reads');
select set_config('request.jwt.claim.sub','ed201220-0000-4000-8000-000000000005',true);
select ok(not exists(select 1 from jsonb_array_elements(review_audit_activity('Printavo fetch')->'events') e where e->'metadata'->'changes'='null'::jsonb),'Fetch summaries never return null changes to Audit Review');
select set_config('request.jwt.claim.sub','ed201220-0000-4000-8000-000000000003',true);
select throws_ok($$select operations_order_overview()$$,'42501',null,'Customers cannot read the employee Order Desk');
select throws_ok($$select operations_order_details(889201220)$$,'42501',null,'Customers cannot read order details');
select throws_ok($$select printavo_begin_fetch(null,'manual','{}')$$,'42501',null,'Customers cannot fetch');
select set_config('request.jwt.claim.sub','ed201220-0000-4000-8000-000000000004',true);
select throws_ok($$select operations_order_overview()$$,'42501',null,'Inactive employees cannot read orders');
select throws_ok($$select printavo_begin_fetch(null,'manual','{}')$$,'42501',null,'Inactive senior employees cannot fetch');
select set_config('request.jwt.claim.sub','ed201220-0000-4000-8000-000000000001',true);
insert into delivery_routes(id,delivery_date,run_name,run_qualifier) values('ed201220-0000-4000-8000-000000000101','2099-12-21','Wrong old date','Afternoon');
select is((select run_name from delivery_routes where id='ed201220-0000-4000-8000-000000000101'),'Monday, Dec 21, 2099 · Afternoon','Database derives run day and date');
update delivery_routes set delivery_date='2099-12-22' where id='ed201220-0000-4000-8000-000000000101';
select is((select run_name from delivery_routes where id='ed201220-0000-4000-8000-000000000101'),'Tuesday, Dec 22, 2099 · Afternoon','Moving a run updates its name without losing the qualifier');
update delivery_routes set run_qualifier='' where id='ed201220-0000-4000-8000-000000000101';
select is((select run_name from delivery_routes where id='ed201220-0000-4000-8000-000000000101'),'Tuesday, Dec 22, 2099','Qualifier can be cleared');
set local role anon;
select throws_ok($$select operations_order_details(889201220)$$,'42501',null,'Anonymous order readers are denied');
reset role;
select * from finish();
rollback;
