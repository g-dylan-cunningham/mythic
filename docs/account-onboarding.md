# Mythic accounts: hosted setup and employee onboarding

Rollout context refreshed December 24, 2026. Follow the current
[roadmap](../ROADMAP.md): Dylan's named support account first with Cole's
approval, Cole next, a joint pilot, then Team administration before Allison,
Haley, and remaining staff. This runbook describes the technical steps; it does
not imply hosted settings are already configured or authorize a bulk rollout.
See [ROADMAP.md](../ROADMAP.md) for outstanding onboarding work.

The app now has `/account` (profile), `/account/password` (change password),
`/account/recover` (existing-account setup or recovery), and `/auth/confirm`
(invite/recovery link → choose password). Click your name in the header to open
your profile. Department, role, email and authority stay administrator-managed.
Employee-facing labels omit “junior”; permission values are unchanged.

The profile/password screens use existing tables. The offline account-maintenance
tool needs the new `20261221052006_account_onboarding_profile_lookup.sql`
migration: it grants the server-only service role SELECT on profile IDs and
roles only, with no employee permission changes. Apply pending migrations before
deploying:

```sh
npm run supabase -- db push --linked --dry-run
npm run supabase -- db push --linked
```

Review the dry run's target and pending files before applying. Deploy the app
after the migration. These instructions configure the hosted
Supabase project used by Vercel, not the local Docker project. Hosted settings
and email sending have not been changed automatically.

## 1. Secure the pilot owner accounts

1. After Cole approves Dylan's named account and application-owner access,
   test that account's setup/recovery flow. Keep development/support actions
   attributed to Dylan, not Cole's credentials. Then use the same process for
   Cole's existing account; do not recreate it or share his password.
2. Click your name → **Change password**. Enter your current password and choose
   a private password/passphrase of at least 12 characters.
3. Sign in again, then verify sign-in in a separate private browser window.
4. Keep one tested owner account out of the first staff password-retirement batch.

