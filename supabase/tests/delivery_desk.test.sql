-- Transactional fixtures only. Run after applying the foundation migration.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users(id, email) values
  ('fd000000-0000-4000-8000-000000000001', 'delivery-owner@example.invalid'),
  ('fd000000-0000-4000-8000-000000000002', 'delivery-admin@example.invalid'),
  ('fd000000-0000-4000-8000-000000000003', 'delivery-staff@example.invalid'),
  ('fd000000-0000-4000-8000-000000000004', 'delivery-customer@example.invalid'),
  ('fd000000-0000-4000-8000-000000000005', 'delivery-inactive@example.invalid');
update public.profiles set role = case right(id::text, 1)
  when '1' then 'owner'::public.app_role when '2' then 'admin'::public.app_role
  when '4' then 'customer'::public.app_role else 'staff'::public.app_role end,
  is_active = right(id::text, 1) <> '5'
where id::text like 'fd000000-%';

insert into public.delivery_stops(id, source_kind, source_id, overview)
values ('fd000000-0000-4000-8000-000000000101', 'task', 'fixture', 'Fixture checklist task');

set local role authenticated;
select lives_ok($$
  do $body$
  declare actor text; fixture_stop_id uuid;
  begin
    foreach actor in array array[
      'fd000000-0000-4000-8000-000000000001', 'fd000000-0000-4000-8000-000000000002',
      'fd000000-0000-4000-8000-000000000003', 'fd000000-0000-4000-8000-000000000004']
    loop
      perform set_config('request.jwt.claim.sub', actor, true);
      if not exists (select 1 from public.delivery_stops where id='fd000000-0000-4000-8000-000000000101') then raise exception 'Active account cannot read shared stops'; end if;
      insert into public.delivery_stops(source_kind, source_id, overview)
        values ('task', actor, 'Account CRUD fixture') returning id into fixture_stop_id;
      update public.delivery_stops set loaded = true where id = fixture_stop_id;
      if not exists (select 1 from public.delivery_stops where id = fixture_stop_id and loaded) then raise exception 'Update denied'; end if;
      insert into public.delivery_proofs(stop_id,customer_name,delivery_method,completed_by)
        values (fixture_stop_id,'Account completion fixture','manual',actor::uuid);
      if not exists (select 1 from public.delivery_proofs p where p.stop_id = fixture_stop_id) then raise exception 'Completion denied'; end if;
      delete from public.delivery_proofs p where p.stop_id = fixture_stop_id;
      delete from public.delivery_stops where id = fixture_stop_id;
      if exists (select 1 from public.delivery_stops where id = fixture_stop_id) then raise exception 'Delete denied'; end if;
    end loop;
  end;
  $body$;
$$, 'Owner, admin, staff and customer can read/create/update/delete delivery work');

select set_config('request.jwt.claim.sub', 'fd000000-0000-4000-8000-000000000005', true);
select is((select count(*)::integer from public.delivery_stops), 0, 'Inactive accounts cannot read stops');
select throws_ok($$insert into public.delivery_stops(source_kind,source_id,overview) values ('task','inactive','Denied')$$,
  '42501', null, 'Inactive accounts cannot create stops');
select is((select count(*)::integer from public.delivery_routes), 0, 'Inactive accounts cannot read routes');
select throws_ok($$insert into public.delivery_routes(delivery_date) values ('2099-01-01')$$,
  '42501', null, 'Inactive accounts cannot create routes');
select set_config('request.jwt.claim.sub', 'fd000000-0000-4000-8000-000000000003', true);
select throws_ok($$insert into public.shipping_responses(approval_id,decision,signer_name,signer_email,snapshot) values (gen_random_uuid(),'approved','Fixture','fixture@example.invalid','{}')$$,
  '42501', null, 'Signed-in clients cannot manufacture customer consent');
select ok(not has_function_privilege('authenticated', 'delivery_private.audit_change()', 'execute'), 'Audit writer cannot be called by clients');
select ok(not has_function_privilege('anon', 'delivery_private.active_account()', 'execute'), 'Anonymous clients cannot call account helper');

set local role anon;
select throws_ok($$select * from public.delivery_stops$$, '42501', null, 'Signed-out visitors cannot read stops');
select throws_ok($$insert into public.delivery_stops(source_kind,source_id,overview) values ('task','anon','Denied')$$, '42501', null, 'Signed-out visitors cannot create stops');
select throws_ok($$select * from public.shipping_approvals$$, '42501', null, 'Signed-out visitors cannot list shipping links');
reset role;
select set_config('request.jwt.claim.sub', '', true);

insert into public.delivery_routes(id, delivery_date) values ('fd000000-0000-4000-8000-000000000201', '2099-01-01');
update public.delivery_stops set route_id = 'fd000000-0000-4000-8000-000000000201' where source_id = 'fixture';
select is((select delivery_date from public.delivery_routes r join public.delivery_stops s on s.route_id=r.id where s.source_id='fixture'), '2099-01-01'::date, 'Scheduling persists route date');
insert into public.delivery_proofs(stop_id, customer_name, delivery_method)
values ('fd000000-0000-4000-8000-000000000101', 'Fixture checklist task', 'manual');
select throws_ok($$delete from public.delivery_stops where source_id = 'fixture'$$, '23503', null, 'A stop with proof cannot be deleted by cascade');
select throws_ok($$insert into public.delivery_proofs(stop_id,customer_name,delivery_method) values ('fd000000-0000-4000-8000-000000000101','Fixture','manual')$$, '23505', null, 'A stop has one current proof');

