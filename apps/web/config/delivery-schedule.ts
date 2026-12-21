// Standard local delivery days (Sunday = 0) and Tulsa wall-clock times.
// Custom dates and additional departures remain available.
export const STANDARD_DELIVERY_SCHEDULE = {
  weekdays: [2, 5],
  departureTime: '10:00',
  windowEnd: '14:00',
} as const;
