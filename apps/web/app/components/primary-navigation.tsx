"use client";

import Link from 'next/link';
import { usePathname,useSearchParams } from 'next/navigation';
import { safeOrderDeskReturn } from '@/lib/printavo/order-desk-state';
import { deliveryPlanHref } from '@/lib/delivery/order-links';
import { isDate } from '@/lib/delivery/policy';
import styles from './primary-navigation.module.css';

export function PrimaryNavigation({links}:{links:{href:string;label:string}[]}) {
  const path=usePathname();
  const query=useSearchParams();
  return <nav className={styles.navigation} aria-label="Primary">{links.map(link=>{
    let href=link.href;
    if(href==='/dashboard'&&path.startsWith('/orders/')) href=safeOrderDeskReturn(query.get('returnDesk')??undefined);
    if(href==='/delivery-planning') {
      const date=query.get('returnDate')??query.get('date');
      const run=query.get('returnRun')??query.get('run');
      if(date&&isDate(date)) href=deliveryPlanHref(date,run&&/^[a-f0-9-]{36}$/i.test(run)?run:null);
    }
    const active=link.href==='/dashboard'?path==='/dashboard'||path.startsWith('/orders/'):link.href==='/delivery-planning'?path.startsWith('/delivery-planning')||path.startsWith('/job-tracking'):path===link.href;
    return <Link key={link.href} href={href} aria-current={active?'page':undefined}>{link.label}</Link>;
  })}</nav>;
}
