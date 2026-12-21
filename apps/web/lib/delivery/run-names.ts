import { isDate } from './policy.ts';

export function runQualifier(name: string) {
  return name.replace(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), [A-Za-z]{3} \d{1,2}, \d{4}( · )?/i, '')
    .replace(/^(Daily Run \d{1,2}\/\d{1,2}\/\d{2,4}|Delivery run)$/i, '').trim();
}
export function deliveryRunName(date: string, qualifier = '') {
  if (!isDate(date)) return 'Choose a run date';
  const day = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${date}T12:00:00Z`));
  return `${day}${qualifier.trim() ? ` · ${qualifier.trim()}` : ''}`;
}
