# Mythic Operations

An internal operations app for Mythic Press: find and understand Printavo orders,
plan delivery work, calculate pricing, and manage your own account. Mythic adds
an operational layer around the team's existing process; Printavo remains the
commercial order/payment system of record.

Documentation refreshed December 24, 2026 against code baseline `c98ccc0`.
Implementation in this repository, hosted deployment, and employee acceptance
are separate states. Start with [HANDOFF.md](HANDOFF.md) for the latest checkpoint.

## Project guide

| File | Purpose |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Repository working rules, safety boundaries, and required documentation maintenance. Web changes also follow [apps/web/AGENTS.md](apps/web/AGENTS.md). |
| [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) | Business context, architecture, environments, people, and current product scope. |
| [DECISIONS.md](DECISIONS.md) | Accepted decisions, implementation state, rationale, and superseded assumptions. |
| [ROADMAP.md](ROADMAP.md) | Current rollout sequence, dependencies, unresolved choices, and deliberate deferrals. |
| [HANDOFF.md](HANDOFF.md) | Where to resume, last work, verification evidence, and hosted unknowns. |
| [README.md](README.md) | Product entry point, setup, commands, and feature-document index. |

Keep feature detail in its own document, and link it from this index and the
appropriate context/decision/roadmap/handoff note. This also applies to durable
Markdown documentation beside implementation code. Prefer relative repository
links; keep secrets and setup tokens out of all documentation.

## Current product

| Surface | Route / behavior |
| --- | --- |
| Order Desk | `/dashboard`: paginated saved orders, combined search/filters, payment/stage evidence, salesperson and delivery state. |
| Order details | `/orders/[orderId]`: source facts, scheduling links, comments, and closed/lazy apparel and activity sections. |
| Delivery Desk | `/delivery-planning`: day/run planning, linked order candidates, standalone errands/tasks, and driver/history/rate views. |
| Delivery Tracking | `/job-tracking`: find delivery jobs and follow their saved activity and assigned run. |
| Pricing | `/tool/pricing`: screen print, embroidery, DTG/DTF calculations, quote comparisons and exports. Options are tab/session scoped, not durable shared quotes. |
| Printavo Sync | `/reporting/printavo-sync`: explicit manual 10/25/100 recent-order fetches, results/history, and coverage information. Authorized individual refresh is available from order details. |
| Accounts | `/account`, `/account/password`, `/account/recover`, `/auth/confirm`: profile, password change, and invite/recovery setup. |
| Audit Review | `/audit-review`: recorded changes and integration activity for authorized administrators. |

Normal order browsing/reloading reads saved Supabase data; it does not contact
Printavo. Candidate orders are planning suggestions, not proof of payment,
production completion, or dispatch readiness. See the
[team quick start](docs/order-desk-quick-start.md).

The latest launch plan is **Dylan's named account, then Cole, then a joint pilot;
build Team administration before onboarding Allison, Haley, and remaining staff**.
Owner grants and staff details still need confirmation. The Team UI,
owner/admin target restrictions, and business-owner protections are planned,
not already implemented. See [ROADMAP.md](ROADMAP.md).

## Feature controls

The [central feature catalog](apps/web/lib/features/feature-flags.ts) separates
availability from permissions. Actual hosted settings must be checked separately.

- S&S Inventory is disabled in code and hidden from navigation.
- Production workflows and operational reports are retained. Enable
  `MYTHIC_ENABLE_RETAINED_FEATURES=true` only in an appropriate local/staging
  regression environment; do not delete their code or data because they are hidden.
- Delivery Desk, Delivery Tracking and Audit Review have server-side switches.
  Pricing and manual Printavo fetching are enabled in the catalog, subject to
  their respective active-profile permissions.
- Apparel ordering uses `MYTHIC_APPAREL_ORDERING_MODE=off|review|live`; missing or
  invalid values hide it. Review is read-only matching. Live allows internal
  mapping confirmation, but external vendor operations remain separately guarded.
  Keep `MYTHIC_ENABLE_SS_ORDER_SUBMISSION=false` and
  `MYTHIC_ENABLE_PRINTAVO_STATUS_UPDATES=false` during the pilot.
- Scheduled Printavo fetching is a separate production worker, enabled only
  when `MYTHIC_ENABLE_PRINTAVO_SCHEDULE=true` and its deployment/credentials are
  ready. Merely running local Next.js does not start that schedule.

## Repository layout

```text
apps/web/             Next.js application, configuration, tests, deployment manifest
supabase/migrations/  Schema changes and database permission/RPC definitions
supabase/tests/       Local transactional database checks
supabase/templates/   Invite and recovery email templates
supabase/seed.sql     Development fixtures, not an employee-onboarding tool
scripts/              Migration/test helpers, backups, schedule generation, maintenance
docs/                Feature guides, specifications, business references
```

## Local development

Use the Node version in [apps/web/.nvmrc](apps/web/.nvmrc) and install dependencies
from both lockfiles, starting at the repository root:

```sh
npm ci
npm --prefix apps/web ci
```

