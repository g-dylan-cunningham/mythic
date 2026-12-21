import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature } from "@/lib/features/feature-flags";
import styles from "./tracking.module.css";
export const metadata = { title: "Delivery Tracking · Mythic", robots: { index: false, follow: false } };
export default async function TrackingLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await getCurrentProfile();
  if (!canAccessFeature(profile, "jobTracking")) redirect("/dashboard");
  return <main className={styles.shell}><div className={styles.container}>{children}</div></main>;
}
