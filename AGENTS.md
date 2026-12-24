# Working on Mythic

These instructions apply across the repository. For web application work, also
read [apps/web/AGENTS.md](apps/web/AGENTS.md).

## Start with the project record

Read [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md), [DECISIONS.md](DECISIONS.md),
[ROADMAP.md](ROADMAP.md), and [HANDOFF.md](HANDOFF.md) before substantial work.
Use [README.md](README.md) for setup and the feature-document index, then read
the documents relevant to the task. Inspect code when documentation and behavior
disagree; flag the discrepancy rather than silently treating an old plan as fact.
The user's current instructions take precedence over earlier plans.

## Keep continuity current

Update documentation as part of the development task, not only at handoff:

- **PROJECT_CONTEXT:** update durable business knowledge, architecture,
  terminology, environments, integration boundaries, and current feature scope
  learned during development. Identify unverified assumptions.
- **DECISIONS:** record material user-approved decisions and their reason,
  including scope exclusions. Distinguish accepted intent from implementation;
  mark superseded decisions and link the replacement. Do not turn suggestions
  into approvals.
- **ROADMAP:** reflect completed work, changed sequencing, dependencies, blockers,
  deferred work, and new context that changes priorities. Separate local
  implementation, deployment, and employee acceptance.
- **HANDOFF:** at a meaningful stopping point, record what changed, actual
  verification, unresolved issues, and the concrete next step. Include the code
  baseline when useful. Do not claim hosted settings, migrations, DNS, email,
  or scheduled jobs are working without dated verification.
- **README:** keep setup commands, product overview, and the document index
  accurate. Keep detailed feature explanations in their own documents.

Update only the files materially affected; avoid copying the same narrative into
all six files. Give time-sensitive status a review date and evidence. Historical
test results are not fresh verification. Keep the four continuity notes concise
working documents, with links to detail rather than transcripts.

Every new durable feature/specification/runbook Markdown file, including one
beside code, must have a descriptive relative link from the appropriate core
document. Keep the README feature-document index complete. When moving or
renaming a document, repair its incoming links. Label historical plans so a new
assistant does not execute superseded rollout or reset instructions.

Never put passwords, tokens, private setup links, raw customer exports, or
credential values into these records. Record configuration names and secure
setup locations instead. Prefer repository-relative links over machine paths.

## Data and integration boundaries

- SQL migrations in [supabase/migrations](supabase/migrations) are the schema
  record. App target selection and the CLI-linked database are independent;
  verify the target before migration, backup, or data maintenance.
- Preserve synced Printavo data, employee identities, delivery relationships,
  and audit history. Local data is not automatically disposable. Seed/reset
  scripts are for explicitly disposable development databases, not onboarding.
- Keep vendor and privileged Supabase credentials server-side. Never place them
  in `NEXT_PUBLIC_` variables, client code, rendered HTML, or logs.
- If a vendor requires credentials in query parameters, make the call only
  server-side over HTTPS. Strip query strings and redact sensitive fields from
  diagnostics; prefer header authentication when supported.
- Ordinary desk navigation reads saved Supabase data. Preserve explicit vendor
  fetches, shared Printavo request coordination, and separate vendor-write gates.
  Do not infer payment, garment arrival, or dispatch readiness from a workflow
  label alone.

## Feature availability and permissions

- Centralize feature availability in the existing
  [feature catalog](apps/web/lib/features/feature-flags.ts). Resolve flags locally
  on the server; do not add a remote configuration request for rollout checks.
- Availability and authorization are separate. Check active profile, role,
  department/authority where applicable, and feature state at every relevant
  route, Server Action, handler, and database boundary. Hiding navigation alone
  is insufficient; `NEXT_PUBLIC_` flags are not security controls.
- Disabled features are retained, not deprecated. Do not delete, rename,
  broadly refactor, or change their behavior/data without task authorization.
  Shared changes must remain compatible and build with retained features on.
  Schema changes touching retained features need an explicit compatibility and
  reactivation plan.
- Keep background ingestion separate from production-job materialization, and
  external vendor writes separate from internal UI/review availability.
- Current focus and intentional deferrals are in [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md)
  and [ROADMAP.md](ROADMAP.md). S&S Inventory is currently disabled; do not
  reactivate it or the production suite merely because older docs describe them.

## Verification

Use checks appropriate to the change; see [README.md](README.md#verification).
Authorization/data changes need meaningful positive and negative tests at the
affected boundaries. Shared application changes must also preserve the
retained-feature build. Documentation-only changes need link, command, scope,
and consistency review; they do not require live vendor calls or database resets.
