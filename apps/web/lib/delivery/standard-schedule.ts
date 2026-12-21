import { STANDARD_DELIVERY_SCHEDULE } from '../../config/delivery-schedule.ts';
import { isDate, nextRouteDate } from './policy.ts';
import { displayDeparture } from './planning.ts';

export function standardRunChoices(today: string) {
  return STANDARD_DELIVERY_SCHEDULE.weekdays.map(weekday => {
    const date = nextRouteDate(today, weekday);
    const name = new Intl.DateTimeFormat('en-US', { weekday:'long', timeZone:'UTC' }).format(new Date(`${date}T12:00:00Z`));
    return { date, name };
  });
}

// Preserve a saved appointment, including a special date. New appointments
// default to the earliest standard day, including today when applicable.
export function defaultScheduleDate(today: string, savedDate?: string | null) {
  if (savedDate && isDate(savedDate) && savedDate >= today) return savedDate;
  return standardRunChoices(today).map(choice => choice.date).sort()[0];
}

export function standardRunWindow() {
  return `${displayDeparture(STANDARD_DELIVERY_SCHEDULE.departureTime)}–${displayDeparture(STANDARD_DELIVERY_SCHEDULE.windowEnd)}`;
}

type SchedulingRun = { id:string; delivery_date:string; departure_time:string };
export function preferredRunId(runs: SchedulingRun[], date: string) {
  const options = runs.filter(run => run.delivery_date === date);
  if (options.length === 1) return options[0].id;
  const standard = options.filter(run => run.departure_time.slice(0,5) === STANDARD_DELIVERY_SCHEDULE.departureTime);
  return standard.length === 1 ? standard[0].id : '';
}
