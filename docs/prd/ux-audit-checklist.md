# UX audit checklist and implementation sequence

Continuity note, December 24, 2026: this checklist preserves item-level work and
historical local verification. Current launch order is in
[ROADMAP.md](../../ROADMAP.md); stable project context is in
[PROJECT_CONTEXT.md](../../PROJECT_CONTEXT.md). The account-management design
discussed after this audit is planned, not a completed audit fix or deployed Team UI.

Status reviewed against the current working tree on December 20, 2026.
Done means implemented and verified locally. Hosted migration/deployment and
employee acceptance are separate: the last shared hosted dry run listed only
`20261220135929_employee_order_access_run_names.sql` as pending.

The current implementation passed 192 application tests, 353 database assertions,
all 37 database/application stage-mapping comparisons, lint, TypeScript, and
production and retained-feature build checks. Browser checks cover combined
search/return, source labels, salesperson-association controls, paid-status review,
Orders/Tasks, unpaid candidates, direct run links and 390px layouts. Staff pilot
acceptance and hosted deployment remain separate.

## Current scope decision

The user has deferred **package 6: collaboration and quote durability**. Return
later to activity filters/previews, persistent pricing drafts/team handoff, and
pricing rounding. Keep existing comments, activity and pricing working. Delivery
completion remains separately deferred. Packages 1–5 are implemented locally.
The user approved these business rules:

- My orders follows the assigned Printavo salesperson. Exact email/name matching
  is used only when unambiguous. An employee can save a personal salesperson
  association for filtering; this does not reassign orders or change access.
- Preserve the saved payment-related stage and show Paid · status needs review
  when payment is settled. Never rewrite Printavo status automatically.
- Paid unscheduled planning candidates are the default. Unpaid/not-confirmed-paid
  candidates are opt-in and may be scheduled in advance with a warning. Existing
  customer-preference, address and completion safeguards remain in force.
- Open-order review uses configurable, cumulative 7+ and 30+ day overdue tiers.
  `apps/web/config/order-desk.ts` supplies the labels and query thresholds in both
  desks. Printavo's assigned salesperson remains the accepted ownership source;
  representative real-order review can happen during the pilot.

Package numbers below match the latest user-facing implementation plan.

## Sequence

| Package | Goal | Deliverable / acceptance |
| --- | --- | --- |
| 0 | Release the completed fixes | Confirm hosted migration/deployment and junior/senior staff access, Audit Review, run names, Tulsa timestamps, and order search/return. |
| 1 | Make order information dependable | Separate collection checks, individual checks, and snapshot changes; expose partial coverage; clarify paid/status discrepancies and customer/contact/salesperson labels. |
| 2 | Make searching reliable as data grows | Compact server filtering, counts and pagination across saved orders beyond the current 500-record subset. |
| 3 | Make the order list actionable | Delivery state, source-order/contact links, date/owner filters, evidence-based next actions, and an older-open review view without automatic closing. |
| 4 | Make scheduling discoverable | Separate Orders and Tasks; saved-order candidate filters and clear empty states; no-run guidance, context-preserving links, and tracking-to-run navigation. |
| 5 | Polish and pilot | Consistent names/navigation/text/buttons/badges/exports, phone checks and a short role-specific guide. |
| 6 | Collaboration and quote durability — DEFERRED | Revisit activity filters/previews, persistent pricing drafts/team handoff, and rounding after reviewing packages 1–5. |
| Later | Extend workflows after decisions | Order follow-ups/task integration and optional driver suggestions. Printavo delivery completion remains deferred. |

Most work uses existing saved Supabase data. Keep line items and activity lazy,
combine summary reads, paginate large collections, and retain local URL filter
updates. These batches do not require increased Printavo polling.

## Full checklist

Complexity: S = localized; M = multiple components/queries/permissions; L = a new
workflow. Ready means implementation can proceed independently once authorized.

