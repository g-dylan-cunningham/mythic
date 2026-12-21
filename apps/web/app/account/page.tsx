import Link from 'next/link';
import { getCurrentProfile } from '@/lib/auth/current-profile';
import { canViewOrderDesk } from '@/lib/features/feature-flags';
import { departmentLabel,roleLabel,teamLabel } from '@/lib/auth/profile-display';
import styles from './account.module.css';

export const metadata={title:'Your profile · Mythic'};
export default async function AccountPage() {
  const {profile,user}=await getCurrentProfile();
  if (!profile || !canViewOrderDesk(profile)) return <main className={styles.main}><div className={styles.container}><h1 className={styles.title}>Your account</h1><p className={styles.error}>Your account is not enabled for Mythic. Ask an administrator to review it.</p></div></main>;
  return <main className={styles.main}><div className={styles.container}><Link className={styles.back} href="/dashboard">← Order Desk</Link><p className={styles.eyebrow}>Mythic / Your account</p><h1 className={styles.title}>Your profile.</h1><p className={styles.intro}>Your team details and account settings.</p><section className={styles.card}><h2>{profile.full_name||'Mythic team member'}</h2><dl className={styles.details}><div><dt>Sign-in email</dt><dd>{user.email??profile.email??'Not recorded'}</dd></div><div><dt>Department</dt><dd>{departmentLabel(profile.department)}</dd></div><div><dt>Team designation</dt><dd>{teamLabel(profile)}</dd></div><div><dt>Application role</dt><dd>{roleLabel(profile.role)}</dd></div><div><dt>Account status</dt><dd>Active</dd></div></dl><p className={styles.help}>Your administrator manages your email, department and access. Contact them if anything needs updating.</p><div className={styles.actions}><Link className={styles.primary} href="/account/password">Change password</Link><Link className={styles.back} href="/dashboard?owner=mine">Review my Printavo salesperson →</Link></div></section></div></main>;
}
