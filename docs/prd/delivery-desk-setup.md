# Delivery Desk setup

Foundation implemented November 30, 2026. Address workflow updated December 2, 2026.
Full-address requirements updated December 7, 2026.
Ready date groups updated December 8, 2026.
Google verification, zone calculation, and map previews connected December 9, 2026.
Week/day planning and multiple departures per date implemented December 9, 2026.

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
- Five-day overview and daily dispatch with Tulsa dates, an unscheduled inbox and
  Needs attention, multiple named runs per day, departure times, individual/bulk
  job moves and undo, whole-run date editing, and a per-run driver checklist.
- Direct optional
  task addresses, address editing on existing stops, per-task salesperson/type/
  details, favorite-location save/reuse/confirmed removal, scheduling/unscheduling,
  loading/carton/contact/instruction editing, loading progress,
  route driver/passenger/vehicle notes, Google Maps handoff,
  manual/task completion, paginated/searchable completion history and private
  proof viewing, and a readable recent schedule-change timeline.
- Delivery-rate policy reference and tested zone/date/directions helpers.
- Google verification when saving a destination, an explicit **Verify address**
  action for existing stops, persisted round-trip estimates and zones, and a
  server-fetched Google road map with verified destination pins.
- Scheduled jobs belong to an explicit run ID and leave the unscheduled inbox.
  Five-day overview groups departures under their days; daily dispatch puts the
  inbox beside that day's runs. The selected run opens by default.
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

## Plan multiple delivery runs

Use **+ New run** to create a named departure with a date, departure time,
driver, optional salesperson, and vehicle/handoff notes. Two runs on the same
date remain independent. Existing route and job IDs are preserved; earlier
routes receive the editable name `Delivery run` and a 10:00 AM departure.

**5-day overview** is the default. It shows yesterday, today, and the next three
days in Tulsa time, including empty days. All five columns fit on one row on
desktop; smaller screens use fewer columns. Single-chevron arrows move the
window one calendar day; double chevrons move it five days. Paging preserves the
selected day. Selecting any date tile preserves the visible window, so selection
can occupy any of the five positions. A green Today badge is independent of the
selected highlight and keyboard focus. **Today** selects the current Tulsa date
and resets the window to yesterday through the next three days, preserving the
chosen layout. The planner toolbar has no calendar picker; run scheduling still
has its own date fields.
If the selected day goes offscreen, **Show selected day** reveals it with the
smallest window shift. The selected date and window start are stored separately
in `date` and `start` URL parameters for refresh, sharing, and browser Back.
**Daily dispatch** puts the inbox beside the selected day's runs, even while
browsing a different window. Existing `view=week` links open the five-day overview;
links without `start` place their selected day in the second position initially.
Creating or editing a run reveals its date without moving an already-visible
date's position. Browsing and selecting dates never reschedules jobs.
**+ Add task** opens the task composer.

Choose **Choose day & run** or **Move job**, or select up to 100 jobs and use
**Move selected**. Pick a day and an explicit run, with shortcuts for today,
Tuesday, and Friday. An empty day offers **Create a run** without losing the
selected jobs. Choosing the unscheduled inbox removes their assignment. Moves
are transactional: one stale/completed/unavailable job or invalid destination
rejects all assignment changes. Address verification is required for mapped
destinations. Changing runs clears loading checks. **Undo move** uses the saved
versions and rejects intervening edits; returning an overdue job to a past run
is deliberately not offered.

**Edit run / change day** changes a whole planned run while retaining its job
IDs and assignments. A changed day clears loading checks. Runs containing a
completion proof keep their historical date, including against direct database
updates. Move their unfinished jobs individually instead. Only empty runs can
be deleted. Task deletion archives the job and retains its audit trail.

Each run has its own **Map** and **Driver checklist**. Map requests carry the
run ID, so another departure on the same day cannot add unrelated destinations
to its preview or driving link. The driver page offers day/run selection,
loading checks, contacts, instructions, destination navigation, manual/task
completion, and a manual **Refresh checklist**. Saving completion retains the
driver's current run and keeps completed jobs in its manifest.

