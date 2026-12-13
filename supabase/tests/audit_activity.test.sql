begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
insert into auth.users(id,email) values
 ('fc000000-0000-4000-8000-000000000001','audit-staff@example.invalid'),
 ('fc000000-0000-4000-8000-000000000002','audit-owner@example.invalid'),
 ('fc000000-0000-4000-8000-000000000003','audit-customer@example.invalid');
update public.profiles set full_name='Audit Staff' where id='fc000000-0000-4000-8000-000000000001';
update public.profiles set role='owner' where id='fc000000-0000-4000-8000-000000000002';
update public.profiles set role='customer' where id='fc000000-0000-4000-8000-000000000003';
insert into public.apparel_vendor_line_mappings(printavo_order_id,printavo_line_item_id,source_style_number,source_color,vendor_key,vendor_style_id,vendor_part_number,vendor_brand_name,vendor_style_name,vendor_color,match_source)
values(999999999999,1,'Fixture','White','ss','1','1','Fixture','Fixture','White','vendor_catalog');
set local role authenticated;
select set_config('request.jwt.claim.sub','fc000000-0000-4000-8000-000000000001',true);
select set_config('request.headers','{"x-mythic-source":"delivery_desk","x-mythic-action-id":"fc000000-0000-4000-8000-000000000099"}',true);
insert into public.delivery_routes(id,delivery_date,run_name) values
 ('fc000000-0000-4000-8000-000000000101','2099-12-11','Audit Morning'),
 ('fc000000-0000-4000-8000-000000000102','2099-12-11','Audit Afternoon');
insert into public.delivery_stops(id,source_kind,source_id,overview,route_id,loaded) values
 ('fc000000-0000-4000-8000-000000000201','task','audit-fixture-one','Audit Fixture 100%_literal','fc000000-0000-4000-8000-000000000101',true),
 ('fc000000-0000-4000-8000-000000000202','task','audit-fixture-two','Audit Fixture Two','fc000000-0000-4000-8000-000000000101',true);
