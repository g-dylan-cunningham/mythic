-- Internal order discussion is independent of production jobs and deliveries.
-- Readers expose only this order's comments/activity; raw Printavo RLS stays put.
create schema order_private;
revoke all on schema order_private from public, anon, authenticated;
grant usage on schema order_private to authenticated;

create function order_private.can_access_order(p_order_id bigint)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null
    and exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_active and p.role in ('owner','admin','staff'))
    and exists(select 1 from public.api_raw_payloads r where r.source='printavo' and r.source_entity_type='order' and r.source_entity_id=p_order_id::text);
$$;
revoke all on function order_private.can_access_order(bigint) from public,anon,authenticated;
grant execute on function order_private.can_access_order(bigint) to authenticated;

create table public.order_comments (
  id uuid primary key default gen_random_uuid(),
  printavo_order_id bigint not null check(printavo_order_id between 1 and 9007199254740991),
  author_user_id uuid references public.profiles(id) on delete set null,
  author_name text not null,
  body text not null check(char_length(body) between 1 and 4000 and body ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  edited_at timestamptz
);
create index order_comments_order_time_idx on public.order_comments(printavo_order_id,created_at desc,id desc);
create index order_comments_author_idx on public.order_comments(author_user_id);
alter table public.order_comments enable row level security;
revoke all on public.order_comments from public,anon,authenticated;
grant select on public.order_comments to authenticated;
grant insert(id,printavo_order_id,body) on public.order_comments to authenticated;
grant update(body) on public.order_comments to authenticated;
create policy "Internal staff read comments on saved orders" on public.order_comments for select to authenticated
  using(order_private.can_access_order(printavo_order_id));
create policy "Internal staff add their own order comments" on public.order_comments for insert to authenticated
  with check(author_user_id=(select auth.uid()) and order_private.can_access_order(printavo_order_id));
create policy "Authors edit their own order comments" on public.order_comments for update to authenticated
  using(author_user_id=(select auth.uid()) and order_private.can_access_order(printavo_order_id))
  with check(author_user_id=(select auth.uid()) and order_private.can_access_order(printavo_order_id));

create function order_private.prepare_comment() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    if not order_private.can_access_order(new.printavo_order_id) then raise exception 'Internal saved-order access required' using errcode='42501'; end if;
    new.author_user_id:=auth.uid();
    select coalesce(nullif(btrim(p.full_name),''),'Staff member') into new.author_name from public.profiles p where p.id=auth.uid();
    new.created_at:=clock_timestamp(); new.updated_at:=new.created_at; new.edited_at:=null;
  elsif new.body is distinct from old.body then
    new.updated_at:=clock_timestamp(); new.edited_at:=new.updated_at;
  end if;
  new.body:=btrim(new.body);
  return new;
end;
$$;
revoke all on function order_private.prepare_comment() from public,anon,authenticated;
create trigger order_comment_context before insert or update on public.order_comments for each row execute function order_private.prepare_comment();

alter table public.audit_logs drop constraint audit_domain_known;
alter table public.audit_logs add constraint audit_domain_known check(domain is null or domain in ('delivery','apparel','production','tasks','accounts','shipping','orders'));
alter table public.audit_logs drop constraint audit_related_domains_known;
alter table public.audit_logs add constraint audit_related_domains_known check(related_domains <@ array['delivery','apparel','production','tasks','accounts','shipping','orders']::text[]);
create index audit_logs_order_time_idx on public.audit_logs((metadata->>'order_id'),created_at desc,id desc) where event_version=1;

create function order_private.audit_comment() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and new.body is not distinct from old.body then return new; end if;
  insert into public.audit_logs(action,entity_type,entity_id,domain,event_version,metadata)
  values(case when tg_op='INSERT' then 'orders.comment_created' else 'orders.comment_edited' end,
    'order_comments',new.id::text,'orders',1,
    jsonb_build_object('label',case when tg_op='INSERT' then 'Internal comment added' else 'Internal comment edited' end,
      'order_id',new.printavo_order_id::text,'comment_id',new.id));
  -- Comment bodies are discussion records, never duplicated into immutable logs.
  return new;
end;
$$;
revoke all on function order_private.audit_comment() from public,anon,authenticated;
create trigger order_comment_audit after insert or update on public.order_comments for each row execute function order_private.audit_comment();

create function order_private.read_comments(p_order_id bigint,p_page integer default 1)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; more boolean;
begin
  if not order_private.can_access_order(p_order_id) then raise exception 'Internal saved-order access required' using errcode='42501'; end if;
  if p_page is null or p_page not between 1 and 10000 then raise exception 'Invalid page' using errcode='22023'; end if;
  with chunk as materialized (
    select c.id,c.printavo_order_id,c.author_user_id,c.author_name,c.body,c.created_at,c.updated_at,c.edited_at
    from public.order_comments c where c.printavo_order_id=p_order_id order by c.created_at desc,c.id desc limit 26 offset (p_page-1)*25
  ), page as (select * from chunk order by created_at desc,id desc limit 25)
  select coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from page),'[]'),(select count(*)>25 from chunk) into result,more;
  return jsonb_build_object('comments',result,'hasMore',more,'page',p_page);
