import Link from "next/link";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature, canImportPrintavoDelivery, canViewOrderDesk, dashboardTools } from "@/lib/features/feature-flags";
import { getWorkspacePage } from "@/lib/printavo/workspace";
import { readOrderDeskState, orderDeskHref } from "@/lib/printavo/order-desk-state";
import { operationsBusinessDate } from "@/lib/printavo/operations-orders";
import { createClient } from "@/utils/supabase/server";
import { OperationsOrderList } from "./operations-order-list";
import styles from "./operations-desk.module.css";
import { teamLabel,roleLabel } from "@/lib/auth/profile-display";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const params = await searchParams;
  const desk = readOrderDeskState(new URLSearchParams(Object.entries(params).filter((entry): entry is [string,string] => typeof entry[1] === "string")));
  const { profile, user } = await getCurrentProfile();
  if (!profile?.is_active) return <main className={styles.shell}><div className={styles.container}><div className={styles.notice}><h1>Account inactive</h1><p>Your account is not enabled for Mythic tools. Ask an administrator to review your account.</p></div></div></main>;

  const availableTools = dashboardTools.filter(tool => canAccessFeature(profile, tool.feature));
  const canViewOrders = canViewOrderDesk(profile);
  const overview = canViewOrders ? await getWorkspacePage(await createClient(), desk) : null;

  return <main className={styles.shell}>
    <div className={styles.container}>
      {overview ? <OperationsOrderList key={orderDeskHref(desk)} desk={desk} overview={overview} today={operationsBusinessDate()} canFetch={canAccessFeature(profile, "printavoFetching")} canPlanDelivery={canImportPrintavoDelivery(profile)} /> : <header className={styles.headingRow}><div><p className={styles.eyebrow}>Mythic / Operations</p><h1 className={styles.title}>Your workspace.</h1><p className={styles.subtitle}>The Mythic tools available to your team.</p></div></header>}
      <section className={styles.toolsSection} aria-label="Available tools">
        <h2 className={styles.toolsHeading}>Your tools</h2>
        {availableTools.length ? <nav className={styles.toolLinks}>{availableTools.map(tool => <Link key={tool.feature} href={tool.href} className={styles.toolLink}>{tool.label}<span aria-hidden="true">↗</span></Link>)}</nav> : <p className={styles.subtitle}>No tools are assigned to your account yet.</p>}
      </section>
      <details className={styles.account}><summary>{profile.full_name || profile.email || "Your account"} · Account details</summary><p>{teamLabel(profile)} · {roleLabel(profile.role)}</p><p>Signed in as {profile.email ?? user.email}.</p><Link href="/account">Your profile & password →</Link></details>
    </div>
  </main>;
}
