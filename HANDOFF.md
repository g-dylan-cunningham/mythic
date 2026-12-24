# Handoff

Checkpoint: December 24, 2026. Code baseline: `main` at `5137486`
(`docs update for business codex migration`). Vercel's current Production
deployment was independently read back at that commit on December 24.

## Start here

Read [AGENTS.md](AGENTS.md), [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md),
[DECISIONS.md](DECISIONS.md), and [ROADMAP.md](ROADMAP.md).
[README.md](README.md) contains setup, verification commands and the full
feature-document index. Use code/migrations for implementation truth and dated
service checks for hosted truth. Current user direction overrides old plans.

## Most recent work

- Added safe structured server diagnostics for manual/scheduled/order-detail
  Printavo fetches. `[printavo.fetch]` records start, skip, completion and failure
  with stage/run/page/counts/duration and safe HTTP/database codes. Permit-gate
  errors distinguish setup/unavailable/wait failures. Secondary failure-history
  errors are logged without masking the original error. Scheduled setup/auth/
  metadata failures/skips are visible too. No schedule, database schema,
  production settings or API request volume changes. No hosted fetch triggered.
  Deploy these changes before using the new logs to diagnose the live failure;
  success is not established by this local implementation. See the
  [diagnostic runbook](docs/prd/printavo-sync.md#diagnosing-fetches-in-vercel).
  Verification: 198 application tests passed (including six diagnostic/privacy
  tests), lint, TypeScript, normal production build and retained-feature build
  passed. The restricted build stalled and was stopped; both builds completed
  with normal process permissions. Documentation links/diff checks passed.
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

The user reports `ops.mythic.press` resolves, the Resend key is saved privately,
and Supabase SMTP configuration is done. Provided settings were host
`smtp.resend.com`, port `465`, username `resend`, the private key as password,
and sender `Mythic Operations <accounts@auth.mythic.press>`. These are user-reported
completion, not independently read-back settings or proof of delivery.

The user supplied a screenshot showing Site URL `https://ops.mythic.press` and
the redirect entry `https://ops.mythic.press/auth/confirm`, then was given the
repository invite/recovery templates. Template installation has not been
independently read back. The user has requested testing. Read-only HTTPS checks
on December 24 returned 200 for `/login`, `/account/recover` (including its setup
link form), and `/auth/confirm` without a token. These establish page availability,
not successful token verification or password setup. Public hosted Auth settings
also confirmed email enabled, public signup disabled, and confirmation required.

The user selected `gdylanc@gmail.com`, sent the new-user invitation themselves,
and reports receiving the email, completing password setup, and successfully
signing in at Mythic Ops. Hosted admin reads confirmed the account/email and its
matching `staff` profile. The user explicitly requested promotion to Owner.
The targeted API update guarded by Auth user ID and current role `staff` failed
with database `42501` (UPDATE privilege denied); no profile change or audit
insert occurred. The key's successful Auth admin access does not imply profile
write privileges. Do not broaden database grants just for this one-off change.

After the user was given the targeted SQL Editor update, a new hosted readback
confirmed `gdylanc@gmail.com` now has role `owner`. The assistant did not perform
the successful mutation. The user is looking for Audit Review: current code
places it under the header's Tools dropdown, at `/audit-review`, for active
owners/admins when the audit feature is enabled. Native Chrome inspection now
confirms that the hosted Audit Review page opens for Dylan. The user explicitly
deferred reset/forgot-password tests while investigating scheduled fetching. No
invitation, role, or password change has been made by the assistant. See
[the hosted account runbook](docs/account-onboarding.md).

Current side question: enabling browser/API access for further assistance. Local
browser access was unavailable for this chat; official setup uses desktop
Settings > Computer Use, the ChatGPT browser extension, and an @Chrome/tab
mention in a computer-enabled chat. A fresh chat may be needed if this chat's
connection remains unavailable. The user has now added the hosted key privately
under `SUPABASE_DEV_SERVICE_ROLE_KEY` in `apps/web/.env.local`. On December 24,
the configured URL matched `rwurpoucnbieuogidixr.supabase.co`; Auth admin reads
and the target account's profile ID/role read succeeded. Only the target account's
result was reported; no key values were printed. The variable name is legacy;
the SDK clients accept a current `sb_secret_...` key too. Browser control and
admin API credentials are independent of the user's application role.

Browser-extension access was unavailable on December 24, but native Chrome
inspection subsequently worked. No service settings were changed by the
assistant. User screenshots show Domain verified, all displayed
DKIM/sending records Verified, sending on, receiving off, and tracking
unconfigured. They showed Opportunistic TLS; the recommended switch to Enforced
TLS is not yet confirmed. API-key permission/domain restriction was instructed
but not independently verified. Never store key values or setup tokens here.

## Known status and boundaries

- Account/profile/password/setup flows exist. Team administration and its
  owner/admin target protections do not. No supported impersonation exists.
- Dylan first, Cole next is the agreed sequence. Dylan's role is now verified
  Owner after the manual update. Cole's agreement/access duration remains a
  business follow-up; Allison/Haley's final access is still unconfirmed.
- Actual staff email addresses remain unverified; preserve existing user IDs
  and history. Do not reuse test-directory assumptions as approved production
  access or rerun seed scripts against hosted accounts.
- Intended canonical URL: `https://ops.mythic.press`. Existing Vercel address:
  `https://mythic-kappa.vercel.app`. Last identified Supabase project is
  `mythic-ops-dev` / `rwurpoucnbieuogidixr`; the app calls this target
  `development`. Verify it and the independent CLI link before operations.
- Resend verification/sending readiness is evidenced by the supplied screenshots;
  SMTP is reported saved. The custom app's public Auth pages respond over HTTPS;
  public signup/confirmation settings were checked. URL values are evidenced by
  the screenshot. Template content, deployment commit, hosted migration history,
  and actual email/password-flow acceptance remain unverified.
- Printavo schedule diagnosis, December 24: Vercel Observability > Schedules
  shows five active Production schedules with America/Chicago timing. The
  `printavo-business-0` history shows six completed requests in 12 hours;
  an inspected execution returned POST 200. However, the live Printavo Sync
  page explicitly says **Background fetching not activated**, proving the
  deployed `MYTHIC_ENABLE_PRINTAVO_SCHEDULE` flag evaluates false. Code returns
  `{skipped:"disabled"}` before database/vendor access in this state, explaining
  successful Vercel executions without fetch history. Production env names for
  the schedule flag, `CRON_SECRET`, and hosted worker key exist; values were not
  revealed (Vercel verification prompt). Next set the Production flag to exact
  `true`, redeploy, then observe a scheduled fetch and saved history. This
  diagnostic did not enable fetching or invoke a vendor fetch. Hosted admin
  reads of `sync_runs` were denied 42501; no grants were broadened. Generated
  schedule/config consistency check passed. No local runner is added here.
- Subsequent December 24 verification after Dylan set the flag true and
  redeployed: live Printavo Sync now says **Background fetching enabled for
  production**. Its saved history shows scheduled failures at 1:42, 2:10, and
  2:21 p.m. Tulsa, each with zero orders checked/snapshots. A manual attempt at
  2:39 p.m. also failed. Chrome Network showed that manual form POST to
  `/reporting/printavo-sync` returns 303 and redirects to the error results page;
  this is the Server Action redirect, not the scheduled endpoint status.
  No successful new fetch is verified. Current ingestion catches deliberately
  replace the underlying error with a generic failure, and Vercel Runtime Logs
  showed no entries in the inspected last-30-minute window. Next diagnose the
  vendor/request-permit/page-validation/storage stage using sanitized failure
  details; do not assume credentials are wrong or repeat fetches blindly.
  This verification performed no manual/vendor fetch or configuration change.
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
