# Operations workspace queries and scheduling candidates

Migrations: `20261220144224_operations_workspace_queries.sql`, then
`20261220222611_configurable_order_aging.sql`.

## Decisions implemented

- Assigned Printavo salesperson owns the My orders filter. Use unique exact email
  or full-name matching, or an explicit personal association. The private
  association table cannot be read/written directly by application users. Its
  authenticated RPC only changes the caller's filtering preference; it cannot
  assign orders or grant access.
- A paid order can retain a payment-request stage. Preserve the raw stage and
  add a review note. Actual contradictory paid/balance fields stay flagged.
- Paid, active, unscheduled order candidates are default. Unpaid/unknown payment
  is optional and advance scheduling is permitted with a warning. Candidates
  exclude closed/quote/internal work, existing scheduled/loaded/completed or
  archived deliveries, known pickup/shipping, and pending customer preferences.
  Inclusion is never proof of production completion or dispatch readiness.
- Open-order overdue review has cumulative follow-up and older-open tiers,
  initially 7+ and 30+ days past due. Both include the boundary day and use Tulsa
  calendar dates. Closed work, quotes and missing due dates are excluded. These
  are review filters; they never close or archive an order.

## Order review configuration

`apps/web/config/order-desk.ts` is the single source for
`ORDER_DESK_CONFIG.overdueReviewDays.followUp` and `.olderOpen`. It is ordinary
code configuration, not an environment variable. Update those values and deploy
the app to change labels, review guidance and query thresholds in both Order
Desk and Delivery Desk. No additional database migration or configuration read
is needed when changing the values. Follow-up must be earlier than older-open;
both must be whole days from 1 to 36500.

The existing paginated RPC receives `p_min_overdue_days` when the stable `aging`
or `older` filter is selected. SQL validates the number and applies it to active
orders without embedding tier defaults. The 30+ tier is also included in 7+;
the tiers are not separate buckets. The existing all-past-due filter remains
available for orders fewer than seven days overdue. This threshold is unrelated
to the saved-data freshness warning or Printavo's named payment statuses.

## Standard delivery scheduling

`apps/web/config/delivery-schedule.ts` defines the standard Tuesday/Friday days
and 10:00 a.m.–2:00 p.m. Tulsa planning window. Order scheduling, the run editor,
the job-move dialog and the earlier stop scheduler share the same date selector.
New appointments start at the nearest standard day, including today when it is
a standard day. Saved future appointments retain their date, including custom
dates. An explicit Add run action on a specific planner day retains that chosen
day. New run departures default to the configured start; existing departure
times remain unchanged. Dates and departure times can still be customized.

Date choices are drafts. They do not materialize recurring database runs or
schedule jobs until the employee saves. Order/job scheduling selects a unique
existing run, or the unique standard departure when there are multiple runs;
otherwise the employee chooses a run. If no run exists, creation remains an
explicit action. The window is planning guidance, not a guaranteed completion
time or an enforced limit on additional departures. No new migration, read,
Printavo request or background job is needed for these defaults.

## Read model and consumption

`operations_workspace_page` returns at most 25 display summaries, matching count,
faceted counts, salesperson choices and narrow collection-sync metadata in one
request. Filters combine stage, literal text search, assigned salesperson, due
range, payment and local delivery state across the saved collection. Out-of-range
pages clamp to the last available page. All operational dates use Tulsa time.

Private scalar facts perform search/counts without expanding apparel lines for
all records. Only the selected page uses the compact apparel-summary projection.
Raw snapshot permissions remain unchanged. Private definer adapters check the
current active employee profile; public wrappers are invoker functions with
anonymous execution revoked. No credentials, public invoice sharing links,
private notes or garment costs are returned by this workspace query.

The legacy overview RPC remains for compatibility; active dashboard and candidate
inbox use the new paginated reader. Detail headers remain separate from lazy
apparel/activity requests. Search forms submit explicitly rather than querying
on each keystroke. No cron interval, Printavo rate limit or vendor write behavior
has changed.

A collection fetch is distinct from an individual refresh. Header summaries
exclude single-order checks. Rows/details expose recorded check times separately
from snapshot save times. Limited manual results and incomplete automatic
coverage are explicit; an unchanged snapshot is not presumed unchecked.

## Validation and deployment

Application tests cover query arguments, return-state round trips, source links,
people labels, payment review and existing-delivery next actions. Transactional
SQL tests insert 500+ fixtures and roll them back, verifying full coverage,
pagination, filters, privacy, personal association permissions and candidate
eligibility. The local DB test runner also compares every mapped Printavo stage
against the application definition.

Local updates use `npm run supabase:migrate:delivery:local`, then
`npm run supabase:test:delivery`. Apply the new migration to the intended hosted
project before deploying the app. The configurable-aging migration replaces the
workspace RPC signature without leaving an overloaded endpoint; deploy the
matching app promptly after applying it. Hosted release has not been performed
here.

See [the team quick start](../order-desk-quick-start.md) and
[the audit checklist](ux-audit-checklist.md). Human pilot acceptance remains open.
Package 6 (activity enhancements, durable quotes and rounding), delivery
completion, follow-up/task integration and optional driver suggestions remain
outside this implementation.
