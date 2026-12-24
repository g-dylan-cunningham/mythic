# Decisions

Durable accepted choices and their reasons. Implementation/current rollout state
belongs in [ROADMAP](ROADMAP.md); detailed behavior belongs in linked guides.

| ID | Decision / reason | Reference |
| --- | --- | --- |
| D01 | Complement Printavo and adopt gradually to avoid employee double entry; Mythic owns delivery planning. | [Context](PROJECT_CONTEXT.md) |
| D02 | Use the tan Delivery Desk style and human-readable source explanations throughout operational tools. | [Usability](docs/prd/order-desk-usability-fixes.md) |
| D03 | Browse compact saved data, paginate/filter server-side, and lazy-load details to limit consumption. Vendor requests remain explicit or scheduled. | [Workspace](docs/prd/operations-workspace.md) |
| D04 | Share request permits, leases, cooldowns and retries across workers. Manual windows are 10/25/100; scheduled coverage follows a checkpoint/budget, not a fixed 75-order cap. | [Printavo sync](docs/prd/printavo-sync.md) |
| D05 | Run background Printavo checks in Vercel on configurable Tulsa business-hour/midnight schedules; keep manual fetch independent. | [Schedule config](apps/web/config/printavo-fetch.json) |
| D06 | Preserve source evidence: labels do not prove payment, garment arrival or dispatch readiness. Salesperson ownership follows Printavo. | [Workspace](docs/prd/operations-workspace.md) |
| D07 | Use Tulsa time, centrally configured delivery windows/overdue tiers, and date-derived run names to avoid inconsistent business rules. | [Business config](apps/web/config) |
| D08 | All active internal employees can read orders; fetching requires owner/admin or senior authority. Omit “junior” from displayed employee labels. | [Roles](docs/Roles-and-Entitlements.md) |
| D09 | Keep S&S Inventory off and production/reporting retained. Supplier submission and Printavo writes remain separately guarded during the pilot. | [Feature catalog](apps/web/lib/features/feature-flags.ts) |
| D10 | Use invite-only admission, private passwords and existing-account claiming; preserve identity/history and verify recovery before retiring shared passwords. | [Onboarding](docs/account-onboarding.md) |
| D11 | Begin with Dylan's named support account, then Cole's pilot; build Team tools before wider onboarding. Avoid shared employee credentials. | [Rollout](ROADMAP.md) |
| D12 | Team admins manage staff; owners manage owner access. Protect the last owner and Cole's business control while a consultant also has owner access. | [Team design](docs/Roles-and-Entitlements.md) |
| D13 | Audit role combinations with limited, named QA identities and automated tests; defer impersonation. | [Roles](docs/Roles-and-Entitlements.md) |
| D14 | Keep docs selective and compact: Git holds history, each durable fact has one home, and routine sessions need no handoff. This limits stale/duplicated context. | [Working rules](AGENTS.md) |
| D15 | Use safe structured server logs for fetch diagnosis, without raw secrets/customer data or extra API/DB calls. | [Diagnostics](docs/prd/printavo-sync.md#diagnosing-fetches-in-vercel) |
