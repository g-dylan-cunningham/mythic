import type { PrintavoOrder } from "./client.ts";
import {
  classifyApparelLineForSourcing,
  isRelevantApparelLine,
  printavoNumber,
  summarizePrintavoOrderDetails,
  summarizePrintavoOrder,
} from "./order-summary.ts";

export type OrderTone = "neutral" | "amber" | "green" | "blue" | "red";
type StageGroup = "quotes" | "preproduction" | "apparel" | "production" | "fulfillment" | "closeout" | "review" | "history" | "internal";
export type OrderStage = { label: string; group: StageGroup; tone: OrderTone; rank: number; explanation: string };
export type OrderSource = { heading: string; lines: string[]; savedAt: string; checkedAt?: string | null };
export type OperationsOrder = {
  id: number;
  number: string;
  name: string;
  customer: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  salesperson: string | null;
  paymentReview: boolean;
  statusId: number | null;
  statusName: string | null;
  stage: OrderStage;
  stageSource: OrderSource;
  payment: { label: string; detail: string | null; tone: OrderTone; balance: number | null; hasOpenBalance: boolean };
  paymentSource: OrderSource;
  apparel: { label: string; detail: string };
  dueDate: string | null;
  dueKey: string | null;
  dueSource: OrderSource;
  fetchedAt: string;
  updatedAt: string | null;
  active: boolean;
};

function savedText(value: unknown) { return typeof value === "string" && value.trim() ? value.trim() : null; }

function stage(label: string, group: StageGroup, tone: OrderTone, rank: number, explanation: string): OrderStage {
  return { label, group, tone, rank, explanation };
}