**Completions** searches completion records by customer, invoice, address, driver,
or recipient, with inclusive Tulsa-date filters and 25 records per page.
Existing proof images use authenticated access and 60-second signed URLs.
Job Tracking now provides current delivery status and per-job activity separately
from completion evidence. Audit Review is restricted to owners/admins. Both reuse
`audit_logs`; assignment and run changes preserve their event-time context. The
older schedule-only RPC remains for compatibility.

This increment reuses all nine existing domain tables. The additional migration
is `20261209143648_delivery_multiple_runs.sql`; apply it before running this UI.
Driver real-time behavior is explicitly deferred. Historical import, new proof
capture, failed-attempt recording, actual departure/return tracking, manual stop
ordering, and measured route optimization remain separate increments.

### Deferred requirement: real-time driver updates

Saved at the user's request on December 9. There are no new subscriptions,
background polling, live-location tracking, or automatic plan pushes in this
increment. Driver screens read a snapshot and refresh on user request or their
own saves. A later increment should define authenticated run subscriptions,
visible plan revisions, acknowledgement of changes after departure, reconnect
and offline behavior, and conflicts with a driver's in-progress work. Define
actual departure/return state before automating changes to a run on the road.

## Add an address or favorite

Use **+ Add task** or expand the task composer below the planner. Enter the overview, optional
salesperson, address, type, and details, then choose **Add to inbox**. Addressless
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

For an existing stop, use **Verify address** in its inbox or run card. To edit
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

The targeted script applies **only** the Delivery Desk foundation, multiple-run,
audit activity, and saved Printavo order migrations, in order, and inserts each history entry in the same transaction as
its schema changes. It uses the local Docker container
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

Migration files:
`supabase/migrations/20261130131640_delivery_desk_foundation.sql` and
`supabase/migrations/20261209143648_delivery_multiple_runs.sql`.
The current UI also requires `20261210171830_audit_activity_foundation.sql` and
`20261211194024_delivery_printavo_saved_orders.sql`, in that order.

Open `http://localhost:3000/delivery-planning`. Create a run and a task without a location,
assign it to the run, reload, update loading/details, and mark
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


### Job Tracking and Audit Review — December 10, 2026

Requirements agreed with the user:

- Delivery Desk focuses on planning, logistics, and driver execution.
- Job Tracking is a separate internal staff tool for customer/order inquiries.
  Its first release reports delivery progress only; it does not imply that an
  entire apparel order or production job is complete.
- Audit Review is a separate owner/admin tool for reviewing recorded employee
  and system changes. Advanced team summaries and productivity comparisons are
  future work. Event counts must not be described as hours worked or throughput.
- Reuse `audit_logs`, leave legacy data incomplete, and prepare for retained task
  management without enabling or changing its workflow.

Apply `20261210171830_audit_activity_foundation.sql` after the two delivery
migrations. `npm run supabase:migrate:delivery:local` includes all three and is
local-only/idempotent. `npm run supabase:test:delivery` includes the audit suite.
Hosted Supabase application remains a separate deployment step.

Tools navigation now includes `/job-tracking` for active owner/admin/staff
accounts and `/audit-review` for active owner/admin accounts. Customer accounts
keep their previous Delivery Desk permissions but cannot search internal jobs
or read the company audit feed. Authorization is enforced in pages/layouts and
DB readers; feature availability remains centralized in the feature catalog.
`MYTHIC_ENABLE_JOB_TRACKING=false` and `MYTHIC_ENABLE_AUDIT_REVIEW=false` disable
the respective application tools. Both default on. No new credentials are needed.

The audit migration adds `domain`, `related_domains`, `source_surface`,
`actor_type`, `group_id`, and `event_version` to the existing table, plus query
indexes. Primary and related domains use a controlled vocabulary. One event can
belong to delivery and apparel and appears once in review results. Related apparel
context is derived from confirmed vendor-line mappings, rather than assuming
every Printavo order is apparel work. Source surface
is separate from business domain. Server Actions supply fixed surface names and
an action-group UUID using request headers. Sources are declared context, never
an authorization mechanism or cryptographic evidence of a browser screen;
direct API/DB writes without that context are labeled unknown.

