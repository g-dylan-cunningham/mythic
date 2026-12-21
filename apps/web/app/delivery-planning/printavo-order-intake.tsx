import Link from 'next/link';
import type { WorkspacePage } from '@/lib/printavo/workspace';
import { formatOrderDueDate } from '@/lib/printavo/operations-orders';
import { orderDetailHref } from '@/lib/delivery/order-links';
import { DUE_FILTERS } from '@/lib/printavo/order-desk-state';
import styles from './delivery-desk.module.css';

type Context = { date:string;view:string;start?:string;run?:string };
export function PrintavoOrderIntake({page,context,query,due,includeUnpaid}:{page:WorkspacePage;context:Context;query:string;due:string;includeUnpaid:boolean}) {
  const url=(number:number)=>{
    const params=new URLSearchParams({date:context.date,view:context.view,ordersQ:query,ordersDue:due,ordersPage:String(number)});
    if(context.start) params.set('start',context.start);
    if(context.run) params.set('run',context.run);
    if(includeUnpaid) params.set('includeUnpaid','true');
    return `/delivery-planning?${params}#unscheduled-inbox`;
  };
  return <section className={styles.printavoIntake} aria-label="Unscheduled Printavo orders">
    <header className={styles.printavoHeading}><div><h3>Orders to plan</h3><p>{includeUnpaid?'Paid and unpaid':'Paid'} active orders without a scheduled delivery. Quotes, closed work, known pickup/shipping and pending customer choices are excluded.</p></div><span className={styles.savedDataBadge}>Saved data</span></header>
    <p className={styles.plannerHelp}>Planning candidates can still be in production. Review the order and confirm the delivery arrangement before dispatch.</p>
    <form method="get" action="/delivery-planning#unscheduled-inbox" className={styles.candidateFilters}>
      <input type="hidden" name="date" value={context.date}/><input type="hidden" name="view" value={context.view}/>{context.start?<input type="hidden" name="start" value={context.start}/>:null}{context.run?<input type="hidden" name="run" value={context.run}/>:null}
      <label>Find an order<input className={styles.field} name="ordersQ" type="search" maxLength={150} defaultValue={query} placeholder="Order #, customer or salesperson"/></label>
      <label>Order due date<select className={styles.field} name="ordersDue" defaultValue={due}>{DUE_FILTERS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label className={styles.candidateCheckbox}><input type="checkbox" name="includeUnpaid" value="true" defaultChecked={includeUnpaid}/>Include unpaid / not confirmed paid</label>
      <button className={styles.button}>Apply filters</button>
    </form>
    {!page.ok?<p role="alert" className={styles.warningText}>Saved order candidates could not be loaded. Reload to try again.</p>:<>
      <p className={styles.plannerHelp}>{page.total_matching} matching {page.total_matching===1?'order':'orders'}</p>
      <div className={styles.printavoOrderList}>{page.orders.map(order=><Link key={order.id} className={styles.printavoOrder} href={orderDetailHref(order.id,context.date,context.run)}><strong>#{order.number} · {order.name}</strong><span>Customer: {order.customer??'Not recorded'}</span><span>Salesperson: {order.salesperson??'Not recorded'}</span><span>{order.stage.label} · Due {formatOrderDueDate(order.dueKey)}</span><span className={styles.candidatePayment} data-unpaid={order.payment.label!=='Paid'||undefined}>{order.payment.label}{order.payment.detail?` · ${order.payment.detail}`:''}{order.payment.label!=='Paid'?' · Advance scheduling allowed; review before dispatch.':''}</span>{order.paymentReview?<span>Paid · Printavo status needs review</span>:null}<span className={styles.candidateAction}>Review & schedule →</span></Link>)}</div>
      {!page.orders.length?<p className={styles.emptyPlanner}>No {includeUnpaid?'paid or unpaid':'paid'} orders match these planning filters. {includeUnpaid?'Try another search or due date.':'Enable “Include unpaid” to plan further ahead.'} This does not mean every Printavo order has been scheduled.</p>:null}
      {page.total_matching>25?<nav className={styles.pagination} aria-label="Order candidate pages">{page.page>1?<Link className={styles.button} href={url(page.page-1)}>Previous</Link>:<span/>}<span>Page {page.page}</span>{page.page*25<page.total_matching?<Link className={styles.button} href={url(page.page+1)}>Next</Link>:null}</nav>:null}
    </>}
  </section>;
}
