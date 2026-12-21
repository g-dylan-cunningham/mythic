# Mythic Order Desk: a short team walkthrough

## Find and understand an order

1. Open **Order Desk** and search an order number or customer. Select **Apply
   filters**. Stage, salesperson, due-date, payment and delivery filters combine.
   The overdue review choices start at **7+ days** for follow-up and **30+ days**
   for older open work. They include the boundary day, and 7+ also includes 30+.
   They use Tulsa dates and never close or archive orders automatically. An
   administrator/developer can change both thresholds in
   `apps/web/config/order-desk.ts`; the displayed values follow that configuration.
2. **My orders** follows Printavo's assigned salesperson. If your identity cannot
   be matched unambiguously, use **Choose my Printavo salesperson** to save your personal filter association,
   or choose a salesperson for this search. This never reassigns orders. The app
   does not guess assignments from first names.
3. Order rows distinguish customer, contact and salesperson. Click a stage,
   payment or due date (or hover/focus it) to see its source.
4. **Checked** is when Mythic last checked that order. **Snapshot saved** is when
   the stored source changed. Unchanged checks do not create new snapshots.
   The header's recent-orders check describes a collection fetch, not an
   individual refresh or a guarantee that all historical orders were checked.
5. A paid order can retain a payment-related Printavo stage. **Paid · status needs
   review** preserves both facts. Review the source order; Mythic does not fix
   Printavo workflow statuses automatically.

## Open details and plan a delivery

1. Open the order. **Open in Printavo** opens the original internal invoice page.
   Email/call links appear only when that contact information was saved.
2. Payment, order due date and delivery appointment are separate. Follow the
   delivery link or choose a day and run. New schedules default to the nearest
   Tuesday or Friday, with a standard 10 a.m.–2 p.m. Tulsa window. Use either
   standard-day card or choose a special date. Existing scheduled dates stay
   selected when editing. **Use next existing run** only selects a run in the
   form; confirm before saving. If the chosen day has no run, use **Create a
   run**; new departures default to 10 a.m. and can be adjusted.
3. An unpaid/not-confirmed-paid warning allows advance planning. Confirm payment
   arrangements, production readiness and customer preference before dispatch.
4. Use **← Order Desk** to return to the same filters, page and order row.

## Use the Delivery Desk inbox

- **Orders** shows paid active planning candidates without a scheduled delivery.
  Use **Include unpaid / not confirmed paid** to plan further ahead. Known pickup,
  shipping, closed/quote work and pending customer choices are excluded.
- These are planning candidates, not proof that production is finished or local
  delivery has been confirmed. Open the details before scheduling.
- **Tasks** contains standalone errands, pickups and sales visits. Existing jobs
  with address/customer-preference issues remain under **needing attention**.
- Run names follow the scheduled date. Add a qualifier such as Morning or Second
  run. Moving a run changes its date label and preserves its qualifier.
- **Delivery Tracking** links to the order, assigned run, and saved activity.

## Refresh and permissions

- Click your name in the header for **Your profile** and **Change password**.
  Department/access corrections go through your administrator. First-time setup
  and forgotten passwords use **First time here or forgot your password?** on
  the login page, which emails a setup link for an existing account.

- **Reload saved view** reads Mythic's saved data; it does not contact Printavo.
- Owners/admins and senior employees/managers can use **Printavo Sync** or an
  individual order refresh. Junior employees can read the saved orders.
- A search is applied once, rather than sending a database request for each key.
  Each order page contains up to 25 matching records across the saved collection.

## Pilot acceptance tasks

Have one junior and one senior employee find a familiar order, explain its
payment/stage, identify the correct contact/salesperson, filter due work, and
return from details without losing their list. Have a dispatcher compare Orders
and Tasks, include unpaid candidates, and review a run on their usual phone.
Record confusing words, incorrect source mappings and extra clicks. Human pilot
acceptance and production deployment still need to be completed by the team.

Activity filtering, persistent quotes, price rounding changes and Printavo
proof-of-delivery completion are deferred. Current planning, loading and
navigation do not replace a complete proof-of-delivery handoff workflow yet.
