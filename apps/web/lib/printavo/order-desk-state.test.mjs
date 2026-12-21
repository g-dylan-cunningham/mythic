import assert from 'node:assert/strict';
import test from 'node:test';
import { readOrderDeskState, orderDeskHref, safeOrderDeskReturn, DUE_FILTERS, overdueReviewDays } from './order-desk-state.ts';
import { ORDER_DESK_CONFIG } from '../../config/order-desk.ts';
import { formatSnapshotTime } from './operations-orders.ts';

test('filtered order return links round-trip search, page and selected row', () => {
  const state = { filter: 'balance', query: '20013 & Church', page: 2 };
  const href = orderDeskHref(state, 25605931);
  assert.deepEqual(readOrderDeskState(new URL(href, 'https://mythic.invalid').searchParams), state);
  assert.equal(safeOrderDeskReturn(href), href);
  assert.match(href, /#order-25605931$/);
});
test('order return destinations are limited to the Order Desk and known filters', () => {
  for (const value of ['https://outside.example/dashboard', '//outside.example/dashboard', '/audit-review', 'javascript:alert(1)']) assert.equal(safeOrderDeskReturn(value), '/dashboard');
  assert.equal(safeOrderDeskReturn('/dashboard?filter=unknown&page=-4&injected=1#bad'), '/dashboard');
  assert.deepEqual(readOrderDeskState(new URLSearchParams('page=2.2')), { filter: 'active', query: '', page: 0 });
});
test('snapshot timestamps use Tulsa daylight saving and preserve the local calendar date', () => {
  assert.match(formatSnapshotTime('2026-12-19T14:38:00Z'), /8:38 AM CST/);
  assert.match(formatSnapshotTime('2026-07-19T14:38:00Z'), /9:38 AM CDT/);
  assert.match(formatSnapshotTime('2026-12-20T03:00:00Z'), /Dec 19, 2026/);
});
test('both review tiers keep stable return URLs and configured labels', () => {
  for (const [due,days] of [['aging',ORDER_DESK_CONFIG.overdueReviewDays.followUp],['older',ORDER_DESK_CONFIG.overdueReviewDays.olderOpen]]) {
    const state={filter:'active',query:'Customer',page:1,owner:'mine',due};
    const href=orderDeskHref(state,42);
    assert.deepEqual(readOrderDeskState(new URL(href,'https://mythic.invalid').searchParams),state);
    assert.equal(safeOrderDeskReturn(href),href);
    assert.equal(overdueReviewDays(due),days);
    assert.ok(DUE_FILTERS.find(([value])=>value===due)[1].includes(`${days}+ days overdue`));
  }
  assert.equal(overdueReviewDays('overdue'),undefined);
  assert.equal(overdueReviewDays('week'),undefined);
});