// These are Mythic's external status IDs, not global Printavo constants. Preserve
// the actual saved label alongside the grouping; unknown IDs stay discoverable.
export const PRINTAVO_OPERATIONS_STAGES: Readonly<Record<number, OrderStage>> = {
  37017: stage("Quote", "quotes", "neutral", 8, "An estimate, not committed production or an invoice collection task."),
  475424: stage("Quote received", "quotes", "neutral", 8, "A new quote request; production has not been established."),
  338710: stage("Quote sent", "quotes", "neutral", 8, "Sales follow-up on a quote, not invoice collection."),
  475399: stage("Quote follow-up", "quotes", "neutral", 8, "Printavo's existing quote approval reminder."),
  475400: stage("Quote follow-up", "quotes", "neutral", 8, "Printavo's existing quote approval reminder."),
  475401: stage("Quote follow-up", "quotes", "neutral", 8, "Printavo's existing quote approval reminder."),
  475398: stage("Archived quote", "history", "neutral", 9, "Archived commercial work; excluded from active orders."),
  51702: stage("Lost quote", "history", "neutral", 9, "Closed commercial work; excluded from active orders."),
  49377: stage("Quote on hold", "quotes", "neutral", 8, "A quote on hold, not committed production."),
  340042: stage("Credit", "internal", "neutral", 9, "An accounting record, outside the order production pipeline."),
  353542: stage("Template", "internal", "neutral", 9, "An internal template, outside active work and payment counts."),
  56087: stage("Payment requested", "preproduction", "amber", 0, "Approved and awaiting a payment response; actual payment is shown separately."),
  475421: stage("Payment follow-up", "preproduction", "amber", 0, "Printavo's payment reminder; the reminder alone does not establish expired payment terms."),
  475422: stage("Payment follow-up", "preproduction", "amber", 0, "Printavo's payment reminder; the reminder alone does not establish expired payment terms."),
  475423: stage("Payment follow-up", "preproduction", "amber", 0, "Printavo's payment reminder; the reminder alone does not establish expired payment terms."),
  475420: stage("Mockups needed", "preproduction", "amber", 1, "Artwork preparation is needed; payment and garments are separate signals."),
  54331: stage("Awaiting details", "preproduction", "amber", 1, "Details are needed; the status does not identify which details."),
  340040: stage("Design in progress", "preproduction", "blue", 1, "Artwork is underway; payment and garments are separate signals."),
  347279: stage("Art approval pending", "preproduction", "amber", 1, "Artwork approval was requested, not confirmed by this status."),
  475403: stage("Art approval follow-up", "preproduction", "amber", 1, "Printavo's existing artwork approval reminder."),
  475404: stage("Art approval follow-up", "preproduction", "amber", 1, "Printavo's existing artwork approval reminder."),
  475405: stage("Art approval follow-up", "preproduction", "amber", 1, "Printavo's existing artwork approval reminder."),
  51465: stage("Presale", "review", "neutral", 6, "A presale; the physical production stage is not established."),
  353341: stage("Event", "review", "neutral", 6, "An event record; the physical production stage is not established."),
  120802: stage("Apparel & scheduling", "apparel", "amber", 2, "Coordinate garments and scheduling. This status does not prove payment, ordering, or garment arrival."),
  37024: stage("Ready for production", "production", "green", 3, "Printavo marks the order ready. Garment receipt and artwork approval are not independently verified here."),
  492558: stage("In production", "production", "green", 3, "Printavo marks production underway; payment is shown independently."),
  533873: stage("Fulfillment ready", "fulfillment", "blue", 4, "Production is complete; pickup, delivery, or shipping has not been established by this status."),
  49527: stage("Awaiting pickup", "fulfillment", "blue", 4, "Production is complete and customer pickup remains. A past order due date is not proof of late production."),
  557892: stage("Local delivery", "fulfillment", "blue", 4, "A local-delivery handoff. This status is not delivery completion evidence; check Delivery Desk."),
  557893: stage("Delivery issue", "fulfillment", "red", 4, "Printavo flags a delivery problem; no automatic completion or rescheduling is inferred."),
  340408: stage("Closeout · payment terms", "closeout", "neutral", 5, "Production is described as complete with agreed terms. Physical handoff is not established."),
  346056: stage("Closeout · payment needed", "closeout", "amber", 5, "Production is described as complete; payment remains. Physical handoff is not established."),
  343971: stage("Picked up · payment due", "closeout", "amber", 5, "Printavo records pickup with payment still to collect. Keep financial follow-up separate from production."),
  343972: stage("Payment overdue", "closeout", "red", 5, "Printavo explicitly flags a balance over 30 days; the physical order stage is not established."),
  49208: stage("Complete", "history", "neutral", 9, "Closed work; an actual outstanding balance can still appear for financial review."),
  492697: stage("Accounting review", "closeout", "amber", 5, "Printavo asks for accounting review; no physical workflow stage is inferred."),
};

export const OPERATIONS_FILTERS = [
  { key: "active", label: "All active" },
  { key: "balance", label: "Open balances" },
  { key: "preproduction", label: "Pre-production" },
  { key: "apparel", label: "Apparel" },
  { key: "production", label: "Production" },
  { key: "fulfillment", label: "Fulfillment" },
  { key: "quotes", label: "Quotes" },
  { key: "history", label: "History" },
] as const;
export type OperationsFilter = (typeof OPERATIONS_FILTERS)[number]["key"];

export function formatOrderMoney(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
}

export function formatSnapshotTime(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Not recorded";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Chicago", timeZoneName: "short" }).format(new Date(value));
}

export function orderDateKey(value: string | null | undefined) {
  const key = value?.match(/^\d{4}-\d{2}-\d{2}(?=$|T)/)?.[0];
  if (!key || !Number.isFinite(Date.parse(`${key}T00:00:00Z`))) return null;
  return new Date(`${key}T00:00:00Z`).toISOString().slice(0, 10) === key ? key : null;
}