| ID | Item | Status | Batch | Complexity | Readiness / user input |
| --- | --- | --- | --- | --- | --- |
| 01 | Employee Order Desk reads separate from senior/admin fetching | Done locally | 0 | M | Approved rules implemented; hosted role checks remain. |
| 02 | Repair Audit Review | Done locally | 0 | S–M | No further business input. |
| 03 | Collection sync vs individual check vs last snapshot change | Done locally | 1 | M | Collection check, per-order check, snapshot save and coverage are separate. |
| 04 | Explain payment-related stage alongside actual payment facts | Done locally | 1 | M | Approved review note implemented; stage and Printavo stay unchanged. |
| 05 | Older-open order review queue | Done locally | 3 | M | Shared configurable 7+ and 30+ day tiers, inclusive Tulsa calendar boundaries; no auto archive. |
| 06 | Search/filter/count beyond the 500-record loaded subset | Done locally | 2 | M | Server-side search/counts/page verified with 500+ fixture orders; 25 rows/request. |
| 07 | Preserve Order Desk filters, search, page and return row | Done locally | 0 | S–M | Browser checked with Open balances / #20013. |
| 08 | Date and salesperson/owner filters | Done locally | 3 | M | Combined date/salesperson filters, My orders and personal association implemented. |
| 09 | Delivery state in each order row | Done locally | 3 | M | Actual saved delivery state and scheduled date shown in order rows. |
| 10 | Evidence-based next action on orders | Done locally | 3 | M | Links use available payment/stage/delivery evidence; no tasks or dispatch approval inferred. |
| 11 | Explicit customer/contact/salesperson labels | Done locally | 1 | S–M | Company, contact and assigned salesperson labeled separately; known local examples checked. |
| 12 | Open in Printavo and contact actions | Done locally | 3 | S–M | Internal Printavo invoice link; safe email/phone actions only when data is saved. |
| 13 | Reduce repeated explanatory copy | Done locally | 5 | S | Duplicate stage/date explanation reduced; source disclosures retained. |
| 14 | Better no-runs guidance / next available run | Done locally | 4 | S–M | Shared configurable Tuesday/Friday, 10 a.m.–2 p.m. defaults with special dates; no-run guidance and existing-run selection; saving remains explicit. |
| 15 | Lightweight order follow-up ownership | Open | Later | M–L | Decide how it coexists with the task system. |
| 16 | Orders and Tasks inbox separation | Done locally | 4 | M | Orders/Tasks split; exceptions and planning/dispatch distinction are explicit. |
| 17 | Useful delivery candidate filters beyond one status/all records | Done locally | 4 | M | Paid default, unpaid opt-in, search and due-date filters; no vendor fetch. |
| 18 | Clarify the empty inbox scope | Done locally | 4 | S | Empty messages distinguish filtered candidates from all orders and existing tasks. |
| 19 | Printavo proof-of-delivery completion | Deferred by user | Later | L | Decide handoff/photo/signature and exception policy before implementation. |
| 20 | Schedule-derived run names with optional qualifier | Done locally | 0 | S–M | Database and UI rules implemented; hosted check remains. |
| 21 | Preserve day/run across delivery navigation | Done locally | 4 | S–M | Planning/driver links carry valid day/run context; inbox filters survive day changes. |
| 22 | Direct tracking-to-assigned-run links | Done locally | 4 | S | Tracking details link directly to the existing assigned run and stop. |
| 23 | Driver assignment suggestions/autocomplete | Open | Later | M | Confirm roster and outside-driver flexibility; remain optional. |
| 24 | Tan/current identity for quote image exports | Done locally | 5 | S | Quote image export uses tan, dark text and red/serif headings; formulas unchanged. |
| 25 | Consistent Order Desk / Printavo Sync / Delivery Tracking labels | Done locally | 5 | S | Order Desk, Printavo Sync and Delivery Tracking labels aligned. |
| 26 | Consistent buttons, badges, headings and spacing | Done locally | 5 | M | Operational buttons/accent palette and supporting text normalized. |
| 27 | Tulsa timestamp formatting | Done locally | 0 | S | CST/CDT checked; source calendar due dates preserved. |
| 28 | Readable secondary text | Done locally | 5 | S–M | Supporting text and controls enlarged; narrow layouts checked. |
| 29 | Employee-oriented errors and empty states | Done locally | 5 | S | Audit, inbox and completion-history messages use employee-facing guidance. |
| 30 | Visible, predictable primary navigation | Done locally | 5 | M | Order Desk / Delivery Desk / Pricing visible in compact primary navigation. |
| 31 | Actual-phone usability pass | Pilot validation pending | 5 | M | 390px browser layouts checked without page overflow; staff device trial remains. |
| 32 | Order activity filters | Deferred by user | 6 | M | Ready for All / Comments / Delivery / Printavo; define payment category later. |
| 33 | Compact comment/activity previews | Deferred by user | 6 | M | Ready; counts/timestamps without fetching full sections. |
| 34 | Persist named pricing drafts / team handoff | Deferred by user | 6 | M–L | Decide shared/private drafts and customer/order linkage. |
| 35 | Customer-facing pricing rounding consistency | Deferred by user | 6 | S–M | Choose the rounding convention; preserve formulas until agreed. |
| 36 | Short role-specific onboarding walkthrough | Pilot validation pending | 5 | S–M | Quick-start guide and role-specific pilot tasks prepared; employee trial remains. |

## Release and follow-up

Account onboarding follow-up: profile, friendly team labels, authenticated password
changes, verified invite/recovery setup, and shared-password retirement tooling
are implemented locally. See [the hosted setup guide](../account-onboarding.md).
Apply `20261221052006_account_onboarding_profile_lookup.sql` for the offline
maintenance tool's profile ID/role lookup. Hosted Auth configuration, SMTP,
template installation and real employee onboarding remain deployment steps.

1. Apply `20261220144224_operations_workspace_queries.sql`, then
   `20261220222611_configurable_order_aging.sql` to hosted Supabase after the
   earlier migrations, then deploy the matching app changes.
2. Use [the quick-start guide](../order-desk-quick-start.md) with a junior employee,
   a senior employee and a dispatcher. Confirm their real Printavo salesperson
   identities, contact fields and day-to-day terminology.
3. Real-device/pilot acceptance is still pending. Browser checks do not replace it.
4. Revisit package 6 only when requested. Keep delivery completion, follow-up/task
   integration and optional driver suggestions on the later list.

## Database consumption

The dashboard and candidate inbox each use a compact authenticated page query.
Counts and filters cover saved orders without returning the whole collection.
Search forms apply on submission rather than on every keystroke; stage/page
navigation runs a fresh filtered read. Existing detail sections remain lazy.
Auth/profile checks remain in place. No Printavo polling or cron configuration
was changed, and no live vendor request was needed for implementation testing.