select is((public.tracking_delivery_jobs('Audit Fixture','','1')->>'count')::int,2,'Tracking finds unfinished jobs');
select is((public.tracking_delivery_jobs('100%_literal','','1')->>'count')::int,1,'Search treats percent and underscore literally');
select is((public.tracking_delivery_jobs('Audit Fixture','completed','1')->>'count')::int,0,'Completed filter excludes active jobs');
select is((public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->>'action'),'delivery.job_created','Creation is in job timeline');
select ok(not (public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->'metadata'->'changes' ? 'address'),'Creation omits unchanged empty fields');
select is((select count(*)::int from public.audit_logs),0,'Staff cannot browse general audit logs');
select throws_ok($$select public.review_audit_activity()$$,'42501',null,'Staff cannot call company audit reader');
select throws_ok($$select public.tracking_delivery_jobs('', '', 0)$$,'22023',null,'Invalid page rejected');
select throws_ok($$select * from audit_private.activity_events$$,'42501',null,'Private task adapter is inaccessible to staff');
update public.delivery_stops set address='123 Main St, Tulsa, OK 74103' where id='fc000000-0000-4000-8000-000000000201';
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->>'action','delivery.address_added','Address addition is named');
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->'metadata'->'changes'->'address'->'before','null'::jsonb,'Added-field diffs retain an explicit null previous value');
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->'metadata'->'changes'->'address'->>'after','123 Main St, Tulsa, OK 74103','New address retained');
update public.delivery_stops set address='456 Main St, Tulsa, OK 74103' where id='fc000000-0000-4000-8000-000000000201';
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->'metadata'->'changes'->'address'->>'before','123 Main St, Tulsa, OK 74103','Previous address retained');
create temporary table counts as select (public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->>'count')::int as n;
update public.delivery_stops set address=address where id='fc000000-0000-4000-8000-000000000201';
select is((public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->>'count')::int,(select n from counts),'Unchanged saves produce no event');
update public.delivery_stops set place_id='fixture-place',zone='A',round_trip_miles=2,round_trip_minutes=8,address_error=null where id='fc000000-0000-4000-8000-000000000201';
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->>'action','delivery.address_verified','Verification becomes a semantic event');
select lives_ok($$select public.delivery_move_jobs((select jsonb_agg(jsonb_build_object('id',id,'route_id','fc000000-0000-4000-8000-000000000102','updated_at',updated_at)) from public.delivery_stops where id::text like 'fc000000-%'))$$,'Bulk move works with audit capture');
select matches(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->'metadata'->>'reason','Loading cleared','Move explains loading reset');
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->>'source_surface','delivery_desk','Planner source recorded');
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->>'group_id',public.tracking_delivery_job('fc000000-0000-4000-8000-000000000202')->'events'->0->>'group_id','Bulk effects share group ID');
update public.delivery_stops set loaded=true where id::text like 'fc000000-%';
select lives_ok($$select public.delivery_edit_run(id,updated_at,'2099-12-12',run_name,departure_time,driver_name,salesperson_name,vehicle_notes) from public.delivery_routes where id='fc000000-0000-4000-8000-000000000102'$$,'Run reschedule audited atomically');
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->>'actor_type','system','Automatic loading reset is attributed to system');
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->'metadata'->>'initiator_name','Audit Staff','Initiating employee preserved separately');
select ok(exists(select 1 from jsonb_array_elements(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events') e where e->>'action'='delivery.run_rescheduled'),'Job timeline includes run changes for members at event time');
select set_config('request.headers','{"x-mythic-source":"driver_checklist"}',true);
-- Clear transaction-local run-reset context, as a separate HTTP request would.
select set_config('mythic.loading_reset_run','',true);
update public.delivery_stops set loaded=true where id='fc000000-0000-4000-8000-000000000201';
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->>'action','delivery.job_loaded','Driver loading event recorded');
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->>'source_surface','driver_checklist','Driver source distinguished');
insert into public.delivery_proofs(stop_id,customer_name,address,delivery_method,notes) values ('fc000000-0000-4000-8000-000000000201','Audit Fixture One','456 Main St, Tulsa, OK 74103','manual','Received at desk');
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'job'->>'status','completed','Completion immediately updates current status');
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')->'events'->0->>'action','delivery.job_completed','Completion appears in same timeline');
update public.delivery_stops set archived_at=now(),route_id=null where id='fc000000-0000-4000-8000-000000000202';
select is((public.tracking_delivery_jobs('Audit Fixture','archived',1)->>'count')::int,1,'Archived work remains searchable');
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000202')->'events'->0->>'action','delivery.job_archived','Archival is explicit');
insert into public.delivery_stops(id,source_kind,source_id,printavo_order_id,overview) values ('fc000000-0000-4000-8000-000000000203','printavo','999999999999','999999999999','Audit apparel order');
select ok((public.tracking_delivery_job('fc000000-0000-4000-8000-000000000203')->'events'->0->'related_domains') @> '["apparel"]','Order-related event has related apparel domain');
insert into public.delivery_stops(id,source_kind,source_id,printavo_order_id,overview) values ('fc000000-0000-4000-8000-000000000204','printavo','999999999998','999999999998','Audit unclassified order');
select ok(not (public.tracking_delivery_job('fc000000-0000-4000-8000-000000000204')->'events'->0->'related_domains') @> '["apparel"]','An order ID alone does not invent an apparel relationship');
select set_config('request.headers','{}',true);
update public.delivery_stops set carton_count=2 where id='fc000000-0000-4000-8000-000000000203';
select is(public.tracking_delivery_job('fc000000-0000-4000-8000-000000000203')->'events'->0->>'source_surface','unknown','Direct changes never invent a source');
select set_config('request.jwt.claim.sub','fc000000-0000-4000-8000-000000000002',true);
select lives_ok($$select public.review_audit_activity()$$,'Owner can review company activity');
select ok((public.review_audit_activity('Audit apparel',null, 'apparel')->>'count')::int>0,'Audit domain filter includes related domains');
select ok(not exists(select 1 from jsonb_array_elements(public.review_audit_activity('Audit Fixture')->'events') e where e->'metadata' ? 'photo_key'),'Review never returns media paths');
select set_config('request.jwt.claim.sub','fc000000-0000-4000-8000-000000000003',true);
select throws_ok($$select public.tracking_delivery_jobs()$$,'42501',null,'Customers cannot search internal jobs');
select throws_ok($$select public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201')$$,'42501',null,'Customers cannot read another job timeline');
select throws_ok($$select public.review_audit_activity()$$,'42501',null,'Customers cannot read company activity');
reset role;
update public.profiles set is_active=false where id='fc000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','fc000000-0000-4000-8000-000000000001',true);
select throws_ok($$select public.tracking_delivery_jobs()$$,'42501',null,'Inactive staff cannot read tracking');
reset role;
select ok(not has_function_privilege('anon','public.tracking_delivery_jobs(text,text,integer)','execute'),'Anonymous tracking execution revoked');
select ok(not has_function_privilege('anon','public.review_audit_activity(text,uuid,text,text,timestamp with time zone,timestamp with time zone,integer)','execute'),'Anonymous audit execution revoked');
select ok(not has_table_privilege('authenticated','public.audit_logs','update'),'Application cannot rewrite audit records');
select ok(not has_table_privilege('authenticated','public.audit_logs','truncate'),'Application cannot truncate audit history');
select ok(exists(select 1 from audit_private.activity_events where record_source='production_job_events') or not exists(select 1 from public.production_job_events),'Private adapter includes retained task history without modifying it');
select set_config('request.jwt.claim.sub','fc000000-0000-4000-8000-000000000002',true);
-- An audit failure must roll back the business mutation as well.
create function pg_temp.reject_fixture_event() returns trigger language plpgsql as $$
begin
  if new.metadata->>'label'='Audit rollback sentinel' then raise exception 'audit fixture rejected' using errcode='23514'; end if;
  return new;
