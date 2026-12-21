begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
insert into auth.users(id,email) values
 ('fd181218-0000-4000-8000-000000000601','report-owner@example.invalid'),
 ('fd181218-0000-4000-8000-000000000602','report-staff@example.invalid');
update profiles set role='owner' where id='fd181218-0000-4000-8000-000000000601';
create temp table bounds as select date_trunc('day',now() at time zone 'America/Chicago') at time zone 'America/Chicago' as start_at;
insert into sync_runs(id,source,status,started_at,records_seen,records_upserted,metadata) values
 ('fd181218-0000-4000-8000-000000000701','printavo_orders','succeeded',(select start_at+interval '23 hours' from bounds),40,31,'{"trigger":"manual","SECRET":"DO-NOT-EXPOSE"}'),
 ('fd181218-0000-4000-8000-000000000702','printavo_orders','succeeded',(select start_at+interval '23 hours 30 minutes' from bounds),5,0,'{"trigger":"scheduled"}'),
 ('fd181218-0000-4000-8000-000000000703','printavo_orders','failed',(select start_at-interval '1 day' from bounds),1,1,'{}');
update sync_runs set error_message='SECRET VENDOR URL' where id='fd181218-0000-4000-8000-000000000703';
-- Existing changed order and an identical legacy snapshot, both from yesterday.
insert into api_raw_payloads(source,source_entity_type,source_entity_id,payload,fetched_at)
select 'printavo','order',id::text,jsonb_build_object('id',id,'order_nickname','Before'),start_at-interval '1 second'
from bounds cross join (values(889183002),(889183003)) ids(id);
-- The same order can change twice in a run; it still appears once as "new".
insert into api_raw_payloads(source,source_entity_type,source_entity_id,payload,fetched_at,sync_run_id)
select 'printavo','order','889183001','{"id":889183001,"order_nickname":"First","private_notes":"DO-NOT-EXPOSE"}',start_at+interval '1 hour','fd181218-0000-4000-8000-000000000701' from bounds;
insert into api_raw_payloads(source,source_entity_type,source_entity_id,payload,fetched_at,sync_run_id)
select 'printavo','order',id::text,jsonb_build_object('id',id,'order_nickname',name),start_at+interval '2 hours','fd181218-0000-4000-8000-000000000701'
from bounds cross join (values(889183001,'New changed again'),(889183002,'Changed'),(889183003,'Before')) ids(id,name);
-- A midnight-boundary snapshot belongs to today even though its run started yesterday.
insert into api_raw_payloads(source,source_entity_type,source_entity_id,payload,fetched_at,sync_run_id)
select 'printavo','order','889183004','{"id":889183004}',start_at,'fd181218-0000-4000-8000-000000000703' from bounds;
insert into api_raw_payloads(source,source_entity_type,source_entity_id,payload,fetched_at,sync_run_id)
select 'printavo','order',(889184000+n)::text,jsonb_build_object('id',889184000+n),start_at+interval '3 hours','fd181218-0000-4000-8000-000000000701' from bounds cross join generate_series(1,28) n;
create temp table reports(name text,body jsonb);
grant all on reports to authenticated;
select ok((select not prosecdef from pg_proc where oid='printavo_fetch_report(text,uuid,integer,text)'::regprocedure),'Fetch report uses invoker RLS');
set local role authenticated;
select set_config('request.jwt.claim.sub','fd181218-0000-4000-8000-000000000602',true);
select throws_ok($$select printavo_fetch_report()$$,'42501',null,'Junior employees cannot see fetch reports');
select throws_ok($$select printavo_fetch_report('today')$$,'42501',null,'Junior employees cannot see fetch history');
select set_config('request.jwt.claim.sub','fd181218-0000-4000-8000-000000000601',true);
insert into reports values
 ('page1',printavo_fetch_report('latest','fd181218-0000-4000-8000-000000000701',1)),
 ('page2',printavo_fetch_report('latest','fd181218-0000-4000-8000-000000000701',2)),
 ('today',printavo_fetch_report('today')),
 ('empty',printavo_fetch_report('latest','fd181218-0000-4000-8000-000000000702')),
 ('failed',printavo_fetch_report('latest','fd181218-0000-4000-8000-000000000703'));
select is((select (body->>'total_orders')::int from reports where name='page1'),31,'Each order appears once even with multiple snapshots');
select is((select jsonb_array_length(body->'orders') from reports where name='page1'),25,'Fetch report pages are bounded');
select is((select jsonb_array_length(body->'orders') from reports where name='page2'),6,'Next page retains remaining orders');
select is((select (body#>>'{stats,new_orders}')::int from reports where name='page1'),29,'New means first saved in Mythic, including repeated changes in same run');
select is((select (body#>>'{stats,updated_orders}')::int from reports where name='page1'),1,'Changed prior snapshot is an updated order');
select is((select (body#>>'{stats,unchanged_orders}')::int from reports where name='page1'),1,'Identical legacy snapshots are not labeled updated');
select is((select (body#>>'{stats,checks}')::int from reports where name='empty'),5,'Zero-change fetch retains checked count');
select is((select jsonb_array_length(body->'orders') from reports where name='empty'),0,'Zero-change fetch does not show previous fetch results');
select ok(exists(
  select 1 from generate_series(1,(select ceil((body->>'total_orders')::numeric/25)::int from reports where name='today')) pages(n)
  cross join lateral jsonb_array_elements(printavo_fetch_report('today',null,n)->'orders') item
  where item->>'order_id'='889183004'
),'Tulsa midnight is inclusive regardless of the run start date');
select is((select body#>>'{selected_run,status}' from reports where name='failed'),'failed','Failed runs can display their partial saved results');
select ok((select body::text not like '%DO-NOT-EXPOSE%' and body::text not like '%SECRET VENDOR URL%' from reports where name='failed'),'History strips arbitrary metadata and provider error contents');
select ok((select body::text not like '%private_notes%' and body::text not like '%DO-NOT-EXPOSE%' from reports where name='page2'),'Only displayed order facts leave the report');
select is(printavo_fetch_report('latest','fd181218-0000-4000-8000-000000000799')->'selected_run','null'::jsonb,'Unknown run does not silently show latest results');
select throws_ok($$select printavo_fetch_report('other')$$,'22023',null,'Unknown report period rejected');
select throws_ok($$select printavo_fetch_report('latest',null,0)$$,'22023',null,'Invalid pagination rejected');
select throws_ok($$select printavo_fetch_report('today',null,1,'invalid-zone')$$,'22023',null,'Invalid timezone rejected');
reset role;
set local role anon;
select throws_ok($$select printavo_fetch_report()$$,'42501',null,'Anonymous report execution revoked');
reset role;
select * from finish();
rollback;
