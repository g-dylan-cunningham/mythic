# Delivery Desk foundation setup

Foundation implemented November 30, 2026. Address workflow updated December 2, 2026.
Full-address requirements updated December 7, 2026.
Ready date groups updated December 8, 2026.
Google verification, zone calculation, and map previews connected December 9, 2026.

December 9 verification: all 84 application tests, TypeScript, targeted lint,
and the production build passed. A signed-in local staff browser run verified
real Google lookups, persisted zones/metrics, route and focused-stop map images,
address edits, preservation of the saved destination after a wrong ZIP, automatic
verification on task creation, addressless tasks, reload persistence, and a 390px
layout without horizontal overflow. Signed-out map access was denied; the key
was absent from browser HTML/URLs and Google requests stayed server-side. No
runtime exceptions occurred. Disposable local records/account were removed.

December 8 verification: all 71 existing application tests, TypeScript, targeted
Delivery Desk lint, and the production build passed. A signed-in local staff
browser check verified today's default-open group, other dates closed, two jobs
sharing a date, the visible unscheduled section, native Enter-key toggling,
View run navigation to the two-stop December 11 route, and retention of the
selected run in Ready. The 390px viewport had no horizontal overflow and the
browser reported no runtime exceptions. Temporary local QA jobs, route, and
account were removed; existing delivery assignments were not changed.

## Current scope

- Delivery Desk entry in the shared Tools menu and dashboard.
- Server-side `deliveryDesk` feature flag, **on by default**.
- Access for all active roles: owner, admin, staff, and customer. Department and
  authority do not limit this tool. Signed-out and inactive accounts are denied.
- Route board with Tulsa dates, Ready/Attention/selected queues, direct optional
  task addresses, address editing on existing stops, per-task salesperson/type/
  details, favorite-location save/reuse/confirmed removal, scheduling/unscheduling,
  loading/carton/contact/instruction editing, loading progress,
  route driver/passenger/vehicle notes, Google Maps handoff,
  manual/task completion, and the latest 100 completions.
- Delivery-rate policy reference and tested zone/date/directions helpers.
- Google verification when saving a destination, an explicit **Verify address**
  action for existing stops, persisted round-trip estimates and zones, and a
  server-fetched Google road map with verified destination pins.
- Ready jobs grouped into scheduled-date accordions, including the selected
  run, with stop counts and View run links. Today (Tulsa time) opens by default;
  other dates start closed. Unscheduled jobs remain visible above the date groups.
- Nine-table schema with RLS, explicit grants, private proof storage, audit
  triggers, immutable shipping evidence, and key uniqueness/foreign keys.

This starts the full replacement described in
[the integration review](delivery-desk-integration-review.md). Live Printavo v2
ingestion, historical import, multi-stop route totals/optimization, photo/signature capture
and proof reopening, customer preference links, and shipping/tracking interfaces
are subsequent work. Shipping persistence is prepared, but its customer/server
workflows are not exposed yet. The source Site has not been retired.

