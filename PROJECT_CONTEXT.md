# Project context

Reviewed December 24, 2026 against code baseline `c98ccc0` and the current user
discussion. This is a starting continuity note, not a hosted readiness report.
Read [decisions](DECISIONS.md), [roadmap](ROADMAP.md), and [handoff](HANDOFF.md)
alongside it. [README](README.md) indexes the detailed feature documents.

## Business and product

Mythic Operations is an internal app for Mythic Press. The goal is a gradual
transition that fits existing employee work and avoids double entry. Printavo
remains the source for customer/commercial order facts, payment and vendor
workflow status. Mythic presents those facts and owns its delivery planning,
internal comments, and operational views. It is not replacing Printavo billing.

Current employee-facing focus: Order Desk, shared order details, Delivery Desk,
Delivery Tracking, Pricing, and account/profile/password flows. Tan backgrounds,
dark text, serif headings, and red accents follow the Delivery Desk visual style.
The canonical staff address is `https://ops.mythic.press`; the existing Vercel
address is `https://mythic-kappa.vercel.app`. On December 24 the user reported
the DNS updates were applied and the staff URL resolves. Resend verification
and canonical Auth-link configuration still require fresh verification.

## Architecture and data flow

- [apps/web](apps/web) is Next.js 16 / React 19 / TypeScript. Supabase supplies
  Auth, Postgres, RLS, and authenticated RPCs; Vercel hosts the app/worker.
- Neutral Printavo ingestion stores runs and raw snapshots in Supabase. It
  does not automatically create production or delivery jobs. Saved order IDs
  link into deliberate Delivery Desk scheduling; standalone tasks cover errands.
- Server-side Printavo diagnostics use `[printavo.fetch]` structured console
  logs for stages, outcomes and safe HTTP/database codes. They add no API/DB
  requests and exclude raw errors, credentials and customer content. See
  [diagnosing fetches](docs/prd/printavo-sync.md#diagnosing-fetches-in-vercel).
- [Workspace queries](apps/web/lib/printavo/workspace.ts) return compact pages
  of 25 saved orders plus counts/filters. Browsing/searching does not fetch
  Printavo. Apparel and activity sections start closed and load on demand.
- Roles are `owner`, `admin`, `staff`, and reserved `customer`, combined with
  department, authority, and active state. Active internal employees can read
  saved orders; vendor fetching requires owner/admin or senior staff authority.
  Friendly profile labels omit “junior”; underlying permission values remain.
- [SQL migrations](supabase/migrations) record schema changes. Historical specs
  are design references, not proof of the currently deployed schema.

See [operations queries](docs/prd/operations-workspace.md),
[delivery setup](docs/prd/delivery-desk-setup.md),
[Printavo sync](docs/prd/printavo-sync.md), and
[roles](docs/Roles-and-Entitlements.md) for details.

## Features and configuration

[The feature catalog](apps/web/lib/features/feature-flags.ts) is authoritative
for code availability, subject to environment and authorization. Pricing and
manual Printavo fetching are enabled in code. Delivery Desk, Tracking and Audit
Review are on unless their switches disable them. S&S Inventory is explicitly
off. Production workflows and operational reports are retained behind a switch.
Apparel review has its own off/review/live mode; external supplier ordering and
Printavo status writes have additional guards. Their presence is not approval
to enable them or evidence of a complete live workflow.

Shared business configuration lives in [apps/web/config](apps/web/config):
Tulsa (`America/Chicago`) time, Tuesday/Friday 10 a.m.–2 p.m. standard delivery
planning, cumulative 7+/30+ day overdue review, password length 12–128, and
Printavo schedule/coverage limits. The Printavo schedule is daily midnight and
weekday 20-minute checks from 8 a.m. through 5:20 p.m., plus 5:30 p.m. Its
deployment manifest is generated; hosted activation is a separate check.

## Environments and access

- `apps/web/.env.local` is the single local environment file; the tracked
  [example](apps/web/.env.local.example) contains names/placeholders only.
- `NEXT_PUBLIC_SUPABASE_TARGET=local` selects Docker; `development` selects
  hosted Supabase. The hosted target used by the live app is still named
  `development` in code. Neither that name nor `mythic-ops-dev` makes data
  disposable or proves there is a separate production database.
- Last identified hosted project: `mythic-ops-dev`, reference
  `rwurpoucnbieuogidixr`. Verify it against the deployment before making changes.
  The CLI-linked database is independent of the app target.
- Local and hosted Auth settings, migrations, secrets, and data do not
  automatically mirror each other. Preserve real snapshots and account IDs.
- Git contains no required secret values. Access to GitHub, Vercel, Supabase,
  Resend, DNS, and shared business sources must be checked separately in the
  destination workspace/account.

## People and rollout context

Dylan is the external consultant/developer; Cole is Mythic's business owner.
Latest agreed rollout: Dylan's named account first, Cole next, joint pilot,
then in-app Team tools before onboarding Allison, Haley, and remaining staff.
Dylan has now completed invitation/password setup and reports successful login.
He explicitly requested Owner access; after the manual SQL Editor instructions,
hosted readback confirmed role `owner`. The admin API still lacks profile UPDATE
privileges; this was not resolved by expanding grants. Cole's agreement/access
duration is a business follow-up. Allison may be owner or admin; Haley may be
admin. Confirm those assignments separately.

Cole's August 3 roster named Allison (Sales Manager), Haley (Sales Account
Manager), Dillon (Production Lead), Logan (Production), Dave (Logistics), Tim
(Designer), Kyle (Production Manager), and Cole (Owner/Admin). It was a trial
group, not a verified complete current directory. The
[shared automation document](https://docs.google.com/document/d/1SoJr37O-157kbwc9mm9t5x65q_ZBMDC9H0iq6ST6g4A)
also contains test-account mappings; do not treat those email addresses or
authority assignments as verified staff onboarding data.

## Current limits

The Team administration UI and its owner/admin restrictions are planned, not
built. There is no supported impersonation tool. Account setup/recovery and
password changes exist; production email acceptance is still pending evidence.
Proof-of-delivery completion enhancements, activity filters, durable shared
quotes, and rounding changes remain deferred. Older production/Monday-replacement
plans do not override this pilot scope. See [ROADMAP.md](ROADMAP.md).