Changing a password signs out sessions and asks for a fresh sign-in. Existing
access JWTs may remain usable until expiry; Supabase's default is generally one
hour. Retiring a password is not a promise of instant JWT revocation.
[Sessions](https://supabase.com/docs/guides/auth/sessions)

## 2. Make hosted Auth invite-only

Open **Supabase Dashboard → the correct project → Authentication → Sign In /
Providers**. The wording can vary slightly with dashboard updates.

1. Turn **Allow new users to sign up** OFF.
2. Keep **Allow anonymous sign-ins** OFF.
3. Keep the Email provider enabled for email/password sign-in.
4. Turn **Confirm Email** ON for future users. This alone does not prove ownership
   of already-confirmed seeded accounts; their setup links do that.
5. Set the minimum password length to **12**. The app accepts 12–128 characters.
   A unique passphrase is fine. Do not add a different composition policy without
   updating the app's guidance and testing setup/recovery.

The password form shows those rules before entry, updates its checklist while
typing, and disables saving until the confirmation matches. All-space passwords
and reusing the entered current password are rejected. Comparison is exact:
spaces in a passphrase are not trimmed. Server validation remains in place too.
For this pilot, the additional Secure password change / Require current password
provider switches may stay off: Mythic verifies the current password through Auth
before a signed-in change, and setup/recovery requires its email token. Test any
later provider-policy changes against both flows. Leaked-password protection
requires Supabase Pro or above; it is not a prerequisite for this Free-plan pilot.

Do not turn public signup back on to solve an invitation problem. Admin-created
invitations are the intended admission path. Account setup/recovery requests
never call `signUp` or create users.
[Auth settings](https://supabase.com/docs/guides/auth/general-configuration)

## 3. Configure URLs

Under **Authentication → URL Configuration**:

1. After verifying the custom domain, set **Site URL** to
   `https://ops.mythic.press`, without a trailing slash or path. The existing
   `https://mythic-kappa.vercel.app` deployment address is not proof the custom
   domain is ready. Keep a working configuration until the switch is tested.
2. Add `https://ops.mythic.press/auth/confirm` to **Redirect URLs**. Review any
   older allowed production URL deliberately during the transition.
3. Add localhost URLs only if you intentionally test hosted Auth against local
   code. Prefer local Supabase for development and exact production URLs for
   staff onboarding; avoid broad preview wildcards.

The templates below deliberately use **Site URL**, so hosted account emails
always go to the production app. Do not leave Site URL pointing to localhost.
[Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

## 4. Set up email delivery

Supabase's built-in sender only delivers to authorized project-team addresses,
is limited, and is not intended for employee onboarding. Custom SMTP is available
on the Free plan. Employees do not need Supabase organization/team access.
[Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

1. The selected provider is Resend, with Mythic-controlled ownership/recovery.
   Verify its actual account/domain status rather than assuming the earlier
   account request completed. This supplies delivery; Supabase still generates
   the Auth email and manages its token/password flow.
2. Verify a sending domain/subdomain with that provider. Add the DNS records it
   supplies (usually verification/DKIM/SPF records), and wait for verification.
3. Choose a sender, e.g. `accounts@YOUR-DOMAIN`, and sender name
   **Mythic Operations**.
4. Open **Authentication → Email → SMTP Settings** (or **Custom SMTP**).
5. Enable custom SMTP. Enter the provider's SMTP host, port, username, password,
   sender email and sender name. Save. These are SMTP credentials, not the
   Supabase service-role key. Keep them out of source control and chat.
6. Review **Authentication → Rate Limits**. For this pilot, 30 auth emails/hour
   is a reasonable starting point if the email provider permits it. Test one
   employee first, then send in small batches.
7. Disable email-provider link/click tracking for Auth emails. Do not rewrite
   or log setup links in analytics. Treat the complete link like a password.

No new Vercel environment variable is needed for these account pages: email
delivery is configured in Supabase. The existing public Supabase URL/key remain
the app's connection. Password flows do not use the service-role key.

## 5. Install both email templates

Open **Authentication → Email → Templates** (or **Email Templates**).

For **Invite user**, set subject **Set up your Mythic account** and paste
[`supabase/templates/invite.html`](../supabase/templates/invite.html):

```html
<h2>Welcome to Mythic Operations</h2>
<p>Your Mythic account is ready. Choose a private password to get started.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=invite">Set up my account</a></p>
<p>If you were not expecting this invitation, contact your Mythic administrator.</p>
```

For **Reset password**, set subject **Your Mythic account setup link** and paste
[`supabase/templates/recovery.html`](../supabase/templates/recovery.html):

```html
<h2>Your Mythic account</h2>
<p>Use this link to set up your existing account or reset your password.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=recovery">Choose my password</a></p>
<p>If you did not request this, you can ignore this email. Contact your Mythic administrator if you need help.</p>
```

Save each template. Use these token-hash links rather than the default
`ConfirmationURL` template: this implementation verifies the token when the
employee submits their new password, using an isolated server-side Auth client.
Opening the email or viewing the form does not consume the link or sign into
the workspace. No open redirect destination is accepted.
[Email templates](https://supabase.com/docs/guides/auth/auth-email-templates)

## 6. Check employee profiles

In **Table Editor → public.profiles**, find each existing user by email/ID.
Check full name, email, department, `role`, `authority_level`, and `is_active`.
Keep the existing user ID to preserve history. Most employees should have role
`staff`; senior employees use `senior_employee`, not an admin role. Junior staff
retain `junior_employee` internally but see e.g. **Sales**. Senior staff see
**Sales Senior**; managers see **Sales Manager** or **Sales Senior Manager**.

Application permissions read this profile row, not Auth user-editable metadata.
Do not let employees change their role or authority. Their sign-in email comes
from Auth; if it needs correction, coordinate Auth and profile changes as admin.

## 7. Retire shared passwords for a reviewed staff cohort

Sending a reset link does **not** by itself replace the shared password. For
accounts not yet claimed, replace that password with a distinct random value
that nobody uses, then let the employee set their own through email verification.
The following tool uses Supabase's admin API; it never prints or saves passwords.
Do not run development seed scripts against production: they reset demo passwords.

1. Create a local text file, outside source control, containing only the chosen
   existing staff email addresses, one per line. Start with one pilot employee.
2. Ensure the hosted project's server-only key is in
   `SUPABASE_DEV_SERVICE_ROLE_KEY` in `apps/web/.env.local`, or in the process
   environment. It must match the project reference you explicitly provide.
3. From the repository root, preview the exact target and accounts:

   ```sh
   node scripts/retire-account-defaults.mjs --project-ref YOUR_PROJECT_REF --emails-file /absolute/path/pilot-emails.txt
   ```

4. Check the project and every address. Only then apply:

   ```sh
   node scripts/retire-account-defaults.mjs --project-ref YOUR_PROJECT_REF --emails-file /absolute/path/pilot-emails.txt --apply
   ```

5. The tool preserves users, profiles, roles, history and email addresses. It
   sends no emails. It rejects unknown accounts before starting; owners/admins
   require a separate explicit `--include-admins` flag. Do not include your only
   working owner account. If an API error stops a batch, earlier addresses may
   already be rotated; review before retrying.
6. Password updates revoke refresh sessions. Allow existing access tokens to
   expire before treating the old sessions as fully retired. Passwords themselves
   stop working immediately after a successful update. Never share the random
   replacement: the employee uses an email setup link instead.

## 8. Have existing employees claim their accounts

Use this first for the agreed owner pilot. Broader employee onboarding waits
until the Team tools and roster/access review in [ROADMAP.md](../ROADMAP.md).

1. Send the pilot employee the production app's `/account/recover` URL.
2. They enter their existing work email and choose **Email me a setup link**.
3. They follow the email link, set a private password, then sign in normally.
4. Check their profile and tools. Ask a senior employee to verify Printavo fetch
   access and a junior employee to verify saved-order access without fetch access.
5. Test **Forgot password?**, an expired/reused link, and **Change password**.
6. Continue with the reviewed remaining cohort. Do not bulk delete/recreate users.

The recovery form returns the same message whether an address is registered or
not. If no email arrives, check spam, SMTP verification, Auth logs, email rate
limits and Site URL. A consumed link must be replaced if saving the password
fails; the form provides a new-link path. Raw provider errors are not shown.

## 9. Invite a genuinely new employee

These are manual Supabase bootstrap instructions. The planned in-app Team page
does not exist yet. Its invitation/access/audit behavior and owner safeguards
must be implemented and tested before delegated employee administration.

1. Go to **Authentication → Users → Add user → Send invitation** (label may be
   **Invite user**) and enter their actual work email.
2. Review their automatically created `public.profiles` row. Set full name,
   department, authority and appropriate `staff` role. Keep it inactive if
   approval is still pending; inactive accounts cannot finish app setup.
3. They use the invitation email to choose their first password and sign in.
4. If the email already belongs to an existing Auth account, use recovery/setup
   instead of deleting it and trying a new invitation.

## Local development

`supabase/config.toml` contains invite-only settings, a 12-character minimum and
the local templates. Hosted settings must be configured separately above.
After changing local Auth configuration, run `npm run supabase:stop`, then
`npm run supabase:start`. Use the normal commands: do not reset the database or
use `stop --no-backup` for this work. Normal restart preserves data. Local email
is captured by the local mail service; no production SMTP is needed locally.

Run `node --experimental-strip-types scripts/test-account-auth-local.mjs` for
temporary local account tests. It creates/removes only its own fixture users,
uses admin-generated test links and sends no email. It verifies existing-user
claiming, invite setup, password changes, old credentials, refresh-session
retirement, inactive accounts and stable profile identity. Never run it against
a hosted project.
