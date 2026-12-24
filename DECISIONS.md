# Decisions

Recorded December 24, 2026 from the user discussion and checked against code
baseline `c98ccc0`. Earlier decisions are carried forward here; this is not a
claim that they were all made today. Accepted intent, implementation, hosted
deployment, and employee acceptance are distinct states.

## Current decisions

| ID | Decision and reason | State / detail |
| --- | --- | --- |
| D01 | Complement Printavo and adopt gradually, avoiding employee double entry. Keep commercial order facts in Printavo and delivery planning in Mythic. | Accepted direction. [Context](PROJECT_CONTEXT.md), [delivery setup](docs/prd/delivery-desk-setup.md). |
| D02 | Use the tan Delivery Desk visual style across operational tools. Preserve human-readable source explanations for stage, payment, and due date. | Implemented locally. [Usability fixes](docs/prd/order-desk-usability-fixes.md). |
| D03 | Read compact saved Supabase data during browsing. Apply search explicitly, paginate, and lazy-load closed apparel/activity sections. Vendor requests must remain explicit or scheduled. | Implemented locally. [Operations workspace](docs/prd/operations-workspace.md). |
| D04 | Protect Printavo capacity with shared database request permits, ingestion coordination, cooldowns, and retries. Manual windows are 10/25/100; individual refresh is available; scheduled coverage uses its own checkpoint/budget rather than the former 75-record assumption. | Implemented locally; hosted operation needs verification. [Sync and limits](docs/prd/printavo-sync.md). |
| D05 | Schedule checks at Tulsa midnight daily and every 20 minutes on weekdays from 8 a.m. through 5:20 p.m., plus a 5:30 p.m. closing check. Keep times/coverage configurable and manual fetch independent. | Configuration/worker implemented; activation is not implied. [Schedule configuration](apps/web/config/printavo-fetch.json). |
| D06 | Preserve evidence: settled payment does not rewrite a payment-related Printavo stage; apparel ordered is not proof of arrival; a delivery candidate is not dispatch approval. My orders follows the assigned Printavo salesperson. | Implemented locally. [Workspace rules](docs/prd/operations-workspace.md). |
| D07 | Use Tulsa dates/timestamps, cumulative configurable 7+/30+ day overdue review, and Tuesday/Friday 10 a.m.–2 p.m. standard delivery choices with custom dates. Run names follow their actual date plus an optional qualifier. | Implemented locally. [Defaults and queries](docs/prd/operations-workspace.md), [run naming](docs/prd/order-desk-usability-fixes.md). |
| D08 | Let every active internal employee read saved orders; restrict Printavo fetching to owners/admins and senior employees/managers. Do not show “junior” in employee-facing team labels. | Implemented locally; hosted role acceptance still needs checking. [Roles](docs/Roles-and-Entitlements.md), [account guide](docs/account-onboarding.md). |
| D09 | Keep S&S Inventory disabled and production/reporting tools retained. Keep external S&S submission and Printavo writes guarded/off for the pilot; review availability is not permission to purchase or write back. | Accepted pilot boundary; check actual deployment values. [Feature catalog](apps/web/lib/features/feature-flags.ts). |
| D10 | Use invite-only employee onboarding, private passwords, and existing-account claiming where an account already exists. Preserve identity/history; retire shared passwords only after delivery and recovery work. | Account flows/tooling implemented; hosted rollout pending. [Onboarding runbook](docs/account-onboarding.md). |
| D11 | Roll out Dylan's own account, then Cole, then pilot together; build Team management before onboarding Allison, Haley, and remaining staff. Keep support actions attributable; no shared employee passwords. | In progress: Dylan reports setup/login success; hosted readback confirms Owner after the manual update. Owner UI and recovery checks remain. Later assignments need confirmation; ongoing consultant access is a business follow-up. [Roadmap](ROADMAP.md). |
| D12 | Team admins should manage staff invitations, profile/access changes, setup links, suspension/restoration; owner changes belong to owners. Protect the last active owner and Cole's business control when a consultant is also an owner. | Accepted design direction; Team UI, target restrictions, and owner safeguards are not implemented. Exact business-owner protection mechanism remains open. [Roles](docs/Roles-and-Entitlements.md). |
| D13 | Test real permission combinations with named support/QA identities and local automated tests; defer impersonation. Production QA should be limited, clearly labeled, and inactive outside checks. | Testing approach agreed; no accounts provisioned by this documentation task. [Roadmap](ROADMAP.md). |
| D14 | Keep continuity in Git. Material context/decisions/sequence changes and feature-level documents must be linked and maintained with development. | Adopted in [AGENTS.md](AGENTS.md). The new notes are intentionally concise and open to review. |
| D15 | Diagnose Printavo fetch failures with structured server logs: stage, run reference, safe status/code, counts and outcomes. Exclude credentials, customer content and raw errors; use existing Vercel logs without additional API/DB calls. | Implemented locally; deployment and a new hosted run are required to diagnose the current failure. [Diagnostic steps](docs/prd/printavo-sync.md#diagnosing-fetches-in-vercel). |

## Explicit deferrals

- Audit package 6: activity filters/previews, durable pricing drafts/team handoff,
  and pricing rounding changes. Existing comments and pricing stay working.
- Printavo-order delivery completion/proof enhancements. Do not describe
  existing standalone-task completion/history as full order handoff support.
- Follow-up/to-do integration, optional driver suggestions, real route
  optimization, and a wider production-suite rollout.
- User impersonation or “view as” support tooling.

See the [UX checklist](docs/prd/ux-audit-checklist.md) for item-level status and
the [production wishlist](docs/production-workflow-wishlist.md) for later ideas.

## Superseded assumptions

- The December 11 parallel sales/delivery pilot is replaced by D11's consultant
  and Cole-first sequence. Its review remains historical evidence.
- The September production-workflow roadmap is not the current onboarding plan.
- “Cron always fetches only 75 records” predates coverage-based polling (D04).
- A generic last-owner check alone would not preserve Cole's business control
  while a consultant also holds owner access; D12 needs that distinction.

Update this record when decisions change, linking the replacement and the
relevant implementation/specification rather than erasing the earlier context.
