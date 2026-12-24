# Mythic Operations

Internal tools for Mythic Press: understand Printavo orders, plan deliveries,
calculate pricing and manage accounts. Printavo remains the commercial order
and payment system of record; Mythic adds operational coordination.

## Project guide

| File | Purpose |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Working rules and selective documentation policy. Web work also follows [apps/web/AGENTS.md](apps/web/AGENTS.md). |
| [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) | Stable business, architecture and environment context. |
| [DECISIONS.md](DECISIONS.md) | Accepted choices and reasons. |
| [ROADMAP.md](ROADMAP.md) | Current rollout status, open work and deferrals. |

This README owns setup/commands and the feature index below. Keep detailed
procedures in their guides, routine history in Git, and secrets in private
settings. Read only what the task needs; no routine handoff document is required.

## Current product

| Surface | Route / behavior |
| --- | --- |
| Order Desk | `/dashboard`: paginated saved orders, search/filters, source explanations, salesperson and delivery state. |
| Order details | `/orders/[orderId]`: source facts, scheduling, comments, lazy apparel/activity. |
| Delivery Desk | `/delivery-planning`: linked orders, standalone tasks, runs, driver/history/rate views. |
| Delivery Tracking | `/job-tracking`: jobs, activity and assigned runs. |
| Pricing | `/tool/pricing`: print/embroidery/DTG/DTF calculations, comparisons and exports; quotes are session scoped. |
| Printavo Sync | `/reporting/printavo-sync`: manual 10/25/100 fetches, results/history; individual refresh from order details. |
| Accounts | `/account`, `/account/password`, `/account/recover`, `/auth/confirm`: profile, password and invite/recovery flows. |
| Audit Review | `/audit-review`: instrumented changes for authorized administrators. |

Browsing reads saved Supabase data, not Printavo. Candidate orders are planning
suggestions, not dispatch approval. See the [team quick start](docs/order-desk-quick-start.md).

## Feature controls

[Feature flags](apps/web/lib/features/feature-flags.ts) control availability,
separately from authorization. Verify actual hosted values when relevant.

- S&S Inventory is disabled; production/reporting are retained behind
  `MYTHIC_ENABLE_RETAINED_FEATURES`. Preserve their code/data and test compatibility.
- Delivery Desk/Tracking and Audit Review have server switches. Pricing/manual
  fetching remain subject to active-profile permissions.
- Apparel mode is `MYTHIC_APPAREL_ORDERING_MODE=off|review|live`; vendor operations
  are separately guarded. Keep `MYTHIC_ENABLE_SS_ORDER_SUBMISSION=false` and
  `MYTHIC_ENABLE_PRINTAVO_STATUS_UPDATES=false` for the pilot.
- Background fetching requires `MYTHIC_ENABLE_PRINTAVO_SCHEDULE=true` in Vercel
  Production. Starting local Next.js does not start a scheduler.

## Local development

Use [apps/web/.nvmrc](apps/web/.nvmrc) for Node and install both lockfiles:

```sh
npm ci
npm --prefix apps/web ci
```

Create `apps/web/.env.local` from the [example](apps/web/.env.local.example).
Keep credentials private; restart Next.js after changes. Do not add a competing
`.env.development.local`. `NEXT_PUBLIC_SUPABASE_TARGET=local` selects Docker;
`development` selects hosted Supabase, including the live app's legacy target.
The target name does not make hosted data disposable. The CLI link is independent.

```sh
# Local Supabase requires Docker; omit this for hosted development.
npm run supabase:start
npm run supabase:status
npm run dev
```

Layout: [apps/web](apps/web) contains the app; [supabase/migrations](supabase/migrations)
the schema record; [supabase/tests](supabase/tests) local DB checks;
[supabase/templates](supabase/templates) Auth email templates; [scripts](scripts)
maintenance tools; [docs](docs) detailed guides. Development seeds are not onboarding.

## Configuration and Printavo scheduling