Database triggers record committed changes atomically with the mutation and
omit unchanged field values. Event metadata includes allowlisted before/after
values, stable entity/job/order IDs, employee label/role/department snapshots,
assignment labels, and run-member job IDs at event time. Tokens, legacy payloads,
email bodies, raw vendor error messages, and proof storage keys are omitted.
Vendor error-state changes use boolean indicators. Application roles cannot
update, delete, or truncate audit records. A failed audit insert rolls back the
business mutation. Bulk effects share a group; automatic loading resets after a
run changes day identify System separately from the initiating employee.

Coverage: job creation, details edits, addresses added/changed/removed,
verification success/failure when persisted, run assignment/moves/unscheduling,
loading changes, completion and completion corrections, archival/restoration,
run creation/editing/removal, favorites, and safe changes to the existing
shipping/request tables. Failed drafts that never create or change a job do not
produce a fictional completed action. Other modules' existing events remain
visible as legacy/partial coverage; this release does not claim every existing
Mythic action is already instrumented.

Job search includes unfinished, completed, and archived jobs. Status is derived
from current operational records, while the timeline explains changes. Searches
are literal, paginated, and bounded. Activity timestamps/date filters use Tulsa
time, consistent with run dates/departure times. Existing private proof
images retain their authenticated, short-lived signed-link workflow.

Future task integration: `production_job_events` remains the retained workflow's
operational history. The private, unexposed `audit_private.activity_events` view
normalizes it with shared audit rows and deduplicates a mirrored event using
`metadata.production_event_id`. The launch readers do not expose retained task
history. When that feature is reactivated, add an authorized reader over the
adapter, link delivery/order/task IDs, and write task operational/shared events
transactionally under one action group. Focused comments mark scheduling,
completion, and the shared event contract. No task writes or real-time driver
updates were introduced.

### Run cards: inline edits and combined driving estimates — December 10, 2026

Run names and driver names are clickable in the run-card header, including when
the manifest is collapsed. Save or Enter commits an edit; Cancel or Escape keeps
the saved value. Driver remains free text and can be cleared. Run names require
1–100 nonblank characters; driver names allow up to 150. Each action patches only
that field, checks the version captured when editing began, and retains the
existing audit trigger. Conflicts retain the draft and refresh the saved run for
review. Renaming/assigning does not change dates, departure times, notes, jobs,
or loading checks. The existing full editor remains for date and handoff edits.

The header shows job count/status, an estimated driving duration and mileage,
and the editable driver. `/delivery-planning/run-estimate?run=<id>` authenticates,
enforces the Delivery Desk feature flag, reads actual current run membership,
and calls the already-configured Google Routes API. It uses Mythic Press as both
origin and destination, with verified destinations in persisted stop order;
it does not optimize or rearrange jobs. Individual round-trip estimates used for
zones are not added together. Explicit route positions take precedence, followed
by creation time and stable job ID, consistently in the planner and driver data.

Totals cover the entire planned run, including completed jobs, and exclude
loading, time at stops, and live traffic. Addressless errands remain counted as
jobs but add no driving waypoint. Missing/unverified delivery addresses prevent a
partial total from being presented as the full run. Up to 25 destinations are
supported; failures show an unavailable state and a manual Retry control.

The provider result is cached on the server for 15 minutes by the ordered place
IDs and headquarters; authorization and fresh membership checks occur outside
that cache on every request. Requests load asynchronously and do not delay the
planner. Credentials and provider requests stay server-side. The endpoint's
browser response is private/no-store. No additional Google API, credential, table, or migration
is required; the existing Google Routes API/key configuration is reused.

### Saved Printavo order intake MVP — December 11, 2026

Internal staff can choose **+ Printavo order** on Planning, search saved orders,
and select an invoice. The default filter shows Complete · Local Delivery;
turning it off allows browsing other saved statuses, with a readiness warning.
These are existing `api_raw_payloads` snapshots, not live Printavo data. The UI
shows the snapshot timestamp and warns that status and shipping details may be
stale. No updated Printavo credential is required for this MVP.