end;
$$;
revoke all on function order_private.read_comments(bigint,integer) from public,anon,authenticated;
grant execute on function order_private.read_comments(bigint,integer) to authenticated;
create function public.order_comments_page(p_order_id bigint,p_page integer default 1)
returns jsonb language sql stable security invoker set search_path='' as $$ select order_private.read_comments(p_order_id,p_page); $$;
revoke all on function public.order_comments_page(bigint,integer) from public,anon,authenticated;
grant execute on function public.order_comments_page(bigint,integer) to authenticated;

create function order_private.read_activity(p_order_id bigint,p_page integer default 1,p_include_delivery boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; more boolean;
begin
  if not order_private.can_access_order(p_order_id) then raise exception 'Internal saved-order access required' using errcode='42501'; end if;
  if p_page is null or p_page not between 1 and 10000 or p_include_delivery is null then raise exception 'Invalid page' using errcode='22023'; end if;
  with matching as (
    select a.* from public.audit_logs a where a.event_version=1
      and (a.domain='orders' and a.entity_type='order_comments' or p_include_delivery and a.domain='delivery')
      and a.metadata->>'order_id'=p_order_id::text
    union
    select a.* from public.audit_logs a join public.delivery_stops s on s.printavo_order_id=p_order_id
      and (a.metadata->>'job_id'=s.id::text or a.metadata->'job_ids' @> jsonb_build_array(s.id))
      where p_include_delivery and a.event_version=1 and a.domain='delivery'
  ), chunk as materialized (
    select a.id,a.created_at,a.action,a.source_surface,a.actor_type,a.group_id,a.domain,a.related_domains,
      case when a.domain='orders' then 'comments' else 'delivery' end as category,
      jsonb_strip_nulls(jsonb_build_object('label',a.metadata->'label','job_id',a.metadata->'job_id','order_id',p_order_id::text,
        'comment_id',a.metadata->'comment_id','actor_name',a.metadata->'actor_name','actor_department',a.metadata->'actor_department',
        'initiator_name',a.metadata->'initiator_name','reason',a.metadata->'reason','visual_id',a.metadata->'visual_id',
        'previous_run_label',a.metadata->'previous_run_label','next_run_label',a.metadata->'next_run_label'))
        -- Preserve explicit null before/after values inside field changes.
        ||case when jsonb_typeof(a.metadata->'changes')='object' then jsonb_build_object('changes',a.metadata->'changes') else '{}'::jsonb end as metadata
    from matching a order by a.created_at desc,a.id desc limit 26 offset (p_page-1)*25
  ), page as (select * from chunk order by created_at desc,id desc limit 25)
  select coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from page),'[]'),(select count(*)>25 from chunk) into result,more;
  return jsonb_build_object('events',result,'hasMore',more,'page',p_page);
end;
$$;
revoke all on function order_private.read_activity(bigint,integer,boolean) from public,anon,authenticated;
grant execute on function order_private.read_activity(bigint,integer,boolean) to authenticated;
create function public.order_activity_page(p_order_id bigint,p_page integer default 1,p_include_delivery boolean default false)
returns jsonb language sql stable security invoker set search_path='' as $$ select order_private.read_activity(p_order_id,p_page,p_include_delivery); $$;
revoke all on function public.order_activity_page(bigint,integer,boolean) from public,anon,authenticated;
grant execute on function public.order_activity_page(bigint,integer,boolean) to authenticated;

comment on table public.order_comments is 'Internal comments keyed to saved Printavo order identity, independent of delivery and retained production workflows.';
notify pgrst,'reload schema';
