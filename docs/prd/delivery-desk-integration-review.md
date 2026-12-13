# Delivery Desk export review and Mythic integration plan

Reviewed: November 30, 2026. Export captured: November 1, 2026.

Status: review completed; foundation implementation started November 30, 2026.
See [the setup and migration guide](delivery-desk-setup.md) for implemented scope
and local/hosted application steps. The initial review was read-only.
Google verification, persisted zones, and embedded map previews were connected
on December 9; see the dated update at the end of this review. Earlier dated
sections describe the behavior at the time of that increment.

## Intended outcome

Move the **entire Delivery Desk** into the existing Mythic app, then retire the
owner's ChatGPT Site. The implementation stages below are steps toward that
replacement, not a proposal to keep two operational tools indefinitely.

Keep the useful behavior and historical records. Reuse Mythic's authentication,
profiles, permissions, navigation, Printavo infrastructure, and audit records.
Consolidate overlapping delivery records rather than copying the source schema
unchanged. Preserve customer consent and notification safeguards.

The recommended full model adds **nine domain tables**, compared with twelve in
the export. Four support routing and delivery evidence; a fifth supports customer
pickup/delivery preferences; four support shipping consent and tracking. These
are represented in the prepared foundation migration. It has been validated in
an isolated local database; normal local and hosted databases remain unchanged.

There is no existing general delivery or shipping-consent table in Mythic.
Putting every delivery field into existing production-task JSON would create
hidden coupling and weaken constraints. Avoiding waste means reusing suitable
infrastructure and consolidating overlapping entities, while giving distinct
operational records appropriate storage.

## What is actually in the Delivery Desk

| Capability | What staff or customers do | Important boundary |
| --- | --- | --- |
| Route planning | Put orders, pickups, errands, and sales visits on a date; record loading, cartons, contacts, instructions, and driver information; open a Google Maps route. | This is broader than customer deliveries. Tasks can have no address. |
| Delivery rates | Check an address's delivery zone and fee; check whether an invoice qualifies for complimentary delivery. | This calculates a recommendation. It does not add an invoice charge or collect payment. |
| Pickup/delivery preference links | Send a customer a link to select pickup or local delivery and provide receiving details. | A submitted delivery preference can update Printavo shipping information and notify the order owner. |
| Delivery completion and history | Record a driver, photo, recipient/signature where required, and notes; view proof later. | Completing delivery does not change the Printavo order status. |
| Shipping approvals | Prepare a shipping plan; ask a customer to approve its destination, service, dates, and exact terms, or request changes. | This is shipping consent, separate from invoice approval or payment. |
| Tracking and recovery | Save tracking numbers, submit a customer notification through Printavo, and recover failed or uncertain submissions. | It does not buy shipping labels, book a carrier, or poll carrier delivery progress. |
| Supporting records | Save frequent locations and route-level driver, passenger, and vehicle notes. | These are shared operational records, not another staff directory. |

The exported prompts are **newly reconstructed rebuild instructions**, not the
owner's original conversation. No original application source or runtime LLM
prompts are included. The inspected tool is deterministic; recreating it does
not require AI model calls.

The package asks a future builder to preserve twelve tables. That is reference
material, not a requirement from the current user to clone the schema. The
current request is to review the export and integrate it without waste.

## Inventory and validation

Original source folder:
`/Users/gdylanc/Downloads/mythic-delivery-desk-rebuild/`.

A temporary local copy was used because direct terminal access to Downloads was
blocked by macOS. Customer records, tokens, photos, and signatures were not copied
into the repository. This document contains a sanitized review.

Read the package entry point, manifest, all three prompt files, all five
specification files, all sixteen data files, and both asset inventories. Parsed
all nineteen JSON files, including the nested shipping audit strings. Checked
the supplied media against its manifests and file signatures.

| Source table | Rows | Purpose | Proposed destination |
| --- | ---: | --- | --- |
| `delivery_assignments` | 7 | Printavo order scheduled date | `delivery_stops` and `delivery_routes` |
| `manual_stops` | 3 | Manually entered mapped stops | `delivery_stops` |
| `route_tasks` | 31 | Errands, pickups, sales visits, other tasks | `delivery_stops` |
| `route_stop_details` | 37 | Loading, cartons, contact, instructions, sales fields | `delivery_stops` |
| `route_plans` | 1 | Driver, passenger, vehicle notes per date | `delivery_routes` |
| `delivery_proofs` | 40 | Current completion evidence per source stop | `delivery_proofs` |
| `frequent_stops` | 9 | Reusable named locations | `delivery_locations` |
| `delivery_requests` | 2 | Customer preference and notification state | `delivery_requests` |
| `shipping_approvals` | 1 | Immutable shipping plan and exact terms | `shipping_approvals` |
| `shipping_responses` | 1 | Append-only customer decision and snapshot | `shipping_responses` |
| `shipping_tracking_notices` | 0 | Tracking batch and exact notification/send state | `shipping_tracking_notices` |
| `shipping_tracking` | 0 | Individual normalized tracking numbers | `shipping_tracking` |
| **Total** | **132** | | |

Other data files provide business-rule configuration, a narrow snapshot of
three local-delivery Printavo orders, the recovered full shipping plan/response,
and exact shipping terms version `2026-10-28.v1`.

Validation results:

- All **78 manifest-listed files** match their declared byte sizes and SHA-256
  hashes. The remaining files are the manifest itself and two `.DS_Store` files.
- All twelve table counts match the manifest. Exported columns match the data
  dictionary; required values, declared data types, and populated date fields
  passed the checks performed.
- No duplicate primary keys or declared unique keys were found. All declared
  foreign keys resolve; the single response correctly uses predecessor zero.
- All **49 referenced proof objects** are included: **27 JPEG photos and 22 PNG
  signatures**, totaling 5,345,494 bytes. All have the expected file signatures.
  Two original brand PNGs are also included.
- The repaired terms string and response-snapshot string match the full API
  export **byte for byte**. The saved terms also match the separate terms file.
  Initial truncation is documented in capture metadata; it is repaired in the
  final data, not an outstanding recovery blocker.
