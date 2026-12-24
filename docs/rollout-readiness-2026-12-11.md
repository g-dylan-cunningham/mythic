# Mythic feature inventory and pilot recommendation

**Historical assessment, not current readiness.** Later code and the
[UX checklist](prd/ux-audit-checklist.md) supersede parts of this inventory.
The parallel-pilot recommendation below is replaced by the Dylan/Cole-first
sequence in [ROADMAP.md](../ROADMAP.md). Hosted status and security observations
are dated evidence, not claims about the current deployment. Banner added
December 24, 2026; original findings remain below.

Reviewed December 11, 2026. This is an assessment, not a change to application access or deployment settings.

## Recommendation

The user selected both quoting/stock checks and delivery, with separate small groups. Plan two parallel pilots after access controls and the target environment are verified: 2–3 sales staff using Pricing Calculator and S&S Inventory, and one dispatcher plus one driver using Delivery Desk. One owner/rollout lead supports both groups. This is 4–5 pilot staff plus the lead. Give each person one real task they already do regularly. Keep production workflows, business reports, external supplier ordering, and Printavo write-backs out of the initial staff experience.

The application has useful functionality already. It is not yet ready for an unrestricted team launch. The most consequential gaps are authorization below the UI, selection of individual pilot users, onboarding/recovery, and differences between the local workspace and hosted environments.

## Scope and confidence

- Inspected application routes, Server Actions, feature configuration, auth/profile helpers, vendor integrations, role documentation, migrations, and tests. Evaluated the current working tree, including substantial pre-existing uncommitted work. Files were changing during review; the final release needs a fixed commit.
- Inspected effective policies and schema metadata in the existing local Supabase database. All 26 local public tables have RLS enabled, but some policies are broader than the intended permissions.
- Local schema drift is concrete: `latest_printavo_order_payloads` exists, but `apparel_vendor_catalog_mappings` is absent. The apparel reader has a missing-relation fallback, so this does not prove the review page fails; it does mean reusable catalog evidence/confirmations are not fully supported in this local target. Migration history also omits versions whose objects appear to be present. Do not infer a clean reset/push path from the UI working.
- Ran 105 application tests and 103 local transactional database assertions: all passed. Lint, TypeScript, the default production build, and the retained-feature production build passed. Existing database suites intentionally permit customer CRUD on delivery work; passing those tests does not establish that the policy is suitable for an internal rollout.
- Reproduced a junior sales employee updating a design task through database access, using synthetic records inside a transaction that was rolled back. Also verified that a newly created profile defaults to active staff/junior employee.
- Vercel's latest production deployment is READY at commit `a1a7e6da44ed86b59db2223070287df472a2904f`, created December 9, 2026 at 07:33 Phoenix time. Its committed feature catalog has no Job Tracking or Audit Review. New multi-run planning, tracking, and audit work in the workspace is not in that deployment.
- Vercel environment-variable metadata returned 403. No Vercel CLI fallback was installed. Production flag values are therefore unverified.
- The connected `mythic-ops-dev` Supabase project reports `INACTIVE`. Hosted migration inspection timed out; security, performance, and health checks were explicitly unavailable. An empty issue list in that response is not a clean bill of health. No project was resumed or changed.
- Browser attachment was unavailable because the desktop browser tool requires a newer app/network-policy capability. No fresh interactive or mobile acceptance test was completed. Prior browser verification is documented in the Delivery Desk and pricing notes, but is not a substitute for release acceptance.
- No accounts, flags, hosted databases, external orders, or deployment settings were changed. Local test fixtures rolled back.

