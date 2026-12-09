-- Delivery Desk foundation. Schema only: no operational import or vendor calls.
-- Four overlapping source tables become delivery_stops. Existing identity,
-- audit_logs, sync_runs and api_raw_payloads remain the shared infrastructure.
create schema delivery_private;
revoke all on schema delivery_private from public;
grant usage on schema delivery_private to authenticated, service_role;

create function delivery_private.active_account()
returns boolean language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and is_active
  );
$$;
revoke all on function delivery_private.active_account() from public, anon;
grant execute on function delivery_private.active_account() to authenticated, service_role;

create table public.delivery_routes (
  id uuid primary key default gen_random_uuid(),
  delivery_date date not null unique,
  driver_profile_id uuid references public.profiles(id) on delete set null,
  driver_name text,
  salesperson_profile_id uuid references public.profiles(id) on delete set null,
  salesperson_name text,
  vehicle_notes text,
  legacy jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.delivery_stops (
  id uuid primary key default gen_random_uuid(),
  source_kind text not null check (source_kind in ('printavo', 'manual', 'task')),
  source_id text not null check (length(btrim(source_id)) > 0),
  stop_key text generated always as (
    case when source_kind = 'printavo' then source_id else source_kind || '-' || source_id end
  ) stored unique,
  printavo_order_id bigint unique check (printavo_order_id > 0),
  visual_id text,
  overview text,
  customer_name text,
  other_details text,
  address text,
  place_id text,
  zone text check (zone in ('A', 'B', 'C', 'Outside')),
  round_trip_miles numeric(10,1) check (round_trip_miles >= 0),
  round_trip_minutes integer check (round_trip_minutes >= 1),
  fee_label text,
  address_error text,
  route_id uuid references public.delivery_routes(id) on delete restrict,
  route_position integer check (route_position >= 0),
  stop_type text not null default 'errand' check (stop_type in ('delivery', 'pickup', 'errand', 'sales')),
  loaded boolean not null default false,
  carton_count integer check (carton_count >= 0),
  item_quantity integer check (item_quantity >= 0),
  time_window text,
  contact_name text,
  contact_phone text,
  driver_instructions text,
  salesperson_name text,
  sales_details jsonb not null default '{}'::jsonb check (jsonb_typeof(sales_details) = 'object'),
  archived_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  legacy jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_kind, source_id),
  unique (route_id, route_position),
  check (
    (source_kind = 'printavo' and printavo_order_id is not null and source_id = printavo_order_id::text)
    or (source_kind <> 'printavo' and printavo_order_id is null)
  ),
  check (archived_at is not null or nullif(btrim(overview), '') is not null),
  check (route_id is not null or route_position is null)
);
create unique index delivery_manual_address_route_idx
  on public.delivery_stops (btrim(address), route_id) nulls not distinct
  where source_kind = 'manual' and archived_at is null;
create index delivery_stops_route_idx on public.delivery_stops(route_id, created_at);
create index delivery_stops_created_by_idx on public.delivery_stops(created_by);
create index delivery_routes_driver_idx on public.delivery_routes(driver_profile_id);
create index delivery_routes_salesperson_idx on public.delivery_routes(salesperson_profile_id);

create table public.delivery_locations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  address text not null unique check (address = btrim(address) and length(address) >= 6),
  place_id text,
  legacy jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.delivery_proofs (
  id uuid primary key default gen_random_uuid(),
  stop_id uuid not null unique references public.delivery_stops(id) on delete restrict,
  visual_id text,
  customer_name text not null,
  address text not null default '',
  delivery_method text not null check (delivery_method in ('customer', 'dropoff', 'manual')),
  delivery_person_name text,
  recipient_name text,
  notes text,
  photo_key text,
  signature_key text,
  completed_by uuid references public.profiles(id) on delete set null,
  delivered_at timestamptz not null default now(),
  legacy jsonb not null default '{}'::jsonb
);
create index delivery_proofs_delivered_idx on public.delivery_proofs(delivered_at desc);
create index delivery_proofs_actor_idx on public.delivery_proofs(completed_by);

create function delivery_private.validate_proof()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if exists (select 1 from public.delivery_stops where id = new.stop_id and source_kind = 'printavo') then
    if new.delivery_method not in ('customer', 'dropoff')
      or nullif(btrim(new.delivery_person_name), '') is null
      or nullif(btrim(new.photo_key), '') is null then
      raise exception 'Printavo completion requires a driver, photo and handoff method.' using errcode = '23514';
    end if;
    if new.delivery_method = 'customer' and (
      nullif(btrim(new.recipient_name), '') is null or nullif(btrim(new.signature_key), '') is null
    ) then
      raise exception 'Customer handoff requires a recipient and signature.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function delivery_private.validate_proof() from public, anon, authenticated;
create trigger delivery_proof_validation before insert or update on public.delivery_proofs
for each row execute function delivery_private.validate_proof();

