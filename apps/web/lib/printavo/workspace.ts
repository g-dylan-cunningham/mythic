import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { summarizeOperationsOrder, type OperationsOrder } from './operations-orders.ts';
import type { PrintavoOrder } from './client.ts';
import { overdueReviewDays, type OrderDeskState } from './order-desk-state.ts';
import { deliveryPlanHref, orderDetailHref } from '../delivery/order-links.ts';

const deliverySchema = z.object({ state: z.enum(['none','unscheduled','scheduled','loaded','completed','archived']), job_id: z.string().nullable(), run_id: z.string().nullable(), date: z.string().nullable(), run_name: z.string().nullable(), preference: z.string().nullable() });
const syncRunSchema = z.object({ started_at:z.string(),finished_at:z.string().nullable(),status:z.string(),records_seen:z.number(),origin:z.string(),coverage_limited:z.boolean().nullable(),coverage_complete:z.boolean().nullable() });
const schema = z.object({
  rows:z.array(z.object({ printavo_order_id:z.number().int().positive(),payload:z.unknown(),fetched_at:z.string(),last_checked_at:z.string().nullable(),delivery:deliverySchema,owner_key:z.string().nullable() })),
  total_saved:z.number(),total_matching:z.number(),page:z.number(),page_size:z.literal(25),counts:z.record(z.string(),z.number()),
  owners:z.array(z.object({ key:z.string(),name:z.string().nullable() })),my_owner:z.string().nullable(),
  sync:z.object({ latest_collection:syncRunSchema.nullable(),last_collection_success:syncRunSchema.nullable(),latest_scheduled:syncRunSchema.nullable(),covered_through:z.string().nullable(),older_checks:z.number() }),
});
export type WorkspaceOrder = OperationsOrder & { checkedAt:string|null; delivery:z.infer<typeof deliverySchema>; ownerKey:string|null };
export type WorkspacePage = Omit<z.infer<typeof schema>,'rows'> & { ok:boolean; orders:WorkspaceOrder[]; skipped:number };
export async function getWorkspacePage(client:SupabaseClient, state:OrderDeskState, candidates=false):Promise<WorkspacePage> {
  const reviewDays = overdueReviewDays(state.due);
  const result = await client.rpc('operations_workspace_page', { p_filter:candidates?'candidates':state.filter,p_query:state.query.trim(),p_page:state.page+1,p_owner:state.owner??'all',p_due:state.due??'all',p_delivery:state.delivery??'all',p_payment:state.payment??'all',...(reviewDays === undefined ? {} : { p_min_overdue_days:reviewDays }) });
  const parsed = schema.safeParse(result.data);
  const fallback = { total_saved:0,total_matching:0,page:1,page_size:25 as const,counts:{},owners:[],my_owner:null,sync:{ latest_collection:null,last_collection_success:null,latest_scheduled:null,covered_through:null,older_checks:0 } };
  if (result.error || !parsed.success) return { ...fallback,ok:false,orders:[],skipped:0 };
  let skipped=0;
  const orders=parsed.data.rows.flatMap(row=>{
    if (!row.payload || typeof row.payload!=='object' || !('id' in row.payload) || row.payload.id!==row.printavo_order_id || !Number.isSafeInteger(row.payload.id)) { skipped++;return []; }
    const order=summarizeOperationsOrder(row.payload as PrintavoOrder,row.fetched_at);
    for (const source of [order.stageSource,order.paymentSource,order.dueSource]) source.checkedAt=row.last_checked_at;
    return [{ ...order,checkedAt:row.last_checked_at,delivery:row.delivery,ownerKey:row.owner_key }];
  });
  const data=parsed.data;
  return { ok:true,orders,skipped,total_saved:data.total_saved,total_matching:data.total_matching,page:data.page,page_size:data.page_size,counts:data.counts,owners:data.owners,my_owner:data.my_owner,sync:data.sync };
}
export function deliveryLabel(state:WorkspaceOrder['delivery']['state']) {
  return ({ none:'Not scheduled',unscheduled:'Not scheduled',scheduled:'Scheduled',loaded:'Loaded',completed:'Delivered',archived:'Archived' })[state];
}
export function nextOrderAction(order:WorkspaceOrder) {
  const href=orderDetailHref(order.id);
  if (order.delivery.state==='completed') return { label:'View delivery',href:order.delivery.job_id?`/job-tracking/${order.delivery.job_id}`:`${href}#delivery` };
  if (order.delivery.run_id && order.delivery.date) return { label:'Open run',href:deliveryPlanHref(order.delivery.date,order.delivery.run_id,order.delivery.job_id) };
  if (order.paymentReview) return { label:'Review status',href:`${href}#order-summary` };
  if (order.delivery.preference==='pickup' || order.delivery.preference==='pending') return { label:'Review handoff',href:`${href}#delivery` };
  if (order.stage.group==='fulfillment' || order.delivery.state==='unscheduled') return { label:'Review delivery',href:`${href}#delivery` };
  if (order.payment.hasOpenBalance && ['preproduction','closeout'].includes(order.stage.group)) return { label:'Review balance',href:`${href}#order-summary` };
  return { label:'View order',href };
}
export function printavoOrderHref(id:number) {
  return Number.isSafeInteger(id)&&id>0?`https://www.printavo.com/invoices/${id}`:null;
}
export function contactEmailHref(email:string|null) {
  return email && email.length<=320 && /^[^@\s?&#]+@[^@\s?&#]+\.[^@\s?&#]+$/.test(email)?`mailto:${encodeURIComponent(email)}`:null;
}
export function contactPhoneHref(phone:string|null) {
  if (!phone) return null;
  const digits=phone.replace(/[^0-9+]/g,'');
  return digits.replace(/\D/g,'').length>=7?`tel:${digits}`:null;
}
