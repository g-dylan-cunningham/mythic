# Roles And Entitlements

Reviewed December 24, 2026. Mythic uses three profile fields plus `is_active`
together, without a separate role for every department and seniority level.
See [the feature catalog](../apps/web/lib/features/feature-flags.ts) and database
policies for actual enforcement. The planned Team-administration boundaries
below are not implemented merely because owner/admin role names exist.

## Core Role: `role`

The database field is `profiles.role`.

- `owner`: application-owner identity and broad administrative access. Current
  feature-level access is generally shared with `admin`; do not assume there
  are already distinct owner-management controls.
- `admin`: broad administrative feature access. The role alone does not prove
  a user-management UI or target-specific restrictions exist.
- `staff`: internal Mythic team member.
- `customer`: reserved for a future customer portal.

## Department: `department`

The database field is `profiles.department`.

Current values are `sales`, `design`, `production`, `logistics`, and `operations`.

Department tells the app where a person works and which work queues are relevant to them.

## Authority Level: `authority_level`

The database field is `profiles.authority_level`.

Current values are `junior_employee`, `senior_employee`, `junior_manager`, `senior_manager`, and `director`.

Authority level tells the app how much visibility and control a person should have inside their department.

## Examples

`design-manager@mythic.press` is not a special app role. It is:

- `role = staff`
- `department = design`
- `authority_level = junior_manager`

`owner@mythic.press` is:

- `role = owner`
- `department = operations`
- `authority_level = director`

In practice: `role` controls broad app access, `department` routes work, and `authority_level` controls employee-vs-manager behavior.

## Current operational access

- Active owners/admins/staff can read saved Order Desk/detail facts. Customers
  and inactive accounts cannot. Vendor fetching is separate: owners/admins
  and senior staff/manager/director authority can fetch; junior staff cannot.
- Employee-facing team labels omit “junior” without changing stored authority.
- Feature availability still applies. S&S Inventory is disabled; production
  workflows/reports are retained. Pricing and Delivery Desk currently permit
  active customer-role profiles too; that existing behavior is not a new
  customer-portal rollout decision.
- [Profile/password pages](account-onboarding.md) are implemented. Profile
  department, role, authority, and active status stay administrator-managed.

## Team administration: accepted direction, not built

| Actor | Intended management scope |
| --- | --- |
| Owner | Manage staff/admins and owner assignments, with last-active-owner and business-owner safeguards. |
| Administrator | Invite staff, send setup links, manage staff profile/access, and suspend/restore staff. Cannot modify owners or grant administrator/owner access. |
| Employee | View own profile and change own password; no self-promotion or staff administration. |

Enforce actor/target restrictions server-side and at the database boundary, with
an audit trail. Existing `canManageUsers` helpers are not the completed design.
The exact protection for Cole's business ownership while Dylan also has
consultant-owner access remains to be designed. Generic “one owner remains”
logic alone does not provide that protection. Impersonation is deferred.

The [current rollout](../ROADMAP.md) starts with Dylan (subject to Cole's
approval), then Cole. Allison's owner/admin choice and Haley's proposed admin
access still need confirmation. Historical test mappings are not approvals.
