"use client";

import Link from 'next/link';
import { useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { OPERATIONS_FILTERS,formatOrderDueDate,formatSnapshotTime } from '@/lib/printavo/operations-orders';
import { orderDeskHref,readOrderDeskState,overdueReviewDays,DUE_FILTERS,DELIVERY_FILTERS,PAYMENT_FILTERS,type OrderDeskState } from '@/lib/printavo/order-desk-state';
import { deliveryLabel,nextOrderAction,type WorkspacePage } from '@/lib/printavo/workspace';
import { orderDetailHref } from '@/lib/delivery/order-links';
import { OwnerPreference } from './owner-preference';
import { SourceValue } from './source-value';
import styles from './operations-desk.module.css';

export function OperationsOrderList({overview,desk,today,canFetch,canPlanDelivery}:{overview:WorkspacePage;desk:OrderDeskState;today:string;canFetch:boolean;canPlanDelivery:boolean}) {
  const router=useRouter();
  const [pending,startTransition]=useTransition();
  const currentPage=overview.page-1;
  const reviewDays=overdueReviewDays(desk.due);
  const last=overview.sync.last_collection_success;
  const latest=overview.sync.latest_collection;
  const scheduled=overview.sync.latest_scheduled;
  const label=OPERATIONS_FILTERS.find(item=>item.key===desk.filter)?.label??'Active orders';
  const href=(update:Partial<OrderDeskState>)=>orderDeskHref({...desk,...update});
  function apply(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params=new URLSearchParams();
    for (const [key,value] of new FormData(event.currentTarget)) if (typeof value==='string') params.set(key,value);
    const next=orderDeskHref(readOrderDeskState(params));
    if (next!==orderDeskHref(desk)) startTransition(()=>router.push(next,{scroll:false}));
  }
  return <section id="printavo-orders" className={styles.orderDesk} aria-label="Order desk" aria-busy={pending}>
    <header className={styles.headingRow}>
      <div><p className={styles.eyebrow}>Mythic / Operations</p><h1 className={styles.title}>The order desk.</h1><p className={styles.subtitle}>Find the work, check its next step, and coordinate the handoff.</p></div>
      <div className={styles.headingActions}><div className={styles.syncSummary}><span>Last recent-orders check</span><strong>{last?formatSnapshotTime(last.finished_at??last.started_at):'No collection check recorded'}</strong>{last?<span>{last.records_seen} orders checked · {last.origin==='scheduled'?'Automatic':last.origin==='manual'?'Manual':'Earlier fetch'}</span>:null}</div><button type="button" className={styles.button} disabled={pending} onClick={()=>startTransition(()=>router.refresh())}>{pending?'Loading…':'↻ Reload saved view'}</button></div>
    </header>
    <div className={styles.coverage}><span><strong>{overview.total_saved} saved orders</strong> · Search covers the saved collection</span><span>Reload uses saved data. Open a value for its source and check time.</span>{canFetch?<Link href="/reporting/printavo-sync" className={styles.textLink}>Printavo Sync →</Link>:null}</div>
    {latest?.status==='failed'?<p role="status" className={styles.notice}>The latest collection check failed. Saved orders are still available.</p>:null}
    {latest?.status==='running'?<p role="status" className={styles.notice}>A collection check is running. Reload this view after it finishes.</p>:null}
    {latest?.coverage_limited?<p className={styles.notice}>The latest check covered a limited set of recently updated orders. It does not confirm every saved order is current.</p>:null}
    {scheduled?.coverage_complete===false?<p className={styles.notice}>Automatic update coverage is incomplete. Its checkpoint is preserved for the next automatic check.</p>:null}
    {overview.sync.older_checks?<details className={styles.checkDetails}><summary>{overview.sync.older_checks} saved orders have no recorded check in the past 7 days</summary><p>Each order shows its own check time. Saving an unchanged order does not create another snapshot. {overview.sync.covered_through?`Automatic changes checkpoint: ${formatSnapshotTime(overview.sync.covered_through)}.`:'No complete automatic changes checkpoint is recorded yet.'} This checkpoint covers recent changes, rather than every historical order.</p></details>:null}
    <div className={styles.toolbar}><nav className={styles.filters} aria-label="Filter saved orders">{OPERATIONS_FILTERS.map(item=><Link key={item.key} href={href({filter:item.key,page:0})} scroll={false} className={styles.filter} aria-current={desk.filter===item.key?'page':undefined}>{item.label}<span>{overview.counts[item.key]??0}</span></Link>)}</nav></div>
    <form key={orderDeskHref(desk)} className={styles.orderFilters} onSubmit={apply}>
      <input type="hidden" name="filter" value={desk.filter}/>
      <label className={styles.queryField}>Find an order<input name="q" type="search" defaultValue={desk.query} maxLength={150} placeholder="Order #, customer, contact, salesperson or status"/></label>
      <label>Salesperson<select name="owner" defaultValue={desk.owner??'all'}><option value="all">All salespeople</option><option value="mine">My orders · Printavo assignment</option><option value="unassigned">Unassigned</option>{overview.owners.map(owner=><option key={owner.key} value={owner.key}>{owner.name??'Unnamed salesperson'}</option>)}</select></label>
      <label>Order due date<select name="due" defaultValue={desk.due??'all'}>{DUE_FILTERS.map(([value,name])=><option key={value} value={value}>{name}</option>)}</select></label>
      <label>Delivery<select name="delivery" defaultValue={desk.delivery??'all'}>{DELIVERY_FILTERS.map(([value,name])=><option key={value} value={value}>{name}</option>)}</select></label>
      <label>Payment<select name="payment" defaultValue={desk.payment??'all'}>{PAYMENT_FILTERS.map(([value,name])=><option key={value} value={value}>{name}</option>)}</select></label>
      <div className={styles.filterActions}><button className={styles.button} disabled={pending}>Apply filters</button><Link className={styles.textLink} href="/dashboard" scroll={false}>Clear filters</Link></div>
    </form>
    {desk.owner==='mine'&&!overview.my_owner?<p role="status" className={styles.notice}>Your account could not be matched unambiguously to a saved Printavo salesperson. Choose your salesperson from the list above or save your association below.</p>:null}
    {desk.owner==='mine'?<OwnerPreference key={overview.my_owner??'unmatched'} owners={overview.owners} current={overview.my_owner}/>:null}
    {reviewDays!==undefined?<p className={styles.notice}>Review open orders {reviewDays} or more days past their order due date, using Tulsa dates. This includes older orders. Nothing is closed or archived automatically.</p>:null}
    {!overview.ok?<div role="alert" className={styles.error}><h2>Saved orders could not be loaded.</h2><p>Reload to try again. Contact an administrator if the problem continues.</p></div>:<section className={styles.panel} aria-labelledby="active-orders-heading">
      <div className={styles.panelHeading}><div><h2 id="active-orders-heading">{desk.filter==='active'?'Active orders':label}</h2><p>Order due dates and delivery appointments are separate.</p></div><span aria-live="polite">{overview.total_matching} matching {overview.total_matching===1?'order':'orders'}</span></div>
      {overview.orders.length?<table className={styles.table}><thead><tr><th scope="col">Order / people</th><th scope="col">Due</th><th scope="col">Stage</th><th scope="col">Payment</th><th scope="col">Delivery / next step</th></tr></thead><tbody>{overview.orders.map(order=>{
        const pastDue=!!order.dueKey&&order.dueKey<today;
        const productionDeadline=['preproduction','apparel','production'].includes(order.stage.group);
        const detail=`${orderDetailHref(order.id)}?${new URLSearchParams({returnDesk:orderDeskHref({...desk,page:currentPage},order.id)})}`;
        const action=canPlanDelivery?nextOrderAction(order):{label:"View order",href:orderDetailHref(order.id)};
        const actionHref=action.href.startsWith(`/orders/${order.id}`)?`${detail}${action.href.includes('#')?`#${action.href.split('#')[1]}`:''}`:action.href;
        return <tr key={order.id} id={`order-${order.id}`}>
          <td data-label="Order"><Link className={styles.orderName} href={detail}>{order.name}</Link><span className={styles.orderMeta}>#{order.number} · Customer: {order.customer??'Not recorded'}</span>{order.contactName&&order.contactName!==order.customer?<span className={styles.orderMeta}>Contact: {order.contactName}</span>:null}<span className={styles.orderMeta}>Salesperson: {order.salesperson??'Not recorded'}</span>{!['Not recorded','No applicable apparel lines'].includes(order.apparel.label)?<span className={styles.apparel}>{order.apparel.label}</span>:null}<span className={styles.checkedAt} title={`Snapshot saved ${formatSnapshotTime(order.fetchedAt)}`}>{order.checkedAt?`Checked ${formatSnapshotTime(order.checkedAt)}`:`Snapshot ${formatSnapshotTime(order.fetchedAt)}`}</span></td>
          <td data-label="Order due"><SourceValue source={order.dueSource} label={`Data source for due date: ${formatOrderDueDate(order.dueKey)}`} className={pastDue&&productionDeadline?styles.pastDue:undefined}>{formatOrderDueDate(order.dueKey)}</SourceValue>{order.dueKey===today?<span className={styles.dueNote}>Due today</span>:pastDue?<span className={styles.dueNote}>{productionDeadline?'Past due date · review':'Handoff / closeout review'}</span>:null}</td>
          <td data-label="Stage"><SourceValue source={order.stageSource} label={`Data source for stage: ${order.stage.label}`}><span className={styles.badge} data-tone={order.stage.tone}>{order.stage.label}</span></SourceValue>{order.paymentReview?<span className={styles.reviewNote}>Paid · status needs review</span>:null}</td>
          <td data-label="Payment"><SourceValue source={order.paymentSource} label={`Data source for payment: ${order.payment.label}${order.payment.detail?`, ${order.payment.detail}`:''}`}><span className={styles.paymentValue}><span className={styles.badge} data-tone={order.payment.tone}>{order.payment.label}</span>{order.payment.detail?<span className={styles.paymentDetail}>{order.payment.detail}</span>:null}</span></SourceValue></td>
          <td data-label="Delivery / next step"><span className={styles.badge} data-tone={order.delivery.state==='completed'?'green':order.delivery.run_id?'blue':'neutral'}>{deliveryLabel(order.delivery.state)}</span>{order.delivery.date?<span className={styles.orderMeta}>{formatOrderDueDate(order.delivery.date)}</span>:null}<Link className={styles.nextAction} href={actionHref}>{action.label} →</Link></td>
        </tr>;
      })}</tbody></table>:<div className={styles.empty}><h3>{overview.total_saved?'No orders match these filters':'No saved orders yet'}</h3><p>{overview.total_saved?'Try a different stage, salesperson or date range. Search includes all saved orders within your filters.':canFetch?'Use Printavo Sync to save orders.':'Ask a senior employee or administrator to check Printavo.'}</p><Link className={styles.button} href="/dashboard" scroll={false}>Clear filters</Link></div>}
      <footer className={styles.listFooter}><span>{overview.total_matching?`${currentPage*25+1}–${Math.min((currentPage+1)*25,overview.total_matching)} of ${overview.total_matching}`:'0'} saved orders · stage, then due date</span><nav className={styles.pagination} aria-label="Saved order pages">{currentPage>0?<Link href={href({page:currentPage-1})} className={styles.button} scroll={false}>Previous</Link>:<button className={styles.button} disabled>Previous</button>}<span>Page {overview.page}</span>{overview.page*25<overview.total_matching?<Link href={href({page:currentPage+1})} className={styles.button} scroll={false}>Next</Link>:<button className={styles.button} disabled>Next</button>}</nav></footer>
    </section>}
  </section>;
}
