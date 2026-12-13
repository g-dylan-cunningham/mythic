-- A restricted delivery projection of the existing saved Printavo snapshots.
-- Raw payloads remain owner/admin-only; no tables, vendor calls, or task writes.
create function delivery_private.saved_printavo_orders(p_order_id bigint default null)
returns table(order_id bigint,visual_id text,customer_name text,overview text,address text,status_name text,due_date text,salesperson_name text,fetched_at timestamptz,job_id uuid,job_status text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from public.profiles where id=auth.uid() and is_active and role in ('owner','admin','staff')) then
    raise exception 'Internal account required' using errcode='42501';
  end if;
  if p_order_id is not null and (p_order_id<1 or p_order_id>9007199254740991) then
    raise exception 'Invalid order' using errcode='22023';
  end if;
  return query
  with latest as (
    select distinct on (r.source_entity_id) r.source_entity_id::bigint as order_id,r.payload,r.fetched_at
    from public.api_raw_payloads r
    where r.source='printavo' and r.source_entity_type='order'
      and r.source_entity_id ~ '^[1-9][0-9]{0,14}$'
      and (p_order_id is null or r.source_entity_id=p_order_id::text)
    order by r.source_entity_id,r.fetched_at desc,r.id desc
  )
  select l.order_id,left(coalesce(nullif(l.payload->>'visual_id',''),l.order_id::text),100),
    left(coalesce(nullif(btrim(shipping.a->>'company_name'),''),nullif(btrim(l.payload#>>'{customer,company}'),''),
      nullif(btrim(l.payload#>>'{customer,name}'),''),nullif(btrim(l.payload#>>'{customer,full_name}'),''),nullif(btrim(shipping.a->>'customer_name'),''),'Printavo customer'),500),
    left(nullif(btrim(l.payload->>'order_nickname'),''),500),
    case when nullif(btrim(shipping.a->>'address1'),'') is null then null else
      left(concat_ws(', ',nullif(btrim(shipping.a->>'address1'),''),nullif(btrim(shipping.a->>'address2'),''),
        nullif(btrim(shipping.a->>'city'),''),nullif(btrim(concat_ws(' ',coalesce(nullif(btrim(shipping.a->>'state_iso'),''),nullif(btrim(shipping.a->>'state'),'')),nullif(btrim(shipping.a->>'zip'),''))),''),
        nullif(btrim(shipping.a->>'country'),'')),800) end,
    left(coalesce(l.payload#>>'{orderstatus,name}','Unknown status'),150),left(l.payload->>'due_date',30),
    left(nullif(btrim(l.payload#>>'{user,name}'),''),150),l.fetched_at,s.id,
    case when s.id is null then null when p.id is not null then 'completed' when s.archived_at is not null then 'archived' when s.loaded then 'loaded' when s.route_id is not null then 'scheduled' else 'unscheduled' end
  from latest l
  left join lateral (
    select a from jsonb_array_elements(case when jsonb_typeof(l.payload->'order_addresses_attributes')='array' then l.payload->'order_addresses_attributes' else '[]'::jsonb end) with ordinality as addresses(a,position)
    where lower(btrim(a->>'name')) in ('customer shipping','shipping') order by position limit 1
  ) shipping on true
  left join public.delivery_stops s on s.printavo_order_id=l.order_id
  left join public.delivery_proofs p on p.stop_id=s.id
  order by l.fetched_at desc,l.order_id desc limit 501;
end;
$$;
revoke all on function delivery_private.saved_printavo_orders(bigint) from public,anon,authenticated;
grant execute on function delivery_private.saved_printavo_orders(bigint) to authenticated;

create function public.delivery_saved_printavo_orders(p_order_id bigint default null)
returns table(order_id bigint,visual_id text,customer_name text,overview text,address text,status_name text,due_date text,salesperson_name text,fetched_at timestamptz,job_id uuid,job_status text)
language sql stable security invoker set search_path='' as $$
  select * from delivery_private.saved_printavo_orders(p_order_id);
$$;
revoke all on function public.delivery_saved_printavo_orders(bigint) from public,anon,authenticated;
grant execute on function public.delivery_saved_printavo_orders(bigint) to authenticated;
comment on function public.delivery_saved_printavo_orders(bigint) is 'Allowlisted saved-order delivery fields for active internal staff. No raw payloads or vendor requests.';
notify pgrst,'reload schema';