create table public.delivery_requests (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  order_id bigint not null unique check (order_id > 0),
  order_type text not null check (order_type in ('Invoice', 'Quote')),
  visual_id text not null,
  customer_id text not null,
  customer_name text not null,
  status text not null default 'pending' check (status in ('pending', 'completed')),
  selection text check (selection in ('delivery', 'pickup')),
  address text,
  place_id text,
  zone text check (zone in ('A', 'B', 'C', 'Outside')),
  miles numeric(10,1) check (miles >= 0),
  minutes integer check (minutes >= 1),
  standard_fee text,
  recommendation text,
  contact_name text,
  phone text,
  instructions text,
  save_default boolean not null default false,
  printavo_updated boolean not null default false,
  printavo_error text,
  salesperson_email text,
  notification_sent_at timestamptz,
  notification_error text,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  legacy jsonb not null default '{}'::jsonb,
  check (status <> 'completed' or (selection is not null and submitted_at is not null))
);

create table public.shipping_approvals (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  order_id bigint not null check (order_id > 0),
  order_type text not null check (order_type in ('Invoice', 'Quote')),
  visual_id text not null,
  customer_name text not null,
  order_summary text not null,
  order_total numeric(14,2),
  address text not null,
  contact_name text,
  contact_phone text,
  carrier text not null,
  service text not null,
  planned_ship_date date not null,
  estimated_arrival date,
  requested_in_hands_date date,
  staff_notes text,
  terms_version text not null,
  terms_snapshot text not null check (jsonb_typeof(terms_snapshot::jsonb) = 'object'),
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '90 days'),
  legacy jsonb not null default '{}'::jsonb,
  unique (id, order_id),
  check (expires_at > created_at),
  check (estimated_arrival is null or estimated_arrival >= planned_ship_date)
);
create unique index shipping_approvals_active_order_idx on public.shipping_approvals(order_id) where active;
create index shipping_approvals_created_idx on public.shipping_approvals(created_at desc);
create index shipping_approvals_creator_idx on public.shipping_approvals(created_by);

create table public.shipping_responses (
  id uuid primary key default gen_random_uuid(),
  approval_id uuid not null references public.shipping_approvals(id) on delete restrict,
  supersedes_response_id uuid,
  decision text not null check (decision in ('approved', 'changes', 'expedited')),
  signer_name text not null,
  signer_title text,
  signer_email text not null,
  customer_notes text,
  requested_in_hands_date date,
  snapshot text not null check (jsonb_typeof(snapshot::jsonb) = 'object'),
  submitted_at timestamptz not null default now(),
  printavo_synced_at timestamptz,
  printavo_error text,
  notification_sent_at timestamptz,
  notification_error text,
  legacy jsonb not null default '{}'::jsonb,
  unique (approval_id, id),
  unique nulls not distinct (approval_id, supersedes_response_id),
  foreign key (approval_id, supersedes_response_id)
    references public.shipping_responses(approval_id, id) on delete restrict,
  check (supersedes_response_id is null or supersedes_response_id <> id)
);
create index shipping_responses_history_idx on public.shipping_responses(approval_id, submitted_at desc);
create index shipping_responses_predecessor_idx on public.shipping_responses(supersedes_response_id);

create table public.shipping_tracking_notices (
  id uuid primary key default gen_random_uuid(),
  request_key uuid not null unique,
  approval_id uuid not null,
  order_id bigint not null,
  carrier text not null check (carrier in ('UPS', 'FedEx', 'USPS', 'DHL', 'Other')),
  customer_message text,
  recipient_email text,
  subject text,
  email_body text,
  status text not null default 'pending' check (status in ('pending', 'sending', 'accepted', 'failed', 'uncertain')),
  provider_status text,
  provider_message_id text,
  started_at timestamptz,
  accepted_at timestamptz,
  error text,
  printavo_note_at timestamptz,
  printavo_note_error text,
  created_at timestamptz not null default now(),
  legacy jsonb not null default '{}'::jsonb,
  unique (id, order_id, carrier),
  foreign key (approval_id, order_id) references public.shipping_approvals(id, order_id) on delete restrict,
  check (status <> 'accepted' or (provider_message_id is not null and accepted_at is not null))
);
create index shipping_tracking_notices_plan_idx on public.shipping_tracking_notices(approval_id, created_at);
create index shipping_tracking_notices_order_idx on public.shipping_tracking_notices(order_id);

create table public.shipping_tracking (
  id uuid primary key default gen_random_uuid(),
  order_id bigint not null,
  notice_id uuid not null,
  carrier text not null,
  number text not null check (number ~ '^[A-Z0-9]{5,50}$'),
  created_at timestamptz not null default now(),
  legacy jsonb not null default '{}'::jsonb,
  unique (order_id, carrier, number),
  foreign key (notice_id, order_id, carrier)
    references public.shipping_tracking_notices(id, order_id, carrier) on delete restrict
);
create index shipping_tracking_notice_idx on public.shipping_tracking(notice_id);