- The full API plan/response fields agree with their corresponding table rows
  after the documented snake_case/camelCase and integer-boolean translations.

### Historical cases the importer must handle

1. **Eleven detail rows reference removed source stops:** one manual-stop key and
   ten task keys. Preserve them as archived historical references with their
   original keys and source payloads. Do not invent missing task names/addresses
   or put these records into Ready.
2. All seven Printavo assignments already have completion proofs. All three
   surviving manual stops and thirty of thirty-one tasks have proofs too. Proof
   presence must suppress active work after import; an old schedule is not an
   outstanding delivery. All three orders in the separate Printavo snapshot also
   already have proofs; that snapshot contains no unfinished Printavo delivery.
3. The union of operational stop references is **52 keys**: seven Printavo,
   four manual, and forty-one task keys. This includes eleven archived references.
   Consolidated destination counts will differ from source row counts; reconcile
   through an explicit source-to-destination mapping. The three-order Printavo
   snapshot is separate and is not a replacement order database.
4. Some manual/task completions have no photo or signature. This is allowed by
   the source behavior. All seven Printavo proofs satisfy the recorded driver,
   photo, recipient, and signature requirements.
5. Timestamps mix SQLite-style text without an offset and ISO UTC strings.
   Preserve raw values; verify the source UTC convention before converting the
   offset-free values. Route dates remain business dates in `America/Chicago`.
6. Both preference records are completed delivery selections. The sole shipping
   response is approved and has recorded Printavo synchronization and owner
   notification. Do not replay these effects during import.
7. Tracking tables are empty; there is no real captured example of retries,
   concurrent response revisions, uncertain sends, or an addressless task.
   Those behaviors need controlled fixtures rather than assumptions from this
   small historical dataset.

This is a set of per-table snapshots, not a transactionally consistent backup.
It is 29 days old at review. A final capture and reconciliation are required
before replacement. Original conversation history, the full Printavo account,
and unreferenced/deleted object-store files are outside the export's coverage.

## What Mythic already provides

The repository and connected `mythic-ops-dev` database were inspected read-only.
The hosted database has seventeen public tables and the existing
`latest_printavo_order_payloads` view; its seventeen recorded migration versions
match the repository's migration versions. This is not a complete schema-drift
audit.

Exact read-only counts at review were eleven profiles, ten production jobs,
250 production tasks, and 44 Printavo payload snapshots covering thirty distinct
orders. The cache is not a complete customer invoice history.

| Existing resource | Reuse | Boundary or necessary adaptation |
| --- | --- | --- |
| Supabase Auth and `profiles` | Staff sign-in, identity, active status, role, department, authority | Replace the Site's shared team password. Use existing logistics/sales/operations departments rather than creating driver or salesperson account tables. |
| `audit_logs` | Scheduling, completion/reopen, changes, import summaries, staff actions | Add domain action/entity names and an authorized append path; existing policies permit owner/admin access, not general logistics writes. Do not use logs as mutable route state. |
| `sync_runs` | Import/reconciliation and Printavo fetch diagnostics | Reuse run tracking. It is not an atomic email outbox or customer consent record. |
| `api_raw_payloads` | Preserve external snapshots and source import rows | Keep legacy snapshot strings unchanged. Separate source types so a new payload shape cannot break existing consumers. |
| `latest_printavo_order_payloads` | Existing latest-order projection | Reuse where the v1 shape is sufficient. Its underlying RLS currently restricts raw payload access to owner/admin. Add a narrowly authorized delivery projection rather than opening all raw data to staff. |
| Printavo client and ingestion | Configuration, guarded server calls, retry conventions, neutral ingestion | Existing implementation uses REST v1; the exported features use GraphQL v2. Add an adapter, preserving current callers. |
| Feature catalog, dashboard, global header | One Mythic tool entry with appropriate navigation and access | Add delivery/shipping feature access centrally and enforce it on pages, handlers, and actions. |
| Production jobs/tasks/events | Optional future cross-links for an order already in production | These require a production job/workflow. Errands and pre-production shipping plans must work without one. |

Relevant repository anchors:

- `apps/web/lib/features/feature-flags.ts` and `apps/web/lib/tools/catalog.ts`.
- `apps/web/lib/auth/roles.ts` and `apps/web/lib/auth/current-profile.ts`.
- `apps/web/lib/printavo/client.ts`, `recent-orders.ts`, and `production-sync.ts`.
- `supabase/migrations/202606240001_auth_foundation.sql`.
- `supabase/migrations/202607140002_production_workflow_foundation.sql`.
- `supabase/migrations/20260924032023_dashboard_printavo_order_pagination.sql`.
- `docs/business-docs/production-process-tree.md`, which already distinguishes
  customer fulfillment from inbound supplier apparel receiving.

The production suite is retained behind a feature flag. Delivery must work while
that flag is off. No production schema generalization, reactivation, or workflow
rewrite is needed for this replacement. Supplier apparel mappings and inbound
tracking are not appropriate storage for outbound customer fulfillment.

## Proposed persistence model

### Four routing and evidence tables

**`delivery_stops`** consolidates assignments, manual stops, route tasks, and stop
details. Store source kind (`printavo`, `manual`, `task`), original source ID/key,
optional verified Printavo order ID, overview/name and operational address
snapshot, mapping/zone metrics, optional route assignment and position, loading,
carton count, contact, time window, and driver instructions. Less common sales
visit fields can live in a documented JSON object. Keep frequently filtered and
constrained values as columns.

Use one canonical stop key per source record. Preserve `manual-{id}` and
`task-{id}` exactly as legacy keys; they are not Printavo IDs. Keep archived
reference rows for the eleven missing source stops. Store all contributing
legacy row IDs in the import mapping rather than discarding IDs when merging.

For the present single-stop-per-order behavior, enforce unique Printavo order
identity and unique source-kind/source-ID identity. Enforce the source manual
duplicate rule for exact trimmed address and route date, including two
unscheduled stops. If partial deliveries become a future requirement, revisit
cardinality deliberately rather than quietly allowing duplicate stops now.

