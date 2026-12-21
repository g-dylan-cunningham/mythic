"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature, canImportPrintavoDelivery } from "@/lib/features/feature-flags";
import type { DeliveryStop } from "@/lib/delivery/data";
import { deliveryAddressSchema, deliveryLocationSchema, deliveryTaskSchema, unverifiedAddressFields, type LocationActionState, type TaskActionState } from "@/lib/delivery/inputs";
import { deliveryRunName } from "@/lib/delivery/run-names";
import { businessDate, canArchiveStop, hasVerifiedDestination, isDate } from "@/lib/delivery/policy";
import { deliveryAddressError } from "@/lib/delivery/address";
import { getDeliveryMaps } from "@/lib/delivery/google-maps-server";
import { deliveryMapsMessage } from "@/lib/delivery/google-maps";
import { createClient } from "@/utils/supabase/server";
import { STOP_FIELDS } from "@/lib/delivery/data";
import type { JobMove, PlannerActionState } from "@/lib/delivery/planning";
import type { ActivitySource } from "@/lib/activity/events";
import { getSavedPrintavoOrders, printavoDeliverySchema, type PrintavoDeliveryState } from "@/lib/delivery/printavo-orders";

const dateSchema = z.string().refine(isDate, "Choose a valid route date.");
const uuidSchema = z.uuid();
const optionalText = (max: number) => z.string().trim().max(max);

async function access(source: ActivitySource = "delivery_desk") {
  const { profile, user } = await getCurrentProfile();
  if (!canAccessFeature(profile, "deliveryDesk")) redirect("/dashboard");
  return { supabase: await createClient(source), profile, user };
}

function finish(date: string, message: string, queue?: string): never {
  revalidatePath("/delivery-planning");
  const params = new URLSearchParams({ date, message });
  if (queue === "ready" || queue === "attention") params.set("queue", queue);
  redirect(`/delivery-planning?${params}`);
}

