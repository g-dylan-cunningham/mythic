import { HEADQUARTERS } from "@/lib/delivery/policy";
import { Panel } from "../components";

export default function DeliveryRates() {
  return (
    <div className="space-y-6">
      <h1 className="font-serif text-3xl font-bold tracking-tight">Delivery rates</h1>
      <Panel title="Delivery zones and standard fees">
        <p className="mb-4 text-sm leading-6 text-slate-500">Zones use estimated round-trip driving distance and time from {HEADQUARTERS}. Both limits must pass. These are driving estimates, not a radius around the shop.</p>
        <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm">
          <thead className="border-b border-stone-200 text-slate-500"><tr>{["Zone", "Round-trip limits", "Standard fee", "Complimentary delivery"].map((label) => <th key={label} scope="col" className="px-3 py-3 font-medium">{label}</th>)}</tr></thead>
          <tbody>{[
            ["A · Core Tulsa", "8 miles AND 20 minutes", "$25", "$1,500+ eligible invoice; or $25,000+ annual sales and $500+ current invoice."],
            ["B · Tulsa metro", "18 miles AND 35 minutes", "$45", "$3,500+ eligible invoice; or $75,000+ annual sales and $1,500+ current invoice."],
            ["C · Extended local", "30 miles AND 55 minutes", "$75–95", "Manager review at $6,000+. No automatic waiver."],
            ["Outside", "Beyond either Zone C limit", "Courier quote", "Confirm availability and pricing."],
          ].map((row) => <tr key={row[0]} className="border-b border-stone-200">{row.map((cell, index) => index === 0 ? <th scope="row" key={index} className="px-3 py-4 font-medium">{cell}</th> : <td key={index} className="px-3 py-4 text-slate-600">{cell}</td>)}</tr>)}</tbody>
        </table></div>
      </Panel>
      <Panel title="Qualification and exceptions">
        <ul className="list-disc space-y-3 pl-5 text-sm leading-6 text-slate-500">
          <li>Use eligible pretax invoice value after removing delivery, shipping, and courier fees. Quote and lost statuses do not qualify; paid and unpaid eligible invoices count.</li>
          <li>Annual qualification uses the customer&apos;s trailing year of eligible invoices. Incomplete history needs staff confirmation.</li>
          <li>Complimentary delivery assumes the complete order is ready for one normal scheduled run and the account is in good standing.</li>
          <li>Rush runs, partial deliveries, redelivery, oversized orders, and special handling require a charge or approval.</li>
          <li>These policies do not automatically add fees or collect payment. Zone C pricing requires staff confirmation.</li>
        </ul>
      </Panel>
    </div>
  );
}