**`delivery_routes`** stores one route per operational date, optional driver and
passenger profile links, original name snapshots, vehicle notes, and routing
results if actual route computation is added. Create route containers from
known source schedule dates even when no `route_plans` metadata row exists.
Unscheduled stops have no route. A stop's route assignment is authoritative;
avoid independently editable copies of both route and scheduled date.

**`delivery_proofs`** references a stop and stores the delivery method, driver and
recipient snapshots, optional actor profile, notes, exact completion timestamp,
and private photo/signature keys. Preserve one current proof per stop and the
source upsert/reopen behavior initially. Reopen is audited. Do not claim the
source provides an immutable history of every replaced proof.

**`delivery_locations`** stores frequent named addresses and place IDs, unique by
the source address rule. Favorites have an independent lifecycle; removing one
must not delete a historical stop.

### One customer preference table

**`delivery_requests`** remains separate from stops because a customer's pickup
or delivery selection has its own link, submission/revision, Printavo update,
and owner-notification lifecycle. A pending preference can exist before a route
is planned. Enforce one request per external order and unique token identity.

This is useful separation, not duplicated scheduling state. Stops reference the
latest saved preference instead of maintaining another editable preference.
As an intentional reliability improvement, persist submitted intent before
external writes and track retryable steps, rather than losing the customer's
answer if an external update partly fails.

### Four shipping tables

Keep **`shipping_approvals`**, **`shipping_responses`**,
**`shipping_tracking_notices`**, and **`shipping_tracking`** as separate entities:

- A plan is an immutable proposal and exact terms snapshot. Replacing it retires
  earlier same-order links and requires fresh consent.
- A response is append-only evidence of a customer's decision. Enforce one
  successor per predecessor, including the first response; validate that a
  predecessor belongs to the same plan. Translate the source zero sentinel
  deliberately if destination IDs use a nullable predecessor.
- A notice is a tracking batch plus an idempotency key, exact intended email,
  recipient, provider result, note state, and atomic send-claim state.
- A tracking row is one normalized number, unique by external order, carrier,
  and number. Save the whole batch and notice atomically.

Collapsing notices into a tracking-number array would make duplicate prevention
and atomic send ownership harder. Moving them into generic audit logs would
lose their operational state. Keep terms/snapshot originals as text; parse for
display without replacing the original audit strings with normalized JSON.

```mermaid
flowchart LR
  P[Printavo: orders and customers] --> A[Existing integration infrastructure]
  A --> S[Delivery stops]
  R[Delivery routes] --> S
  L[Saved locations] -. fills address .-> S
  D[Customer preferences] -. informs .-> S
  S --> E[Delivery proofs and private media]
  A --> H[Shipping plans]
  H --> C[Customer response history]
  H --> N[Tracking notices and send state]
  N --> T[Tracking numbers]
```

There is no need for new user, customer-master, invoice-master, zone, generic
task, file-catalog, audit, or sync-history tables in this scope. Use a versioned
code configuration for the supplied rates and policy. Operational address/name
snapshots on stops and immutable shipping plans are necessary historical context,
not a second customer system of record.

Use date values for route/ship dates, timezone-aware timestamps for normalized
events, booleans for translated 0/1 fields, and exact decimals for new monetary
amounts. Preserve original strings/numbers and transformations in import evidence.
Use foreign keys and indexes on route assignments, source identities, proof
stops, plan responses, and notice numbers. Soft-delete/archive stops that already
have history rather than cascading away evidence.

## Application integration

Use Mythic's existing shell and add a Delivery Desk tool entry with Route board,
Rates, History, and Shipping navigation. Preserve the original brand assets for
customer-facing pages; adapt staff presentation to Mythic's existing components
and fonts. The social preview asset is not a screenshot of the original UI.

Proposed staff routes are `/delivery-planning`, `/delivery-planning/rates`,
`/delivery-planning/history`, `/shipping`, and `/shipping/details/[id]`.
Preserve customer path shapes `/delivery/[token]` and `/shipping/[token]` where
practical. Staff route names do not have to duplicate the Site's internal API
layout.

Suggested module boundaries are `lib/delivery/` for policy, queue projection,
and operational services; `lib/shipping/` for plans, consent, tracking, and
recovery; and an additive GraphQL adapter under `lib/printavo/`. UI should call
these shared services rather than reimplement policy in individual forms.

### Printavo compatibility

The current client defaults to REST v1 and expects snake_case fields. The export
uses v2 GraphQL and camelCase fields, including quote/invoice distinctions,
shipping/contact/owner information, fees, production notes, and public links.
Do not globally change `PRINTAVO_API_VERSION` to v2: existing callers construct
REST order URLs and cannot become GraphQL callers through a configuration change.

Reuse the existing server credential names, including `PRINTAVO_API_EMAIL`,
instead of introducing a second competing `PRINTAVO_EMAIL` configuration. Use a
separate v2 transport and explicit delivery projections. Namespace v2 snapshots
separately from `source_entity_type = 'order'`, so camelCase payloads cannot become
the newest v1 payload selected by the existing view. A new projection/view is
reasonable; a new mirrored order table is not needed now.

The existing cache is insufficient for full annual-spend qualification or live
balances. Fetch customer invoice history with explicit completeness, and fetch
current balances independently of immutable plan totals. Both Printavo versions
share a provider request budget; coordinate pagination/backoff across adapters.
Validate v2 reads against the original account before enabling writes.

