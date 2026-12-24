# PRD: Printavo Sync

Last updated: 2026-12-24 (server fetch diagnostics; no schedule change).

## Summary

Printavo remains the order system. The active Order Desk reads saved Printavo
snapshots from Supabase. Opening or filtering the dashboard does not call Printavo.
Neutral fetching does not create production jobs or Delivery Desk jobs.

## Goals

- Sync Printavo order statuses.
- Detect customer payment/order updates.
- Preserve existing order/payment/status information without re-entry.
- Refresh a bounded recent-order window during Tulsa business hours.
- Store sync/event history.
- Avoid overlapping fetches and repeated identical snapshots.

## Non-Goals For POC

- Full two-way Printavo sync.
- Replacing Printavo billing/messaging.
- Parsing Printavo messages as the main source of truth.
- Full mirror of all Printavo orders, unless needed later.

## Known Printavo Statuses

See [statuses.md](../business-docs/printavo/statuses/statuses.md).

Production-relevant statuses:

- `120802`: `Schedule & Order Garments `
- `37024`: `Ready For Production`
- `492558`: `In Production`
- `533873`: `Production Complete - Fulfillment Ready`

## Active Fetch Schedule

The worker runs on Vercel using **Schedules**, not the legacy Cron Jobs product.
All checks use `America/Chicago`, including daylight saving time:

- Every day at midnight.
- Monday–Friday at 08:00, then every 20 minutes through 17:20.
- A final weekday check at 17:30.
- No additional weekend checks.

Edit `apps/web/config/printavo-fetch.json` to change the windows, specific times,
timezone, page count, or pacing. Regenerate and verify the deployment manifest:

```sh
npm run printavo:schedule:generate
npm run printavo:schedule:check
```