Deployment record: [Vercel production deployment](https://vercel.com/g-dylan-cunninghams-projects/mythic/7YzSK3oQRsPijtevtgSdQqL1TuDK).

## Feature inventory

Completeness is a subjective implementation estimate against the useful scope described here, not a measured percentage, acceptance result, or security certification. “On” below means enabled in the current workspace/local configuration, subject to permissions. Hosted runtime settings remain unverified.

| Feature | Estimated completeness | Current state and audience | Rollout judgment / important gaps |
| --- | --- | --- | --- |
| Email/password login, logout, session refresh, inactive-account handling | 80% | On; valid authenticated profiles | Basic foundation is present. No in-app invitation, first-password, or forgotten-password recovery flow found. Validate real invite and recovery delivery before staff onboarding. |
| Profiles, roles, departments, authority levels | 65% | Database foundation on; owner/admin can update profiles through the database | Four roles, five departments, five authority levels. No dedicated user/access administration UI found. Active staff is the default for newly created users. No individual feature grants. |
| Dashboard and shared Tools menu | 85% | On; catalog filtered by feature and active profile | Consistent navigation and direct-route checks. Home emphasizes department/role/authority rather than the next useful task. No guided first use or task-oriented personal home. |
| Screen-print pricing | 90% | On; all active roles, including customers | Strong pilot candidate. Tier, setup, finishing, specialty ink, and rush logic implemented with fixtures and boundary tests. Business owner still needs to approve current rates and representative real quotes. |
| Embroidery pricing | 90% | On; all active roles | Modes, stitch overages, add-ons, minimums, digitizing, finishing, rush, and review states implemented. Validate actual quoting conventions with sales. |
| DTG/DTF pricing | 85% | On; all active roles | Method/location rates, preparation, hats, rush, and small-order review implemented. Approval-required results remain estimates. |
| Quote options, comparison, copy and exports | 85% | On within pricing | Up to three snapshots per service, rename/duplicate/remove, email/text/PNG exports. Storage is per-account and tab-scoped session storage, not durable shared quote history. Do not describe options as permanently saved quotes. Clipboard/export acceptance on staff devices remains required. |
| S&S style/SKU inventory lookup | 85% | On; owners/admins and sales staff only | Strong pilot candidate. Color, size, quantity, warehouse filters and supplier pricing/availability. Read-only and no purchasing side effects. Needs a successful hosted supplier lookup and friendlier error recovery; raw diagnostics are still visible on failures. |
| Printavo sync and ingestion diagnostics | 75% | On; owners/admins only | Manual recent-page ingestion, raw snapshots, sync-run health, retries/backoff, refresh on apparel detail. Active action fetches 10 orders on one page; no scheduled sync endpoint or cron configuration found. Snapshot ingestion does not itself generate production work. Treat as an admin utility, not a complete live order feed. |
| Recent Printavo orders and apparel readiness | 80% | Local apparel review on; owners/admins | Paginated saved snapshots, eligibility classification, detail refresh, source-line explanations. Requires correct pagination/mapping database functions and vendor configuration. Not a complete order-management system. |
| Apparel matching, generated S&S basket, mapping review | 75% | Local `review` mode; owners/admins | Meaningful style/color/variant and historical-evidence logic. Read-only review is appropriate for the owner. Staff have no permitted route to this feature. Internal confirmation requires `live` mode. Resolve ambiguous lines manually. |
| Historical apparel reconciliation / five-order batch / optional AI explanation | 65% | Available under owner/admin apparel review; AI is optional | Compares generated baskets with historical S&S orders and distinguishes weak evidence/combined purchases. Investigation tool with potentially long vendor calls. AI explanation needs its own configured provider; not an autonomous buying system. |
| S&S order submission | 30% end-to-end | Off locally; requires `live` plus submission switch | Request builder, vendor adapter, and guard exist, but no app call site to the submission helper was found. Checkout/approval, duplicate prevention, failure recovery, and real end-to-end acceptance are not established. Keep off. |
| Printavo status write-back | 30% end-to-end | Off locally; requires `live` plus status-update switch | Guarded vendor helper exists; no app caller found. It is not an enabled operational workflow. Keep off. |
| Delivery inbox, tasks, addresses, favorites, attention handling | 85% | On locally; every active role | Task creation, full-address validation, server-side Google verification, stored zone/distance, address edits, favorites, safe drafts. Manual operational scope is useful. All active users currently share broad edit permissions. |
| Delivery planning and dispatch | 80% | On in workspace; every active role | Five-day/daily views, multiple named runs/day, planned departure, driver/passenger/notes, individual/bulk moves, stale-edit checks, undo, whole-run date edits. New multi-run migration must match the deployed UI. Driver is free text, not an authenticated assignment boundary. |
| Delivery maps, rates, driving estimates, navigation handoff | 75% | On with Google server key/APIs; every active role | Verified destination maps, per-stop zones, run driving estimates, Google Maps handoff, rates. Map previews have a 14-stop limit; estimates follow manifest order, exclude loading/service/live traffic, and do not optimize routes. No interactive route optimization. |
| Driver checklist and task completion | 70% | On in workspace; every active role | Run selection, loading, contacts/instructions, navigation, manual/task completion, refresh. Snapshot-based; no live plan pushes, offline workflow, authenticated driver assignment, actual departure/return lifecycle, or failed-attempt flow. Printavo deliveries cannot use the manual-task completion shortcut. |
| Completion history and existing private proof viewing | 70% | On; every active role | Search/date filters/pagination; existing media uses private storage and short-lived signed links. New photo/signature capture and full proof correction/reopen experience remain unfinished. Broad delivery CRUD includes proof deletion at the database layer; the current tests explicitly allow it. |
| Delivery integration, historical migration and full replacement | 35% | Partial foundation; not a complete exposed workflow | Live Printavo v2 delivery ingestion, controlled historical import/reconciliation, richer sales-visit fields, and cutover are pending. Existing Delivery Desk Site is not retired. Avoid duplicate operational entry without a clear source of truth. |
| Customer pickup/delivery preferences | 25% | Schema and safeguards present; no customer link workflow exposed | Prepared records and constraints are not a finished preference/consent experience. No public portal pilot. |
| Shipping approvals, consent, tracking notices | 25% | Schema foundation only; customer/server workflows not exposed | Immutable snapshot/response constraints, uniqueness, tracking records exist. Public capability links, outbound notification, recovery/retry, Printavo integration, and user interfaces remain subsequent work. |
| Job Tracking | 75% of delivery-only scope | Workspace on by default; active owner/admin/staff; not in latest deployment | Search/status/detail/timeline across unscheduled, scheduled, loaded, completed, archived delivery jobs. Good follow-on for sales after real data exists. Does not track full apparel/production lifecycle. Customer and inactive access denied by database readers. |
| Audit Review | 70% of current review scope | Workspace on by default; owners/admins only; not in latest deployment | Filter by actor/domain/source/date; detailed delivery events, event-time context, grouped effects, protected audit history. Other modules have partial/legacy coverage. Not a complete employee-productivity, hours, or throughput report. |
| Production job creation, screen-print workflow and dependencies | 65% | Retained/off locally | Workflow engine, Printavo materialization helper, jobs/tasks, phase derivation, workflow configuration and snapshots exist. Not ready to activate while permission gaps remain. Active Printavo sync does not call the materializer. |
| Production workbench, dashboards, command center and queues | 65% | Retained/off locally | Personal/department/planning views, blocked work, receiving and fulfillment queues. Screen-print POC scope; operational acceptance and fine-grained data restrictions remain unfinished. |
| Production assignment, ownership, collaboration, task actions | 60% | Retained/off locally | Assignments, department owners, claim/release/override, comments/collaborators, complete/block/reopen and artwork decisions exist. Database allows broad staff writes, and several Server Actions also lack task/department ownership checks. Security blocker for activation. |
| Sales and operational reports | 40% | Retained/off locally; owners/admins when enabled | Sales reconciliation page is a diagnostic report with fixed Dec 1, 2025–Jun 30, 2026 dates and a fixed reference total. Not a current configurable management dashboard. Report catalog still includes older POC/test wording. |
| Production QR, real timers, specialized receiving, throughput reporting, embroidery workflow | 0–20% | Deferred, not delivered as complete user flows | Planning concepts, estimates, and generic task support should not be counted as finished scanners, timers, receiving exceptions, advanced reports, or embroidery production. |
| Customer portal | 0% | Reserved role; no portal found | Existing customer access to Pricing/Delivery Desk is not a scoped customer portal. Do not invite external customers under the current delivery permissions. |

Evidence: [pricing migration notes](pricing-tool-migration.md), [Delivery Desk setup and dated scope](prd/delivery-desk-setup.md), [production next steps](next-steps.md), and the corresponding routes/libraries under `apps/web`.

## Actual feature switches

| Feature/switch | Workspace default | Local setting observed | Behavior |
| --- | --- | --- | --- |
| `pricing` | On, code constant | On | No environment switch or user selection. Change central catalog to disable. |
| `ssInventory` | On, code constant | On | Still restricted to owner/admin/sales staff. |
| `printavoFetching` | On, code constant | On | Owner/admin utility. |
| `MYTHIC_ENABLE_DELIVERY_DESK` | On unless exactly `false` | `true` | Applies to app entry points, not a database entitlement revocation. |
| `MYTHIC_ENABLE_JOB_TRACKING` | On unless exactly `false` | Unset → on | New workspace feature; absent from production commit. |
| `MYTHIC_ENABLE_AUDIT_REVIEW` | On unless exactly `false` | Unset → on | New workspace feature; absent from production commit. |
| `MYTHIC_APPAREL_ORDERING_MODE` | Off when missing/invalid | `review` | Owner/admin review; `live` additionally permits mapping confirmations. |
| `MYTHIC_ENABLE_SS_ORDER_SUBMISSION` | Off; also requires `live` | `false` | External purchase adapter disabled. |
| `MYTHIC_ENABLE_PRINTAVO_STATUS_UPDATES` | Off; also requires `live` | `false` | External status writes disabled. |
| `MYTHIC_ENABLE_RETAINED_FEATURES` | Off unless exactly `true` | Unset → off | Couples production suite and operational reports together. This is not a pilot-cohort switch. |

Feature evaluation is a local server configuration lookup. It uses no remote feature provider. Restart/redeploy is necessary for configuration changes to take effect in the appropriate environment. Enabling a feature is separate from authorization. Current flags do not contain user IDs or per-user grants.

## Current access matrix

Every allowed application entry requires an active authenticated profile. “Allowed” assumes the feature is enabled. Authority level does not further restrict the active tools listed below.

| Tool | Owner | Admin | Sales staff | Other staff | Customer |
| --- | --- | --- | --- | --- | --- |
| Pricing | Allowed | Allowed | Allowed | Allowed | Allowed |
| Delivery Desk, driver, history, rates, maps | Allowed | Allowed | Allowed | Allowed | Allowed |
| Job Tracking | Allowed | Allowed | Allowed | Allowed | Denied |
| Audit Review | Allowed | Allowed | Denied | Denied | Denied |
| S&S Inventory | Allowed | Allowed | Allowed | Denied | Denied |
| Printavo sync | Allowed | Allowed | Denied | Denied | Denied |
| Apparel review | Allowed | Allowed | Denied | Denied | Denied |
| Production suite, if enabled | Allowed | Allowed | Allowed | Allowed | Denied |
| Operational reports, if enabled | Allowed | Allowed | Denied | Denied | Denied |

Owner and admin have the same feature-level access here. The role names and helper functions are not evidence of distinct owner-only controls. Department managers can read active staff profiles across departments under an explicitly documented handoff policy; that is separate from permission to change their work.

## Authorization findings

### 1. Production permissions do not implement the intended task/department rules — high priority

Effective local RLS permits every active staff account to read/manage production jobs, tasks, owners, collaborators, and comments broadly. The repository policy explicitly labels this a POC pending tighter RLS. A junior sales account successfully updated a synthetic design task in the audit probe. This remains possible through direct authenticated data access while the UI flag is off.

Application checks are also incomplete: `canManageTaskDepartment()` returns true for any manager when the target department merely exists; it does not compare it with the manager's department. Unassign and department-change actions check manager authority without corresponding task department checks. Task completion/block/reopen primarily check internal role; the workflow engine checks task dependencies but does not establish that the actor owns or is allowed to work that task.

Required before release: enforce the intended read/write/assignment/ownership policy in the database as well as Server Actions. Decide precisely which cross-department operations managers may perform. Verify junior employee, senior employee, department manager, operations manager, owner/admin, customer, inactive and anonymous cases using direct data calls. Keep the suite off until that is done; also address residual database writes before inviting general staff.

Evidence: `apps/web/app/production/actions.ts:85–105,122–224,249–349`; `supabase/migrations/202607260003_replace_retired_production_role_policies.sql`; `202607260001_task_ownership_foundation.sql`.

### 2. Delivery access is deliberately broad, but unsuitable for customer isolation or least-privilege pilots — high priority

This is an existing explicit product choice, not an accidental difference between the UI and RLS. Every active role, including customers and junior staff from every department, can access shared delivery work. RLS permits inserts/updates/deletes on routes, stops, locations, and proofs. The driver name is free text, so a driver page does not mean access is limited to that driver's run. Active accounts can also read prepared delivery-request/shipping records broadly.

For a staff-only pilot, define delivery viewer, dispatcher, and driver capabilities. Limit drivers to assigned runs and allowed execution actions. Scope history/proof access appropriately. Remove customer access to shared operations before external invitations. Prevent ordinary users from deleting completion evidence merely because they can use a checklist. Preserve prior delivery data and provide a compatibility plan for tightened policies.

Evidence: `apps/web/lib/features/feature-flags.ts:53–64`; `supabase/migrations/20261130131640_delivery_desk_foundation.sql:294–312`; `supabase/tests/delivery_desk.test.sql`.

### 3. Account admission is not a proven closed pilot — high priority

Repository local Auth configuration enables signup. The running local Auth service also reports signup enabled and automatic email confirmation. New auth users receive `staff`, `is_active=true`, and `junior_employee` profiles. A missing signup button does not disable the Auth API. These are local findings; hosted Auth settings were inaccessible and must be checked separately.

Use invite-only admission for the pilot and default unapproved profiles to no tool access. Confirm email delivery, invitation/first-password handling, password reset, deactivation, and shared-device logout on the exact hosted environment. Do not promote users to admin merely to access a tool such as apparel review.

Evidence: `supabase/config.toml:175–185,221–228`; `supabase/migrations/202606240001_auth_foundation.sql:3–9,70–89`; `202607250001_add_department_authority_profiles.sql`.

### 4. No individual pilot entitlements — rollout capability gap

The feature-access profile contains role, department, authority and active state; not user identity or feature membership. Activating an account grants every tool available to that role. For example, inviting a sales employee currently grants Pricing, S&S Inventory, Delivery Desk, and workspace Job Tracking. It does not grant apparel review, even to a senior sales manager.

Add explicit user-feature grants or a central server-side pilot roster keyed by user ID. Apply it consistently to menus, direct routes, route handlers, Server Actions and database access where relevant. Separate read-only, planning, completion, and privileged integration capabilities. App-only allowlists cannot restrict direct table access if database policies remain broad. Keep global availability separate from permission and cohort membership.

### 5. Flags do not revoke database access — rollout limitation

The inspected app routes/actions generally check the central feature function. Delivery map/estimate handlers check authentication and availability independently. Tracking and audit database readers also check role/active state. However, server environment flags are not consulted by Postgres policies or RPCs. Disabling a tool does not automatically revoke the underlying data permissions. Do not describe a disabled feature as a database security boundary. This distinction is especially consequential for retained production tables.

Supabase documents that RLS policies enforce data access and that privileged service credentials can bypass RLS: [official RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security).

### 6. Good boundaries already present

- User identity is validated server-side, and tool access reads current profile data, including inactive status.
- Pricing and supplier inventory have guarded direct routes. S&S Inventory is read-only.
- Apparel review is owner/admin-only, fails closed when its mode is missing/invalid, and separately guards external purchase/status-write adapters.
- The active manual Printavo fetch uses ingestion only; production materialization is a separate retained helper with no current app caller found.
- Tracking database readers reject customer/inactive accounts; company audit review requires an active owner/admin.
- Delivery proofs use private storage. Detailed audit rows are protected against application update/delete/truncate, and an audit failure rolls back its associated mutation.
- Vendor credentials are used server-side in inspected integration code; Google map routes proxy provider access and do not expose the server key. This is targeted code review, not exhaustive secret scanning or a penetration test.

## Proposed pilot access

These are recommendations, not the current implemented permissions. Use normal staff roles plus explicit capabilities; preserve owner/admin privileges for actual administration.

| Group | Suggested size | Expose | First real task |
| --- | --- | --- | --- |
| Owner / rollout lead | 1 | Tools needed for oversight; Audit Review; private integration diagnostics; optional apparel review | Approve pricing examples, verify data freshness, resolve feedback. |
| Sales pilot | 2–3 | Pricing and S&S Inventory; add delivery-only tracking when reliable data is available | Answer a real customer quote and availability question. |
| Delivery pilot, parallel separate group | 1 dispatcher + 1 driver | Dispatcher planning; driver assigned checklist; relevant history | Prepare and execute one small known run, then reconcile completion. |
| Rest of team | Later | No broad invitation yet | Join only after a repeatable workflow is useful and supportable. |

Keep group membership explicit and access scoped to each group's tasks. Sales starts with Pricing and S&S Inventory; add delivery tracking only when it helps answer customer questions and contains reliable data. The dispatcher plans runs and reviews completion; the driver sees assigned runs and execution actions. Audit Review and integration diagnostics stay with the rollout lead. These narrower permissions need implementation; the present app does not yet enforce this proposed split.

Delivery has additional prerequisites: correct run data, Google APIs, driver permissions, manual-refresh expectations, and an agreed system of record. Plan the pilots together, but judge their readiness and expansion independently. No staff interviews or task-frequency measurements were performed.

| Pilot | First-session acceptance | Two-week success criteria |
| --- | --- | --- |
| Sales | Create an approved example quote, check the requested stock, and export/copy the result on the employee's own device. | Repeat real quotes and stock checks without assistance; approved rates agree; users understand estimate and quote-storage limits. |
| Delivery | Dispatcher prepares one small known run; driver opens the assigned checklist, navigates, refreshes, and records an eligible task completion. | Planned jobs and completion history reconcile; each person sees only permitted work; no lost assignments; both users understand manual refresh and the current proof-capture limits. |

Use separate 10–15 minute introductions and short guides. In week one, guide the first real task and then observe independent use. In week two, address repeated friction and repeat the workflows. One feedback owner supports both groups. Expand either group only after its own workflow and access checks pass; avoid tying adoption to the other group's progress.

## Put the first experience on solid ground

1. **Choose a coherent deployment.** Confirm the app URL, working Auth/database target, migration state, vendor settings, and precise release commit. The workspace is on local Supabase; the known hosted project is inactive. Do not push all pending migrations blindly: local migration history is incomplete relative to existing objects and repository files. Reconcile intended schema changes first and test any retained features touched by shared infrastructure.
2. **Close admission and authorization gaps.** Restricted signup, explicit pilot membership, database permissions for retained tables, and delivery capabilities come before staff invitations. Add meaningful negative access tests, including direct API/RPC calls. Include users outside the cohort, inactive users, and customers.
3. **Finish the access experience.** Test invitations, first password, forgotten password, logout and deactivation with normal employee accounts. Name a person users can contact when stuck. Validate access without owner/admin shortcuts or a second Vercel login barrier for ordinary staff.
4. **Show only the pilot's tasks.** Give sales two clear tool cards and a short welcome sentence. Make the first action “Create a quote” or “Check stock.” Give the dispatcher a planning entry and the driver an assigned-run checklist entry. Move role/authority detail out of the main working area. Keep raw integration diagnostics in admin surfaces. For tracking, say “Delivery Tracking” or prominently state delivery-only scope. Choose consistent Tulsa/Phoenix labels where operational dates and audit filters differ.
5. **Make the limits understandable.** Say quote options last for the current browser tab/session; supply a clear export path. Show when inventory/order data was checked. Explain that driver plans require manual refresh and that estimated driving time is not an optimized schedule. Do not offer unfinished actions as the first thing users see.
6. **Onboard by doing one familiar job.** A 10–15 minute paired session, one real quote/lookup, and a one-page illustrated guide are enough for the first pilot. Describe the concrete benefit: fewer pricing calculations or less supplier searching. Have one person own feedback and resolve confusion promptly. Avoid launching the pilot as a broad new process mandate.
7. **Run two parallel small pilots for two weeks and expand on evidence.** Week one: guided first tasks for each group, then independent use. Week two: fix recurring friction and try a few edge cases. For delivery, specify which tool owns each pilot run so staff do not duplicate or reconcile conflicting edits in two systems. Keep readiness and expansion decisions separate for the two groups.

Proposed expansion criteria: each pilot user can complete the core task unaided; representative quotes match approved calculations; stock queries and data freshness behave correctly; there are no unresolved access/isolation failures or lost-work issues; delivery runs reconcile correctly if included; users can explain the benefit in their own words. Track tasks completed, support needed, errors, and time versus their current process. Use simple feedback alongside counts. Audit events are not a measure of hours worked or employee performance.

## Verification record

| Check | Result |
| --- | --- |
| Application suite | 105 passed, 0 failed |
| ESLint | Passed |
| TypeScript, no emit | Passed |
| Delivery database suite | 31 passed |
| Multiple-run database suite | 22 passed |
| Audit/activity database suite | 50 passed |
| Department authorization probe | Confirmed unwanted cross-department staff write; rolled back |
| New-profile probe | Confirmed active staff/junior defaults; rolled back |
| Fresh browser/mobile acceptance | Unavailable through current browser attachment |
| Hosted Auth/RLS/migrations/advisors | Unverified; known project inactive |
| Hosted runtime flags | Unverified; Vercel metadata access denied |
| Default and retained production builds | Both passed |

Suggested work order: access controls and hosted readiness → staff onboarding/recovery and polish for both groups → parallel sales and delivery pilots → independent expansion based on results → delivery tracking expansion → production authorization and workflow acceptance → later ordering/consent/shipping automation.
