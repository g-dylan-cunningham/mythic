import { getDeliveryHistory } from "@/lib/delivery/data";
import { createClient } from "@/utils/supabase/server";
import { Panel, SetupNotice } from "../components";

export default async function DeliveryHistory() {
  const result = await getDeliveryHistory(await createClient());
  if (result.error) return <SetupNotice />;
  return (
    <div className="space-y-5"><h1 className="font-serif text-3xl font-bold tracking-tight">Delivery history</h1>
    <Panel title="Completed deliveries and tasks">
      <p className="mb-5 text-sm text-slate-500">The latest 100 completions, newest first. Times are shown in Tulsa time.</p>
      {result.data?.length ? <div className="space-y-3">{result.data.map((proof) => (
        <article key={proof.id} className="rounded-lg border border-stone-200 bg-stone-50 p-4">
          <div className="flex flex-wrap justify-between gap-2"><h3 className="font-medium">{proof.customer_name}</h3><time dateTime={proof.delivered_at} className="text-sm text-slate-500">{new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" }).format(new Date(proof.delivered_at))}</time></div>
          <p className="mt-2 text-sm text-slate-500">{proof.address || "Checklist task"}</p>
          <p className="mt-2 text-xs text-slate-500">{proof.visual_id ? `Order #${proof.visual_id} · ` : ""}{proof.delivery_method === "manual" ? "Task completion" : proof.delivery_method === "dropoff" ? "Drop-off" : "Customer handoff"}{proof.delivery_person_name ? ` · ${proof.delivery_person_name}` : ""}{proof.recipient_name ? ` · Received by ${proof.recipient_name}` : ""}</p>
          {proof.notes ? <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600">{proof.notes}</p> : null}
        </article>
      ))}</div> : <p className="text-sm text-slate-500">No completions yet. Completed deliveries and tasks will appear here.</p>}
    </Panel></div>
  );
}
