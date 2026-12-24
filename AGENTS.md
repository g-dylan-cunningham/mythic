# Working on Mythic

Use [README.md](README.md) for setup and the document index. Read
[PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) when business/architecture context is
needed, [DECISIONS.md](DECISIONS.md) for relevant constraints, and
[ROADMAP.md](ROADMAP.md) when choosing or continuing planned work. Do not load
every feature guide by default. For web changes, also follow
[apps/web/AGENTS.md](apps/web/AGENTS.md). User instructions override older plans.

## Documentation: small, selective, current

Update docs only when work changes a durable fact, an accepted decision, setup,
or an unresolved next step. Routine tests, log reviews, resolved incidents and
session summaries belong in the response/PR/Git history, not ongoing MD entries.

Each fact has one home:

- **README:** setup, commands and a linked index of durable feature documents.
- **PROJECT_CONTEXT:** stable business context, architecture and environments.
- **DECISIONS:** accepted choices and reasons, not implementation/status tracking.
- **ROADMAP:** open work, dependencies, deferrals and brief rollout status.
- **Feature guides:** detailed behavior, configuration and operational procedures.

Edit or replace stale content; do not append a running chronology, repeat the
same status in several files, or update review dates just because a file was
read. Do not recreate HANDOFF.md for routine sessions. Only add a temporary
resume note to ROADMAP when interrupted work has essential state unavailable
from code/Git; remove it when resolved. A new Codex workspace is not itself a
reason to create another continuity document.

Use soft word budgets: about 600 for AGENTS, 500 each for context/decisions,
and 300 for roadmap. Preserve essential constraints. Before adding a doc,
update an existing guide if suitable. Index new durable guides in README,
including Markdown beside code. Add links elsewhere only where useful; repair
incoming links when moving/deleting files. Keep historical plans labeled as such.
Never record secrets, setup tokens or raw customer exports in docs.

## Data, integrations and access

- Migrations in [supabase/migrations](supabase/migrations) define the schema.
  Verify the target before changes: the app target and CLI link are independent.
  Preserve synced orders, employee IDs, delivery relationships and audit history.
  Local data is not automatically disposable; resets/seeds require an explicitly
  disposable database and are not employee-onboarding tools.
- Keep privileged/vendor credentials server-side, out of client code, public
  variables, HTML and logs. Vendor URLs may contain credentials: strip query
  strings and exclude raw bodies/error details from diagnostics.
- Desk browsing reads saved Supabase data. Preserve explicit/scheduled vendor
  fetching, shared request limits, and separate vendor-write gates. Ingestion
  must not automatically materialize production/delivery jobs. Status labels
  alone do not establish payment, garment arrival or dispatch readiness.
- Use the [feature catalog](apps/web/lib/features/feature-flags.ts) locally on the
  server. Availability is separate from authorization: enforce active profile,
  role/authority and feature state at routes/actions/handlers and DB boundaries.
  Navigation hiding and public flags are not security controls.
- Disabled features are retained, not deprecated. Preserve their code/data and
  compatibility unless explicitly authorized otherwise. Schema changes touching
  them need a reactivation/compatibility plan. Do not enable S&S Inventory,
  retained production tools or vendor writes because an old plan mentions them.

## Verification

Use checks appropriate to the change; commands are in
[README](README.md#verification). Access/data changes need positive and negative
boundary tests. Shared changes must preserve retained-feature builds. Docs-only
work needs link/scope/command checks, not app builds, live fetches or DB resets.