The draft defaults to **Delivery**, the invoice/job overview, salesperson, and
the order's **shipping** address. Billing addresses are never substituted. The
user can edit the destination, type, overview, salesperson, and instructions.
A full street address, city, state, and ZIP is required; the existing Google
Geocoding/Routes configuration verifies it and calculates its zone before saving.
Edits affect the Mythic delivery only and never update Printavo. Carton counts
are not inferred from Printavo item quantities.

**Add to delivery plan** creates an unscheduled `delivery_stops` record with
`source_kind=printavo`, the real Printavo order ID, and invoice identity. The
existing planner then assigns it to a day/run; Job Tracking shows its status and
audit history. The shared audit trigger records the employee, Delivery Desk
source, and order association. Existing address/detail editors remain available.
Printavo deliveries retain their existing full proof-of-delivery requirements.

An order already linked to a delivery, including a completed or archived one,
opens that existing job instead of creating another. Database uniqueness also
protects simultaneous submissions. Repeating intake never overwrites local
addresses, notes, run assignments, loading checks, or completion evidence. This
MVP models one delivery job per Printavo order; split deliveries are future work.

`20261211194024_delivery_printavo_saved_orders.sql` adds functions only. A
restricted, authenticated projection reads the newest snapshot for each order
and returns an allowlist of delivery fields to active owner/admin/staff accounts.
Raw payload permissions remain unchanged; private notes, vendor URLs, tokens,
and arbitrary JSON are not exposed. Customers cannot browse or import saved
orders. The list is bounded to the 500 most recently saved orders and reports
when older orders are omitted. The migration is applied locally; apply it after
the existing delivery/audit migrations on the hosted database during rollout.

No new tables, live Printavo synchronization, production task writes, or retained
task-feature activation are introduced. Future live synchronization can populate
the same saved snapshots and reuse this order identity without replacing local
delivery edits. Existing audit/task integration extension points remain intact.

Validation: 110 application unit tests and 128 rollback-only database checks
passed, along with scoped lint, TypeScript, and the production build. A disposable
local browser test verified shipping prefill (including billing exclusion),
editable address/type defaults, real Google verification/zone assignment,
creation into the inbox, scheduling into a run, Job Tracking/audit association,
duplicate Server Action replay preserving local changes, mobile layout, and
customer denial. All temporary snapshots, jobs, runs, audit rows, and users were
removed after the browser check.

### Job activity presentation — December 13, 2026

Job Tracking and the shared Audit Review timeline group event records by Tulsa
calendar day (Today, Yesterday, or a dated weekday). Each record prominently shows
its local clock time with CST/CDT, recorded actor, Person/Automated/Integration
classification, and source. Exact timestamps, including seconds, are available on
hover. Automatic effects retain their initiating employee when recorded; missing
actor/source data is not invented. Business summaries explain the action, while
field diffs remain collapsed with readable names and distance/time units.

Only adjacent events with the same explicit action-group ID on the same day share
a card. Every underlying record retains its own time, actor, details, and audit
reference. Grouping does not merge unrelated nearby edits, alter audit data, or
change the 25-event pagination; groups may continue across pages.

Printavo-linked jobs also show saved order status, due date, salesperson, and last
fetch time from the existing restricted saved-order projection. This card is
explicitly a snapshot, separate from current delivery progress. Missing snapshots
or lookup failures leave the delivery timeline available. It performs no live
Printavo call and adds no invoice-wide event aggregation or production task
activation. No new tables or migrations are required.

Job Tracking list/detail and Audit Review use Tulsa time throughout; Audit Review
converts date-filter boundaries with `tulsaMidnight`, including 23/25-hour daylight
saving days. Existing delivery planning and completion screens already use Tulsa.

Validation: 113 application tests, scoped lint, TypeScript, and both default and
retained-feature production builds passed. Disposable local browser fixtures
verified person/system attribution, action/day grouping, collapsed details,
CST clock labels, snapshot context and missing-snapshot fallback, 320/390px mobile
layouts, retained staff denial of Audit Review, and date filtering around Tulsa
midnight. Temporary invoice/job/run/audit/user fixtures were removed afterward.

