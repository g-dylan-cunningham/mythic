import { OPERATIONS_FILTERS, type OperationsFilter } from './operations-orders.ts';
import { ORDER_DESK_CONFIG } from '../../config/order-desk.ts';

export type OrderDeskState = { filter: OperationsFilter; query: string; page: number;
  owner?: string; due?: string; delivery?: string; payment?: string;
};
export function overdueReviewDays(due: string | undefined): number | undefined {
  if (due === 'aging') return ORDER_DESK_CONFIG.overdueReviewDays.followUp;
  if (due === 'older') return ORDER_DESK_CONFIG.overdueReviewDays.olderOpen;
  return undefined;
}
export const DUE_FILTERS = [
  ['all','Any due date'],['today','Due today'],['week','Due in next 7 days'],['overdue','Past due date'],
  ['aging',`Open · ${ORDER_DESK_CONFIG.overdueReviewDays.followUp}+ days overdue`],
  ['older',`Older open · ${ORDER_DESK_CONFIG.overdueReviewDays.olderOpen}+ days overdue`],
  ['none','No due date'],
] as const;
export const DELIVERY_FILTERS = [['all','Any delivery state'],['unscheduled','Not scheduled'],['scheduled','Scheduled / loaded'],['completed','Delivered']] as const;
export const PAYMENT_FILTERS = [['all','Any payment'],['paid','Paid'],['unpaid','Not confirmed paid']] as const;
export function readOrderDeskState(params: Pick<URLSearchParams, 'get'>): OrderDeskState {
  const filter = OPERATIONS_FILTERS.find(item => item.key === params.get('filter'))?.key ?? 'active';
  const page = Number(params.get('page') ?? 1);
  const extra: Partial<OrderDeskState> = {};
  const owner = params.get('owner');
  if (owner && owner !== 'all' && owner.length <= 350) extra.owner = owner;
  for (const [key, values] of [['due',DUE_FILTERS],['delivery',DELIVERY_FILTERS],['payment',PAYMENT_FILTERS]] as const) {
    const value = params.get(key);
    if (value && value !== 'all' && values.some(item => item[0] === value)) extra[key] = value;
  }
  return { filter, query: (params.get('q') ?? '').slice(0, 150), page: Number.isSafeInteger(page) && page > 0 && page <= 10000 ? page - 1 : 0, ...extra };
}
export function orderDeskHref(state: OrderDeskState, orderId?: number) {
  const params = new URLSearchParams();
  if (state.filter !== 'active') params.set('filter', state.filter);
  if (state.query) params.set('q', state.query.slice(0, 150));
  for (const key of ['owner','due','delivery','payment'] as const) if (state[key] && state[key] !== 'all') params.set(key,state[key]!);
  if (state.page > 0) params.set('page', String(state.page + 1));
  return `/dashboard${params.size ? `?${params}` : ''}${orderId ? `#order-${orderId}` : ''}`;
}
// Never accept arbitrary return destinations from an order URL.
export function safeOrderDeskReturn(value: string | undefined) {
  if (!value) return '/dashboard';
  try {
    const url = new URL(value, 'https://mythic.invalid');
    if (url.origin !== 'https://mythic.invalid' || url.pathname !== '/dashboard') return '/dashboard';
    const orderId = /^#order-([1-9]\d{0,15})$/.exec(url.hash)?.[1];
    return orderDeskHref(readOrderDeskState(url.searchParams), orderId && Number.isSafeInteger(Number(orderId)) ? Number(orderId) : undefined);
  } catch { return '/dashboard'; }
}
