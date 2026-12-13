import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/utils/supabase/server";
import styles from "../../delivery-desk.module.css";

export default async function DeliveryProof({ params }: { params: Promise<{ proofId: string }> }) {
  const { proofId } = await params;
  if (!z.uuid().safeParse(proofId).success) notFound();
  const supabase = await createClient();
  const result = await supabase.from("delivery_proofs").select("customer_name,address,delivered_at,delivery_person_name,recipient_name,notes,photo_key,signature_key").eq("id", proofId).single();
  if (result.error || !result.data) notFound();
  const proof = result.data;
  const media = await Promise.all([proof.photo_key, proof.signature_key].map(async key => key ? await supabase.storage.from("delivery-proofs").createSignedUrl(key, 60) : null));
  return <div className={styles.page}><Link className={styles.textAction} href="/delivery-planning/history">← Delivery history</Link><header><p className={styles.eyebrow}>Saved delivery proof</p><h1 className={styles.title}>{proof.customer_name}</h1><p className={styles.subtitle}>{proof.address}</p></header>
    <section className={styles.historyRecord}><p>Delivered: {new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" }).format(new Date(proof.delivered_at))}</p><p>Driver: {proof.delivery_person_name || "Not recorded"} · Recipient: {proof.recipient_name || "Not recorded"}</p>{proof.notes ? <p>{proof.notes}</p> : null}</section>
    {media.map((item, index) => item ? <section className={styles.historyRecord} key={index}><h2>{index === 0 ? "Delivery photo" : "Recipient signature"}</h2>{item.data?.signedUrl ?
      // Private, short-lived proof URLs must not enter a shared image-optimizer cache.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={item.data.signedUrl} alt={index === 0 ? "Saved delivery photo" : "Saved recipient signature"} style={{ maxWidth: "100%", maxHeight: 650, objectFit: "contain", marginTop: 16 }} /> : <p>This proof image could not be loaded. Refresh to retry.</p>}</section> : null)}
  </div>;
}
