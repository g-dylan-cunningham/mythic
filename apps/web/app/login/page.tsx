import Link from 'next/link';
import { redirect } from 'next/navigation';
import { signIn } from './actions';
import { PendingSubmitButton } from '@/app/components/pending-submit-button';
import { createClient } from '@/utils/supabase/server';
import styles from '@/app/account/account.module.css';

export const metadata={title:'Sign in · Mythic',robots:{index:false,follow:false}};
export default async function LoginPage({searchParams}:{searchParams:Promise<{error?:string;notice?:string}>}) {
  const {data:{user}}=await (await createClient()).auth.getUser();
  const {error,notice}=await searchParams;
  if (user) redirect('/dashboard');
  const problem=error==='inactive'?'Your account is not enabled for Mythic. Ask your administrator to review it.':error?'Sign in failed. Check your email and password, or request a setup link.':null;
  return <main className={styles.main}><div className={`${styles.container} ${styles.narrow}`}><p className={styles.eyebrow}>Mythic / Operations</p><h1 className={styles.title}>Welcome back.</h1><p className={styles.intro}>Sign in with your work email and personal password.</p>
    {notice==='password-updated'||notice==='password-updated-review-sessions'?<p className={styles.notice} role="status">Your password has been updated. Sign in with your new password.{notice==='password-updated-review-sessions'?' Sign-out on all devices could not be confirmed. Ask your administrator to review your sessions.':''}</p>:null}
    <section className={styles.card}><form action={signIn} className={styles.form}>
      <label>Work email<input name="email" type="email" autoComplete="email" maxLength={320} required/></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" maxLength={1024} required/></label>
      {problem?<p className={styles.error} role="alert">{problem}</p>:null}
      <PendingSubmitButton className={styles.primary} pendingLabel="Signing in…">Sign in</PendingSubmitButton>
    </form><div className={styles.actions}><Link className={styles.back} href="/account/recover">First time here or forgot your password?</Link></div><p className={styles.help}>Mythic is invite-only. Ask your administrator if you need an account.</p></section>
  </div></main>;
}
