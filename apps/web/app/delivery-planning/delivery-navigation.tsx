"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { isDate } from "@/lib/delivery/policy";
import styles from "./delivery-desk.module.css";

export function DeliveryNavigation({ canTrackJobs = false }: { canTrackJobs?: boolean }) {
  const pathname = usePathname();
  const query = useSearchParams();
  const contextHref=(href:string)=>{
    if(!["/delivery-planning","/delivery-planning/driver"].includes(href)) return href;
    const params=new URLSearchParams();
    for(const key of ["date","run","start","view"]) {
      const value=query.get(key);
      if(value && (key==="run"?/^[a-f0-9-]{36}$/i.test(value):key==="view"?["day","week"].includes(value):isDate(value)))params.set(key,value);
    }
    return `${href}${params.size?`?${params}`:""}`;
  };
  return (
    <div className={styles.deskNav}>
      <p className={styles.wordmark}>Mythic / Delivery Desk</p>
      <nav aria-label="Delivery Desk" className={styles.navLinks}>
        {[["/delivery-planning", "Planning"], ["/delivery-planning/driver", "Driver"], ...(canTrackJobs ? [["/job-tracking", "Delivery tracking"]] : []), ["/delivery-planning/history", "Completions"], ["/delivery-planning/rates", "Delivery rates"]].map(([href, label]) => (
          <Link key={href} href={contextHref(href)} className={styles.navLink} aria-current={pathname === href || (href !== "/delivery-planning" && pathname.startsWith(`${href}/`)) ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
    </div>
  );
}
