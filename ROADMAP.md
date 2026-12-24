# Roadmap

## Current checkpoint

As of December 24, 2026:

- Production app/domain, invite delivery and Dylan's private-password login
  work. Dylan's Owner access and Audit Review were verified.
- Printavo manual and scheduled fetches are verified; diagnostics are deployed.
- Account/profile/password flows exist; Team administration, owner/admin target
  safeguards and business-owner protections remain to be built.

## Next sequence

1. Resume hosted recovery testing when requested: forgot/reset password, expired
   and reused links. Dylan deferred this; it is not yet accepted as tested.
   Use the [account runbook](docs/account-onboarding.md).
2. Onboard Cole through his own existing account and pilot Order/Delivery Desk
   together. Preserve IDs/history; review the actual hosted profiles/migrations
   and work emails before broader rollout.
3. Build Team tools: invitations, existing-account setup links, staff access
   changes, suspension/restoration and audit. Enforce owner/admin restrictions
   below the UI and resolve business-owner/session safeguards.
4. Onboard Allison, Haley, then the remaining team through those tools. Confirm
   Allison owner/admin, Haley admin, the current roster, and consultant-owner
   access duration with Cole. Existing trial mappings are not verified staffing.

## Deferred

[Audit package 6](docs/prd/ux-audit-checklist.md): activity filters/previews,
shared quote drafts/team handoff and price rounding. Also deferred: order delivery
completion/proof enhancements, follow-ups/to-dos, driver suggestions, route
optimization, impersonation and production-suite reactivation. Revisit with
explicit scope. Older production-first/parallel-pilot plans are historical;
[decisions](DECISIONS.md) define the current boundaries.