function input(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

function routeDate(form: FormData) {
  const parsed = dateSchema.safeParse(input(form, "date"));
  if (!parsed.success) finish(businessDate(), "invalid");
  return parsed.data;
}

export async function createTask(_previous: TaskActionState, form: FormData): Promise<TaskActionState> {
  const { supabase, user } = await access();
  routeDate(form);
  if (input(form, "type") === "delivery") return { error: true, message: "Choose a saved Printavo order for a customer delivery. Use this form for errands, pickups, and sales visits." };
  const parsed = deliveryTaskSchema.safeParse({
    overview: input(form, "overview"), address: input(form, "address"),
    salesperson: input(form, "salesperson"), details: input(form, "details"),
    type: input(form, "type"), location: input(form, "location"),
  });
  if (!parsed.success) {
    const addressIssue = parsed.error.issues.find((issue) => issue.path[0] === "address");
    return { error: true, message: `${addressIssue?.message || "Check the task overview and other form values."} Your draft is still here.` };
  }
  const address = parsed.data.address || null;
  if (parsed.data.location) {
    const location = await supabase.from("delivery_locations").select("id").eq("id", parsed.data.location).single();
    if (location.error || !location.data) return { error: true, message: "This favorite changed. Choose it again or enter the address directly." };
  }
  let mapped;
  try { mapped = address ? await getDeliveryMaps().verify(address) : unverifiedAddressFields("", "task"); }
  catch (error) { return { error: true, message: `${deliveryMapsMessage(error)} Your task draft is still here.` }; }
  const id = randomUUID();
  const { error } = await supabase.from("delivery_stops").insert({
    id, source_kind: "task", source_id: id, overview: parsed.data.overview,
    other_details: parsed.data.details || null, stop_type: parsed.data.type,
    ...mapped, address, salesperson_name: parsed.data.salesperson || null, created_by: user.id,
  });
  if (error) return { error: true, message: "The task could not be saved. Your draft is still here; try again." };
  revalidatePath("/delivery-planning");
  return { message: `Task added to the unscheduled inbox.${mapped.zone ? ` Address verified · Zone ${mapped.zone}.` : ""} Choose a day and run to schedule it.` };
}

export async function createPrintavoDeliveryJob(_previous: PrintavoDeliveryState, form: FormData): Promise<PrintavoDeliveryState> {
  const { supabase, profile, user } = await access();
  if (!canImportPrintavoDelivery(profile)) return { error: true, message: "An active internal account is required to add a Printavo delivery." };
  const parsed = printavoDeliverySchema.safeParse({ orderId: input(form, "order_id"), overview: input(form, "overview"),
    address: input(form, "address"), salesperson: input(form, "salesperson"), details: input(form, "details"), type: input(form, "type") });
  if (!parsed.success) return { error: true, message: `${parsed.error.issues.find(issue => issue.path[0] === "address")?.message || "Check the order and delivery details."} Your draft is still here.` };
  // Optional direct scheduling from the order page. Validate before creating a
  // stop, so an invalid run never leaves a new unscheduled delivery behind.
  const requestedRun = input(form, "route_id");
  let routeId: string | null = null;
  if (requestedRun) {
    if (!uuidSchema.safeParse(requestedRun).success) return { error: true, message: "Choose an available delivery run." };
    const run = await supabase.from("delivery_routes").select("id,delivery_date").eq("id", requestedRun).maybeSingle();
    if (run.error || !run.data || run.data.delivery_date < businessDate()) return { error: true, message: "This run is unavailable or in the past. Choose another run." };
    const preference = await supabase.from("delivery_requests").select("status,selection").eq("order_id", parsed.data.orderId).maybeSingle();
    if (preference.error || preference.data?.status === "pending" || preference.data?.selection === "pickup") return { error: true, message: "Resolve the customer’s pickup/delivery preference before scheduling delivery." };
    routeId = run.data.id;
  }
  // Reload the authorized saved order: browser fields never supply source identity,
  // customer, invoice, or import provenance. This path makes no Printavo API call.
  const saved = await getSavedPrintavoOrders(supabase, parsed.data.orderId);
  const order = saved.orders[0];
  if (!saved.ok || !order) return { error: true, message: "This saved Printavo order is unavailable. Refresh the list and try again." };
  if (order.job_id) return { jobId: order.job_id, message: `Invoice #${order.visual_id} already has a delivery job (${order.job_status}). Its address, schedule, and completion records were kept.` };
  let mapped;
  try { mapped = await getDeliveryMaps().verify(parsed.data.address); }
  catch (error) { return { error: true, message: `${deliveryMapsMessage(error)} Your delivery draft is still here.` }; }
  const result = await supabase.from("delivery_stops").insert({
    source_kind: "printavo", source_id: String(order.order_id), printavo_order_id: order.order_id, visual_id: order.visual_id,
    customer_name: order.customer_name, overview: parsed.data.overview, stop_type: parsed.data.type,
    ...mapped, address: parsed.data.address, salesperson_name: parsed.data.salesperson || null,
    other_details: parsed.data.details || null, created_by: user.id,
    legacy: { printavo_import: { fetched_at: order.fetched_at, due_date: order.due_date, status: order.status_name, shipping_address: order.address } },
  }).select("id,updated_at").single();
  if (result.error?.code === "23505") {
    const existing = await supabase.from("delivery_stops").select("id").eq("printavo_order_id", order.order_id).maybeSingle();
    if (existing.data) return { jobId: existing.data.id, message: `Invoice #${order.visual_id} was already added. Its existing delivery was kept.` };
  }
  if (result.error || !result.data) return { error: true, message: "The delivery could not be saved. Your draft is still here; try again." };
  // Use the same transactional dispatch checks as the planner, including the
  // latest customer preference. If dispatch fails after creation, retain one
  // recoverable inbox job and make that outcome explicit instead of duplicating.
  const scheduled = routeId ? await moveDeliveryJobs([{ id: result.data.id, route_id: routeId, updated_at: result.data.updated_at }]) : null;
  revalidatePath("/delivery-planning", "layout");
  revalidatePath("/job-tracking");
  revalidatePath(`/orders/${order.order_id}`);
  if (scheduled?.error) return { error: true, jobId: result.data.id, created: true, message: `The delivery was saved to the unscheduled inbox, but scheduling did not finish. ${scheduled.message}` };
  return { jobId: result.data.id, created: true, message: routeId ? `Invoice #${order.visual_id} scheduled for delivery · Zone ${mapped.zone}.` : `Invoice #${order.visual_id} added to the unscheduled inbox · Zone ${mapped.zone}. Choose a day and run to schedule it.` };
}

export async function saveFavorite(_previous: LocationActionState, form: FormData): Promise<LocationActionState> {
  const { supabase } = await access();
  const parsed = deliveryLocationSchema.safeParse({ name: input(form, "favorite_name"), address: input(form, "address") });
  if (!parsed.success) return { error: true, message: parsed.error.issues[0].message };
  let location;
  try { location = await getDeliveryMaps().geocode(parsed.data.address); }
  catch (error) { return { error: true, message: `${deliveryMapsMessage(error)} Your task draft is still here.` }; }
  const result = await supabase.from("delivery_locations")
    .upsert({ ...parsed.data, ...location }, { onConflict: "address" }).select("id,name,address").single();
  if (result.error || !result.data) return { error: true, message: "The favorite could not be saved. Your task draft is still here; try again." };
  revalidatePath("/delivery-planning");
  return { message: `Saved favorite: ${result.data.name}.`, location: result.data };
}

export async function removeFavorite(_previous: LocationActionState, form: FormData): Promise<LocationActionState> {
  const { supabase } = await access();
  const id = uuidSchema.safeParse(input(form, "location_id"));
  if (!id.success || input(form, "confirm_remove") !== "yes") return { error: true, message: "Confirm which favorite to remove." };
  const result = await supabase.from("delivery_locations").delete().eq("id", id.data).select("id").single();
  if (result.error || !result.data) return { error: true, message: "The favorite could not be removed. Refresh and try again." };
  revalidatePath("/delivery-planning");
  return { message: "Favorite removed. Existing task addresses are unchanged.", removedId: id.data };
}

export async function updateStopAddress(_previous: TaskActionState, form: FormData): Promise<TaskActionState> {
  return saveDestination(form, "delivery_desk");
}
export async function updateDriverStopAddress(_previous: TaskActionState, form: FormData): Promise<TaskActionState> {
  return saveDestination(form, "driver_checklist");
}
async function saveDestination(form: FormData, source: ActivitySource): Promise<TaskActionState> {
  const { supabase } = await access(source);
  const parsed = z.object({ id: uuidSchema, address: deliveryAddressSchema })
    .safeParse({ id: input(form, "stop_id"), address: input(form, "address") });
  if (!parsed.success) return { error: true, message: parsed.error.issues.find((issue) => issue.path[0] === "address")?.message || "Refresh this stop and try again." };
  return persistStopDestination(supabase, parsed.data.id, parsed.data.address);
}

async function persistStopDestination(supabase: Awaited<ReturnType<typeof createClient>>, id: string, address: string): Promise<TaskActionState> {
  const stop = await supabase.from("delivery_stops")
    .select("id,address,source_kind,stop_type,place_id,zone,round_trip_miles,round_trip_minutes,address_error,updated_at,delivery_proofs(id)")
    .eq("id", id).is("archived_at", null)
    .single<Pick<DeliveryStop, "id" | "address" | "source_kind" | "stop_type" | "place_id" | "zone" | "round_trip_miles" | "round_trip_minutes" | "address_error" | "updated_at" | "delivery_proofs">>();
  if (stop.error || !stop.data || stop.data.delivery_proofs !== null) return { error: true, message: "This stop has changed or been completed. Refresh the board." };
  const addressError = deliveryAddressError(address, stop.data.source_kind === "printavo" || stop.data.stop_type === "delivery");
  if (addressError) return { error: true, message: addressError };
  const unchanged = (stop.data.address || "") === address;
  if (unchanged && hasVerifiedDestination(stop.data)) return { message: `Address verified · Zone ${stop.data.zone}.`, updatedAt: stop.data.updated_at };
  let mapped;
  try { mapped = address ? await getDeliveryMaps().verify(address) : unverifiedAddressFields("", stop.data.source_kind); }
  catch (error) {
    const message = deliveryMapsMessage(error);
    // Retain an unchanged destination's last valid metrics if a refresh fails.
    // An edited draft is never saved with the old destination's classification.
    if (unchanged && !hasVerifiedDestination(stop.data)) {
      await supabase.from("delivery_stops").update({ address_error: message }).eq("id", id).eq("updated_at", stop.data.updated_at).is("archived_at", null);
      revalidatePath("/delivery-planning");
    }
    return { error: true, message: `${message}${unchanged ? "" : " The saved destination has not changed; your draft is still here."}` };
  }
  const proof = await supabase.from("delivery_proofs").select("id").eq("stop_id", id).maybeSingle();
  if (proof.error || proof.data) return { error: true, message: "This stop has changed or been completed. Refresh the board." };
  const result = await supabase.from("delivery_stops")
    .update({ ...mapped, address: address || null })
    .eq("id", id).eq("updated_at", stop.data.updated_at).is("archived_at", null).select("id,updated_at").maybeSingle();
  if (result.error) return { error: true, message: result.error.code === "23505" ? "That destination is already on this route. Your draft is still here." : "The address could not be saved. Your draft is still here; try again." };
  if (!result.data) return { error: true, message: "This stop changed while Google was checking it. Refresh and try again." };
  revalidatePath("/delivery-planning");
  return { message: address ? `Address verified · Zone ${mapped.zone} · ${mapped.round_trip_miles} mi / ${mapped.round_trip_minutes} min estimated round trip.` : "Address removed. This task stays on the checklist without a map pin.", updatedAt: result.data.updated_at };
}

export async function scheduleStop(form: FormData) {
  const { supabase } = await access();
  const date = routeDate(form);
  const stopId = uuidSchema.safeParse(input(form, "stop_id"));
  if (!stopId.success || date < businessDate()) finish(date, "invalid");
  const stop = await supabase.from("delivery_stops")
    .select("id,source_kind,stop_type,printavo_order_id,address,address_error,place_id,zone,round_trip_miles,round_trip_minutes,delivery_proofs(id)")
    .eq("id", stopId.data).is("archived_at", null)
    .single<Pick<DeliveryStop, "id" | "source_kind" | "stop_type" | "printavo_order_id" | "address" | "address_error" | "place_id" | "zone" | "round_trip_miles" | "round_trip_minutes" | "delivery_proofs">>();
  if (stop.error || !stop.data || stop.data.delivery_proofs !== null) finish(date, "conflict");
  if (deliveryAddressError(stop.data.address || "", stop.data.source_kind === "printavo" || stop.data.stop_type === "delivery")) finish(date, "address", "ready");
  if (stop.data.source_kind === "printavo") {
    const request = await supabase.from("delivery_requests").select("status,selection").eq("order_id", stop.data.printavo_order_id).maybeSingle();
    if (request.error) finish(date, "failed");
    if (!stop.data.address || request.data?.status === "pending" || request.data?.selection === "pickup") finish(date, "attention");
  }
  if (stop.data.address && !hasVerifiedDestination(stop.data)) {
    const verified = await persistStopDestination(supabase, stopId.data, stop.data.address);
    if (verified.error) finish(date, "verification", stop.data.source_kind === "printavo" ? "attention" : "ready");
  }
  // Legacy forms may use a date only when it identifies exactly one run.
  const routes = await supabase.from("delivery_routes").select("id").eq("delivery_date", date).limit(2);
  if (routes.error || routes.data?.length !== 1) finish(date, "invalid");
  const current = await supabase.from("delivery_stops").select("updated_at").eq("id", stopId.data).single();
  if (current.error) finish(date, "conflict");
  const result = await moveDeliveryJobs([{ id: stopId.data, route_id: routes.data[0].id, updated_at: current.data.updated_at }]);
  finish(date, result.error ? "failed" : "scheduled");
}

export async function unscheduleStop(form: FormData) {
  const { supabase } = await access();
  const date = routeDate(form);
  const id = uuidSchema.safeParse(input(form, "stop_id"));
  if (!id.success) finish(date, "invalid");
  const current = await supabase.from("delivery_stops").select("updated_at").eq("id", id.data).single();
  if (current.error) finish(date, "conflict");
  const result = await moveDeliveryJobs([{ id: id.data, route_id: null, updated_at: current.data.updated_at }]);
  finish(date, result.error ? "failed" : "unscheduled");
}

export async function archiveStop(form: FormData) {
  const { supabase } = await access();
  const date = routeDate(form);
  const id = uuidSchema.safeParse(input(form, "stop_id"));
  if (!id.success || input(form, "confirm_delete") !== "yes") finish(date, "invalid", "ready");
  const stop = await supabase.from("delivery_stops").select("source_kind,delivery_proofs(id)")
    .eq("id", id.data).is("archived_at", null)
    .single<Pick<DeliveryStop, "source_kind" | "delivery_proofs">>();
  if (stop.error || !stop.data || !canArchiveStop(stop.data)) finish(date, "conflict", "ready");
  // Keep the stop and its historical references; only remove it from active planning.
  const result = await supabase.from("delivery_stops")
    .update({ archived_at: new Date().toISOString(), route_id: null, route_position: null })
    .eq("id", id.data).in("source_kind", ["manual", "task"]).is("archived_at", null).select("id").single();
  finish(date, result.error ? "failed" : "deleted", "ready");
}

export async function updateStop(form: FormData) {
  return updateStopFromSource(form, "delivery_desk");
}
export async function updateDriverStop(form: FormData) {
  return updateStopFromSource(form, "driver_checklist");
}
async function updateStopFromSource(form: FormData, source: ActivitySource) {
  const { supabase } = await access(source);
  const date = routeDate(form);
  finish(date, await persistStopDetails(supabase, form), input(form, "queue"));
}

export async function saveStopDetails(_previous: TaskActionState, form: FormData): Promise<TaskActionState> {
  const { supabase } = await access();
  if (!dateSchema.safeParse(input(form, "date")).success) return { error: true, message: "Choose a valid route date." };
  const result = await persistStopDetails(supabase, form);
  if (result !== "saved") return { error: true, message: result === "address" ? "Add a full street address, city, state, and ZIP in Delivery address before changing this stop to Delivery. Your draft is still here." : result === "invalid" ? "Check the stop fields and try again." : "The stop could not be saved. Your draft is still here; try again." };
  revalidatePath("/delivery-planning");
  return { message: "Details saved." };
}

async function persistStopDetails(supabase: Awaited<ReturnType<typeof createClient>>, form: FormData) {
  const parsed = z.object({
    id: uuidSchema,
    cartons: z.union([z.literal(""), z.coerce.number().int().min(0).max(100000)]),
    contact: optionalText(150), phone: optionalText(80), window: optionalText(150), instructions: optionalText(2000),
    salesperson: optionalText(150), details: optionalText(2000), type: z.enum(["errand", "pickup", "sales", "delivery"]),
  }).safeParse({ id: input(form, "stop_id"), cartons: input(form, "cartons"), contact: input(form, "contact"), phone: input(form, "phone"), window: input(form, "window"), instructions: input(form, "instructions"), salesperson: input(form, "salesperson"), details: input(form, "details"), type: input(form, "type") });
  if (!parsed.success) return "invalid";
  const data = parsed.data;
  if (data.type === "delivery") {
    const stop = await supabase.from("delivery_stops").select("address").eq("id", data.id).is("archived_at", null).single();
    if (stop.error || !stop.data) return "failed";
    if (deliveryAddressError(stop.data.address || "", true)) return "address";
  }
  const result = await supabase.from("delivery_stops").update({
    loaded: form.get("loaded") === "on", carton_count: data.cartons === "" ? null : data.cartons,
    contact_name: data.contact || null, contact_phone: data.phone || null,
    time_window: data.window || null, driver_instructions: data.instructions || null,
    salesperson_name: data.salesperson || null, other_details: data.details || null, stop_type: data.type,
  }).eq("id", data.id).is("archived_at", null).select("id").single();
  return result.error ? "failed" : "saved";
}

export async function completeTask(form: FormData) {
  const { supabase, profile, user } = await access();
  const date = routeDate(form);
  const id = uuidSchema.safeParse(input(form, "stop_id"));
  const notes = optionalText(2000).safeParse(input(form, "notes"));
  if (!id.success || !notes.success) finish(date, "invalid", input(form, "queue"));
  const stop = await supabase.from("delivery_stops").select("id,source_kind,overview,address,visual_id").eq("id", id.data).is("archived_at", null).single();
  if (stop.error || !stop.data) finish(date, "failed", input(form, "queue"));
  // Printavo delivery requires photo/signature capture, not this task shortcut.
  if (stop.data.source_kind === "printavo") finish(date, "attention", input(form, "queue"));
  const result = await supabase.from("delivery_proofs").insert({
    stop_id: id.data, visual_id: stop.data.visual_id, customer_name: stop.data.overview,
    address: stop.data.address || "", delivery_method: "manual", delivery_person_name: profile?.full_name || null,
    notes: notes.data || null, completed_by: user.id,
  });
  finish(date, result.error?.code === "23505" ? "conflict" : result.error ? "failed" : "completed", input(form, "queue"));
}

export async function saveRoute(form: FormData) {
  const date = routeDate(form);
  const result = await saveDeliveryRun({ message: "" }, form);
  finish(date, result.error ? "failed" : "saved");
}

const versionSchema = z.iso.datetime({ offset: true });
const moveSchema = z.array(z.object({ id: uuidSchema, route_id: uuidSchema.nullable(), updated_at: versionSchema })).min(1).max(100)
  .refine(moves => new Set(moves.map(move => move.id)).size === moves.length);

export async function moveDeliveryJobs(moves: JobMove[]): Promise<PlannerActionState> {
  // Future task integration: link delivery and production task IDs here. Emit a
  // production_job_event only when a production task actually changes; correlate
  // that event with audit_logs rather than counting the same action twice.
  const { supabase } = await access();
  const parsed = moveSchema.safeParse(moves);
  if (!parsed.success) return { error: true, message: "Select up to 100 jobs and choose a valid run." };
  const current = await supabase.from("delivery_stops").select(STOP_FIELDS).in("id", parsed.data.map(move => move.id))
    .is("archived_at", null).returns<DeliveryStop[]>();
  if (current.error || current.data.length !== moves.length) return { error: true, message: "One of these jobs is no longer available. Refresh the planner." };
  const checked: JobMove[] = [];
  for (const move of parsed.data) {
    const stop = current.data.find(stop => stop.id === move.id)!;
    if (stop.delivery_proofs || stop.updated_at !== move.updated_at) return { error: true, message: "A selected job changed or was completed. Refresh before moving it." };
    let updatedAt = stop.updated_at;
    if (move.route_id && stop.address && !hasVerifiedDestination(stop)) {
      const verified = await persistStopDestination(supabase, stop.id, stop.address);
      if (verified.error || !verified.updatedAt) return { error: true, message: verified.message };
      updatedAt = verified.updatedAt;
    }
    checked.push({ ...move, updated_at: updatedAt });
  }
  const result = await supabase.rpc("delivery_move_jobs", { p_moves: checked });
  if (result.error) return { error: true, message: result.error.code === "40001" ? "A selected job changed. Refresh before moving it." : result.error.code === "23505" ? "The destination already has a matching manual stop. No jobs were moved." : "No jobs were moved. Check that the run is today or later, addresses are verified, customer preferences are resolved, and jobs are unfinished." };
  const changed = z.array(z.object({ id: uuidSchema, route_id: uuidSchema.nullable(), updated_at: versionSchema })).safeParse(result.data);
  if (!changed.success) return { error: true, message: "Refresh the planner to confirm the saved assignments." };
  const undo = changed.data.map(job => ({ ...job, route_id: current.data.find(stop => stop.id === job.id)!.route_id }));
  // An overdue source run can be rescued, but undo cannot schedule into the past.
  const canUndo = undo.every(job => { const stop = current.data.find(stop => stop.id === job.id)!; return !job.route_id || (stop.delivery_routes?.delivery_date || "") >= businessDate(); });
  revalidatePath("/delivery-planning", "layout");
  return { message: changed.data.length ? `${changed.data.length} ${changed.data.length === 1 ? "job moved" : "jobs moved"}. Recheck loading before departure.` : "These jobs are already assigned there.", undo: canUndo ? undo : undefined };
}

export async function saveDeliveryRun(_previous: PlannerActionState, form: FormData): Promise<PlannerActionState> {
  const { supabase } = await access();
  const parsed = z.object({
    id: z.union([uuidSchema, z.literal("")]), expected: z.string(), date: dateSchema,
    qualifier: z.string().trim().max(60), departure: z.string().regex(/^\d{2}:\d{2}$/).refine(value => value.slice(0, 2) < "24" && value.slice(3) < "60"),
    driver: optionalText(150), salesperson: optionalText(150), notes: optionalText(2000),
  }).safeParse({ id: input(form, "run_id"), expected: input(form, "expected"), date: input(form, "date"), qualifier: input(form, "run_qualifier"), departure: input(form, "departure_time"), driver: input(form, "driver"), salesperson: input(form, "salesperson"), notes: input(form, "vehicle_notes") });
  if (!parsed.success || parsed.data.date < businessDate()) return { error: true, message: "Use a qualifier of up to 60 characters, a valid departure time, and a date today or later. Your draft is still here." };
  const run = parsed.data;
  if (run.id) {
    if (!versionSchema.safeParse(run.expected).success) return { error: true, message: "Refresh this run before editing it." };
    const result = await supabase.rpc("delivery_edit_run", { p_id: run.id, p_expected: run.expected, p_date: run.date, p_name: deliveryRunName(run.date, run.qualifier), p_departure: run.departure,
      p_driver: run.driver, p_salesperson: run.salesperson, p_notes: run.notes });
    if (result.error) return { error: true, message: result.error.code === "40001" ? "This run changed. Refresh before saving." : "This run could not be moved. Runs with completed jobs must keep their original day; move unfinished jobs separately." };
  } else {
    const result = await supabase.from("delivery_routes").insert({ delivery_date: run.date, run_name: deliveryRunName(run.date, run.qualifier), run_qualifier: run.qualifier, departure_time: run.departure, driver_name: run.driver || null,
      salesperson_name: run.salesperson || null, vehicle_notes: run.notes || null }).select("id").single();
    if (result.error) return { error: true, message: "The run could not be created. Your draft is still here; try again." };
    run.id = result.data.id;
  }
  revalidatePath("/delivery-planning", "layout");
  return { message: "Run saved with its jobs.", routeId: run.id, date: run.date };
}

export async function updateDeliveryRunField(id: string, expected: string, field: "run_name" | "driver_name", value: string): Promise<PlannerActionState> {
  const { supabase } = await access();
  const parsed = z.object({ id: uuidSchema, expected: versionSchema, field: z.enum(["run_name", "driver_name"]), value: z.string().trim().max(150) }).safeParse({ id, expected, field, value });
  if (!parsed.success) return { error: true, message: "Check this run field and try again." };
  const data = parsed.data;
  if (data.field === "run_name" && data.value.length > 60) return { error: true, message: "Use a qualifier of up to 60 characters." };
  // Patch only the edited field. Preserve the day, departure, loading checks,
  // other assignments, and the existing database-triggered audit trail.
  const result = await supabase.from("delivery_routes").update(data.field === "run_name" ? { run_qualifier: data.value } : { driver_name: data.value || null })
    .eq("id", data.id).eq("updated_at", data.expected).select("id").maybeSingle();
  if (result.error) return { error: true, message: "This change could not be saved. Your text is still here; try again." };
  if (!result.data) {
    revalidatePath("/delivery-planning", "layout");
    return { error: true, message: "This run changed. Cancel this edit, then reopen the field to review the latest value." };
  }
  revalidatePath("/delivery-planning", "layout");
  return { message: data.field === "run_name" ? "Run qualifier updated." : data.value ? "Driver assigned." : "Driver cleared." };
}

export async function setDeliveryLoaded(id: string, expected: string, loaded: boolean): Promise<PlannerActionState> {
  return persistDeliveryLoaded(id, expected, loaded, "delivery_desk");
}

export async function setDriverDeliveryLoaded(id: string, expected: string, loaded: boolean): Promise<PlannerActionState> {
  return persistDeliveryLoaded(id, expected, loaded, "driver_checklist");
}

async function persistDeliveryLoaded(id: string, expected: string, loaded: boolean, source: ActivitySource): Promise<PlannerActionState> {
  const { supabase } = await access(source);
  if (!uuidSchema.safeParse(id).success || !versionSchema.safeParse(expected).success || typeof loaded !== "boolean") return { error: true, message: "Refresh this job and try again." };
  const proof = await supabase.from("delivery_proofs").select("id").eq("stop_id", id).maybeSingle();
  if (proof.error || proof.data) return { error: true, message: "This job has already been completed. Refresh the checklist." };
  const result = await supabase.from("delivery_stops").update({ loaded }).eq("id", id).eq("updated_at", expected).is("archived_at", null).select("id").maybeSingle();
  if (result.error || !result.data) return { error: true, message: "This job changed. Refresh before updating its loading check." };
  revalidatePath("/delivery-planning", "layout");
  return { message: loaded ? "Job marked loaded." : "Loading check cleared." };
}

export async function deleteEmptyDeliveryRun(id: string, expected: string): Promise<PlannerActionState> {
  const { supabase } = await access();
  if (!uuidSchema.safeParse(id).success || !versionSchema.safeParse(expected).success) return { error: true, message: "Refresh this run and try again." };
  const result = await supabase.from("delivery_routes").delete().eq("id", id).eq("updated_at", expected).select("id").maybeSingle();
  if (result.error || !result.data) return { error: true, message: "Only an empty, unchanged run can be deleted. Move its jobs first." };
  revalidatePath("/delivery-planning", "layout");
  return { message: "Empty run deleted." };
}

export async function archiveDeliveryJob(id: string, expected: string): Promise<PlannerActionState> {
  const { supabase } = await access();
  if (!uuidSchema.safeParse(id).success || !versionSchema.safeParse(expected).success) return { error: true, message: "Refresh this job and try again." };
  const stop = await supabase.from("delivery_stops").select("source_kind,delivery_proofs(id)").eq("id", id).single<Pick<DeliveryStop, "source_kind" | "delivery_proofs">>();
  if (stop.error || !canArchiveStop(stop.data)) return { error: true, message: "Only unfinished tasks or manual jobs can be deleted." };
  const result = await supabase.from("delivery_stops").update({ archived_at: new Date().toISOString(), route_id: null, route_position: null })
    .eq("id", id).eq("updated_at", expected).is("archived_at", null).select("id").maybeSingle();
  if (result.error || !result.data) return { error: true, message: "This job changed or was completed. Refresh before deleting it." };
  revalidatePath("/delivery-planning", "layout");
  return { message: "Task removed from active planning. Its audit history is retained." };
}

export async function completeDeliveryTask(_previous: TaskActionState, form: FormData): Promise<TaskActionState> {
  return persistTaskCompletion(form, "delivery_desk");
}
export async function completeDriverDeliveryTask(_previous: TaskActionState, form: FormData): Promise<TaskActionState> {
  return persistTaskCompletion(form, "driver_checklist");
}
async function persistTaskCompletion(form: FormData, source: ActivitySource): Promise<TaskActionState> {
  // Future task integration: completing delivery work may resolve a linked
  // production task. Keep that workflow explicit and share the action group.
  const { supabase, profile, user } = await access(source);
  const parsed = z.object({ id: uuidSchema, notes: optionalText(2000) }).safeParse({ id: input(form, "stop_id"), notes: input(form, "notes") });
  if (!parsed.success) return { error: true, message: "Check the completion notes and try again." };
  const stop = await supabase.from("delivery_stops").select("id,source_kind,overview,address,visual_id").eq("id", parsed.data.id).is("archived_at", null).single();
  if (stop.error || !stop.data || stop.data.source_kind === "printavo") return { error: true, message: "This job needs the full delivery-proof workflow or has changed. Refresh and check its details." };
  const result = await supabase.from("delivery_proofs").insert({ stop_id: stop.data.id, visual_id: stop.data.visual_id, customer_name: stop.data.overview,
    address: stop.data.address || "", delivery_method: "manual", delivery_person_name: profile?.full_name || null, notes: parsed.data.notes || null, completed_by: user.id });
  if (result.error) return { error: true, message: result.error.code === "23505" ? "This job has already been completed. Refresh the checklist." : "Completion could not be saved. Your notes are still here." };
  revalidatePath("/delivery-planning", "layout");
  return { message: "Task completed and saved in delivery history." };
}