## Shared order details and scheduling · December 18, 2026

`/orders/[orderId]` is the shared context for a saved Printavo order, including
orders with no delivery job yet. The Order Desk overview, delivery planner order
names, saved-order picker, driver checklist, and delivery activity page link to
it. Return links preserve the delivery day/run. Open Delivery Desk focuses the
assigned run in Daily dispatch, or opens the 5-day overview for unscheduled work.

The full-width page shows saved order status, due date, source explanations,
line items and payment where permitted, plus delivery destination, run, loading,
contact/instructions, completion proof and delivery activity. Owner/admin raw
order permissions remain unchanged. Internal delivery staff use the existing
allowlisted saved-order projection; payment and line items are not exposed to
staff through a privileged raw-payload read. Customer accounts cannot open this
internal page. Disabled Delivery Desk prevents scheduling at the action boundary.

Schedule delivery confirms the destination and chooses a day/run. A run can be
created with the existing run editor without leaving the order. New deliveries
reuse the saved-order intake, Google address verification and unique Printavo
order identity. Assignment and rescheduling use the existing `delivery_move_jobs`
transaction and optimistic stop version. Existing destinations and operational
notes are preserved; changing runs clears loading. If assignment fails after
creation, the single delivery remains in the inbox with an explicit error.
Opening an order does not create work or fetch Printavo. No Printavo write or
customer notification occurs. Order due dates remain separate from appointments.

Standalone creation is for errands, pickups and sales visits. Customer deliveries
start from a saved order; the server rejects standalone delivery creation.

The local pre-sync demonstration jobs were removed as a one-time data cleanup,
without a migration: 17 jobs, 2 completions, 7 runs and 6 favorites. Synced Printavo
payloads were checksum-verified unchanged (151 snapshots / 81 orders). Audit
history was retained. A private pre-cleanup delivery backup is outside the repo.
Temporary browser-verification order/delivery/run fixtures were removed afterward.

Validation: web tests, delivery database tests, lint, TypeScript and normal /
retained-feature production builds; browser checks for overview navigation, run
creation, scheduling, rescheduling with preserved details, invalid addresses,
shared return navigation and the 390 CSS-pixel layout.

### Collapsed order sections and internal comments · December 18, 2026

Apparel, Comments, and Order activity start closed. Each section requests data
only on expansion, reuses its loaded result while the page stays mounted, and
offers explicit refresh/retry. Closing Comments preserves unsaved drafts.
The initial commercial summary selects header JSON fields rather than the full
Printavo payload; apparel uses a separate, exact-order line-item projection.
No section makes a live Printavo request. Existing owner/admin apparel and
payment access remains unchanged.

Apply `20261218151032_order_detail_sections_comments.sql` after the delivery/audit
migrations. It is applied locally and included in the local installer. Internal
comments belong directly to saved Printavo order IDs, including orders with no
delivery job. Active internal employees can read/post; authors can edit their
own comments with an optimistic version check. Author names and timestamps come
from the database. Bodies are limited to 4,000 characters and are not copied into
audit metadata. Customers, inactive accounts, and anonymous users are denied.

Order activity combines comment events with the linked delivery's recorded
events, including run changes for its membership. It preserves explicit null
before/after values and paginates 25 events at a time. Comments paginate separately.
Posting/editing refreshes open comments/activity without reloading the header;
closed activity stays deferred. Events carry comment/delivery categories for a
later filter interface. Payment events, to-dos, notifications and filter controls
are not introduced by this increment.

Validation: 132 application tests, 173 rollback-only database checks, lint,
TypeScript through both default and retained-feature production builds. Browser
checks covered lazy queries and cached reopen behavior using local query counters,
comment creation/editing and attribution, draft preservation, retry, linked delivery
activity, and a 390 CSS-pixel layout without horizontal overflow. Disposable QA
records were removed and existing synced payloads/delivery rows checksum-verified.
