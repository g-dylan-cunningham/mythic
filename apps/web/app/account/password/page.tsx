import Link from 'next/link';
import { getCurrentProfile } from '@/lib/auth/current-profile';
import { canViewOrderDesk } from '@/lib/features/feature-flags';
import { PasswordForm } from '../account-forms';
import styles from '../account.module.css';

export const metadata={title:'Change password · Mythic'};
export default async function ChangePasswordPage() {
  const {profile}=await getCurrentProfile();
  return <main className={styles.main}><div className={`${styles.container} ${styles.narrow}`}><Link className={styles.back} href="/account">← Your profile</Link><p className={styles.eyebrow}>Mythic / Your account</p><h1 className={styles.title}>Change your password.</h1>{canViewOrderDesk(profile)?<section className={styles.card}><p className={styles.help}>Confirm your current password. After saving, sign in again with the new one.</p><PasswordForm/><div className={styles.actions}><Link className={styles.back} href="/account/recover">Forgot your current password?</Link></div></section>:<p className={styles.error}>Your account is not enabled for Mythic. Ask your administrator for help.</p>}</div></main>;
}
