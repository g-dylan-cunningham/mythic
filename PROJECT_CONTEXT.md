# Project context

Mythic Operations supports Mythic Press's existing workflow with minimal double
entry. Printavo owns commercial order facts, payments and vendor statuses;
Mythic owns delivery planning, comments and operational views. Dylan is the
external developer/consultant; Cole is the business owner. Current work is in
[ROADMAP](ROADMAP.md); detailed guides are indexed in [README](README.md).

## Architecture

- [apps/web](apps/web): Next.js / React / TypeScript, hosted on Vercel.
  Supabase supplies Auth, Postgres, RLS and RPCs. Use package files for versions.
- Order Desk, shared order details, Delivery Desk/Tracking, Pricing, accounts
  and Audit Review are the current employee-facing surfaces. Tan backgrounds,
  serif headings and red accents follow Delivery Desk styling.
- Printavo ingestion saves snapshots/run history, without automatically creating
  jobs. Deliberate scheduling links saved orders to Delivery Desk; standalone
  tasks cover errands. Browsing uses compact saved-data queries; apparel and
  activity load on demand. See [operations workspace](docs/prd/operations-workspace.md).
- [Printavo sync](docs/prd/printavo-sync.md) covers shared request coordination,
  coverage polling, individual refresh, schedules and safe server diagnostics.
- Roles are owner/admin/staff and reserved customer, plus department, authority
  and active state. Profiles determine permissions; employee-facing labels omit
  “junior.” See [roles](docs/Roles-and-Entitlements.md).
- Business defaults live in [apps/web/config](apps/web/config); availability
  lives in the [feature catalog](apps/web/lib/features/feature-flags.ts).
  S&S Inventory is off; production/reporting are retained behind switches.

## Environments

- Staff URL: `https://ops.mythic.press`; alternate Vercel address:
  `https://mythic-kappa.vercel.app`.
- Hosted Supabase: `mythic-ops-dev` / `rwurpoucnbieuogidixr`. The app calls this
  target `development`; the name does not make it disposable or establish a
  separate production database. Reconfirm the target before database operations.
- `apps/web/.env.local` selects local Docker or hosted Supabase; the CLI-linked
  migration/backup target is independent. Local/hosted data, Auth settings and
  credentials do not automatically mirror each other.
- Supabase Auth sends through Resend SMTP using Mythic's verified
  `auth.mythic.press` domain. App URL, SMTP and templates are hosted settings;
  see [account onboarding](docs/account-onboarding.md).
- Git/workspace access does not imply Vercel, Supabase, Resend, DNS or shared
  business-source access. Obtain credentials from private service settings.
