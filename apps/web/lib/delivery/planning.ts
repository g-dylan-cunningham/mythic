import { isDate } from './policy.ts';

export function shiftDate(date: string, days: number) {
  if (!isDate(date)) throw new Error('Choose a valid date.');
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

// Default to yesterday through three days ahead. An explicit start lets browsing
// the window and selecting a day remain independent, including in saved URLs.
export function planningDays(date: string, start = shiftDate(date, -1)) {
  return Array.from({ length: 5 }, (_, index) => shiftDate(start, index));
}

export function revealPlanningDate(date: string, start: string) {
  if (!isDate(date)) throw new Error('Choose a valid date.');
  const end = shiftDate(start, 4);
  return date < start ? date : date > end ? shiftDate(date, -4) : start;
}

export function displayDay(date: string) {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
}

export function displayDeparture(time: string) {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`2000-01-01T${time.slice(0, 5)}:00Z`));
}

export function tulsaMidnight(date: string) {
  if (!isDate(date)) throw new Error('Choose a valid date.');
  const offset = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', timeZoneName: 'longOffset' })
    .formatToParts(new Date(`${date}T06:00:00Z`)).find(part => part.type === 'timeZoneName')!.value.replace('GMT', '');
  return new Date(`${date}T00:00:00${offset}`).toISOString();
}

export function historySearchFilter(query: string) {
  const escaped = query.trim().slice(0, 150).replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_').replaceAll('"', '\\"');
  return ['customer_name', 'address', 'visual_id', 'delivery_person_name', 'recipient_name'].map(field => `${field}.ilike."%${escaped}%"`).join(',');
}

export type JobMove = { id: string; route_id: string | null; updated_at: string };
export type PlannerActionState = { message: string; error?: boolean; routeId?: string; date?: string; undo?: JobMove[] };
