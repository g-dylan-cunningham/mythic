import Link from 'next/link';
import type { Metadata } from 'next';
import { accountLink } from '@/lib/auth/accounts';
import { PasswordForm } from '@/app/account/account-forms';
import styles from '@/app/account/account.module.css';

export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Set your password · Mythic',robots:{index:false,follow:false},referrer:'no-referrer'};
export default async function ConfirmAccount({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const params=await searchParams;
  const link=accountLink(params.token_hash,params.type);
  return <main className={styles.main}><div className={`${styles.container} ${styles.narrow}`}><p className={styles.eyebrow}>Mythic / Your account</p><h1 className={styles.title}>Choose your password.</h1><p className={styles.intro}>Your account and work history stay connected. After saving, sign in with your work email and new password.</p><section className={styles.card}>{link?<PasswordForm link={link}/>:<><p className={styles.error}>This setup link is missing or invalid.</p><Link className={styles.back} href="/account/recover">Request a new setup link →</Link></>}</section></div></main>;
}
