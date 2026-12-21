"use client";

import { useActionState } from 'react';
import { useRouter } from 'next/navigation';
import { setMyPrintavoSalesperson,type OwnerPreferenceState } from './owner-actions';
import styles from './operations-desk.module.css';

export function OwnerPreference({owners,current}:{owners:{key:string;name:string|null}[];current:string|null}) {
  const router=useRouter();
  const [state,action,pending]=useActionState(async(previous:OwnerPreferenceState,form:FormData)=>{
    const result=await setMyPrintavoSalesperson(previous,form);
    if(result.saved) router.refresh();
    return result;
  },{message:''});
  return <details className={styles.checkDetails}><summary>Choose my Printavo salesperson</summary><p>This sets your personal “My orders” filter. It does not reassign orders or change Printavo.</p><form className={styles.ownerPreference} action={action}><label>My Printavo salesperson<select name="owner_key" defaultValue={current??''} required disabled={pending}><option value="">Choose a salesperson</option>{owners.map(owner=><option key={owner.key} value={owner.key}>{owner.name??'Unnamed salesperson'}</option>)}</select></label><button className={styles.button} disabled={pending}>{pending?'Saving…':'Save my salesperson'}</button></form>{state.message?<p role={state.error?'alert':'status'}>{state.message}</p>:null}</details>;
}
