"use client";

import { useActionState, useId, useRef, useState, type ReactNode } from "react";
import type { PrintavoOrderLineSummary } from "@/lib/printavo/order-summary";
import type { OrderActivityPage, OrderComment, OrderCommentsPage } from "@/lib/orders/data";
import { activityExactTime, activityTime, words } from "@/lib/activity/events";
import { formatSnapshotTime } from "@/lib/printavo/operations-orders";
import { ActivityTimeline } from "@/app/job-tracking/activity-timeline";
import { saveOrderComment, type CommentActionState } from "./comment-actions";
import { useOrderSection } from "./use-order-section";
import styles from "./orders.module.css";

function Accordion({ title, description, open, onOpenChange, pending, error, retry, children }: {
  title: string; description: string; open: boolean; onOpenChange: (value: boolean) => void;
  pending: boolean; error: boolean; retry: () => void; children: ReactNode;
}) {
  return <details className={`${styles.panel} ${styles.accordion}`} open={open} onToggle={event => onOpenChange(event.currentTarget.open)}>
    <summary className={styles.accordionSummary}><div><h2>{title}</h2><p className={styles.muted}>{description}</p></div><span className={styles.chevron} aria-hidden="true">⌄</span></summary>
    <div className={styles.accordionBody} aria-busy={pending}>
      {pending ? <p role="status" className={styles.muted}>Loading {title.toLowerCase()}…</p> : null}
      {error ? <p role="alert" className={styles.warning}>This section could not be loaded. <button type="button" className={styles.textButton} onClick={retry}>Try again</button></p> : null}
      {children}
    </div>
  </details>;
}

function PageControls({ page, hasMore, pending, onPage, reload }: { page: number; hasMore: boolean; pending: boolean; onPage: (value: number) => void; reload: () => void }) {
  return <div className={styles.sectionControls}><button type="button" className={styles.button} disabled={pending} onClick={reload}>Refresh</button><nav className={styles.actions} aria-label="Section pages">{page > 1 ? <button className={styles.button} type="button" disabled={pending} onClick={() => onPage(page - 1)}>← Newer</button> : null}<span className={styles.muted}>Page {page}</span>{hasMore ? <button className={styles.button} type="button" disabled={pending} onClick={() => onPage(page + 1)}>Older →</button> : null}</nav></div>;
}

type LinesData = { lines: PrintavoOrderLineSummary[]; apparel: { label: string; detail: string }; fetchedAt: string };
function ApparelItems({ orderId }: { orderId: number }) {
  const section = useOrderSection<LinesData>(`/orders/${orderId}/sections/lines`);
  const data = section.data;
  return <Accordion title="Apparel & line items" description={data ? `${data.lines.length} saved lines · ${data.apparel.label}` : "Garments, quantities, sizes, and saved ordering flags"} open={section.open} onOpenChange={section.setOpen} pending={section.pending} error={section.error} retry={section.reload}>
    {data ? <><p className={styles.muted}>{data.apparel.detail}</p><p className={styles.muted}>Saved Printavo snapshot · {formatSnapshotTime(data.fetchedAt)}</p>{data.lines.length ? <div className={styles.tableScroll}><table className={styles.lines}><thead><tr><th scope="col">Item</th><th scope="col">Color / sizes</th><th scope="col">Quantity</th><th scope="col">Printavo garment flag</th></tr></thead><tbody>{data.lines.map((line, index) => <tr key={line.lineItemId ?? index}><td><strong>{line.styleNumber || line.category || "Line item"}</strong><p>{line.description}</p></td><td>{line.color || "—"}{line.sizes.length ? <p>{line.sizes.map(size => `${size.label}: ${size.quantity}`).join(" · ")}</p> : null}</td><td>{line.quantity ?? "—"}</td><td>{line.goodsStatus ? words(line.goodsStatus) : "Not recorded"}</td></tr>)}</tbody></table></div> : <p className={styles.muted}>No line items were saved.</p>}<div className={styles.sectionControls}><button type="button" className={styles.button} disabled={section.pending} onClick={section.reload}>Refresh line items</button></div></> : null}
  </Accordion>;
}

function OrderActivity({ orderId, revision }: { orderId: number; revision: number }) {
  const [page, setPage] = useState(1);
  const section = useOrderSection<OrderActivityPage>(`/orders/${orderId}/sections/activity?page=${page}`, revision);
  return <Accordion title="Order activity" description="Comments, delivery changes, and authorized Printavo activity · Newest first" open={section.open} onOpenChange={section.setOpen} pending={section.pending} error={section.error} retry={section.reload}>
    {section.data ? <><p className={styles.muted}>Times shown in Tulsa time.</p>{section.data.events.length ? <ActivityTimeline events={section.data.events} /> : <p className={styles.muted}>No activity has been recorded for this order yet.</p>}<PageControls page={page} hasMore={section.data.hasMore} pending={section.pending} onPage={setPage} reload={section.reload} /></> : null}
  </Accordion>;
}

