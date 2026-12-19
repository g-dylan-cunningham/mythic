import assert from "node:assert/strict";
import test from "node:test";
import { commentBodySchema, orderCommentSchema, getOrderCommentsPage, getOrderActivityPage } from "./data.ts";
import { eventLabel, eventSummary } from "../activity/events.ts";

test("comments trim surrounding space and reject empty or oversized drafts", () => {
  assert.equal(commentBodySchema.parse("  Team update\nnext line  "), "Team update\nnext line");
  assert.equal(commentBodySchema.safeParse(" \n\t ").success, false);
  assert.equal(commentBodySchema.safeParse("x".repeat(4001)).success, false);
  assert.equal(commentBodySchema.safeParse("x".repeat(4000)).success, true);
});

test("order readers request bounded pages with explicit delivery availability", async () => {
  const calls = [];
  const client = { async rpc(name, args) {
    calls.push({ name, args });
    return { data: name === "order_comments_page" ? { comments: [], hasMore: false, page: 2 } : { events: [], hasMore: true, page: 3 }, error: null };
  } };
  assert.equal((await getOrderCommentsPage(client, 42, 2)).page, 2);
  assert.equal((await getOrderActivityPage(client, 42, 3, false)).hasMore, true);
  assert.deepEqual(calls, [
    { name: "order_comments_page", args: { p_order_id: 42, p_page: 2 } },
    { name: "order_activity_page", args: { p_order_id: 42, p_page: 3, p_include_delivery: false } },
  ]);
  assert.equal(await getOrderCommentsPage({ rpc: async () => ({ data: {}, error: null }) }, 42), null);
  assert.equal(await getOrderActivityPage({ rpc: async () => ({ data: null, error: { code: "42501" } }) }, 42, 1, true), null);
});

test("comment events have readable activity summaries without discussion bodies", () => {
  const event = { action: "orders.comment_created", metadata: { label: "Internal comment added", comment_id: "1" } };
  assert.equal(eventLabel(event.action), "Comment added");
  assert.match(eventSummary(event), /comment/i);
});

test("existing seeded profile identifiers remain valid comment authors", () => {
  assert.equal(orderCommentSchema.safeParse({ id: "00000000-0000-4000-8000-000000000001", printavo_order_id: 42,
    author_user_id: "10000000-0000-0000-0000-000000000004", author_name: "Staff", body: "Update",
    created_at: "2026-12-18T15:00:00Z", updated_at: "2026-12-18T15:00:00Z", edited_at: null }).success, true);
});
