import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature, canViewOrderDetails } from "@/lib/features/feature-flags";
import { savedOrderId } from "@/lib/delivery/order-links";
import { getOperationsOrderLines } from "@/lib/printavo/operations-data";
import { getOrderCommentsPage, getOrderActivityPage } from "@/lib/orders/data";
import { createClient } from "@/utils/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request, context: { params: Promise<{ orderId: string; section: string }> }) {
  const { profile } = await getCurrentProfile();
  if (!canViewOrderDetails(profile)) return Response.json({ error: "Order access required." }, { status: 403, headers });
  const params = await context.params;
  const orderId = savedOrderId(params.orderId);
  const page = z.coerce.number().int().min(1).max(10000).safeParse(new URL(request.url).searchParams.get("page") ?? "1");
  if (!orderId || !page.success) return Response.json({ error: "Invalid order or page." }, { status: 400, headers });
  const client = await createClient();
  if (params.section === "lines") {
    if (!canAccessFeature(profile, "printavoFetching")) return Response.json({ error: "Line-item access required." }, { status: 403, headers });
    const result = await getOperationsOrderLines(client, orderId);
    return result.ok && result.data ? Response.json(result.data, { headers }) : Response.json({ error: "Line items could not be loaded." }, { status: result.ok ? 404 : 503, headers });
  }
  const result = params.section === "comments" ? await getOrderCommentsPage(client, orderId, page.data)
    : params.section === "activity" ? await getOrderActivityPage(client, orderId, page.data, canAccessFeature(profile, "jobTracking")) : null;
  return result ? Response.json(result, { headers }) : Response.json({ error: "This section could not be loaded." }, { status: ["comments", "activity"].includes(params.section) ? 503 : 404, headers });
}
