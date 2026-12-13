begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
insert into auth.users(id,email) values
 ('fe000000-0000-4000-8000-000000000001','printavo-import-staff@example.invalid'),
 ('fe000000-0000-4000-8000-000000000002','printavo-import-customer@example.invalid');
update public.profiles set role='customer' where id='fe000000-0000-4000-8000-000000000002';
insert into public.api_raw_payloads(source,source_entity_type,source_entity_id,fetched_at,payload) values
 ('printavo','order','888000001','2026-01-01','{"id":888000001,"visual_id":"QA-1","customer":{"name":"Old name"},"order_addresses_attributes":[{"name":"Customer Shipping","address1":"1 Old Street","city":"Tulsa","state":"OK","zip":"74104"}]}'),
 ('printavo','order','888000001','2026-12-11','{"id":888000001,"visual_id":"QA-1","customer":{"name":"Customer"},"order_nickname":"Staff shirts","orderstatus":{"name":"Complete - Local Delivery"},"due_date":"2026-12-15","user":{"name":"Sales owner"},"url":"https://example.invalid/?token=do-not-expose","public_hash":"do-not-expose","production_notes":"private raw text","order_addresses_attributes":[{"name":"Customer Billing","address1":"1 Wrong Street","city":"Tulsa","state":"OK","zip":"74103"},{"name":"Customer Shipping","company_name":"Shipping company","address1":"2015 E 3rd Street","city":"Tulsa","state_iso":"OK","zip":"74104","country":"United States"}]}'),
 ('printavo','order','888000002','2026-12-11','{"id":888000002,"order_addresses_attributes":[{"name":"Customer Billing","address1":"1 Wrong Street"}]}'),
 ('printavo','order','not-a-number','2026-12-11','{}');
set local role authenticated;
select set_config('request.jwt.claim.sub','fe000000-0000-4000-8000-000000000001',true);
select is((select count(*)::int from public.delivery_saved_printavo_orders(888000001)),1,'Latest snapshot returned once');
select is((select count(*)::int from public.api_raw_payloads),0,'Staff still cannot read raw payloads');
select is((select customer_name from public.delivery_saved_printavo_orders(888000001)),'Shipping company','Shipping company preferred');
select is((select address from public.delivery_saved_printavo_orders(888000001)),'2015 E 3rd Street, Tulsa, OK 74104, United States','Shipping address selected rather than billing');
select is((select overview from public.delivery_saved_printavo_orders(888000001)),'Staff shirts','Newest snapshot used');
select is((select status_name from public.delivery_saved_printavo_orders(888000001)),'Complete - Local Delivery','Status preserved');
select is((select due_date from public.delivery_saved_printavo_orders(888000001)),'2026-12-15','Due date preserved');
select is((select salesperson_name from public.delivery_saved_printavo_orders(888000001)),'Sales owner','Order owner available as default salesperson');
select ok((select address is null from public.delivery_saved_printavo_orders(888000002)),'Missing shipping never falls back to billing');
select ok((select not to_jsonb(o)::text like '%do-not-expose%' from public.delivery_saved_printavo_orders(888000001) o),'Secret-bearing links and raw text omitted');
select ok((select not to_jsonb(o) ? 'payload' from public.delivery_saved_printavo_orders(888000001) o),'Raw payload not exposed');
select is((select count(*)::int from public.delivery_saved_printavo_orders(999999999)),0,'Unknown order returns no invented data');
select throws_ok($$select * from public.delivery_saved_printavo_orders(0)$$,'22023',null,'Invalid ID rejected');
select lives_ok($$select * from public.delivery_saved_printavo_orders()$$,'Malformed source identities do not break listing');
insert into public.delivery_stops(id,source_kind,source_id,printavo_order_id,overview,address,stop_type,other_details,loaded)
 values('fe000000-0000-4000-8000-000000000101','printavo','888000001',888000001,'QA delivery','123 Main St, Tulsa, OK 74103','delivery','Keep my notes',true);
select is((select job_id::text from public.delivery_saved_printavo_orders(888000001)),'fe000000-0000-4000-8000-000000000101','Existing delivery linked by real order ID');
select is((select job_status from public.delivery_saved_printavo_orders(888000001)),'loaded','Existing loading status retained');
select is((select other_details from public.delivery_stops where printavo_order_id=888000001),'Keep my notes','Reading snapshots never overwrites local details');
select is((select address from public.delivery_stops where printavo_order_id=888000001),'123 Main St, Tulsa, OK 74103','Local address override remains separate');
select throws_ok($$insert into public.delivery_stops(source_kind,source_id,printavo_order_id,overview,stop_type) values('printavo','888000001',888000001,'Duplicate','delivery')$$,'23505',null,'Concurrent duplicate imports blocked by database identity');
insert into public.delivery_proofs(stop_id,customer_name,delivery_method,delivery_person_name,photo_key,recipient_name,signature_key) values('fe000000-0000-4000-8000-000000000101','QA','customer','QA driver','qa/photo','QA recipient','qa/signature');
select is((select job_status from public.delivery_saved_printavo_orders(888000001)),'completed','Completed orders recognized rather than recreated');
select set_config('request.jwt.claim.sub','fe000000-0000-4000-8000-000000000002',true);
select throws_ok($$select * from public.delivery_saved_printavo_orders()$$,'42501',null,'Customers cannot browse internal order import');
reset role;
update public.profiles set is_active=false where id='fe000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','fe000000-0000-4000-8000-000000000001',true);
select throws_ok($$select * from public.delivery_saved_printavo_orders()$$,'42501',null,'Inactive staff denied');
reset role;
set local role anon;
select throws_ok($$select * from public.delivery_saved_printavo_orders()$$,'42501',null,'Signed-out reader denied');
reset role;
select ok((select not prosecdef from pg_proc where oid='public.delivery_saved_printavo_orders(bigint)'::regprocedure),'Public API wrapper uses invoker privileges');
select is((select count(*)::int from public.production_job_events where production_job_id in (select id from public.production_jobs where printavo_order_id=888000001)),0,'Delivery import does not activate production workflow');
select * from finish();
rollback;
