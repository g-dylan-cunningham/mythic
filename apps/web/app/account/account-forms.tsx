"use client";

import Link from 'next/link';
import { useActionState } from 'react';
import { ACCOUNT_PASSWORD_RULES } from '@/config/accounts';
import { completeAccountSetup,sendAccountLink,updateMyPassword } from './actions';
import styles from './account.module.css';

export function AccountLinkForm() {
  const [state,action,pending]=useActionState(sendAccountLink,{message:''});
  return <form className={styles.form} action={action}>
    <label>Work email<input type="email" name="email" autoComplete="email" maxLength={320} required disabled={pending}/></label>
    {state.message?<p className={state.error?styles.error:styles.notice} role={state.error?'alert':'status'}>{state.message}</p>:null}
    <button className={styles.primary} disabled={pending}>{pending?'Requesting link…':'Email me a setup link'}</button>
  </form>;
}
export function PasswordForm({link}:{link?:{token_hash:string;type:'invite'|'recovery'}}) {
  const [state,action,pending]=useActionState(link?completeAccountSetup:updateMyPassword,{message:''});
  return <>
    {state.message?<p className={styles.error} role="alert">{state.message}</p>:null}
    {state.linkUsed?<p className={styles.help}><Link href="/account/recover">Request a new setup link →</Link></p>:<form className={styles.form} action={action}>
      {link?<><input type="hidden" name="token_hash" value={link.token_hash}/><input type="hidden" name="type" value={link.type}/></>:<label>Current password<input type="password" name="current_password" autoComplete="current-password" maxLength={1024} required disabled={pending}/></label>}
      <label>New password<input type="password" name="password" autoComplete="new-password" minLength={ACCOUNT_PASSWORD_RULES.minLength} maxLength={ACCOUNT_PASSWORD_RULES.maxLength} required disabled={pending} aria-describedby="password-help"/></label>
      <p id="password-help" className={styles.help}>Use at least {ACCOUNT_PASSWORD_RULES.minLength} characters. A unique passphrase works well.</p>
      <label>Confirm new password<input type="password" name="confirmation" autoComplete="new-password" minLength={ACCOUNT_PASSWORD_RULES.minLength} maxLength={ACCOUNT_PASSWORD_RULES.maxLength} required disabled={pending}/></label>
      <button className={styles.primary} disabled={pending}>{pending?'Saving password…':link?'Set password':'Change password'}</button>
    </form>}
  </>;
}