insert into public.delivery_stops(id,source_kind,source_id,printavo_order_id,overview,stop_type)
values ('fd000000-0000-4000-8000-000000000102','printavo','900000001',900000001,'Printavo fixture','delivery');
select throws_ok($$insert into public.delivery_proofs(stop_id,customer_name,delivery_method) values ('fd000000-0000-4000-8000-000000000102','Fixture','manual')$$, '23514', null, 'Printavo deliveries cannot use task completion shortcut');
select throws_ok($$insert into public.delivery_proofs(stop_id,customer_name,delivery_method,delivery_person_name,photo_key) values ('fd000000-0000-4000-8000-000000000102','Fixture','customer','Driver','delivery-proofs/fixture/photo.jpeg')$$, '23514', null, 'Customer handoff needs a recipient and signature');
select lives_ok($$insert into public.delivery_proofs(stop_id,customer_name,delivery_method,delivery_person_name,photo_key) values ('fd000000-0000-4000-8000-000000000102','Fixture','dropoff','Driver','delivery-proofs/fixture/photo.jpeg')$$, 'Drop-off permits no signature');

insert into public.delivery_stops(source_kind,source_id,overview,address) values ('manual','m1','Fixture','123 Test Street');
select throws_ok($$insert into public.delivery_stops(source_kind,source_id,overview,address) values ('manual','m2','Fixture','123 Test Street')$$, '23505', null, 'Duplicate unscheduled manual address is blocked');

insert into public.shipping_approvals(id,order_id,order_type,visual_id,customer_name,order_summary,address,carrier,service,planned_ship_date,terms_version,terms_snapshot)
values ('fd000000-0000-4000-8000-000000000301',900000002,'Invoice','test','Fixture','Fixture order','123 Test Street','UPS','Ground','2099-01-01','fixture.v1','{ "heading": "Exact original" }');
select throws_ok($$update public.shipping_approvals set address='Different' where id='fd000000-0000-4000-8000-000000000301'$$, '23514', null, 'Shipping plan contents are immutable');
select lives_ok($$update public.shipping_approvals set active=false where id='fd000000-0000-4000-8000-000000000301'$$, 'A plan may be retired');
select is((select terms_snapshot from public.shipping_approvals where id='fd000000-0000-4000-8000-000000000301'), '{ "heading": "Exact original" }', 'Original audit string whitespace is preserved');

insert into public.shipping_responses(id,approval_id,decision,signer_name,signer_email,snapshot)
values ('fd000000-0000-4000-8000-000000000401','fd000000-0000-4000-8000-000000000301','approved','Fixture','fixture@example.invalid','{}');
select throws_ok($$insert into public.shipping_responses(approval_id,decision,signer_name,signer_email,snapshot) values ('fd000000-0000-4000-8000-000000000301','approved','Fixture','fixture@example.invalid','{}')$$, '23505', null, 'Only one first response is allowed');
insert into public.shipping_responses(approval_id,supersedes_response_id,decision,signer_name,signer_email,snapshot)
values ('fd000000-0000-4000-8000-000000000301','fd000000-0000-4000-8000-000000000401','changes','Fixture','fixture@example.invalid','{}');
select throws_ok($$insert into public.shipping_responses(approval_id,supersedes_response_id,decision,signer_name,signer_email,snapshot) values ('fd000000-0000-4000-8000-000000000301','fd000000-0000-4000-8000-000000000401','changes','Fixture','fixture@example.invalid','{}')$$, '23505', null, 'Only one revision can supersede a response');
select throws_ok($$update public.shipping_responses set decision='changes' where id='fd000000-0000-4000-8000-000000000401'$$, '23514', null, 'Response evidence cannot be overwritten');
select lives_ok($$update public.shipping_responses set printavo_error='Fixture recovery state' where id='fd000000-0000-4000-8000-000000000401'$$, 'External recovery state remains mutable');

insert into public.shipping_tracking_notices(id,request_key,approval_id,order_id,carrier)
values ('fd000000-0000-4000-8000-000000000501',gen_random_uuid(),'fd000000-0000-4000-8000-000000000301',900000002,'UPS');
insert into public.shipping_tracking(order_id,notice_id,carrier,number)
values (900000002,'fd000000-0000-4000-8000-000000000501','UPS','1ZTEST123');
select throws_ok($$insert into public.shipping_tracking(order_id,notice_id,carrier,number) values (900000002,'fd000000-0000-4000-8000-000000000501','UPS','1ZTEST123')$$, '23505', null, 'Tracking numbers cannot duplicate within an order/carrier');
select throws_ok($$insert into public.shipping_tracking(order_id,notice_id,carrier,number) values (900000003,'fd000000-0000-4000-8000-000000000501','UPS','1ZTEST124')$$, '23503', null, 'Tracking cannot refer to a different order than its notice');
select throws_ok($$update public.shipping_tracking_notices set status='accepted' where id='fd000000-0000-4000-8000-000000000501'$$, '23514', null, 'Accepted tracking email requires provider evidence');
select ok(exists(select 1 from public.audit_logs where entity_id='fd000000-0000-4000-8000-000000000101'), 'Delivery changes reuse existing audit logs');
select ok(not exists(select 1 from public.audit_logs where entity_type='shipping_approvals' and metadata::text like '%Exact original%'), 'Audit metadata omits shipping evidence and tokens');
select is((select public from storage.buckets where id='delivery-proofs'), false, 'Proof bucket is private');
select * from finish();
rollback;
