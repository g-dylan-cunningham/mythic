begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select no_plan();
insert into auth.users(id,email) values
 ('fd181218-0000-4000-8000-000000000001','order-author-a@example.invalid'),
 ('fd181218-0000-4000-8000-000000000002','order-author-b@example.invalid'),
 ('fd181218-0000-4000-8000-000000000003','order-customer@example.invalid'),
 ('fd181218-0000-4000-8000-000000000004','order-inactive@example.invalid');
update profiles set full_name='Order author A' where id='fd181218-0000-4000-8000-000000000001';
update profiles set role='customer' where id='fd181218-0000-4000-8000-000000000003';
update profiles set is_active=false where id='fd181218-0000-4000-8000-000000000004';
insert into api_raw_payloads(source,source_entity_type,source_entity_id,payload) values
 ('printavo','order','889181218','{"id":889181218,"visual_id":"COMMENT-QA"}'),
 ('printavo','order','889181219','{"id":889181219,"visual_id":"OTHER-QA"}');
select ok((select relrowsecurity from pg_class where oid='public.order_comments'::regclass),'Comments enforce RLS');
select ok((select not prosecdef from pg_proc where oid='public.order_comments_page(bigint,integer)'::regprocedure),'Comments wrapper is invoker');
select ok((select not prosecdef from pg_proc where oid='public.order_activity_page(bigint,integer,boolean)'::regprocedure),'Activity wrapper is invoker');
set local role authenticated;
select set_config('request.jwt.claim.sub','fd181218-0000-4000-8000-000000000001',true);
select is((select count(*)::int from api_raw_payloads),0,'Staff still cannot read raw Printavo data');
insert into order_comments(id,printavo_order_id,body) values('fd181218-0000-4000-8000-000000000101',889181218,'  Keep this internal comment body out of audit metadata.  ');
select is((select author_user_id::text from order_comments where id='fd181218-0000-4000-8000-000000000101'),'fd181218-0000-4000-8000-000000000001','Author derived from signed-in identity');
select is((select author_name from order_comments where id='fd181218-0000-4000-8000-000000000101'),'Order author A','Author name captured from profile');
select is((select body from order_comments where id='fd181218-0000-4000-8000-000000000101'),'Keep this internal comment body out of audit metadata.','Body trimmed');
select is(jsonb_array_length(order_comments_page(889181218)->'comments'),1,'Order works without a delivery or production job');
select throws_ok($$insert into order_comments(printavo_order_id,body,author_user_id) values(889181218,'Spoof','fd181218-0000-4000-8000-000000000002')$$,'42501',null,'Cannot supply another author');
select throws_ok($$insert into order_comments(printavo_order_id,body,created_at) values(889181218,'Spoof',now()-interval '1 year')$$,'42501',null,'Cannot forge creation time');
select throws_ok($$insert into order_comments(printavo_order_id,body) values(889181218,E' \n\t ')$$,'23514',null,'Blank comments rejected at DB boundary');
select throws_ok($$insert into order_comments(printavo_order_id,body) values(889181218,repeat('x',4001))$$,'23514',null,'Oversized comments rejected');
select throws_ok($$insert into order_comments(printavo_order_id,body) values(889181299,'Unknown order')$$,'42501',null,'Cannot invent an order by commenting');
select throws_ok($$update order_comments set printavo_order_id=889181219 where id='fd181218-0000-4000-8000-000000000101'$$,'42501',null,'Cannot move comments between orders');
select throws_ok($$delete from order_comments where id='fd181218-0000-4000-8000-000000000101'$$,'42501',null,'Discussion cannot be silently deleted');
select set_config('request.jwt.claim.sub','fd181218-0000-4000-8000-000000000002',true);
select is(jsonb_array_length(order_comments_page(889181218)->'comments'),1,'Another internal employee can read discussion');
update order_comments set body='Attempted overwrite' where id='fd181218-0000-4000-8000-000000000101';
select is((select body from order_comments where id='fd181218-0000-4000-8000-000000000101'),'Keep this internal comment body out of audit metadata.','Other authors cannot edit the comment');
insert into order_comments(printavo_order_id,body) values(889181219,'Other order secret fixture');
select ok(not (order_comments_page(889181218)::text like '%Other order secret fixture%'),'Comments isolated by exact order ID');
select set_config('request.jwt.claim.sub','fd181218-0000-4000-8000-000000000001',true);
create temp table old_comment_version as select updated_at,created_at from order_comments where id='fd181218-0000-4000-8000-000000000101';
update order_comments set body='Corrected comment' where id='fd181218-0000-4000-8000-000000000101';
select ok((select edited_at is not null and updated_at>created_at from order_comments where id='fd181218-0000-4000-8000-000000000101'),'Own edits get an edited timestamp');
select is((select created_at from order_comments where id='fd181218-0000-4000-8000-000000000101'),(select created_at from old_comment_version),'Editing preserves original creation time');
update order_comments set body='Stale overwrite' where id='fd181218-0000-4000-8000-000000000101' and updated_at=(select updated_at from old_comment_version);
select is((select body from order_comments where id='fd181218-0000-4000-8000-000000000101'),'Corrected comment','Stale optimistic version does not overwrite');
select is((select count(*)::int from jsonb_array_elements(order_activity_page(889181218,1,false)->'events') e where e->>'category'='comments'),2,'Creation and edit appear in order activity');
select is(order_activity_page(889181218,1,false)#>>'{events,0,category}','comments','Events carry a category for future filters');
select ok(not(order_activity_page(889181218)::text like '%Corrected comment%'),'Comment body not duplicated into activity');
insert into delivery_routes(id,delivery_date,run_name) values('fd181218-0000-4000-8000-000000000201',current_date+1,'Order activity QA');
insert into delivery_stops(id,source_kind,source_id,printavo_order_id,overview,stop_type,route_id)
 values('fd181218-0000-4000-8000-000000000301','printavo','889181218',889181218,'Order activity QA','delivery','fd181218-0000-4000-8000-000000000201');
update delivery_routes set driver_name='QA driver' where id='fd181218-0000-4000-8000-000000000201';
select ok(not exists(select 1 from jsonb_array_elements(order_activity_page(889181218,1,false)->'events') e where e->>'category'='delivery'),'Delivery events excluded when feature is disabled');
select is((select count(*)::int from jsonb_array_elements(order_activity_page(889181218,1,true)->'events') e where e->>'category'='delivery'),2,'Order activity includes delivery and related run changes once');
select ok(exists(select 1 from jsonb_array_elements(order_activity_page(889181218,1,true)->'events') e
  where e->>'action'='delivery.job_created' and e#>'{metadata,changes,overview,before}'='null'::jsonb),'Delivery field changes retain explicit null previous values');
select ok(not(order_activity_page(889181219,1,true)::text like '%Order activity QA%'),'Activity excludes other orders');
select throws_ok($$select order_comments_page(889181218,0)$$,'22023',null,'Comments validate page bounds');
select throws_ok($$select order_activity_page(889181218,10001,true)$$,'22023',null,'Activity validates page bounds');
insert into order_comments(printavo_order_id,body) select 889181218,'Pagination fixture '||n from generate_series(1,26) n;
select is(jsonb_array_length(order_comments_page(889181218,1)->'comments'),25,'Comments are paginated');
select is((order_comments_page(889181218,1)->>'hasMore')::boolean,true,'Next comments page indicated without full count');
select is(jsonb_array_length(order_comments_page(889181218,2)->'comments'),2,'Remaining comments on second page');
select is((order_comments_page(889181218,2)->>'hasMore')::boolean,false,'Last comments page identified');
select set_config('request.jwt.claim.sub','fd181218-0000-4000-8000-000000000003',true);
select is((select count(*)::int from order_comments),0,'Customers cannot read internal comments');
select throws_ok($$select order_comments_page(889181218)$$,'42501',null,'Customers cannot call comments reader');
select throws_ok($$select order_activity_page(889181218)$$,'42501',null,'Customers cannot call order activity');
select throws_ok($$insert into order_comments(printavo_order_id,body) values(889181218,'Customer attempt')$$,'42501',null,'Customers cannot post');
select set_config('request.jwt.claim.sub','fd181218-0000-4000-8000-000000000004',true);
select is((select count(*)::int from order_comments),0,'Inactive employees cannot read comments');
select throws_ok($$select order_comments_page(889181218)$$,'42501',null,'Inactive employees cannot read via RPC');
select throws_ok($$insert into order_comments(printavo_order_id,body) values(889181218,'Inactive attempt')$$,'42501',null,'Inactive employees cannot post');
reset role;
select ok(not exists(select 1 from audit_logs where domain='orders' and metadata::text like '%Corrected comment%'),'Audit records omit bodies');
set local role anon;
select throws_ok($$select order_comments_page(889181218)$$,'42501',null,'Anonymous comments execution revoked');
select throws_ok($$select order_activity_page(889181218)$$,'42501',null,'Anonymous activity execution revoked');
select throws_ok($$select * from order_comments$$,'42501',null,'Anonymous table access revoked');
reset role;
select * from finish();
rollback;