Commit the JSON configuration and generated `apps/web/vercel.json` together.
Each generated schedule targets `POST /api/scheduled/printavo`. The route checks
the bearer secret and Vercel schedule metadata before accessing either database
or vendor. Preview deployments and disabled background fetching skip the work.
Vercel Schedules currently support Hobby, with up to 15 minutes of timing jitter;
Pro defaults to one minute. Treat these as nominal check times, not appointments.
See [configuration](https://vercel.com/docs/schedules/configuration) and
[limits](https://vercel.com/docs/schedules/limits).

### Bounds and Consumption

- One shared worker serves the whole team, independently of browser sessions.
- Automatic checks read newest activity first, paging until the oldest returned
  update crosses the previous completed scheduled check with a two-minute overlap.
  The checkpoint is the run's start time, never its finish time. The initial pass
  uses a configurable 48-hour lookback, pinned before its first request so
  incomplete startup attempts keep the same lower bound; this is not a full
  historical backfill.
- Coverage settings (`initialLookbackHours`, `maxPages`, `budgetMs`,
  `overlapSeconds`) are separate from schedule times. The default safety limits
  are 40 pages and a 140-second budget, with execution time reserved for retries
  and completion. A capped/failed pass preserves its old checkpoint and shows an
  explicit warning. Repeated warnings require reviewing the budget; this is not
  a resumable full-account backfill. Offset pagination is overlapping polling,
  not an event stream or a record of every intermediate vendor edit.
- Manual fetch offers the latest 10, 25, or 100 orders. These are bounded windows,
  including unchanged orders, and never advance scheduled coverage. It shares
  the ingestion lease and a one-minute collection cooldown.
- The authorized order-detail refresh performs one GET by saved order ID, under
  the same lease, with its own one-minute per-order cooldown. It never writes to
  Printavo or changes Delivery Desk destinations/schedules. Merely opening the
  page contacts only Supabase. Last checked is tracked separately from last changed.
- Every app HTTP attempt (including retained report/review helpers, retries and
  the guarded write helper) acquires a shared database permit immediately before
  sending. Permits are spaced at least 1.1 seconds apart across Vercel instances.
  Retry-After is shared, and an unavailable limiter fails closed. Independent
  external integrations and standalone analysis scripts are outside this gate.
  Manual requests also require the matching server-only worker credential:
  `SUPABASE_LOCAL_SERVICE_ROLE_KEY` locally or `SUPABASE_DEV_SERVICE_ROLE_KEY` for
  the hosted target. No credentials are passed to browsers.
- Schedule slots are idempotent. Expired leases can be recovered; late workers
  cannot store or finish work after a replacement has claimed the lease.
- Pages are paced; requests have a timeout and at most one retry. A long vendor
  `Retry-After` is recorded as a shared cooldown instead of holding a function open.
- Full raw snapshots are retained. Identical JSON is not inserted again. Every
  claimed run records fetched/stored counts and a sanitized success/failure result.
- The active homepage and order-candidate inbox use the paginated
  `operations_workspace_page()` reader for narrow order summaries, counts,
  filters and fetch/coverage metadata. The earlier `operations_order_overview()`
  remains for compatibility; it is not the current homepage reader. Details and
  full apparel/activity load separately. See
  [operations workspace](operations-workspace.md) for projection/access boundaries.

### Hosted Activation

The local Docker database is not reachable from Vercel. Before enabling the
production schedule:

1. Apply the order-detail, summary, and fetch-coordination migrations to the
   hosted Supabase database used by the Vercel deployment. Preserve real snapshots.
2. Configure the hosted Supabase target and URL/public key using the existing app
   configuration. Add `SUPABASE_DEV_SERVICE_ROLE_KEY` for the existing hosted
   `development` target. This worker key is also required for manual fetch/refresh
   request permits. The name reflects the current app target naming.
3. Set server-only Printavo credentials and a strong `CRON_SECRET` on Vercel.
   Never expose the service-role key, cron secret, or vendor key in public variables.
4. Set `MYTHIC_ENABLE_PRINTAVO_SCHEDULE=true` in production and deploy the generated
   manifest. Leave it false until the hosted database and credentials are ready.
5. Verify the first scheduled run in Vercel and the Printavo fetch history. Confirm
   the coverage cap fits normal activity before increasing it.

Local tests use rollback-only fixtures. They do not activate the hosted schedule.
The worker refuses a local Supabase target when running on Vercel.

### Diagnosing Fetches in Vercel

Manual, scheduled, and individual-order fetch paths emit structured server log
lines with the prefix `[printavo.fetch]`. These use Vercel's existing Runtime
Logs; no logging service, environment variable, migration, or additional
database/vendor request is needed. Deploy the code before expecting these logs.

1. Open the Mythic project in Vercel, then **Logs > Runtime Logs**.
2. Select Production, a recent time range, and search for `[printavo.fetch]`.
   Enable Live before observing the next scheduled run. Alternatively, perform
   one intentional manual fetch when needed; avoid repeated diagnostic fetches.
3. Look for `event: failed`. `origin` distinguishes `scheduled`, `manual`, and
   `order`. `run_id`, when available, matches the saved fetch-history record.
4. Read `stage`, `error_kind`, and any `http_status` or `db_code`. Failures before
   claiming a run do not have a run ID. A second `failure_recording` error means
   the app also failed to save the first failure in fetch history.

| Stage / clue | Meaning |
| --- | --- |
| `configuration`, `worker_setup` | Fetch policy or server/client setup could not complete. |
| `schedule_auth` | The scheduled endpoint rejected authentication; token values are never logged. |
| `schedule_validation` | Scheduling metadata failed validation or the request was skipped as stale/outside the schedule. |
| `claim` | The shared ingestion claim RPC failed or returned an unexpected shape. |
| `vendor_request` + `request_gate` | No new HTTP attempt can proceed through the shared permit gate. `gate_reason` distinguishes unavailable coordination, excessive wait, and missing worker setup. |
| `vendor_request` + `vendor_http` | Printavo returned the logged HTTP status, such as 401/403/429/5xx. |
| `vendor_request` + `vendor_configuration`, `timeout`, `network_or_configuration`, or `vendor_response_parse` | Vendor configuration, timeout, transport/URL setup, or response parsing failed. |
| `vendor_validation` | Returned data did not satisfy the ingestion contract. Validation codes and allowlisted paths give shape clues without rejected values. |
| `page_storage`, `completion`, `failure_recording` | Page persistence or run finalization failed; a safe database error code is included when supplied by Supabase. |

Successful fetches emit one `completed` summary with counts, duration and coverage
limits. Routine starts and busy/cooldown/already-checked skips are silent;
disabled or stale/outside-schedule skips remain visible. Logs contain no
leases, credentials, request headers, raw response/SQL bodies, customer/order
contents, arbitrary exception messages, or stack traces. The UI and persistent
audit/fetch history retain their existing sanitized messages. A manual form's
303 redirect is navigation to the results page, not proof of fetch success.

Vercel captures server console output and supports log search/filtering. Its
current Hobby retention is one hour, so inspect failures promptly; retention
depends on the Vercel plan, independently of the Supabase plan. See
[Vercel Runtime Logs](https://vercel.com/docs/logs/runtime).

### Reviewing Fetch Results

The tan Order fetching page shows **Latest fetch** by default and offers a
**Today** filter using Tulsa midnight boundaries. New to Mythic means an order's
first saved snapshot is within the selected period; it does not mean the order
was just created in Printavo. Updated means saved JSON differs from its earlier
snapshot. Identical snapshots from older fetching behavior display as No change.
Today deduplicates orders and marks rows whose latest saved snapshot came from
the most recent fetch attempt. A zero-change fetch shows an empty result rather
than reusing the previous fetch's orders. Failed runs retain their partial results.

`printavo_fetch_report()` returns counts, up to 25 order summaries, and eight
recent attempts in one authenticated, security-invoker request. Pagination,
filters, history links, and reload only read Supabase; navigation prefetch is
disabled for these links. Only explicit fetch/refresh actions and the scheduled worker contact Printavo.
Fetch history and schedule are closed accordions. History dates open the exact
run's saved results, and order names link to the shared order detail page.

### Printavo Audit Trail

New fetch attempts produce start and completion/failure audit entries, including
checked, imported, updated and unchanged counts and incomplete coverage. Each
new or changed saved snapshot records an order import/update event, with its
snapshot/run reference and safe before/after status, payment, due-date and garment
summary fields. Unchanged checks have no order-change event; the run summary still
records the check. Captured time means detection time, not the precise time of
every edit in Printavo. A first detail refresh may enrich the saved snapshot with
extra fields returned by the individual-order endpoint even when tracked status
and payment values stay the same. Existing historical snapshots are not backfilled into audit.

Owners/admins can review Printavo events in the general audit view and the lazy
order-activity panel. Staff retain their existing comments/delivery visibility;
commercial Printavo audit fields are excluded at the database reader. Raw vendor
payloads, private notes, credentials, addresses and line-item costs are not copied
into audit metadata. Snapshot capture also covers retained ingestion writers.

## Retained Production Workflow

The following behavior belongs to the retained production suite. It is not
invoked by the active manual or scheduled neutral fetch worker. Reactivating it
requires a separate feature decision and verification.

### Job Creation Trigger

Target rule:

```txt
If Printavo reaches the mapped payment-request / invoice-sent trigger
and no production_job exists for that Printavo order
then create or suggest creating a production_job.
```

Current POC trigger:

- Printavo order status ID `56087`: `Approved! - Payment Request Sent`
- Paid orders still qualify as a fallback so later-stage orders are not missed.

Open question: confirm with Cole whether this is the exact handoff point.
Candidates:

- status changes
- message/payment request metadata
- order payment fields as fallback
- payment records as fallback
- message/event metadata
- existing Zapier trigger payload

### Status Mapping Behavior

`Schedule & Order Garments` should remain a production cue:

```txt
If Printavo status becomes Schedule & Order Garments
and production_job exists
then suggest opening/confirming sourcing tasks.
```

Printavo write-back should be limited in the POC. If implemented later, write
back only major milestones and always record an event.

### Production Idempotency

Sync must be safe to rerun.

Rules:

- `production_jobs.printavo_order_id` should be unique.
- Repeated syncs should update job context, not duplicate jobs.
- Duplicate event creation should be avoided by comparing previous/current
  meaningful state.
- Raw payloads may be stored for debugging if useful.

### Data Captured On Production Job

Minimum Printavo fields to snapshot:

- `printavo_order_id`
- `printavo_order_number` / visual ID if available
- `printavo_status_id`
- `printavo_status_name`
- `printavo_paid_at`
- customer name/company
- due date
- current Printavo URLs if available
- `last_printavo_synced_at`

### Production Failure Handling

- Record failed sync attempts.
- Expose sync failures to admin/owner.
- Do not block manual production work if Printavo sync is temporarily down.
- Never silently delete local jobs because Printavo data is missing from a poll.

### Retained Workflow Open Questions

- Does the current Zapier automation expose a cleaner paid/order-updated signal?
- Should sync create jobs automatically on payment in POC, or suggest creation?
- Which Printavo fields should be considered "meaningful changes" for events?
