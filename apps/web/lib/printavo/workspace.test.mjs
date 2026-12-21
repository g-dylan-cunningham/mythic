import assert from 'node:assert/strict';
import test from 'node:test';
import { getWorkspacePage,nextOrderAction,deliveryLabel,printavoOrderHref,contactEmailHref,contactPhoneHref } from './workspace.ts';
import { summarizeOperationsOrder } from './operations-orders.ts';
import { orderDeskHref,readOrderDeskState,safeOrderDeskReturn } from './order-desk-state.ts';
import { ORDER_DESK_CONFIG } from '../../config/order-desk.ts';

const delivery={state:'none',job_id:null,run_id:null,date:null,run_name:null,preference:null};
const data={rows:[{printavo_order_id:42,fetched_at:'2026-01-01T12:00:00Z',last_checked_at:'2026-12-20T12:00:00Z',owner_key:'301',delivery,payload:{id:42,order_nickname:'Older active order',orderstatus_id:56087,stats:{paid:true},amount_outstanding:0,customer:{company:'Company',full_name:'Contact',email:'contact@example.invalid'},user:{name:'Salesperson'}}}],total_saved:701,total_matching:612,page:3,page_size:25,counts:{active:612,balance:25},owners:[{key:'301',name:'Salesperson'}],my_owner:'301',sync:{latest_collection:null,last_collection_success:null,latest_scheduled:null,covered_through:null,older_checks:2}};

test('one compact request carries combined filters without truncating total coverage',async()=>{
  const calls=[];
  const page=await getWorkspacePage({rpc:async(...args)=>{calls.push(args);return{data,error:null};}},{filter:'active',query:'  older  ',page:2,owner:'mine',due:'week',delivery:'unscheduled'});
  assert.deepEqual(calls,[['operations_workspace_page',{p_filter:'active',p_query:'older',p_page:3,p_owner:'mine',p_due:'week',p_delivery:'unscheduled',p_payment:'all'}]]);
  assert.equal(page.ok,true);assert.equal(page.total_saved,701);assert.equal(page.total_matching,612);
  assert.equal('rows' in page,false);assert.equal(page.orders.length,1);
  assert.equal(page.orders[0].stageSource.checkedAt,'2026-12-20T12:00:00Z');
  assert.equal(page.orders[0].fetchedAt,'2026-01-01T12:00:00Z');
  assert.equal(page.orders[0].customer,'Company');assert.equal(page.orders[0].contactName,'Contact');assert.equal(page.orders[0].salesperson,'Salesperson');
});
test('paid/status discrepancy preserves the stage and gets a review action',async()=>{
  const page=await getWorkspacePage({rpc:async()=>({data,error:null})},{filter:'active',query:'',page:0});
  const order=page.orders[0];
  assert.equal(order.stage.label,'Payment requested');assert.equal(order.payment.label,'Paid');assert.equal(order.paymentReview,true);
  assert.deepEqual(nextOrderAction(order),{label:'Review status',href:'/orders/42#order-summary'});
  assert.equal(summarizeOperationsOrder({id:2,orderstatus_id:56087,stats:{paid:true},amount_outstanding:15},'2026-01-01').paymentReview,false);
});
test('candidate reads are paid and unscheduled unless the user explicitly includes unpaid',async()=>{
  const calls=[];
  const client={rpc:async(...args)=>{calls.push(args);return{data,error:null};}};
  await getWorkspacePage(client,{filter:'active',query:'',page:0,payment:'paid',delivery:'unscheduled'},true);
  await getWorkspacePage(client,{filter:'active',query:'',page:0,payment:'all',delivery:'unscheduled'},true);
  assert.equal(calls[0][1].p_filter,'candidates');assert.equal(calls[0][1].p_payment,'paid');assert.equal(calls[1][1].p_payment,'all');
});
test('both overdue tiers send the shared configured threshold in the existing request',async()=>{
  const calls=[];
  const client={rpc:async(...args)=>{calls.push(args);return{data,error:null};}};
  await getWorkspacePage(client,{filter:'active',query:'',page:0,due:'aging'});
  await getWorkspacePage(client,{filter:'active',query:'',page:0,due:'older',payment:'paid'},true);
  assert.equal(calls.length,2);
  assert.equal(calls[0][1].p_min_overdue_days,ORDER_DESK_CONFIG.overdueReviewDays.followUp);
  assert.equal(calls[0][1].p_due,'aging');
  assert.equal(calls[1][1].p_min_overdue_days,ORDER_DESK_CONFIG.overdueReviewDays.olderOpen);
  assert.equal(calls[1][1].p_filter,'candidates');
  assert.equal(calls[1][1].p_payment,'paid');
});
test('existing deliveries link to runs and completed records without implying dispatch readiness',async()=>{
  const page=await getWorkspacePage({rpc:async()=>({data,error:null})},{filter:'active',query:'',page:0});
  const order=page.orders[0];
  const scheduled={...order,delivery:{...delivery,state:'scheduled',job_id:'job',run_id:'route',date:'2026-12-21'}};
  assert.equal(nextOrderAction(scheduled).label,'Open run');assert.match(nextOrderAction(scheduled).href,/date=2026-12-21.*run=route/);
  assert.equal(nextOrderAction({...order,delivery:{...delivery,state:'completed',job_id:'job'}}).href,'/job-tracking/job');
  assert.equal(deliveryLabel('none'),'Not scheduled');assert.equal(deliveryLabel('completed'),'Delivered');
});
test('query failures and mismatched order identities do not expose unvalidated rows',async()=>{
  assert.equal((await getWorkspacePage({rpc:async()=>({data:null,error:{code:'42501'}})},{filter:'active',query:'',page:0})).ok,false);
  const malformed={...data,rows:[{...data.rows[0],printavo_order_id:43}]};
  const page=await getWorkspacePage({rpc:async()=>({data:malformed,error:null})},{filter:'active',query:'',page:0});
  assert.equal(page.orders.length,0);assert.equal(page.skipped,1);
});
test('expanded filters survive safe return links and do not admit unknown date/payment choices',()=>{
  const state={filter:'balance',query:'20013',page:4,owner:'mine',due:'older',delivery:'unscheduled',payment:'all'};
  const href=orderDeskHref(state,42);
  const restored=readOrderDeskState(new URL(href,'https://mythic.invalid').searchParams);
  assert.deepEqual(restored,{filter:'balance',query:'20013',page:4,owner:'mine',due:'older',delivery:'unscheduled'});
  assert.equal(safeOrderDeskReturn(href),href);
  assert.equal(readOrderDeskState(new URLSearchParams('due=bad&payment=bad')).due,undefined);
});
test('source and contact links cannot include vendor credentials or arbitrary destinations',()=>{
  assert.equal(printavoOrderHref(42),'https://www.printavo.com/invoices/42');assert.equal(printavoOrderHref(-1),null);
  assert.equal(contactEmailHref('contact@example.invalid'),'mailto:contact%40example.invalid');
  assert.equal(contactEmailHref('contact@example.invalid?body=secret'),null);assert.equal(contactEmailHref('bad\n@example.invalid'),null);
  assert.equal(contactPhoneHref('(918) 555-0100'),'tel:9185550100');assert.equal(contactPhoneHref('123'),null);
});
