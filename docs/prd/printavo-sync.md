# PRD: Printavo Sync

Last updated: 2026-12-18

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

See [statuses.md](/Users/gdylanc/workspace/mythic/mythic/docs/business-docs/printavo/statuses/statuses.md).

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
- Automatic checks fetch at most three pages of 25 orders, newest activity first.
  This is a recent-order refresh, not a complete account mirror. History and the
  dashboard identify runs that hit the cap; older updates may be outside it.
- Manual fetch remains available to owners/admins with its existing ten-order
  scope. Both paths share the database lease and one-minute minimum cooldown.
- Schedule slots are idempotent. Expired leases can be recovered; late workers
  cannot store or finish work after a replacement has claimed the lease.
- Pages are paced; requests have a timeout and at most one retry. A long vendor
  `Retry-After` is recorded as a shared cooldown instead of holding a function open.
- Full raw snapshots are retained. Identical JSON is not inserted again. Every
  claimed run records fetched/stored counts and a sanitized success/failure result.
- The homepage uses one `operations_order_overview()` RPC for its order summaries,
  saved-order count, and fetch status. Its security-invoker projection preserves
  the source RLS and excludes full customer, address, pricing, and line-item data.
  Only the minimal apparel classification facts remain. Details load separately.

### Hosted Activation

The local Docker database is not reachable from Vercel. Before enabling the
production schedule:

1. Apply the order-detail, summary, and fetch-coordination migrations to the
   hosted Supabase database used by the Vercel deployment. Preserve real snapshots.
2. Configure the hosted Supabase target and URL/public key using the existing app
   configuration. Add `SUPABASE_DEV_SERVICE_ROLE_KEY` for the existing hosted
   `development` target. The name reflects the current app target naming.
3. Set server-only Printavo credentials and a strong `CRON_SECRET` on Vercel.
   Never expose the service-role key, cron secret, or vendor key in public variables.
4. Set `MYTHIC_ENABLE_PRINTAVO_SCHEDULE=true` in production and deploy the generated
   manifest. Leave it false until the hosted database and credentials are ready.
5. Verify the first scheduled run in Vercel and the Printavo fetch history. Confirm
   the coverage cap fits normal activity before increasing it.

Local tests use rollback-only fixtures. They do not activate the hosted schedule.
The worker refuses a local Supabase target when running on Vercel.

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
disabled for these links. Only the manual fetch button contacts Printavo.
Fetch history and schedule are closed accordions. History dates open the exact
run's saved results, and order names link to the shared order detail page.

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
