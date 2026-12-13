import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature } from "@/lib/features/feature-flags";
import { DeliveryNavigation } from "./delivery-navigation";
import styles from "./delivery-desk.module.css";

export const metadata: Metadata = {
  title: "Delivery Desk · Mythic",
  robots: { index: false, follow: false },
};

export default async function DeliveryLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await getCurrentProfile();
  if (!canAccessFeature(profile, "deliveryDesk")) redirect("/dashboard");
  return (
    <main className={styles.shell}>
      <div className={styles.container}>
        <DeliveryNavigation canTrackJobs={canAccessFeature(profile, "jobTracking")} />
        {children}
      </div>
    </main>
  );
}
