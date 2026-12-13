begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
insert into auth.users(id,email) values ('fe000000-0000-4000-8000-000000000001','run-staff@example.invalid'),('fe000000-0000-4000-8000-000000000002','run-inactive@example.invalid');
update public.profiles set is_active=false where id='fe000000-0000-4000-8000-000000000002';
insert into public.delivery_routes(id,delivery_date,run_name,departure_time) values
 ('fe000000-0000-4000-8000-000000000101','2099-12-11','Morning run','10:00'),
 ('fe000000-0000-4000-8000-000000000102','2099-12-11','Afternoon run','13:00');
select is((select count(*)::int from public.delivery_routes where id::text like 'fe000000-%'),2,'Two runs share a date');
insert into public.delivery_stops(id,source_kind,source_id,overview,route_id,loaded) values
 ('fe000000-0000-4000-8000-000000000201','task','run-test-one','Fixture one','fe000000-0000-4000-8000-000000000101',true),
 ('fe000000-0000-4000-8000-000000000202','task','run-test-two','Fixture two','fe000000-0000-4000-8000-000000000101',true);
set local role authenticated;
select set_config('request.jwt.claim.sub','fe000000-0000-4000-8000-000000000001',true);
select lives_ok($$select public.delivery_move_jobs((select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at,'route_id','fe000000-0000-4000-8000-000000000102')) from public.delivery_stops where id::text like 'fe000000-%'))$$,'Staff can move several jobs in one transaction');
select is((select count(*)::int from public.delivery_stops where id::text like 'fe000000-%' and route_id='fe000000-0000-4000-8000-000000000102'),2,'Both jobs belong to the chosen departure');
select ok(not exists(select 1 from public.delivery_stops where id::text like 'fe000000-%' and loaded),'Cross-run moves clear loading');
select throws_ok($$select public.delivery_move_jobs((select jsonb_agg(jsonb_build_object('id',id,'updated_at',case when source_id='run-test-one' then '2000-01-01'::timestamptz else updated_at end,'route_id','fe000000-0000-4000-8000-000000000101')) from public.delivery_stops where id::text like 'fe000000-%'))$$,'40001',null,'One stale job rejects the entire bulk move');
select is((select count(*)::int from public.delivery_stops where id::text like 'fe000000-%' and route_id='fe000000-0000-4000-8000-000000000102'),2,'Rejected move changes no assignments');
select lives_ok($$select public.delivery_move_jobs((select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at,'route_id','fe000000-0000-4000-8000-000000000101')) from public.delivery_stops where id::text like 'fe000000-%'))$$,'Fresh versions allow undo to the former run');
update public.delivery_stops set loaded=true where id::text like 'fe000000-%';
select lives_ok($$select public.delivery_edit_run(id,updated_at,'2099-12-12',run_name,departure_time,driver_name,salesperson_name,vehicle_notes) from public.delivery_routes where id='fe000000-0000-4000-8000-000000000101'$$,'Move a whole planned run to another date');
select is((select delivery_date from public.delivery_routes where id='fe000000-0000-4000-8000-000000000101'),'2099-12-12'::date,'Run date updated');
select is((select count(*)::int from public.delivery_stops where id::text like 'fe000000-%' and route_id='fe000000-0000-4000-8000-000000000101'),2,'Whole-run edits preserve job identities and assignments');
select ok(not exists(select 1 from public.delivery_stops where id::text like 'fe000000-%' and loaded),'Moving a run to another day clears loading checks');
insert into public.delivery_proofs(stop_id,customer_name,delivery_method) values ('fe000000-0000-4000-8000-000000000201','Fixture completion','manual');
select throws_ok($$select public.delivery_move_jobs((select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at,'route_id','fe000000-0000-4000-8000-000000000102')) from public.delivery_stops where id::text like 'fe000000-%'))$$,'23514',null,'A completed job blocks the whole bulk move');
select throws_ok($$select public.delivery_edit_run(id,updated_at,'2099-12-13',run_name,departure_time,driver_name,salesperson_name,vehicle_notes) from public.delivery_routes where id='fe000000-0000-4000-8000-000000000101'$$,'23514',null,'A run with proof keeps its historical day');
select throws_ok($$update public.delivery_stops set route_id=null where id='fe000000-0000-4000-8000-000000000201'$$,'23514',null,'Direct client updates cannot move a completed job');
select throws_ok($$update public.delivery_routes set delivery_date='2099-12-13' where id='fe000000-0000-4000-8000-000000000101'$$,'23514',null,'Direct client updates cannot change a completed run day');
select throws_ok($$delete from public.delivery_routes where id='fe000000-0000-4000-8000-000000000101'$$,'23503',null,'A nonempty run cannot be deleted');
select lives_ok($$select * from public.delivery_schedule_changes()$$,'Staff can read the narrow schedule timeline');
select ok(exists(select 1 from public.delivery_schedule_changes() where label='Fixture one' and previous_run like '%Morning run%' and next_run like '%Afternoon run%'),'Timeline snapshots keep original run names and dates');
select set_config('request.jwt.claim.sub','fe000000-0000-4000-8000-000000000002',true);
select throws_ok($$select public.delivery_move_jobs('[]')$$,'42501',null,'Inactive accounts cannot invoke bulk moves');
select throws_ok($$select * from public.delivery_schedule_changes()$$,'42501',null,'Inactive accounts cannot read schedule changes');
set local role anon;
select throws_ok($$select public.delivery_move_jobs('[]')$$,'42501',null,'Signed-out visitors cannot invoke planning RPCs');
select throws_ok($$select * from public.delivery_schedule_changes()$$,'42501',null,'Signed-out visitors cannot read schedule changes');
reset role;
select * from finish();
rollback;