| Configuration | Source |
| --- | --- |
| Feature availability | [feature-flags.ts](apps/web/lib/features/feature-flags.ts) |
| Printavo windows, pacing and coverage | [printavo-fetch.json](apps/web/config/printavo-fetch.json) |
| Standard delivery days/window | [delivery-schedule.ts](apps/web/config/delivery-schedule.ts) |
| Overdue review tiers | [order-desk.ts](apps/web/config/order-desk.ts) |
| Password rules | [accounts.ts](apps/web/config/accounts.ts) |

Operational time is Tulsa (`America/Chicago`). Printavo checks run at midnight
and on configured weekday business intervals. Coverage uses a checkpoint/budget,
not a permanent 75-order cap. After changing schedule config:

```sh
npm run printavo:schedule:generate
npm run printavo:schedule:check
```

Commit config with generated [apps/web/vercel.json](apps/web/vercel.json).
Vercel targets `POST /api/scheduled/printavo`; hosted migrations, worker/vendor
credentials, cron secret and production flag must match the deployment.
[Printavo Sync](docs/prd/printavo-sync.md) covers activation, rate limits and
`[printavo.fetch]` diagnostics in Vercel Runtime Logs.

## Database and employee onboarding

Verify the app target and independent CLI link before DB operations. Apply
reviewed [migrations](supabase/migrations) incrementally; never assume Git files
prove migrations reached the hosted database. Local commands: `npm run supabase:migrate:local` and
`npm run supabase:types`. See [Delivery Desk setup](docs/prd/delivery-desk-setup.md)
for the feature-targeted runner. `supabase:reset` recreates fixtures destructively
and is only for explicitly disposable local data, not routine upgrades/onboarding.

For hosted releases, back up as appropriate, inspect
`npm run supabase -- db push --linked --dry-run`, apply reviewed migrations,
then deploy matching code. Preserve synced orders, employee identities/history
and delivery relationships; do not seed hosted employee accounts.

[Account onboarding](docs/account-onboarding.md) covers invite-only Auth, URLs,
Resend SMTP, templates, profiles and shared-password retirement. These hosted
settings are not installed by cloning Git or applying migrations. Current
onboarding sequence and remaining acceptance checks are in [ROADMAP](ROADMAP.md).

## Verification

From `apps/web`, as relevant to the change:

```sh
npm test
npm run lint
npx tsc --noEmit
npm run build
npm run build:retained
```

From root, against migrated local Supabase only:

```sh
npm run supabase:test:delivery
node --experimental-strip-types scripts/test-account-auth-local.mjs
```

The DB suite covers delivery/audit/orders/fetch/access/workspace/accounts and
stage-mapping parity. Auth tests create/remove local fixtures. See the
[UX checklist](docs/prd/ux-audit-checklist.md) for historical acceptance, not a
fresh test result. Docs-only changes need link/command checks, not live fetches.

## Database backups

[The backup tool](scripts/backup-supabase.mjs) uses the CLI-linked project,
independently of the app target. Hosted dumps need Docker and existing CLI
login/link (or a securely supplied `SUPABASE_DB_PASSWORD`); the tool never relinks.

```sh
npm run supabase:backup -- --project-ref YOUR_PROJECT_REF
npm run supabase:backup -- --local
npm run supabase:test:backup
```

Default destination: `~/workspace/mythic/backups`, with private, unique folders;
existing backups are never pruned/overwritten. Bundles include roles, schema,
records, migration history/sources and a coverage/checksum manifest. Failures
retain `.incomplete-*` folders. Installed CLI v2 is supported; inspect the script
before changing CLI major versions.

Keep exports outside Git and in encrypted off-device storage. They are not
complete project clones: protect Storage files, Auth/project settings and keys
separately. Managed-schema custom objects may need reviewed migration sources;
never replay them blindly. Dumps lack a shared cross-file snapshot: use a quiet
period and managed backups/PITR for busy databases. Test restores into a separate
project. [Supabase backup/restore reference](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).

## Feature and reference documents

Read these guides on demand. Historical material explains earlier work; it is
not the current execution plan. Open work is in [ROADMAP](ROADMAP.md).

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
Raw business exports and secrets do not belong in project notes.
