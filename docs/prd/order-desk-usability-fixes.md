# Employee order access and usability fixes

- Every active internal employee can read the Order Desk and saved order details,
  including payment facts, apparel lines and order activity. Customer and inactive
  accounts are denied. Source order fields remain read-only in Mythic.
- Manual and individual Printavo fetches are available to owners/admins and staff
  at senior employee, junior/senior manager or director authority. Junior staff
  cannot fetch. Scheduled slots still require the server worker. Raw snapshot
  table permissions are unchanged; private, authenticated adapters return only
  allowlisted order fields.
- Audit Review accepts fetch events without field changes, preserving explicit
  null before/after values within real changes. Database normalization and the
  application reader both handle the case.
- A run name is generated from its scheduled day/date, plus an optional qualifier
  of up to 60 characters. Both the editor and database enforce the rule. Existing
  default date names are replaced; custom names become qualifiers. Rescheduling
  preserves the qualifier and updates the date automatically. Completed-run and
  optimistic concurrency safeguards remain in place.
- Snapshot timestamps use America/Chicago (Tulsa), including CST/CDT changes.
  Calendar due dates retain their source calendar day.
- Order Desk search, stage filter and page are represented in the URL. The newer workspace query applies search on submission and returns one filtered
  page from Supabase; typing alone never triggers a request. It does not contact
  Printavo. Order links carry a
  validated return URL and row anchor; both the breadcrumb and browser Back can
  return to the same working list.

## Deployment

Apply `20261220135929_employee_order_access_run_names.sql` after the earlier
Printavo coverage/audit migration, then deploy the app. Local application:

```sh
npm run supabase:migrate:delivery:local
npm run supabase:test:delivery
```

The targeted local migration runner includes both migrations and skips applied
versions. Hosted migrations and production deployment are separate steps; this
change does not activate or alter the cron schedule or add delivery completion.