end;
$$;
create trigger audit_fixture_failure before insert on public.audit_logs for each row execute function pg_temp.reject_fixture_event();
select throws_ok($$update public.delivery_stops set overview='Audit rollback sentinel' where id='fc000000-0000-4000-8000-000000000203'$$,'23514','audit fixture rejected','Audit failure rejects the business mutation');
select is((select overview from public.delivery_stops where id='fc000000-0000-4000-8000-000000000203'),'Audit apparel order','Rejected audit leaves the job unchanged');
drop trigger audit_fixture_failure on public.audit_logs;
-- Preserve existing task events; a future mirrored audit record replaces only
-- its normalized representation, without counting the source event twice.
insert into public.audit_logs(action,entity_type,entity_id,domain,metadata)
select 'production.task_assigned','production_jobs',e.production_job_id::text,'production',jsonb_build_object('production_event_id',e.id)
from public.production_job_events e order by e.created_at,e.id limit 1;
select ok(not exists(select 1 from audit_private.activity_events v where v.record_source='production_job_events' and exists(select 1 from public.audit_logs a where a.metadata->>'production_event_id'=v.id::text)),'Private combined reader deduplicates mirrored production events');
select ok((public.tracking_delivery_job('fc000000-0000-4000-8000-000000000201',2)->'events')='[]'::jsonb,'Timeline pagination does not repeat events');
insert into public.delivery_requests(id,order_id,order_type,visual_id,customer_id,customer_name,printavo_error)
values('fc000000-0000-4000-8000-000000000301',999999999997,'Invoice','Audit-1','audit-customer','Audit request','https://example.invalid/?api_key=DO_NOT_AUDIT');
select ok(not exists(select 1 from public.audit_logs where entity_id='fc000000-0000-4000-8000-000000000301' and metadata::text like '%DO_NOT_AUDIT%'),'Vendor error URLs and credentials never enter audit metadata');
select is((select metadata->'changes'->'has_printavo_error'->>'after' from public.audit_logs where entity_id='fc000000-0000-4000-8000-000000000301'),'true','Vendor error state remains auditable without the raw message');
select * from finish();
rollback;