Create `apps/web/.env.local` from the tracked
[reference template](apps/web/.env.local.example), then fill the intended target's
settings privately. It is the single environment file for local development and
builds. Do not add `.env.development.local`, which would override it only in dev.
Restart Next.js after environment changes.

- `NEXT_PUBLIC_SUPABASE_TARGET=local`: Docker-based Supabase.
- `NEXT_PUBLIC_SUPABASE_TARGET=development`: hosted Supabase. This legacy target
  name is also used by the live app; it does not prove the database is disposable
  or that a separate production database exists.

For local Supabase, Docker Desktop or a compatible runtime must be running:

```sh
npm run supabase:start
npm run dev
```

Use separate terminals for services as needed. Use `npm run supabase:status` to
inspect the local stack. Hosted Supabase does not require starting local Docker.
The CLI-linked project used by migration/backup commands is independent of the
app's target. Never assume switching `.env.local` relinks the CLI.

Credentials belong in secure local/deployment settings. Browser code receives
publishable Supabase credentials only; worker/service, Printavo, S&S, Maps and
cron credentials remain server-side. Never paste them into project notes.

## Configuration and Printavo scheduling

| Configuration | Source |
| --- | --- |
| Feature availability | [feature-flags.ts](apps/web/lib/features/feature-flags.ts) |
| Printavo times, pacing and coverage budget | [printavo-fetch.json](apps/web/config/printavo-fetch.json) |
| Standard delivery days/window | [delivery-schedule.ts](apps/web/config/delivery-schedule.ts) |
| Cumulative overdue review tiers | [order-desk.ts](apps/web/config/order-desk.ts) |
| Password length rules | [accounts.ts](apps/web/config/accounts.ts) |

Operational time is Tulsa / `America/Chicago`, with daylight saving changes.
Printavo's configured checks are daily midnight, weekdays every 20 minutes from
8 a.m. through 5:20 p.m., plus 5:30 p.m. Coverage polling has its own checkpoint
and bounded page/time budget; it is not a permanent 75-order cap or a full
historical backfill. Shared permits pace application requests across workers.

After changing schedule configuration, generate and check the manifest:

```sh
npm run printavo:schedule:generate
npm run printavo:schedule:check
```

Commit the source config with [apps/web/vercel.json](apps/web/vercel.json).
The worker handles `POST /api/scheduled/printavo` and checks its bearer secret,
production environment, feature state, and schedule metadata. Hosted database
migrations, matching server-only worker credentials, vendor credentials, and a
verified scheduled run are separate activation steps. See
[Printavo Sync](docs/prd/printavo-sync.md), not old polling assumptions.

## Database and employee onboarding

Use SQL migrations under [supabase/migrations](supabase/migrations). Inspect the
current database and migration history first. Prefer incremental local application
with `npm run supabase:migrate:local`; the feature-targeted runner is documented
in [Delivery Desk setup](docs/prd/delivery-desk-setup.md). Generate local types
with `npm run supabase:types` when appropriate.

`npm run supabase:reset` is destructive fixture recreation for an explicitly
disposable local database. It is not a routine setup, upgrade, recovery, or
employee-onboarding step. Existing local data can include real synced orders.
Do not rerun development user seeds against hosted staff accounts.

For a hosted release, confirm the linked target, back up as appropriate, inspect
`npm run supabase -- db push --linked --dry-run`, apply only reviewed migrations,
and deploy the matching app. A migration file's presence in Git is not evidence
that it reached the hosted database.

[Account onboarding](docs/account-onboarding.md) explains invite-only Auth,
production URLs, SMTP, templates, profile review, existing-account setup and
shared-password retirement. Auth/SMTP configuration is hosted configuration,
not something a migration or clone automatically installs. Preserve employee
IDs/history; verify delivery/recovery before retiring shared passwords.

## Verification

From `apps/web`, for relevant application changes:

```sh
npm test
npm run lint
npx tsc --noEmit
npm run build
npm run build:retained
```

From the repository root, with the intended local database running and migrated:

```sh
npm run supabase:test:delivery
node --experimental-strip-types scripts/test-account-auth-local.mjs
```

The first command covers the local delivery, audit, order, fetch, access,
workspace and account SQL suites plus stage-mapping parity. The Auth integration
runner creates/removes its own local fixtures; never run it against hosted
Supabase. See [HANDOFF.md](HANDOFF.md) for historical evidence. Documentation
changes need link/consistency checks; don't make live vendor calls just to test
Markdown. Staff-device acceptance and hosted checks remain separate.

## Database backups

Manual database backups use [scripts/backup-supabase.mjs](scripts/backup-supabase.mjs):

```bash
# Hosted database: requires Docker Desktop, an active project, and CLI login/link.
npm run supabase:backup

# Optional guard: abort unless the already-linked project matches this reference.
npm run supabase:backup -- --project-ref YOUR_PROJECT_REF

# Local Docker database only.
npm run supabase:backup -- --local
```