export function formatOrderDueDate(key: string | null) {
  return key ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}T00:00:00Z`)) : "No date";
}

export function operationsBusinessDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function summarizeOperationsApparel(order: PrintavoOrder, fetchedAt: string) {
  const lines = summarizePrintavoOrderDetails(order, fetchedAt).lineItems.filter(line => {
    if (!isRelevantApparelLine(line) || line.quantity === 0) return false;
    const { disposition } = classifyApparelLineForSourcing(line);
    return disposition !== "informational" && disposition !== "decoration_only";
  });
  if (!lines.length) return { label: "No applicable apparel lines", detail: "No garment lines were identified after excluding non-apparel, zero-quantity, and explicit decoration-only lines." };
  const counts = { need_ordering: 0, ordered: 0, in: 0, unmarked: 0 };
  for (const line of lines) {
    const flag = line.goodsStatus?.toLowerCase();
    if (flag === "need_ordering" || flag === "ordered" || flag === "in") counts[flag]++;
    else counts.unmarked++;
  }
  const recordedKinds = [counts.need_ordering, counts.ordered, counts.in].filter(Boolean).length;
  let label = "Not recorded";
  if (recordedKinds > 1) label = "Mixed garment flags";
  else if (counts.need_ordering) label = "Needs ordering";
  else if (counts.ordered) label = "Marked ordered";
  else if (counts.in) label = "Marked in";
  if (recordedKinds && counts.unmarked) label += " · some unmarked";
  return { label, detail: `Printavo line-item goods_status: ${counts.need_ordering} need ordering, ${counts.ordered} ordered, ${counts.in} marked in, ${counts.unmarked} blank or unrecognized. Counts are lines, not garment quantities. “Ordered” does not prove arrival; “in” is shown as recorded. Existing garment flags do not move a completed order back into sourcing.` };
}

export function summarizeOperationsOrderFacts(order: PrintavoOrder, fetchedAt: string): Omit<OperationsOrder, "apparel"> {
  const summary = summarizePrintavoOrder(order, fetchedAt);
  const statusId = order.orderstatus?.id ?? order.orderstatus_id ?? null;
  const mapped = statusId === null ? undefined : PRINTAVO_OPERATIONS_STAGES[statusId];
  const orderStage = mapped ?? stage("Stage needs review", "review", "amber", 6, "This Printavo status has not been mapped. It remains visible so active work is not silently lost.");
  const quote = orderStage.group === "quotes" || statusId === 475398 || statusId === 51702;
  const financialRecord = orderStage.group === "internal";
  const paidAmount = printavoNumber(order.amount_paid);
  const balance = printavoNumber(order.amount_outstanding);
  const paidFlag = typeof order.stats?.paid === "boolean" ? order.stats.paid : null;
  const amountsSettle = paidAmount !== null && paidAmount > 0 && balance !== null && balance <= 0;
  const hasOpenBalance = !quote && !financialRecord && balance !== null && balance > 0;
  let payment: OperationsOrder["payment"];
  let paymentRule: string;
  if (quote || financialRecord) {
    payment = { label: quote ? "Quote" : "Accounting record", detail: "Outside collection counts", tone: "neutral", balance, hasOpenBalance: false };
    paymentRule = "This record is excluded from invoice collection counts, regardless of its displayed amount.";
  } else if (paidFlag === true && hasOpenBalance) {
    payment = { label: "Review payment", detail: `${formatOrderMoney(balance!)} outstanding`, tone: "red", balance, hasOpenBalance };
    paymentRule = "The paid flag and positive outstanding balance disagree; review the record in Printavo.";
  } else if (paidFlag === true || amountsSettle) {
    payment = { label: "Paid", detail: balance === null ? "Balance not recorded" : `${formatOrderMoney(balance)} outstanding`, tone: "green", balance, hasOpenBalance: false };
    paymentRule = paidFlag === true ? "Printavo marks the order paid." : "A positive amount paid and no positive outstanding balance indicate payment is settled.";
  } else if (statusId === 340408) {
    payment = { label: "Terms established", detail: balance === null ? "Balance not recorded" : `${formatOrderMoney(balance)} outstanding`, tone: "neutral", balance, hasOpenBalance };
    paymentRule = "Printavo status 340408 records agreed terms. An outstanding balance is not assumed overdue.";
  } else if (hasOpenBalance) {
    const partial = paidAmount !== null && paidAmount > 0;
    payment = { label: partial ? "Partially paid" : "Balance outstanding", detail: formatOrderMoney(balance!), tone: "amber", balance, hasOpenBalance };
    paymentRule = partial ? "Part of the order is paid and a positive balance remains. Due terms are not inferred." : "A positive balance remains. This alone does not establish delinquency or block production.";
  } else if (balance !== null && balance <= 0) {
    payment = { label: "No balance", detail: "Payment not confirmed", tone: "neutral", balance, hasOpenBalance: false };
    paymentRule = "No positive balance is recorded, but there is no affirmative payment evidence. Zero dollars alone does not mean paid.";
  } else {
    payment = { label: "Payment unknown", detail: "Not enough saved data", tone: "neutral", balance, hasOpenBalance: false };
    paymentRule = "The saved fields do not establish payment or an outstanding balance.";
  }
  const dueKey = orderDateKey(order.due_date);
  const time = order.due_date?.match(/T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/);
  const dueLines = [
    dueKey ? `Order due date (due_date): ${formatOrderDueDate(dueKey)}.` : "Printavo due_date is missing or invalid in this snapshot.",
    ...(time ? [`Recorded time: ${time[1]}${time[2] ? ` UTC${time[2] === "Z" ? "+00:00" : time[2]}` : " (no offset supplied)"}. The original calendar date is preserved.`] : []),
    "This is the order due date, not a scheduled pickup or delivery appointment.",
  ];
  return {
    id: summary.orderId, number: summary.orderNumber, name: summary.nickname ?? `Printavo order ${summary.orderNumber}`, customer: savedText(order.customer?.company) || savedText(summary.customerName),
    contactName: savedText(order.customer?.full_name) || savedText(order.customer?.name),
    contactEmail: savedText(order.customer?.email), contactPhone: savedText(order.customer?.phone) || savedText(order.customer?.phone_number),
    salesperson: savedText(order.user?.name),
    paymentReview: payment.label === "Paid" && [56087,475421,475422,475423].includes(statusId ?? 0),
    statusId, statusName: summary.statusName, stage: orderStage,
    stageSource: { heading: statusId === null ? "Printavo order status" : `Printavo status ${statusId}`, lines: [summary.statusName ? `Saved status: “${summary.statusName}”.` : "No status label was saved.", `Shown as ${orderStage.label}.`, orderStage.explanation], savedAt: fetchedAt },
    payment, paymentSource: { heading: "Printavo payment fields", lines: [`Paid flag (stats.paid): ${paidFlag === null ? "not recorded" : String(paidFlag)}.`, `Amount paid (amount_paid): ${paidAmount === null ? "not recorded" : formatOrderMoney(paidAmount)}. Outstanding (amount_outstanding): ${balance === null ? "not recorded" : formatOrderMoney(balance)}.`, paymentRule], savedAt: fetchedAt },
    dueDate: summary.dueDate, dueKey,
    dueSource: { heading: "Printavo due date", lines: dueLines, savedAt: fetchedAt },
    fetchedAt, updatedAt: summary.updatedAt,
    active: !["quotes", "history", "internal"].includes(orderStage.group) || (statusId === 49208 && hasOpenBalance),
  };
}

export function summarizeOperationsOrder(order: PrintavoOrder, fetchedAt: string): OperationsOrder {
  return { ...summarizeOperationsOrderFacts(order, fetchedAt), apparel: summarizeOperationsApparel(order, fetchedAt) };
}

export function matchesOperationsFilter(order: OperationsOrder, filter: OperationsFilter) {
  if (filter === "active") return order.active;
  if (filter === "balance") return order.payment.hasOpenBalance;
  if (filter === "history") return !order.active && order.stage.group !== "quotes";
  return order.stage.group === filter;
}

export function selectOperationsOrders(orders: OperationsOrder[], filter: OperationsFilter, query: string) {
  const needle = query.trim().toLocaleLowerCase();
  return orders.filter(order => matchesOperationsFilter(order, filter) && (!needle || [order.number, order.name, order.customer, order.statusName, order.stage.label, order.apparel.label].join(" ").toLocaleLowerCase().includes(needle)))
    .sort((a, b) => a.stage.rank - b.stage.rank || (a.dueKey ?? "9999").localeCompare(b.dueKey ?? "9999") || a.id - b.id);
}