function CommentForm({ orderId, comment, onSaved, onCancel }: { orderId: number; comment?: OrderComment; onSaved: () => void; onCancel?: () => void }) {
  const [body, setBody] = useState(comment?.body ?? "");
  const draftId = useRef<string | null>(null);
  const fieldId = useId();
  const [state, action, pending] = useActionState(async (previous: CommentActionState, form: FormData) => {
    if (!draftId.current) draftId.current = crypto.randomUUID();
    form.set("comment_id", comment?.id ?? draftId.current);
    const result = await saveOrderComment(previous, form);
    if (result.saved) { if (!comment) setBody(""); draftId.current = null; onSaved(); }
    return result;
  }, { message: "" });
  return <form action={action} className={styles.commentForm}>
    <input type="hidden" name="order_id" value={orderId} />
    {comment ? <input type="hidden" name="expected" value={comment.updated_at} /> : null}
    <label htmlFor={fieldId}>{comment ? "Edit your comment" : "Add an internal comment"}</label>
    <textarea id={fieldId} name="body" rows={3} maxLength={4000} required value={body} onChange={event => setBody(event.target.value)} placeholder="Share an update or context for the team…" disabled={pending} />
    <div className={styles.actions}><button className={styles.primary} disabled={pending || !body.trim()}>{pending ? "Saving…" : comment ? "Save comment" : "Post comment"}</button>{onCancel ? <button type="button" className={styles.button} disabled={pending} onClick={onCancel}>Cancel</button> : null}<span className={styles.muted}>{body.length}/4,000</span></div>
    {state.message ? <p role={state.error ? "alert" : "status"} className={state.error ? styles.warning : styles.muted}>{state.message}</p> : null}
  </form>;
}

function CommentItem({ comment, viewerId, onSaved }: { comment: OrderComment; viewerId: string; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  return <article className={styles.comment} id={`comment-${comment.id}`}>
    <header><strong>{comment.author_name}{comment.author_user_id === viewerId ? " · You" : ""}</strong><time dateTime={comment.created_at} title={`${activityExactTime(comment.created_at)} · Tulsa time`}>{activityTime(comment.created_at)}</time></header>
    {editing ? <CommentForm orderId={comment.printavo_order_id} comment={comment} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); onSaved(); }} /> : <><p className={styles.commentBody}>{comment.body}</p><div className={styles.actions}>{comment.edited_at ? <span className={styles.muted} title={activityExactTime(comment.edited_at)}>Edited {activityTime(comment.edited_at)}</span> : null}{comment.author_user_id === viewerId ? <button type="button" className={styles.textButton} onClick={() => setEditing(true)}>Edit comment</button> : null}</div></>}
  </article>;
}

function OrderComments({ orderId, viewerId, onChanged }: { orderId: number; viewerId: string; onChanged: () => void }) {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const section = useOrderSection<OrderCommentsPage>(`/orders/${orderId}/sections/comments?page=${page}`, revision);
  function saved(created: boolean) { if (created) setPage(1); setRevision(value => value + 1); onChanged(); }
  return <Accordion title="Comments" description="Internal conversation for this order" open={section.open} onOpenChange={section.setOpen} pending={section.pending} error={section.error} retry={section.reload}>
    <CommentForm orderId={orderId} onSaved={() => saved(true)} />
    {section.data ? <><div className={styles.commentsList}>{section.data.comments.length ? section.data.comments.map(comment => <CommentItem key={`${comment.id}:${comment.updated_at}`} comment={comment} viewerId={viewerId} onSaved={() => saved(false)} />) : <p className={styles.muted}>No comments yet.</p>}</div><PageControls page={page} hasMore={section.data.hasMore} pending={section.pending} onPage={setPage} reload={section.reload} /></> : null}
  </Accordion>;
}

export function OrderPanels({ orderId, viewerId, canViewLines }: { orderId: number; viewerId: string; canViewLines: boolean }) {
  const [activityRevision, setActivityRevision] = useState(0);
  return <>
    {canViewLines ? <ApparelItems orderId={orderId} /> : null}
    <OrderComments orderId={orderId} viewerId={viewerId} onChanged={() => setActivityRevision(value => value + 1)} />
    <OrderActivity orderId={orderId} revision={activityRevision} />
  </>;
}
