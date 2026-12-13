"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./delivery-desk.module.css";

export function DeliveryNavigation({ canTrackJobs = false }: { canTrackJobs?: boolean }) {
  const pathname = usePathname();
  return (
    <div className={styles.deskNav}>
      <p className={styles.wordmark}>Mythic / Delivery Desk</p>
      <nav aria-label="Delivery Desk" className={styles.navLinks}>
        {[["/delivery-planning", "Planning"], ["/delivery-planning/driver", "Driver"], ...(canTrackJobs ? [["/job-tracking", "Job tracking"]] : []), ["/delivery-planning/history", "Completions"], ["/delivery-planning/rates", "Delivery rates"]].map(([href, label]) => (
          <Link key={href} href={href} className={styles.navLink} aria-current={pathname === href || (href !== "/delivery-planning" && pathname.startsWith(`${href}/`)) ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
    </div>
  );
}