-- Audit evidence cannot be edited into a different plan/decision. Only lifecycle
-- and external-recovery fields may change after creation.
create function delivery_private.protect_shipping_evidence()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_table_name = 'shipping_approvals' then
    if (to_jsonb(new) - array['active', 'created_by']) is distinct from (to_jsonb(old) - array['active', 'created_by'])
      or (new.created_by is distinct from old.created_by and new.created_by is not null) then
      raise exception 'Create a replacement shipping plan to change its contents.' using errcode = '23514';
    end if;
  elsif (to_jsonb(new) - array['printavo_synced_at', 'printavo_error', 'notification_sent_at', 'notification_error'])
    is distinct from (to_jsonb(old) - array['printavo_synced_at', 'printavo_error', 'notification_sent_at', 'notification_error']) then
    raise exception 'Shipping response evidence is append-only.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function delivery_private.protect_shipping_evidence() from public, anon, authenticated;
create trigger shipping_plan_immutable before update on public.shipping_approvals
for each row execute function delivery_private.protect_shipping_evidence();
create trigger shipping_response_immutable before update on public.shipping_responses
for each row execute function delivery_private.protect_shipping_evidence();

-- Every active app role is included, as requested. Signed-out and inactive
-- accounts are denied. Public customer capability endpoints are not opened here.
do $$
declare table_name text;
begin
  foreach table_name in array array['delivery_routes', 'delivery_stops', 'delivery_locations', 'delivery_proofs',
    'delivery_requests', 'shipping_approvals', 'shipping_responses', 'shipping_tracking_notices', 'shipping_tracking']
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', table_name);
    execute format('grant select on public.%I to authenticated', table_name);
    execute format('grant all on public.%I to service_role', table_name);
    execute format('create policy delivery_account_read on public.%I for select to authenticated using ((select delivery_private.active_account()))', table_name);
  end loop;
  foreach table_name in array array['delivery_routes', 'delivery_stops', 'delivery_locations', 'delivery_proofs']
  loop
    execute format('grant insert, update, delete on public.%I to authenticated', table_name);
    execute format('create policy delivery_account_insert on public.%I for insert to authenticated with check ((select delivery_private.active_account()))', table_name);
    execute format('create policy delivery_account_update on public.%I for update to authenticated using ((select delivery_private.active_account())) with check ((select delivery_private.active_account()))', table_name);
    execute format('create policy delivery_account_delete on public.%I for delete to authenticated using ((select delivery_private.active_account()))', table_name);
  end loop;
end;
$$;

-- Trigger-only access to existing audit_logs avoids broadening that table's
-- owner/admin permissions. No complete row, link token, or email body is logged.
create function delivery_private.audit_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare before_row jsonb; after_row jsonb;
begin
  if tg_op <> 'INSERT' then before_row := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then after_row := to_jsonb(new); end if;
  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'delivery_desk.' || lower(tg_op), tg_table_name,
    coalesce(after_row ->> 'id', before_row ->> 'id'),
    jsonb_build_object('previous_route_id', before_row -> 'route_id', 'route_id', after_row -> 'route_id'));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function delivery_private.audit_change() from public, anon, authenticated;

do $$
declare table_name text;
begin
  foreach table_name in array array['delivery_routes', 'delivery_stops', 'delivery_locations'] loop
    execute format('create trigger delivery_updated_at before update on public.%I for each row execute function public.set_updated_at()', table_name);
  end loop;
  foreach table_name in array array['delivery_routes', 'delivery_stops', 'delivery_locations', 'delivery_proofs',
    'delivery_requests', 'shipping_approvals', 'shipping_responses', 'shipping_tracking_notices', 'shipping_tracking'] loop
    execute format('create trigger delivery_audit after insert or update or delete on public.%I for each row execute function delivery_private.audit_change()', table_name);
  end loop;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('delivery-proofs', 'delivery-proofs', false, 8388608, array['image/jpeg', 'image/png', 'image/webp']);
-- Only referenced proof media can be read by active app accounts. Upload and
-- cleanup will use a validated server workflow; no blanket object writes.
create policy delivery_referenced_proof_read on storage.objects for select to authenticated
using (bucket_id = 'delivery-proofs' and (select delivery_private.active_account())
  and exists (select 1 from public.delivery_proofs p where p.photo_key = name or p.signature_key = name));

comment on table public.delivery_stops is 'Unified Printavo assignments, manual stops, route tasks and stop details; independent of production workflows.';
comment on table public.shipping_responses is 'Immutable customer response evidence; exact snapshot text retained, external recovery fields mutable.';
comment on schema delivery_private is 'Non-exposed Delivery Desk policy and trigger functions.';
