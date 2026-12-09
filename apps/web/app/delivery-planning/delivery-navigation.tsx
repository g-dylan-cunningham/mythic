"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./delivery-desk.module.css";

export function DeliveryNavigation() {
  const pathname = usePathname();
  return (
    <div className={styles.deskNav}>
      <p className={styles.wordmark}>Mythic / Delivery Desk</p>
      <nav aria-label="Delivery Desk" className={styles.navLinks}>
        {[["/delivery-planning", "Route board"], ["/delivery-planning/rates", "Delivery rates"], ["/delivery-planning/history", "History"]].map(([href, label]) => (
          <Link key={href} href={href} className={styles.navLink} aria-current={pathname === href ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
    </div>
  );
}