The default destination is `~/workspace/mythic/backups`, created automatically
with private permissions. Each run creates a unique UTC-dated folder labeled
`hosted-<project-ref>` or `local`. The script uses the CLI's linked project,
independently of the app's `NEXT_PUBLIC_SUPABASE_TARGET`; it never relinks or
changes the database. If needed, run `npm run supabase -- login` and
`npm run supabase -- link --project-ref YOUR_PROJECT_REF` beforehand. CLI login/link
must already provide credentials, or configure `SUPABASE_DB_PASSWORD` securely
in the invoking environment; the backup does not prompt for a password.

The bundle includes roles, schema, records, migration history, repository migration
sources, a coverage/readme file, and a manifest with file sizes/SHA-256 checksums.
Failed runs retain a hidden `.incomplete-*` folder and exit unsuccessfully.
Previous backups are never overwritten or pruned. Raw CLI errors are suppressed
to avoid exposing credentials. Run `npm run supabase:test:backup` for script tests.
The export syntax is verified for the installed Supabase CLI v2; another major
version is rejected until its flags are reviewed.

Backups contain sensitive data: keep them outside Git and copy them to encrypted
off-device storage. They are **not** complete Supabase project clones: uploaded
Storage files, API keys, project/Auth settings, and encryption root keys require
separate protection. Logical dumps can omit custom objects in managed Auth/Storage
schemas; the included migration sources help recreate those objects during a
reviewed restore, but must not be blindly replayed. Exports run sequentially
without a shared cross-file snapshot, so use a quiet period and retain managed
backups/PITR for a busy live database. Test restoration into a separate project
before relying on an export. See [Supabase's backup/restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).

## Feature and reference documents

These links cover the existing durable feature/reference Markdown documents.
Dated historical material can explain a decision; it is not a current deployment
checklist. Use the core records above to establish scope first.

### Current operational guides

| Document | Use |
| --- | --- |
| [Account onboarding](docs/account-onboarding.md) | Hosted Auth/SMTP/templates, setup/recovery, profiles and password retirement. |
| [Roles and entitlements](docs/Roles-and-Entitlements.md) | Profile permission dimensions and planned Team-management boundaries. |
| [Order Desk quick start](docs/order-desk-quick-start.md) | Employee walkthrough and pilot tasks. |
| [Operations workspace](docs/prd/operations-workspace.md) | Paginated queries, evidence/ownership rules, candidate filters and shared scheduling defaults. |
| [Order access and usability](docs/prd/order-desk-usability-fixes.md) | Employee reads, senior fetching, audit handling, run naming and return state. |
| [Printavo Sync](docs/prd/printavo-sync.md) | Fetches, request coordination, coverage, schedule activation and audit trail. |
| [Delivery Desk setup](docs/prd/delivery-desk-setup.md) | Implemented delivery increments, schema, migration and verification notes; newer entries extend the foundation. |
| [Delivery Desk integration review](docs/prd/delivery-desk-integration-review.md) | Source-system analysis and dated implementation comparisons; initial proposals are not all shipped. |
| [Pricing migration](docs/pricing-tool-migration.md) | Pricing behavior, rates/fixtures, quote-session limits and exports. |
| [UX audit checklist](docs/prd/ux-audit-checklist.md) | Item-level local completion, historical checks and deferred package 6. Current rollout is in ROADMAP. |

### Retained production designs and later ideas

| Document | Use |
| --- | --- |
| [Production workflow wishlist](docs/production-workflow-wishlist.md) | Later production, QR, receiving, time and reporting ideas. |
| [Production workflow POC](docs/prd/production-workflow-poc.md) | Retained workflow objectives and scope. |
| [Production data model](docs/prd/data-model.md) | Workflow/job/task design; migrations determine actual schema. |
| [Workflow configuration](docs/prd/workflow-config.md) | Versioned workflow definitions and derived phase design. |
| [POC implementation plan](docs/prd/poc-implementation-plan.md) | Historical production build phases, not today's next task. |
| [Department roles and queues](docs/prd/department-roles-and-queues.md) | Earlier queue design intent; not the account-administration implementation. |

### Historical plans and business evidence

| Document | Use |
| --- | --- |
| [December 11 rollout review](docs/rollout-readiness-2026-12-11.md) | Historical findings; its parallel-pilot sequence is superseded. |
| [Earlier medium-build next steps](docs/next-steps.md) | Production-first roadmap superseded for current rollout. |
| [Earlier database strategy](docs/prd/database-environment-strategy.md) | Historical POC environment design, not permission to reset current data. |
| [Cole workflow review](docs/business-docs/cole-workflow-review.md) | Earlier Monday columns and business questions. |
| [Production process tree](docs/business-docs/production-process-tree.md) | Original business process and parallel-track reasoning. |
| [S&S / Printavo reconciliation](docs/business-docs/ss-printavo-pilot-2026-09-10.md) | Historical matching evidence and confidence limits; no purchasing authorization. |
| [Printavo status inventory](docs/business-docs/printavo/statuses/statuses.md) | Dated source status list and candidate interpretations, not a fresh vendor check. |

Additional source artifacts: [Printavo API reference](docs/vendor/printavo.apib)
and [September Printavo/S&S business notes](docs/business-docs/September%202026%20Printavo%20and%20SS%20Orders.docx).
Raw business JSON exports and secrets are not part of the documentation handoff.
