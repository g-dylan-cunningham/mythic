"use client";

import Link from 'next/link';
import { useActionState, useId, useRef, useState, type FormEvent } from 'react';
import { ACCOUNT_PASSWORD_RULES } from '@/config/accounts';
import { passwordFeedback } from '@/lib/auth/password-validation';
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
  const [password,setPassword]=useState('');
  const [confirmation,setConfirmation]=useState('');
  const [currentPassword,setCurrentPassword]=useState('');
  const [confirmationTouched,setConfirmationTouched]=useState(false);
  const confirmationField=useRef<HTMLInputElement>(null);
  const passwordField=useRef<HTMLInputElement>(null);
  const rulesId=useId(),matchId=useId();
  const feedback=passwordFeedback(password,confirmation,link?undefined:currentPassword);
  const mismatch=confirmation.length>0&&password!==confirmation;
  const showMismatch=mismatch||(confirmationTouched&&!confirmation);
  function updatePassword(value:string) {
    setPassword(value);
    passwordField.current?.setCustomValidity(value.trim().length===0&&value.length>0?'Use a password with at least one non-space character.':!link&&value===currentPassword&&value?'Choose a password different from your current password.':'');
    confirmationField.current?.setCustomValidity(confirmation&&value!==confirmation?'The passwords do not match.':'');
  }
  function updateConfirmation(value:string) {
    setConfirmation(value);
    confirmationField.current?.setCustomValidity(value&&password!==value?'The passwords do not match.':'');
  }
  function validateSubmission(event:FormEvent<HTMLFormElement>) {
    // Check actual field values too, including password-manager autofill and
    // Enter-key submissions. Invalid drafts never invoke the Server Action.
    const data=new FormData(event.currentTarget);
    const actual=passwordFeedback(String(data.get('password')??''),String(data.get('confirmation')??''),link?undefined:String(data.get('current_password')??''));
    if(!actual.valid) {event.preventDefault();setConfirmationTouched(true);event.currentTarget.reportValidity();}
  }
  return <>
    {state.message?<p className={styles.error} role="alert">{state.message}</p>:null}
    {state.linkUsed?<p className={styles.help}><Link href="/account/recover">Request a new setup link →</Link></p>:<form className={styles.form} action={action} onSubmit={validateSubmission}>
      {link?<><input type="hidden" name="token_hash" value={link.token_hash}/><input type="hidden" name="type" value={link.type}/></>:<label>Current password<input type="password" name="current_password" value={currentPassword} onChange={event=>{setCurrentPassword(event.target.value);passwordField.current?.setCustomValidity(password&&password===event.target.value?'Choose a password different from your current password.':'');}} autoComplete="current-password" maxLength={1024} required disabled={pending}/></label>}
      <div className={styles.passwordRules} id={rulesId}>
        <strong>Password requirements</strong>
        <ul>
          <li data-met={feedback.lengthValid}><span aria-hidden="true">{feedback.lengthValid?'✓':'○'}</span> {ACCOUNT_PASSWORD_RULES.minLength}–{ACCOUNT_PASSWORD_RULES.maxLength} characters</li>
          <li data-met={feedback.hasContent}><span aria-hidden="true">{feedback.hasContent?'✓':'○'}</span> Spaces are welcome; use more than spaces alone</li>
          {!link?<li data-met={!!password&&feedback.different}><span aria-hidden="true">{password&&feedback.different?'✓':'○'}</span> Different from your current password</li>:null}
        </ul>
        <p>Use a unique passphrase. No particular mix of uppercase letters, numbers or symbols is required.</p>
      </div>
      <label>New password<input ref={passwordField} type="password" name="password" value={password} onChange={event=>updatePassword(event.target.value)} autoComplete="new-password" minLength={ACCOUNT_PASSWORD_RULES.minLength} maxLength={ACCOUNT_PASSWORD_RULES.maxLength} required disabled={pending} aria-describedby={rulesId} aria-invalid={password.length>0&&(!feedback.lengthValid||!feedback.hasContent||!feedback.different)||undefined}/></label>
      <label>Confirm new password<input ref={confirmationField} type="password" name="confirmation" value={confirmation} onChange={event=>updateConfirmation(event.target.value)} onBlur={()=>setConfirmationTouched(true)} autoComplete="new-password" minLength={ACCOUNT_PASSWORD_RULES.minLength} maxLength={ACCOUNT_PASSWORD_RULES.maxLength} required disabled={pending} aria-describedby={matchId} aria-invalid={showMismatch||undefined}/></label>
      <p id={matchId} className={showMismatch?styles.fieldError:feedback.matches?styles.fieldSuccess:styles.help} aria-live="polite">{showMismatch?'The passwords do not match. Re-enter your new password.':feedback.matches?'Passwords match.':'Re-enter your new password exactly to enable saving.'}</p>
      <button className={styles.primary} disabled={pending||!feedback.valid}>{pending?'Saving password…':link?'Set password':'Change password'}</button>
    </form>}
  </>;
}