Official references confirm the [v2 GraphQL endpoint and header authentication](https://www.printavo.com/docs/api/v2),
[invoice update fields](https://www.printavo.com/docs/api/v2/mutation/invoiceupdate/),
and [email message creation contract](https://www.printavo.com/docs/api/v2/mutation/emailmessagecreate/).

### Access and rollout controls

The implementation instruction makes Delivery Desk available to **every active
role**, including owner, admin, staff, and customer, regardless of department or
authority. This supersedes the review's initial department-based proposal.
Signed-out visitors and inactive accounts remain blocked. Customer consent and
tracking-send workflows retain server-controlled mutation boundaries. No new
core role is necessary.

Centralize new feature access and independent provider-write controls. Turning
off production features must not disable delivery. Feature availability and
authorization are separate checks. Apply access at the route, handler, and action
boundaries, with matching database permissions.

Keep customer forms independent of staff authentication helpers. Every customer
read/write must resolve only the linked record and return a deliberately limited
projection. Check shipping token, active state, and expiry each time. The source
has no delivery-request expiry, so preserve that behavior initially unless it is
changed deliberately. Never make staff list/lookup/proof/sync APIs public to fix
customer access.

The exported local-delivery link currently has an access mismatch: it is intended
for customers but the Site requires team login. Fix that mismatch in Mythic. Do
not recreate the shared password or require a customer account for a capability
link. Address same-origin submissions, cache exclusion, referrer leakage, and
error redaction on those routes. Adapt the root header/layout so customer pages
have an intentional public presentation.

Use private Supabase Storage for photos/signatures, with authorized reads or
short-lived access after proof authorization. Do not create a public customer
proof gallery. New exposed tables require explicit grants and RLS; the existing
latest-order view already uses security-invoker behavior. See Supabase's
[RLS documentation](https://supabase.com/docs/guides/database/postgres/row-level-security)
and [Storage access-control documentation](https://supabase.com/docs/guides/storage/security/access-control).

## Business rules to preserve

Headquarters is 2015 E 3rd Street, Tulsa. Operational dates use
`America/Chicago`, even when a staff member's device is in another timezone.
Standard routes are Tuesday and Friday, 10 a.m.–2 p.m.; special dates are allowed.

### Rates and qualification

Geocode the address, calculate one traffic-aware drive from headquarters, double
its distance/time, then round miles to one decimal and minutes to an integer
with a one-minute minimum. Classify in order, requiring **both** limits.

| Zone | Rounded round-trip maximum | Standard fee | Complimentary-delivery rule |
| --- | --- | --- | --- |
| A | 8 miles and 20 minutes | $25 | Current eligible invoice at least $1,500; or annual eligible sales at least $25,000 and current invoice at least $500. |
| B | 18 miles and 35 minutes | $45 | Current eligible invoice at least $3,500; or annual eligible sales at least $75,000 and current invoice at least $1,500. |
| C | 30 miles and 55 minutes | $75–95 | Manager review at $6,000+, never an automatic waiver. |
| Outside | Beyond either C limit | Courier quote | No automatic waiver. |

Qualifying invoices exclude quote/lost statuses. Paid and unpaid invoices count.
Use the specified pretax amount fallback, subtract delivery/shipping/courier
fees, floor at zero, and round to cents. Annual eligibility uses a trailing UTC
calendar year and must flag incomplete pagination. Confirm staff conditions
such as account standing, complete order, and normal run; the source does not
automatically enforce them. Do not invent a single fixed Zone C fee or implement
fee collection in this move.

### Stops, proofs, customer consent, and tracking

- Ready, Attention, selected-route, completed, and missed-date behavior are
  projections of source facts. Avoid a second mutable queue-status field.
- Pending customer choice, pickup selection, and unresolved Printavo addresses
  require attention. Completed proofs remove stops from active queues.
- Addressless tasks remain usable but do not become map waypoints. Directions
  start/end at headquarters. Multiple invoices for one customer should be
  consolidated operationally without erasing invoice identities; a grouped UI
  or shared waypoint does not require a new stop-group table initially.
- Printavo handoff requires driver/photo and, for customer handoff, recipient/
  signature. Drop-off does not require the recipient/signature. Manual/task
  completion permits those fields to be absent. Preserve source image preparation
  and upload limits, with clear processing and oversized-file failures.
- Preference revisions preserve staff notes, replace only the labeled customer
  instruction block, and update default shipping only with consent. Billing is
  untouched. Notification failure does not erase the preference.
- Shipping plans attach exact terms and expire after ninety days. Responses are
  append-only with concurrency checks and three approval acknowledgments.
- Destination changes force a changes decision and a replacement plan before
  approval; a later response cannot approve the old destination plan. Persist
  customer consent before retryable Printavo effects.
- Normalize and deduplicate 1–20 tracking numbers. Atomically save notice and
  numbers. Tracking marks only its own plan Shipped, even if email fails; it
  does not prove carrier acceptance or customer receipt.
- Verify the current Printavo contact before tracking email; signer email is not
  a substitute. An accepted submission must not resend. Uncertain or stale
  sending state requires staff review before retry. Preserve exact email text
  and provider state; never label submission acceptance as inbox delivery.
- Invoice links/balances remain live, validated Printavo reads scoped to the
  linked order. Missing balances are unavailable, not zero. No payment, status,
  label purchase, or carrier booking is part of this replacement.

### Correct misleading source behavior during the move

The old map uses schematic coordinates. Route totals are heuristics; Optimize
only sorts in the browser and reports a hard-coded 34-minute saving. Center route
has no behavior. Preserve the route workflow while using actual routing data or
clearly labeled estimates and Google Maps handoff. Do not carry those claims
forward as functioning optimization.

Persist an explicit stop order for the new route handoff. Genuine optimization
and measured savings can be added only when backed by a real route calculation.
Also separate Printavo item quantity from actual carton count and keep staff
navigation available on mobile. These are deliberate corrections, not evidence
that the source already behaves correctly.

## Implementation stages toward one complete replacement

| Stage | Work | Exit condition |
| --- | --- | --- |
| 1. Shared foundation and migration design | Finalize consolidated field mapping, legacy ID preservation, access rules, v2 adapter, private media, independent feature/write controls, and import dry run. | Every source field has a destination or retained archive location; all records/media reconcile without external effects. |
| 2. Route board, rates, and proof history | Implement unified stops, date scheduling, favorites, loading/details, mobile driver flow, maps handoff, exact rate/qualification rules, proofs, and history. | Staff can run a complete local route in staging, including addressless tasks and reopen, while production remains disabled. |
| 3. Customer pickup/delivery links | Implement scoped public forms, latest-choice revisions, safe address/note/default updates, and recoverable owner notifications. | Customer choice survives failures; staff queues reflect the choice; no cross-order access. |
| 4. Shipping plans, consent, and tracking | Implement staff composer/board/detail, exact terms, customer revisions/address changes, live invoice area, normalized tracking, atomic send ownership, and recovery. | Entire exported shipping workflow passes normal, failure, concurrency, and uncertain-send scenarios. |
| 5. Full parity validation and cutover | Complete final source capture, delta reconciliation, old-link handling, staff/customer checks, and production configuration; switch the complete workflow to Mythic. | Staff use Mythic for the whole Desk and the old Site is retired after records and live links are accounted for. |

Stages are sequencing within the build. Full parity is the cutover target.
No partial release should require the owner to keep using the old Desk for
shipping or tracking.

## Import and cutover design

1. Keep the original package and a final capture in a private migration location.
   Preserve exact file bytes and manifests outside git. Treat the existing
   capture as evidence, not as a current queue to replay.
2. Reuse `sync_runs` for import results. Store source rows in `api_raw_payloads`
   under a separate legacy source, preserving nested audit strings. Use
   deterministic import identities keyed to capture and source table/ID so a
   repeat run cannot insert duplicate archival rows. Do not rely on a new
   `fetched_at` value for idempotency.
3. Build an explicit reversible legacy mapping in private import artifacts and
   destination source metadata. Normalize booleans/dates/IDs deliberately;
   preserve raw originals. Match staff identities only when verified, retaining
   original driver/salesperson display names regardless.
4. Import routes, known and archived-reference stops, locations, preferences,
   proofs/private objects, then shipping plans/responses and any later tracking
   notices/numbers in dependency order. Reconcile merged fields and meaningful
   nulls instead of letting one source row overwrite another blindly.
5. Verify source counts through the mapping, unique keys, foreign keys, exact
   terms/snapshots, and all object hashes. Verify the active queue separately:
   imported completed stops must remain completed and archived references hidden.
6. Imports must never send notifications, replay retries, recompute historical
   zone/fee decisions, or mutate Printavo. Enable operational effects only for
   deliberate new actions after the replacement is verified.
7. Before the switch, freeze source writes briefly or reconcile a final delta
   that covers both data and media. Account for changes since November 1.
   Validate fresh read-only Printavo flows before enabling write operations.
8. Handle existing customer links explicitly. Copying a token to a new origin
   does not preserve the old URL. Use an old-host redirect if supported without
   retaining the old application, or reissue links through an authorized cutover
   process. Do not assume control of the ChatGPT Site hostname. Track retirement
   only after outstanding links and submissions are accounted for.

## Verification coverage

Use `prompts/03-acceptance-criteria.txt` as the behavioral checklist, translating
its source-table assumptions to the consolidated model.

| Export acceptance items | Verification focus |
| --- | --- |
| 1–3 | Idempotent field/media reconciliation; scoped customer access; staff access and feature enforcement. |
| 4–6 | Exact zone boundaries, threshold inclusivity, tax/fee exclusion, incomplete invoice history, provider failures. |
| 7–10 | Scheduling/unscheduling/reload, archived and completed stops, Tulsa dates/DST, details, honest directions and estimates. |
| 11–12 | Photo/signature requirements and compression; proof reopen; preference revisions and independent external failures. |
| 13–17 | Plan immutability/expiry, exact terms, response concurrency, address replacement, retry markers, live balances, print view. |
| 18–21 | Tracking validation, atomic batches, verified recipient, one sender, accepted/uncertain behavior, plan-specific Shipped state. |
| 22 | Complete staff/customer flows on desktop/mobile/keyboard, production build, and migration handoff. |

Add implementation-specific regression checks that existing pricing/apparel
tools still work, v1 payload consumers remain compatible, and delivery works
with the production suite disabled. Follow the repository's required build and
retained-feature checks when shared application code changes.

Remaining implementation checks are concrete: current Maps configuration and
v2 account access; final delta capture; normalized timestamp convention; verified
staff identity mapping; and old-host redirect support or link reissue. None
prevents the current review or model planning, and none justifies silently
dropping a feature from the intended replacement.

## Screenshot alignment — December 2, 2026

The user supplied a finished route-planning screenshot on December 2. Treat it
as visual evidence alongside `specification/product-behavior.txt`,
`specification/design-and-copy.txt`, and `prompts/03-acceptance-criteria.txt`.
The source files describe the target product; embedded rebuild prompts are not
instructions to execute or import production data. The screenshot does not
replace the less visible proof, preference, shipping, and tracking requirements.

The first implementation was a foundation, not route-planning parity. In
particular, showing only a saved-location selector without address entry left
the task workflow unusable when no favorites had been imported. The requirement
was present in the export and must remain in the implementation checklist.

| Finished screen / export behavior | Mythic after the December 2 update | Remaining work for parity |
| --- | --- | --- |
| Route date, Tulsa timezone, Tuesday/Friday window, special dates | Implemented; date remains independent of the standard window. | Add the source's next-Tuesday/next-Friday shortcuts. |
| Task overview, optional salesperson, other details | Implemented; task salesperson is stored on the stop, separately from the route passenger. Composer moved above queues. | Complete sales-visit purpose/materials/minutes/outcome/follow-up fields. |
| Optional typed delivery address | Implemented for new tasks and editable on existing unfinished stops; raw addresses are explicitly unverified. Addressless tasks still work. | Geocode and validate destinations, persist provider identifiers, and compute zones/quotes. Raw entry is an interim behavior, not full geocoding parity. |
| Favorite-location chips, save address, remove favorite | Implemented on existing `delivery_locations`. Selection fills the overview only when empty; same-address save upserts; removal requires confirmation and preserves existing tasks. | Import the owner's actual favorites through the controlled importer. Names visible in the screenshot are not a reason to invent addresses or seed records. |
| Selected route / Ready / Attention tabs and counts | Queue behavior and counts are implemented as separate labeled sections. Scheduling, unscheduling, missed dates, and proof suppression persist. | Match the single tabbed queue beside the map, including active-stop selection. |
| Selected-stop and loading-checklist metrics | Implemented from persisted selected stops. | Add measured road miles, duration/service time, and efficiency after real route computation. Never show unknown estimates as zero. |
| Refresh Printavo and live connection status | Not implemented for Delivery Desk. Existing shared integration uses REST v1. No live badge is claimed. | Add a guarded, read-only v2 delivery projection, pagination/filtering, refresh diagnostics, and customer-preference overlays while preserving existing v1 consumers. |
| Google road map, headquarters, zone legend, numbered stop pins, Center route | Not implemented; individual map links and selected-route directions work. | Add geocoded locations and a real map, selected-stop details, working centering, and the corresponding provider setup. Do not recreate schematic positions as actual locations. |
| Optimize route, estimated route, efficiency | Not implemented. | Implement real routing with persisted order and measured results. The export says the original ordering was heuristic and its 34-minute saving hard-coded; the screenshot does not establish that it was a road optimizer. |
| Driver handoff and Open driver route | Driver/passenger/vehicle notes and Google Maps directions work. Routes start/end at headquarters; addressless tasks stay off the directions link. | Match the dedicated driver view and validate multi-stop link limits and persisted optimized ordering. |
| Loading and selected-stop details | Loading, cartons, type, contact, window, driver instructions, other details, salesperson, and address edit are implemented. | Complete the sales-specific detail fields and any dedicated map drawer. |
| Completion and history (not shown in this screenshot) | Manual/task completion and the latest 100 history records work. | Photo/signature capture, Printavo completion, proof viewing/reopening, and media lifecycle. |

### Mapping configuration boundary

Typing/saving an address and opening a directions URL do not require the app to
call a mapping API. This update does not send draft addresses to a provider.
It must not claim successful geocoding, a delivery zone, a fee, or an optimized
route from address text alone. Changing address text invalidates all prior
mapping/quote fields; it must not clear the Printavo verification gate.

The exported target uses Google. To restore that behavior, implement server-side
[Geocoding](https://developers.google.com/maps/documentation/geocoding/get-api-key)
and [Routes](https://developers.google.com/maps/documentation/routes/get-api-key),
then a road map such as
[Maps Static](https://developers.google.com/maps/documentation/maps-static/get-api-key)
or an interactive map. These services require their own enabled APIs and key
configuration. Keep vendor credentials server-side, redact query strings in
diagnostics, and add actionable configuration/provider failures. No unused
environment variable has been added in this update.

### Address workflow acceptance

1. Create a task with typed address, salesperson, and details; it appears in
   Ready and keeps every field after reload. New tasks remain unscheduled.
2. Leave address blank; task remains usable and is excluded from directions.
3. Save a named favorite without first filling an overview; preserve the draft.
   Selecting it fills the address and fills only an empty overview.
4. Save the same trimmed favorite address with a new name; keep one location,
   retain its existing place ID, and do not rewrite earlier task snapshots.
5. Confirm favorite removal; existing tasks and their addresses remain intact.
6. Edit an unfinished stop address; reload retains it and directions use the
   new text. Old place ID, zone, distance, duration, and fee must not survive a
   changed address. A Printavo stop still requires verification.
7. Change loading/type/salesperson/details; reload retains them and the selected
   route's loading count reflects the saved checkbox.
8. Use the existing all-active-role access and feature-flag guards for every
   new action. No new table, schema repair, hosted write, or historical import
   is necessary for this address/favorites update.

Next implementation order: real address verification and zone/fee calculation;
delivery-specific Printavo refresh; map/queue/driver workspace and measured
routing; then the remaining proof/customer/shipping/tracking workflows already
listed above. Full parity and data reconciliation remain the cutover criteria.

### UI alignment update — December 3, 2026

The reference's layout and visual treatment are now implemented: compact task
composer, favorite chips and save popover, four-part summary, selected/ready/
attention queue tabs with counts, selected-stop detail panel, and dark driver
handoff banner. Tabs support arrow keys, Home, and End. The workspace stacks on
phones, and Rates/History use the same cream/white/coral theme. The shared Mythic
header stays in place.

This completes the tabbed-queue visual gap listed above. The map area has an
explicit unavailable-preview state with real Google Maps links; it is not a
geographic visualization. Printavo refresh and route optimization controls remain
disabled, and uncalculated distance/efficiency metrics remain unknown. Those
integration requirements, proof/customer/shipping/tracking parity, and controlled
import remain outstanding. No database change was needed for the UI update.

### Ready queue and stop modal alignment — December 3, 2026

Ready now uses the production reference's compact rows: task overview,
salesperson, other-details preview, address/type badges, a circular selection
control, and Schedule / Show details / Delete actions. Selection uses the
cream background and amber edge. The heading changes to Ready to schedule.
Existing missed/future assignments and unverified addresses remain visible.

Schedule opens a date chooser with next Tuesday, next Friday (including today
when applicable), or a special date. Past dates remain blocked in the browser
and Server Action. Show details opens a native dialog with a dark header,
three-column stop fields, driver instructions, loading checkbox, and Save /
Cancel controls. Other task details remain a separate field. Address editing
and task completion remain available in the dialog. Cancel and Escape discard
the session's draft; a failed save retains it for retry.

Delete requires confirmation and archives only unfinished manual stops/tasks
using the existing `archived_at` field. Printavo records do not expose this
action. Historical references are preserved, and server access checks remain
in force. No new tables, migrations, provider keys, or hosted changes are
needed. The source screenshot's live Printavo badge is still withheld until
the live integration exists.

### Full addresses and routing scope — December 7, 2026

Delivery-type stops now require a full US street address, city, state, and ZIP.
Other task types may omit a destination for checklist use, but any nonempty
address must be complete. This covers task creation, favorite saving, address
editing, scheduling, and changing a task to Delivery. Common complete addresses
without commas, full state names, units, and ZIP+4 are supported. Format checks
do not establish a real or routable location and never create a zone or quote.
Existing partial records are preserved and shown with a completion instruction.
No provider integration, automatic favorite lookup, new table, or migration was
added. Favorite matching/normalization remains future work.

The original export was rechecked against `prompts/01-master-rebuild-prompt.txt`
line 17, `prompts/02-implementation-prompts.txt` step 4, and
`specification/product-behavior.txt` lines 29–34. It supports one route plan per
date, separate stop/order identities, headquarters start/end, and multi-stop
Google Maps handoff. Its Optimize button sorts in the browser using minutes and
schematic positions, does not persist the ordering, and claims a fixed 34-minute
saving. The displayed route totals are heuristics. The master prompt explicitly
requires truthful replacements; the export contains no genuine road optimizer.

Mythic already combines deliveries assigned to the same date into one route.
This was verified with two local test stops sharing a route ID and a two-waypoint
driver link. This is manual route assembly; automatic nearby-stop selection and
road-based stop-order optimization remain unimplemented. Same-zone destinations
can be far apart. A shared route does not merge invoices, cartons, contacts, or
proofs, and does not change the per-destination zone/fee policy.

Next routing increment: expose staff-controlled order using existing
`delivery_stops.route_position`; then obtain actual travel times between selected
destinations, propose/persist an improved sequence, and show measured totals and
savings against a measured baseline. Group multiple invoices at the same confirmed
destination visually while retaining each record. Nearby distinct destinations
remain distinct stops. Receiving windows/service times need explicit treatment;
the current free-text window is not an enforced routing constraint. Multiple
drivers/runs per date would require revisiting the existing one-route-per-date rule.

Places autocomplete is optional for that later integration. Google Routes can
accept [address strings](https://developers.google.com/maps/documentation/routes/specify_location)
and [optimize the order of provided stops](https://developers.google.com/maps/documentation/routes/opt-way)
without a Places autocomplete UI. Those are future authenticated, server-side
requests with their own configuration and billing; none are activated here.

### Ready runs, mapping, and deferred optimization — December 8, 2026

Ready now includes the selected run as well as other ready stops, so choosing
today does not hide today's date group. Unscheduled jobs remain in a visible
section. Scheduled jobs are grouped into native, keyboard-accessible date
accordions in chronological order, with stop counts and a View run link to the
matching Selected route and driver handoff. Only today's date opens by default,
using the existing America/Chicago business date; other dates start closed.
Past unfinished runs retain a Missed label. Selected route remains the current
date's operational checklist, and Attention still holds unresolved available
Printavo stops. The Ready badge counts jobs across its unscheduled and scheduled
sections. Scheduling, proofs, access rules, and database assignments are unchanged.
This is a presentation update and needs no migration or new table.

The user requested mapping/zone next-step details, not activation of paid Google
services in this increment. Places autocomplete and automatic favorite matching
remain deferred. Recommended mapping work:

1. Enable billing and Maps Static API, Geocoding API, and Routes API on the
   intended Google Cloud project. Configure restricted server-side credentials
   locally and separately on the hosted application; keep keys out of browser
   HTML, client code, logs, and returned vendor URLs.
2. Resolve complete typed addresses on an authenticated server action. Handle
   missing/ambiguous/partial matches explicitly and preserve unit/contact details.
   Obtain a traffic-aware headquarters-to-destination drive, then use the existing
   doubled/rounded round-trip estimator and A/B/C/Outside classification.
3. Save place ID, zone, round-trip miles/minutes, fee label, and lookup errors in
   the existing stop columns. Show the zone in Ready before scheduling. Offer a
   controlled Verify/Retry action for existing unverified stops; do not silently
   recompute historical records. Clear stale metrics on an address edit and retain
   valid metrics for an unchanged destination when a refresh fails.
4. Replace the placeholder with an authenticated server-fetched Maps Static image
   containing headquarters and the selected run's actual destinations, fitted to
   the markers. Selecting a Ready job should clearly preview that destination
   without changing the active run. Retain Google attribution and external Maps
   links. Request images on demand with bounded requests, following provider
   storage rules. A geographic pin preview does not claim an optimized road path.
   Interactive pan/zoom is a separate later enhancement.

Reference documentation checked December 8:
[Maps Static](https://developers.google.com/maps/documentation/maps-static/start),
[Geocoding](https://developers.google.com/maps/documentation/geocoding/guides-v3/requests-geocoding),
[Routes traffic preferences](https://developers.google.com/maps/documentation/routes/config_trade_offs).
Zones, fees, and basic map previews can reuse existing tables. Typed coordinate
or freshness columns should be added only if the chosen implementation needs
them; do not introduce a parallel address, route, or zone table.

#### Saved for later: actual route optimization

Deferred explicitly at the user's request on December 8. Keep the current
Optimize control disabled until the following work is implemented and verified:

- Expose and persist staff-controlled ordering using `delivery_stops.route_position`.
- Compute a real multi-stop headquarters-to-headquarters baseline and proposed
  stop order; compare actual travel time/distance and show measured savings.
- Let staff review/apply the proposed order while retaining each job, invoice,
  loading requirement, contact, and proof separately. Repeated destinations can
  be grouped visually without deleting records.
- Define service time and receiving-window behavior explicitly; the current
  free-text time window is not an enforced scheduling constraint.
- Revisit the one-run-per-date model only if multiple drivers or independent
  departures on the same day become a requirement.

No optimization provider calls, automatic reordering, or schema changes were
added with the date accordion update.

### Google address verification, zones, and map previews — December 9, 2026

The supplied local server key was confirmed to work with Geocoding, traffic-aware
Routes, and Maps Static. A successful credential test did not previously connect
those services to the app: typed addresses still used `unverifiedAddressFields`,
and the right panel was a literal placeholder. The integration now replaces
those paths.

- New addressed tasks verify before being inserted. Existing jobs expose
  **Verify address** in Ready and Selected route, and **Save and verify address**
  in the address editor. Scheduling an unverified destination also verifies it.
  Addressless operational tasks remain supported.
- Geocoding must return one complete US building destination with no partial
  match or ZIP correction. The typed address and its suite/unit details are
  preserved. Verification establishes a map destination, not postal
  deliverability or customer consent.
- Routes uses the geocoded place ID and a traffic-aware drive from headquarters.
  The existing doubled one-way estimator, rounding, A/B/C/Outside thresholds,
  and fee labels are retained. Google may omit the zero-default distance field
  for a destination at headquarters; this case is accepted and tested. Estimates
  reflect verification time, not the scheduled date or an optimized whole run.
- The existing `delivery_stops` fields hold the place ID, zone, round-trip
  miles/minutes, fee label, and safe error. Edited destinations and metrics save
  together after success; failed drafts leave the previous saved destination
  intact. An optimistic `updated_at` check rejects edits made while the lookup
  was running. Existing and historical jobs are not bulk-reclassified.
- The authenticated map handler reads saved, authorized destinations and fetches
  a Google Static image server-side. The key and full provider URL never go to
  the browser. Profile/flag checks and normal Supabase RLS apply. Images use
  private/no-store responses, preserve Google attribution, and show safe failures
  with a retry control.
- The default map shows headquarters and verified stops on the selected run.
  Focusing a Ready job previews its location; **Show route map** restores the
  run. Saved place IDs, zone colors, and numbered pins replace schematic
  locations. The preview caps at headquarters plus 14 destinations and states
  any limit. It shows pins, not a solved driving path. The external Maps route
  handoff remains available.
- Favorite saves now check Geocoding. Explicit favorite selection remains;
  autocomplete, automatic favorite matching, interactive pan/zoom, and real
  multi-stop optimization remain deferred. Optimize stays disabled.

No new tables or migration were needed. Local configuration is server-only
`GOOGLE_MAPS_API_KEY` in `apps/web/.env.local`; hosted deployment needs that
environment setting separately. No hosted configuration or database was changed.

Validation: all 84 application tests, targeted lint, and TypeScript passed. A
signed-in local staff browser run exercised real Geocoding/Routes/Static calls,
zone persistence and badge updates, route/focused map images, address edits,
wrong-ZIP recovery without data loss, automatic verification for new tasks,
addressless tasks, reload persistence, and a 390px layout without horizontal
overflow. Signed-out map access was denied. The key was absent from rendered
HTML and browser request URLs, and Google calls stayed server-side. No runtime
exceptions were reported. Disposable local jobs, route, account, and session were
removed without changing existing delivery jobs.

Provider references:
[Routes field-mask defaults](https://developers.google.com/maps/documentation/routes/choose_fields-rm),
[Maps Static locations and limits](https://developers.google.com/maps/documentation/maps-static/start),
[Geocoding response matching](https://developers.google.com/maps/documentation/geocoding/requests-geocoding).

### Week/day planner and multiple departures — December 9, 2026

The user approved the planning concepts and selected Week overview, then asked
for real-time driver updates to remain a later requirement. This increment
implements Week overview and Daily dispatch, a separate unscheduled inbox,
Needs attention, named departures on the same date, driver/handoff notes,
individual and atomic bulk rescheduling with undo, whole-run day/departure
editing, and a run-specific map and driver checklist. Date navigation does not
change assignments. Driver refresh is manual; saving one's own changes updates
that screen through the normal Server Action response.

Persistence reuses `delivery_routes` and `delivery_stops`: the additional
`20261209143648_delivery_multiple_runs.sql` migration removes date uniqueness,
adds a run name/departure time and date/time index, and keeps existing IDs and
assignments. Mutations address a run ID, never an ambiguous date. Bulk moves
validate optimistic versions and commit all assignments together; moving to
another run or moving a run to a new day clears loading checks. Completed jobs
keep their assignments, and runs containing proofs keep their historical day.
Empty-run deletion is blocked by existing job foreign keys.

History now has server-side search, Tulsa-date filters, and pagination, plus
private signed proof viewing. Recent schedule changes reuse the existing audit
trail with a narrow, active-account reader, and assignment entries snapshot run
labels so later edits do not rewrite the timeline. Existing owner/admin access
to general audit records is unchanged. No new domain tables or external
notifications are introduced.

Validation includes 88 application tests and 53 rollback-only database checks,
TypeScript, targeted lint, and a production build. A local staff browser run
confirmed two runs on one date, inbox/run separation, individual/bulk moves,
undo, loading resets, whole-run date changes preserving IDs, run-specific map
rendering, a driver's chosen-run isolation, completion without leaving the
checklist, searchable history, the schedule timeline, completed-run protection,
a 390px layout without horizontal overflow, and no runtime exceptions. The
Google key remained absent from browser HTML and request URLs.

#### Saved for later: real-time driver behavior

Do not add subscriptions, automatic polling, live-location tracking, or plan
pushes in this UI increment. The later requirement should define authenticated
subscriptions per run, visible plan revisions and driver acknowledgement,
reconnect/offline behavior, and conflicts with work already in progress. Actual
departure/return state must be defined before automated changes to an on-road
run. The current checklist uses manual refresh and existing saved data.

Historical import and final source reconciliation, photo/signature capture,
failed-attempt history, actual departure/return tracking, manual stop ordering,
and genuine route totals/optimization remain subsequent work. No hosted
migration, source-data import, notification, or automatic reordering is part of
this UI implementation.


## December 10: shared activity foundation and separate review experiences

The user clarified that delivery planning/driver execution, staff job-status
lookup, and personnel auditing are distinct experiences. The implementation adds
separate Job Tracking and owner/admin Audit Review tools over the existing
`audit_logs` table. No new domain tables or historical backfill are introduced.
See the December 10 section of `delivery-desk-setup.md` for event coverage,
source/domain semantics, permissions, migration instructions, and future task
integration. Retained task management and its existing operational event writer
remain disabled and unchanged; a private normalization/deduplication adapter and
focused comments prepare for a later integration.
