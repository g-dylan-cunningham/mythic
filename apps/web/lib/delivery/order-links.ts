import { isDate } from "./policy.ts";

export function savedOrderId(value: string) {
  if (!/^[1-9]\d{0,15}$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export function orderDetailHref(orderId: number, date?: string, run?: string | null) {
  const params = new URLSearchParams();
  if (date && isDate(date)) params.set("returnDate", date);
  if (run && /^[0-9a-f-]{36}$/i.test(run)) params.set("returnRun", run);
  return `/orders/${orderId}${params.size ? `?${params}` : ""}`;
}

export function deliveryPlanHref(date: string, run?: string | null, stop?: string | null) {
  const params = new URLSearchParams({ date, view: run ? "day" : "week" });
  if (run) params.set("run", run);
  return `/delivery-planning?${params}${stop ? `#delivery-job-${stop}` : ""}`;
}
