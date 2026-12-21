import Link from "next/link";
import { Suspense } from "react";
import styles from "./global-app-header.module.css";
import { PrimaryNavigation } from "@/app/components/primary-navigation";
import { ToolsMenu } from "@/app/components/tools-menu";
import { HoverText } from "@/app/components/hover-text";
import { PendingSubmitButton } from "@/app/components/pending-submit-button";
import { signOut } from "@/app/login/actions";
import {
  type AppRole,
  type AuthorityLevel,
  type OrgDepartment,
} from "@/lib/auth/roles";
import { hoverTextCopy } from "@/lib/ui-copy/hovertext-copy";
import { createClient } from "@/utils/supabase/server";
import { canAccessFeature, canViewOrderDesk, dashboardTools } from "@/lib/features/feature-flags";

type HeaderProfile = {
  authority_level: AuthorityLevel;
  department: OrgDepartment | null;
  email: string | null;
  full_name: string | null;
  role: AppRole;
  is_active: boolean;
};

function displayName(profile: HeaderProfile | null, email: string | undefined) {
  return profile?.full_name || profile?.email || email || "Signed in";
}

function roleLabel(role: string | undefined) {
  return role ? role.replaceAll("_", " ") : "active";
}

function orgLabel(profile: HeaderProfile | null) {
  if (!profile?.department) {
    return roleLabel(profile?.role);
  }

  return `${profile.department.replaceAll("_", " ")} · ${profile.authority_level.replaceAll("_", " ")}`;
}

export async function GlobalAppHeader() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("email,full_name,role,department,authority_level,is_active")
    .eq("id", user.id)
    .maybeSingle<HeaderProfile>();

  const tools = dashboardTools.filter((tool) => canAccessFeature(profile, tool.feature));

  const primaryLinks = [
    ...(canViewOrderDesk(profile)?[{href:"/dashboard",label:"Order Desk"}]:[]),
    ...(canAccessFeature(profile,"deliveryDesk")?[{href:"/delivery-planning",label:"Delivery Desk"}]:[]),
    ...(canAccessFeature(profile,"pricing")?[{href:"/tool/pricing",label:"Pricing"}]:[]),
  ];
  const moreTools=tools.filter(tool=>!["pricing","deliveryDesk"].includes(tool.feature));
  return (
    <header className="sticky top-0 z-40 border-b border-neutral-800 bg-neutral-950/95 text-neutral-50 backdrop-blur">
      <div className={styles.inner}>
        <div className={styles.brand}><HoverText text={hoverTextCopy.links.dashboard}><Link className="text-sm font-semibold tracking-tight text-neutral-100 hover:text-orange-200" href="/dashboard">Mythic Operations</Link></HoverText></div>
        <div className={styles.navigation}><Suspense fallback={null}><PrimaryNavigation links={primaryLinks}/></Suspense>{moreTools.length?<Suspense fallback={null}><ToolsMenu tools={moreTools.map(({href,label})=>({href,label}))}/></Suspense>:null}</div>
        <div className={styles.account}>
          <div className={styles.identity}><p className={styles.name}>{displayName(profile,user.email)}</p><p className={styles.role}>{orgLabel(profile)}</p></div>
          <form action={signOut}><HoverText text={hoverTextCopy.actions.signOut}><PendingSubmitButton className={styles.logout} pendingLabel="Signing out">Logout</PendingSubmitButton></HoverText></form>
        </div>
      </div>
    </header>
  );
}
