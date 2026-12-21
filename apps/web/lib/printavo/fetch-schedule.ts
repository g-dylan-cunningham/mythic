import { z } from "zod";

const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const days = z.array(z.number().int().min(0).max(6)).min(1).max(7);
const named = { name: z.string().regex(/^[a-z][a-z0-9-]{0,40}$/), days };
export const printavoFetchConfigSchema = z.object({
  timezone: z.string().refine(value => { try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; } }),
  checks: z.array(z.union([
    z.object({ ...named, times: z.array(clock).min(1) }),
    z.object({ ...named, from: clock, through: clock, everyMinutes: z.number().int().min(15).max(1440), includeEnd: z.boolean() })
      .refine(value => value.from <= value.through, "Check windows must end on the same day after they start."),
  ])).min(1).refine(values => new Set(values.map(value => value.name)).size === values.length, "Check names must be unique."),
  coverage: z.object({ initialLookbackHours: z.number().int().min(1).max(720).default(48), maxPages: z.number().int().min(3).max(100), budgetMs: z.number().int().min(90000).max(140000),
    overlapSeconds: z.number().int().min(60).max(3600) }).default({ initialLookbackHours: 48, maxPages: 40, budgetMs: 140000, overlapSeconds: 120 }),
  fetch: z.object({ perPage: z.number().int().min(1).max(100), maxPages: z.number().int().min(1).max(3), pageDelayMs: z.number().int().min(2000).max(5000),
    retryBaseDelayMs: z.number().int().min(5000).max(10000), maxRetries: z.number().int().min(0).max(1), requestTimeoutMs: z.number().int().min(1000).max(20000) }),
});
export type PrintavoFetchConfig = z.infer<typeof printavoFetchConfigSchema>;
export type PrintavoSchedule = { schedule: string; timezone: string; path: string; requestMethod: "POST" };
const minuteOfDay = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));

// Compile readable local times into platform-native, DST-aware schedules. Each
// minute group has >=1 hour between runs, including on Vercel Hobby.
export function buildPrintavoSchedules(input: unknown): Record<string, PrintavoSchedule> {
  const config = printavoFetchConfigSchema.parse(input);
  const result: Record<string, PrintavoSchedule> = {};
  for (const check of config.checks) {
    const times = new Set<number>();
    if ("times" in check) for (const time of check.times) times.add(minuteOfDay(time));
    else {
      for (let time = minuteOfDay(check.from); time <= minuteOfDay(check.through); time += check.everyMinutes) times.add(time);
      if (check.includeEnd) times.add(minuteOfDay(check.through));
    }
    const groups = new Map<number, number[]>();
    for (const time of [...times].sort((a, b) => a - b)) {
      const minute = time % 60;
      groups.set(minute, [...(groups.get(minute) ?? []), Math.floor(time / 60)]);
    }
    const weekdays = [...new Set(check.days)].sort((a, b) => a - b).join(",");
    for (const [minute, hours] of groups) result[`printavo-${check.name}-${minute}`] = {
      schedule: `${minute} ${hours.join(",")} * * ${weekdays}`, timezone: config.timezone, path: "/api/scheduled/printavo", requestMethod: "POST",
    };
  }
  if (Object.keys(result).length > 100) throw new Error("Too many Printavo schedules; use fewer check times.");
  return result;
}

export function printavoSlot(time: Date, config: PrintavoFetchConfig) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: config.timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(time).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function scheduledPrintavoContext(headers: Headers, config: PrintavoFetchConfig, now = new Date()) {
  const name = headers.get("ce-vssschedulename") ?? "";
  const scheduledAt = headers.get("ce-vssscheduledat") ?? "";
  const time = new Date(scheduledAt);
  const schedule = buildPrintavoSchedules(config)[name];
  if (!schedule || headers.get("ce-type") !== "com.vercel.schedule.v1beta" || headers.get("ce-vssnamespace") !== "default"
    || !z.iso.datetime({ offset: true }).safeParse(scheduledAt).success) return null;
  const age = now.getTime() - time.getTime();
  // Skip stale catch-up deliveries instead of making a burst of vendor calls.
  if (age < -60000 || age > 16 * 60000 || time.getUTCSeconds() || time.getUTCMilliseconds()) return null;
  const slot = printavoSlot(time, config);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: config.timezone, weekday: "short" }).format(time);
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday);
  const [minute, hour, , , days] = schedule.schedule.split(" ");
  if (!minute.split(",").includes(String(Number(slot.slice(14)))) || !hour.split(",").includes(String(Number(slot.slice(11, 13)))) || !days.split(",").includes(String(day))) return null;
  return { slot, name };
}
