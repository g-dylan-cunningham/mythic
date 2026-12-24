# Handoff

Checkpoint: December 24, 2026. Code baseline: `main` at `c98ccc0`
(`reset password validation update`, December 21). Documentation below was
added/refreshed after that code commit; it does not imply a new deployment.

## Start here

Read [AGENTS.md](AGENTS.md), [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md),
[DECISIONS.md](DECISIONS.md), and [ROADMAP.md](ROADMAP.md).
[README.md](README.md) contains setup, verification commands and the full
feature-document index. Use code/migrations for implementation truth and dated
service checks for hosted truth. Current user direction overrides old plans.

## Most recent work

- Refreshed README for the current operational tools and indexed feature docs.
- Added these four lightweight continuity notes. Added root development rules
  requiring documentation maintenance; web-specific instructions point to them.
- Marked older rollout/database planning as historical and connected the account
  guide to the latest rollout. No application, schema, account, DNS, SMTP, or
  deployment setting was changed by this documentation task.
- Checked local Markdown links and core document coverage, plus whitespace/diff
  consistency. Application/database suites were not rerun for documentation.

The current conversation's last account action updated Dylan's Gmail draft
**Re: DNS updates needed** for Cole with the new rollout; it was saved, not sent
by the assistant. Verify its current state in Gmail if revisiting it. Its text
is a communication draft, not evidence of completed DNS/account changes.

## Immediate next step

Review the new context/decisions/roadmap with Dylan, refining them as we go;
do not treat them as a request for a new feature build. When rollout work is
authorized, verify production readiness, then provision Dylan's named account
with Cole's approval, onboard Cole, and build Team tools before other employees.
Use [the hosted account runbook](docs/account-onboarding.md).

## Known status and boundaries

- Account/profile/password/setup flows exist. Team administration and its
  owner/admin target protections do not. No supported impersonation exists.
- Dylan first, Cole next is the agreed sequence. Cole's approval of Dylan's
  owner access and Allison/Haley's final access are outstanding confirmations.
- Actual staff email addresses remain unverified; preserve existing user IDs
  and history. Do not reuse test-directory assumptions as approved production
  access or rerun seed scripts against hosted accounts.
- Intended canonical URL: `https://ops.mythic.press`. Existing Vercel address:
  `https://mythic-kappa.vercel.app`. Last identified Supabase project is
  `mythic-ops-dev` / `rwurpoucnbieuogidixr`; the app calls this target
  `development`. Verify it and the independent CLI link before operations.
- Resend setup/domain DNS work has been discussed and requested. Current DNS,
  verification, SMTP, canonical Auth URLs/templates, deployment commit, and
  hosted migration status were not rechecked in this documentation pass.
- Schedule code/config exist; production activation and observed successful
  runs need fresh verification. No local background runner is added here.
- S&S Inventory stays disabled. Production/reporting remain retained. Do not
  enable external purchasing or Printavo writes, or resume deferred audit
  package 6/order completion, without an explicit scope change.

## Verification evidence to carry forward

The [UX checklist](docs/prd/ux-audit-checklist.md) records a December 20 local
checkpoint with 192 app tests, 353 database assertions, 37 stage-mapping
comparisons, lint/types, builds, and browser checks. Account-related changes
continued December 21; see [onboarding](docs/account-onboarding.md), its local
Auth integration runner, and Git history. These are historical results, not
fresh checks of this checkout or hosted acceptance. Rerun appropriate checks
when implementation changes; a browser viewport check is not staff-phone signoff.

Latest repository migration at this checkpoint:
[20261221052006_account_onboarding_profile_lookup.sql](supabase/migrations/20261221052006_account_onboarding_profile_lookup.sql).
Its presence does not establish that it or earlier migrations reached hosted
Supabase. Never infer pending migrations solely from this note.

## Moving to the Mythic account

Carry the committed repository and this handoff, not secrets or raw data in a
chat transcript. Verify GitHub/local workspace access and separately connect
the required Vercel, Supabase, Resend/DNS, Gmail/Drive sources as authorized.
Recover actual environment values through existing secure storage/settings;
[the example](apps/web/.env.local.example) is only a template. Database contents,
Auth configuration, Storage files, and backups are not recreated by cloning Git.
See [README backup boundaries](README.md#database-backups).
