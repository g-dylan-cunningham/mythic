# Roadmap

Reviewed December 24, 2026. This is the current sequence, replacing the earlier
parallel-pilot and production-first plans. It is a working outline for discussion,
not authorization to change hosted services or invite employees.
See [DECISIONS.md](DECISIONS.md) and [HANDOFF.md](HANDOFF.md).

## Foundation already in code

- Order Desk server-side filtering/pagination, source explanations, delivery
  state, salesperson filtering, and preserved search/return context.
- Shared order details, lazy apparel/activity, comments, and delivery links.
- Delivery planning/tracking, Orders/Tasks inbox, candidate filters, standard
  delivery-day choices, date-derived run names, and Tulsa timestamps.
- Tan Pricing, Printavo Sync reporting, shared fetch controls, individual
  refresh, scheduled coverage, and Printavo audit summaries.
- Profile, password change, invite/recovery setup, and offline shared-password
  retirement tooling.

These are local implementation claims, not new production acceptance. The
[UX checklist](docs/prd/ux-audit-checklist.md) carries historical verification.

## Next: account continuity and a small launch

| Order | Work | Dependencies / done when |
| --- | --- | --- |
| 0 | Finish the documentation handoff and review the four new notes with Dylan. | Code/plan distinctions clear; feature docs linked; destination account can locate the same repository and required services. |
| 1 | Verify `ops.mythic.press`, Resend sending-domain DNS, SMTP, Auth URLs/templates, deployment, and hosted migrations. | Dated checks show setup/reset email works at the intended production address. Use [onboarding](docs/account-onboarding.md); confirm each target first. |
| 2 | Dylan's named support account first. | Cole approves owner access; verify setup/password/recovery and attribution. Use a small temporary QA set for distinct production permissions, with exhaustive checks locally. |
| 3 | Cole's existing account becomes the first business-user onboarding case. | Private password setup works; account/history preserved; review Order Desk and Delivery Desk together. Review other active accounts before restricting the pilot. |
| 4 | Build Team administration during Cole's pilot. | Invite/new-account handling, existing-account setup links, staff access changes, suspension/restoration, and audit trail. Enforce target-specific owner/admin restrictions below the UI; resolve business-owner protection and session behavior. |
| 5 | Onboard Allison, then Haley, then the remaining team using the tools. | Confirm actual work emails/current roster. Cole chooses Allison owner/admin and confirms Haley's admin responsibility. Trial on real staff devices and verify role boundaries. |

Do not send invites, retire passwords, suspend accounts, promote users, or
activate schedules merely because a roadmap row exists. Perform those actions
within the user's authorized task and verify the outcome.

## Decisions/input still needed

- Cole's approval of Dylan's application-owner access and its intended duration.
- Allison's owner/admin choice, Haley's admin responsibility, and current staff
  addresses/authority (especially the prior Tim/Dave test assumptions).
- Exact mechanism protecting business ownership while consultant owners exist.
- Hosted evidence for DNS/email/Auth/migrations and scheduled fetching. Prior
  local success or an email requesting DNS changes is not proof of completion.

## Later, deliberately outside this launch

Keep [audit package 6](docs/prd/ux-audit-checklist.md) deferred: activity filtering
and previews, persistent quote drafts/team handoff, and price rounding changes.
Order delivery completion/proof, follow-ups/to-dos, driver suggestions, true
route optimization, impersonation, and production-suite reactivation need their
own scope/acceptance. Preserve the retained implementations.

Background/reference plans, not current execution order:
[production wishlist](docs/production-workflow-wishlist.md),
[historical medium build](docs/next-steps.md),
[POC plan](docs/prd/poc-implementation-plan.md), and
[Delivery Desk integration review](docs/prd/delivery-desk-integration-review.md).
