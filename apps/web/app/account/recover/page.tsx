import Link from 'next/link';
import type { Metadata } from 'next';
import { AccountLinkForm } from '../account-forms';
import styles from '../account.module.css';

export const metadata:Metadata={title:'Account setup & recovery · Mythic',robots:{index:false,follow:false},referrer:'no-referrer'};
export default function RecoverPage() {
  return <main className={styles.main}><div className={`${styles.container} ${styles.narrow}`}><Link className={styles.back} href="/login">← Sign in</Link><p className={styles.eyebrow}>Mythic / Your account</p><h1 className={styles.title}>Make it your account.</h1><p className={styles.intro}>Set up your existing Mythic account or reset a forgotten password. Enter the work email your administrator registered.</p><section className={styles.card}><h2>Get a setup link</h2><AccountLinkForm/><p className={styles.help}>Mythic is invite-only. This does not create an account. If you’re new to the team, ask your administrator for an invitation.</p></section></div></main>;
}
