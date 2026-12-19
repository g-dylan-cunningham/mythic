import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature, dashboardTools } from "@/lib/features/feature-flags";
import { getOperationsOverview } from "@/lib/printavo/operations-data";
import { operationsBusinessDate } from "@/lib/printavo/operations-orders";
import { createClient } from "@/utils/supabase/server";
import { OperationsOrderList } from "./operations-order-list";
import styles from "./operations-desk.module.css";

export default async function DashboardPage() {
  const { profile, user } = await getCurrentProfile();
  if (!profile?.is_active) return <main className={styles.shell}><div className={styles.container}><div className={styles.notice}><h1>Account inactive</h1><p>Your account is not enabled for Mythic tools. Ask an administrator to review your account.</p></div></div></main>;

  const availableTools = dashboardTools.filter(tool => canAccessFeature(profile, tool.feature));
  // Raw Printavo snapshots retain owner/admin RLS. Use the neutral Printavo
  // permission, independently of apparel ordering, without widening access.
  const canViewOrders = canAccessFeature(profile, "printavoFetching");
  const overview = canViewOrders ? await getOperationsOverview(await createClient()) : null;

  return <main className={styles.shell}>
    <div className={styles.container}>
      {overview ? <OperationsOrderList overview={overview} today={operationsBusinessDate()} /> : <header className={styles.headingRow}><div><p className={styles.eyebrow}>Mythic / Operations</p><h1 className={styles.title}>Your workspace.</h1><p className={styles.subtitle}>The Mythic tools available to your team.</p></div></header>}
      <section className={styles.toolsSection} aria-label="Available tools">
        <h2 className={styles.toolsHeading}>Your tools</h2>
        {availableTools.length ? <nav className={styles.toolLinks}>{availableTools.map(tool => <Link key={tool.feature} href={tool.href} className={styles.toolLink}>{tool.label}<span aria-hidden="true">↗</span></Link>)}</nav> : <p className={styles.subtitle}>No tools are assigned to your account yet.</p>}
      </section>
      <details className={styles.account}><summary>{profile.full_name || profile.email || "Your account"} · Account details</summary><p>{[profile.department, profile.role, profile.authority_level].filter(Boolean).map(value => value?.replaceAll("_", " ")).join(" · ")}</p><p>Signed in as {profile.email ?? user.email}.</p></details>
    </div>
  </main>;
}