The December 2 screenshot comparison and remaining requirements are tracked in
[Screenshot alignment](delivery-desk-integration-review.md#screenshot-alignment--december-2-2026).

## Add an address or favorite

Use **Add delivery task** above the route board. Enter the overview, optional
salesperson, address, type, and details, then choose **Add to Ready**. Addressless
checklist tasks remain supported; a Delivery-type stop requires a destination.
Any destination entered must include a street number/name, city, US state, and
five-digit ZIP (or ZIP+4). Example: `2015 E 3rd Street, Tulsa, OK 74104`.
Full state names and suite/unit segments are accepted. Common street formats
also work without commas; explicit commas separate less common street/city names.
The browser and Server Actions enforce the same format for new tasks, favorites,
and address edits. Google checks complete destinations when they are saved.
Existing partial addresses must be completed before scheduling;
changing an addressless task to Delivery also requires its address first.
To reuse an address, enter a favorite name and choose
**Save this address**; this preserves the rest of the task draft. Selecting a
favorite fills the address and fills the overview only when it is empty. Saving
the same trimmed address updates its favorite name. Removing a favorite requires
confirmation and does not change addresses already copied to tasks.

For an existing stop, use **Verify address** in Ready or Selected route. To edit
the destination, open **Show details → Delivery address**, enter its address,
and choose **Save and verify address**. Loading/details contains the separate task
salesperson, stop type, and notes. The route's salesperson riding along remains
separate from the salesperson on each task.

These changes reuse `delivery_stops` and `delivery_locations`; there is no new
table or migration. A destination becomes verified after Geocoding identifies
one complete US building address without a partial match or ZIP correction, and
Routes returns a driving estimate from Mythic headquarters. This confirms a map
destination; it is not postal deliverability, customer approval, or unit-number
validation. The entered address, including suite/unit details, remains intact.

The original policy doubles the one-way driving miles and traffic-aware duration,
rounds miles to one decimal and minutes to an integer (minimum one), and uses both
limits: A ≤8 miles/20 minutes, B ≤18/35, C ≤30/55, otherwise Outside. It saves the
place ID, zone, round-trip miles/minutes, and fee label on the existing stop. This
is a per-destination estimate at verification time, not a future-date forecast,
full multi-stop route total, or optimized route.

New addressed tasks verify before insertion. Existing stops remain unverified
until explicitly verified, saved, or scheduled; there is no automatic bulk
backfill. Address changes replace the saved destination and all its metrics
together only after verification succeeds. Failed lookups retain the task draft
or the previous saved destination. Concurrent edits are detected before saving.
An unchanged verified address reuses its saved result.

Saving a favorite checks Geocoding and stores its place ID; choosing that favorite
still verifies the destination when adding a job. Automatic favorite matching
and Google Places autocomplete remain deferred. External Google Maps links work
without an API key; verification and embedded previews require the server key.

## Map preview and Google configuration

Configure **Geocoding API**, **Routes API**, and **Maps Static API**, with billing
and suitable server-side key restrictions, on the owner's Google Cloud project.
Add `GOOGLE_MAPS_API_KEY` to the local `apps/web/.env.local` and restart the dev
server. Keep it server-only; do not use a `NEXT_PUBLIC_` name. The tracked
`.env.local.example` contains only an empty reference setting. Hosted deployment
will need its own environment setting later; local setup does not configure it.

The authenticated `/delivery-planning/map` handler reads authorized saved stops
and fetches the image server-side. Browser requests contain route/stop identifiers,
not the key or provider URL. The handler checks active-profile access and the
Delivery Desk flag, uses the current user's Supabase session, and returns a
private, noncached image. Errors expose safe guidance rather than provider bodies.

The default preview shows headquarters plus verified stops on the selected date;
selecting a Ready job previews that destination without changing its scheduled
run. **Show route map** restores the run preview. Unverified jobs are omitted
from the pins and called out in the caption. The preview uses saved place IDs,
zone colors, and numbered markers; it does not draw a calculated driving path.
Google attribution remains visible. The provider's 15-geocoded-location limit
means a preview includes headquarters plus at most 14 destinations, with any
limit stated in the caption. External driving links remain available for handoff.
Interactive pan/zoom and actual route optimization remain future work.

## Flag and app configuration

`apps/web/lib/features/feature-flags.ts` centralizes availability. The default is
on even when no environment value is supplied. Set the following server-only
environment variable to turn it off:

```dotenv
MYTHIC_ENABLE_DELIVERY_DESK=false
```

The flag gates the menu/dashboard, route layout, and every new Server Action.
It does not change database grants or revoke sessions. The app uses the current
user's Supabase session, with no service-role key needed for this foundation.

For local development, configure `apps/web/.env.local`, the single local settings
file shared by the development server and local builds. The tracked
`.env.local.example` is a reference template and is not loaded by Next.js:

```dotenv
NEXT_PUBLIC_SUPABASE_TARGET=local
NEXT_PUBLIC_SUPABASE_LOCAL_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_LOCAL_PUBLISHABLE_KEY=<your local publishable key>
MYTHIC_ENABLE_DELIVERY_DESK=true
```

For the hosted development database, use the existing `development` target and
`NEXT_PUBLIC_SUPABASE_DEV_*` settings. The app target switch does **not** choose
the CLI migration destination; the CLI flags below do that explicitly.

## Apply locally first

Run commands from `/Users/gdylanc/workspace/mythic/mythic`.

```sh
npm run supabase:start
npm run supabase:migrations:local
```

**Use the Delivery Desk-specific command for this local database.** The inspected local
database has a retired `202607140001` / `add_production_roles` entry that is no
longer in the repository. It added the old `production_lead` and
`production_worker` enum values. A normal local dry run stops on that entry.
At the initial review, thirteen repository migrations appeared pending, including this foundation, but
some older schema changes already exist without corresponding history entries.
A rehearsal confirmed that replaying them hits an existing-type error. Repairing
only the retired marker is therefore insufficient.

The targeted script applies **only** the new Delivery Desk SQL and inserts its
history entry in the same transaction. It uses the local Docker container
`supabase_db_mythic`, never a linked project, and does not reset local data or
change old migration-history entries. Repeat runs are safe. Back up first:

```sh
docker exec supabase_db_mythic pg_dump -U postgres -d postgres -Fc > /private/tmp/mythic-local-before-delivery.dump
npm run supabase:migrate:delivery:local
npm run supabase:test:delivery
npm run dev
```

The generic `supabase:migrate:local` command remains available for a reconciled
database; it applies **all** pending files and is not the right command for the
currently drifted local database. Reconcile that older history separately by
comparing actual objects and migration contents. Do not mark every old migration
applied without checking it. Do not use `supabase:reset` for this update unless
you intentionally want to erase and recreate local data.

Migration file:
`supabase/migrations/20261130131640_delivery_desk_foundation.sql`.

Open `http://localhost:3000/delivery-planning`. Create a task without a location,
schedule it for today or a future date, reload, update loading/details, and mark
it complete. It should leave active queues and appear in History. Imported or
otherwise persisted favorite locations are offered in the task composer.

Before the migration is applied, the tool displays an explicit data-unavailable
state instead of pretending the database is empty. Rates remain readable.

## Apply to the hosted database later

After local validation, confirm the linked project is the intended hosted
development project. Its current project reference is `rwurpoucnbieuogidixr`.
Link only if the repository is not already linked to that intended project.

```sh
npm run supabase -- link --project-ref rwurpoucnbieuogidixr
npm run supabase -- migration list --linked
npm run supabase -- db push --linked --dry-run
```

Review every pending migration in the dry run. When ready, apply the same files:

```sh
npm run supabase -- db push --linked
```

Do not pass `--include-seed`: local demonstration records do not belong in hosted
data. Do not paste this migration into Studio and then apply it again through
the CLI; use migration history consistently. Switching the app to the hosted
target should happen after that database has received the migration.

No hosted migration was applied during implementation. The normal local app
database was left unchanged during the November 30 foundation work. The user
subsequently applied the local migration; the December 2 address checks ran
against that local database without a further schema change.
The local drift described above was observed only in the local database. The
hosted migration versions matched the repository during review. Do not apply a
local history repair to the linked hosted project.

## Schema and access details

New public tables are `delivery_routes`, `delivery_stops`, `delivery_locations`,
`delivery_proofs`, `delivery_requests`, `shipping_approvals`, `shipping_responses`,
`shipping_tracking_notices`, and `shipping_tracking`.

- The four route/evidence tables allow operational CRUD to every active account.
  Source tasks, manual stops, assignments, and detail rows share one stop model.
- All nine tables permit active-account reads. Preference, shipping-consent,
  and tracking writes are reserved for validated server workflows; no anonymous
  table access or unvalidated direct customer-consent insertion is granted.
- Audit changes append to existing `audit_logs` through a trigger-only function
  in the non-exposed `delivery_private` schema. Existing audit-log permissions
  are not broadened. Tokens, snapshots, and email bodies are not copied into logs.
- Each stop has one current proof. Printavo proof validation requires driver/
  photo and recipient/signature for customer handoff. Existing proof prevents
  cascading deletion of its stop.
- Plans preserve exact terms text. Response predecessor uniqueness includes
  the initial null predecessor and ensures revisions belong to the same plan.
- Tracking rows are unique per order/carrier/number and must match their notice's
  order and carrier. Workflow-level atomic batches/send claims will be added
  with the tracking implementation; the schema alone does not implement sending.
- The `delivery-proofs` bucket is private with an 8 MiB object limit and JPEG,
  PNG, and WebP types. Active accounts may read only objects referenced by a
  proof. Upload/cleanup grants are intentionally reserved for a later validated
  server workflow.
- Original source IDs/timestamps/other representations can be retained in each
  record's `legacy` object and the existing raw-payload archive. There is no
  historical import in this schema migration.

## Foundation verification — November 30

The migration was applied to a disposable schema-only copy of the local
Postgres 17 Supabase database, preserving original ownership and grants. The
application's normal database and hosted project were not modified.
The targeted local command was rehearsed twice: the first run applied schema
and history together; the second reported already applied. The copied older
history remains untouched. The disposable database was removed after validation.

The transactional pgTAP suite checks active roles, inactive/anonymous denial,
scheduling, proof requirements, duplicate addresses, evidence immutability,
revision uniqueness, tracking consistency, audit reuse, and bucket privacy.
All test fixtures roll back. The npm test command uses pgTAP inside the existing
local Postgres container and fails on a failed TAP assertion; it does not require
downloading another test-runner image. Application tests also cover zone boundaries,
round-trip rounding, Tulsa dates, directions encoding, and flag/role access.

Browser verification at that stage confirmed the Tools link and authenticated
setup state. Operational browser checks followed after the user applied the
local migration.

Results: 63 application tests and 31 database checks passed. TypeScript, ESLint,
normal production build, and retained-feature production build passed. Supabase
advisors reported no Delivery Desk findings; inherited warnings concern older
profile/apparel/production policies and the existing `set_updated_at` function.

## Address workflow verification — December 2

All 66 application tests, TypeScript, scoped ESLint, and the normal and
retained-feature production builds passed. Browser checks against local Supabase
confirmed direct typed-address creation without favorites, saved-address reuse,
empty-overview autofill without overwriting existing text, draft preservation
while saving favorites, same-address favorite rename, confirmed removal without
changing task snapshots, address editing, Google Maps directions, and persisted
salesperson/details/loading progress. Database reads verified that a renamed
favorite retained its place ID and that a changed stop address cleared stale
mapping/quote fields. Temporary test tasks and favorites were removed; existing
operational records and the hosted database were unchanged.

## UI layout verification — December 3

The route board now follows the supplied reference: cream background, white
panels, coral actions, serif headings, compact composer and favorite chips,
four-part summary strip, a tabbed queue beside the map area, selected-stop
details, and a dark driver handoff banner with collapsible metadata. Rates and
History share the same visual theme. Shared Mythic navigation is retained.

The map preview is explicitly unavailable; existing Google Maps links work.
Printavo refresh and optimization remain disabled and estimates use an em dash
until calculated. There are no invented map coordinates, live badges, distances,
or efficiency results. This UI change does not add tables or migrations.

Verified tab clicks and arrow keys, selected-stop details, responsive stacking
without horizontal overflow at a phone breakpoint, favorite draft preservation,
task creation/scheduling, driver handoff persistence, completion, and History.
All 66 application tests, TypeScript, scoped ESLint, and both production builds
passed. Temporary local test records were removed after verification.

## Ready queue verification — December 3

Ready now matches the supplied compact row reference, and Show details opens
the supplied dark-header stop modal. Schedule offers Tuesday/Friday shortcuts
and a special date. Confirmed deletion archives unfinished manual tasks/stops
without adding a table or destroying historical references.

Local browser/database checks verified all stop fields, separate task details
and driver instructions, loading persistence, cancel/discard, Escape/focus
return, unchanged saves, failed-save draft preservation and retry, special-date
scheduling, removal back to Ready, delete cancellation, and confirmed archive.
The phone layout was checked at 390 CSS pixels without horizontal overflow.
Test records and the empty test route were removed; operational records and
the hosted database were unchanged. The application suite now has 68 passing
tests, including weekday/year/leap-day shortcuts and deletion eligibility.
Scoped ESLint, TypeScript, and the normal and retained-feature production
builds passed with the final modal implementation.

## Full-address verification — December 7

All 71 application tests passed. TypeScript, scoped ESLint, and normal and
retained-feature production builds passed. Local browser checks covered a missing
delivery address, street-only input, server rejection of a partial favorite,
draft/type preservation, addressless errands, blocking a change to Delivery until
the address is complete, and editing an existing destination. Database checks
confirmed that an address change cleared prior mapping/zone/fee fields.

Two separate test deliveries were scheduled for one date: they shared one route
ID and produced a two-waypoint driver link starting/ending at headquarters.
No optimizer or provider calls were used. Cleanup targeted only the two named
test stops and their empty route; no hosted changes were made.
