"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/current-profile";
import { canAccessFeature } from "@/lib/features/feature-flags";
import type { DeliveryStop } from "@/lib/delivery/data";
import { deliveryAddressSchema, deliveryLocationSchema, deliveryTaskSchema, unverifiedAddressFields, type LocationActionState, type TaskActionState } from "@/lib/delivery/inputs";
import { businessDate, canArchiveStop, hasVerifiedDestination, isDate } from "@/lib/delivery/policy";
import { deliveryAddressError } from "@/lib/delivery/address";
import { getDeliveryMaps } from "@/lib/delivery/google-maps-server";
import { deliveryMapsMessage } from "@/lib/delivery/google-maps";
import { createClient } from "@/utils/supabase/server";

const dateSchema = z.string().refine(isDate, "Choose a valid route date.");
const uuidSchema = z.uuid();
const optionalText = (max: number) => z.string().trim().max(max);

async function access() {
  const { profile, user } = await getCurrentProfile();
  if (!canAccessFeature(profile, "deliveryDesk")) redirect("/dashboard");
  return { supabase: await createClient(), profile, user };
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
  return { message: `Task added to Ready.${mapped.zone ? ` Address verified · Zone ${mapped.zone}.` : ""} Choose Schedule to add it to a route.` };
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
  const { supabase } = await access();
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
  if (unchanged && hasVerifiedDestination(stop.data)) return { message: `Address verified · Zone ${stop.data.zone}.` };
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
    .eq("id", id).eq("updated_at", stop.data.updated_at).is("archived_at", null).select("id").maybeSingle();
  if (result.error) return { error: true, message: result.error.code === "23505" ? "That destination is already on this route. Your draft is still here." : "The address could not be saved. Your draft is still here; try again." };
  if (!result.data) return { error: true, message: "This stop changed while Google was checking it. Refresh and try again." };
  revalidatePath("/delivery-planning");
  return { message: address ? `Address verified · Zone ${mapped.zone} · ${mapped.round_trip_miles} mi / ${mapped.round_trip_minutes} min estimated round trip.` : "Address removed. This task stays on the checklist without a map pin." };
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
  const route = await supabase.from("delivery_routes").upsert({ delivery_date: date }, { onConflict: "delivery_date" }).select("id").single();
  if (route.error || !route.data) finish(date, "failed");
  const result = await supabase.from("delivery_stops").update({ route_id: route.data.id, route_position: null }).eq("id", stopId.data).select("id").single();
  finish(date, result.error ? "failed" : "scheduled");
}

export async function unscheduleStop(form: FormData) {
  const { supabase } = await access();
  const date = routeDate(form);
  const id = uuidSchema.safeParse(input(form, "stop_id"));
  if (!id.success) finish(date, "invalid");
  const result = await supabase.from("delivery_stops").update({ route_id: null, route_position: null }).eq("id", id.data).select("id").single();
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
  const { supabase } = await access();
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
  const { supabase } = await access();
  const date = routeDate(form);
  const parsed = z.object({ driver: optionalText(150), salesperson: optionalText(150), notes: optionalText(2000) })
    .safeParse({ driver: input(form, "driver"), salesperson: input(form, "salesperson"), notes: input(form, "vehicle_notes") });
  if (!parsed.success) finish(date, "invalid");
  const result = await supabase.from("delivery_routes").upsert({
    delivery_date: date, driver_name: parsed.data.driver || null,
    salesperson_name: parsed.data.salesperson || null, vehicle_notes: parsed.data.notes || null,
  }, { onConflict: "delivery_date" });
  finish(date, result.error ? "failed" : "saved");
}
