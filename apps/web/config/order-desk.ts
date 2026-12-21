// Business review thresholds, in Tulsa calendar days after the order due date.
// Shared by filter labels, explanatory text and database query arguments.
export const ORDER_DESK_CONFIG = {
  overdueReviewDays: {
    followUp: 7,
    olderOpen: 30,
  },
} as const;

const { followUp, olderOpen } = ORDER_DESK_CONFIG.overdueReviewDays;
if (![followUp, olderOpen].every(days => Number.isInteger(days) && days >= 1 && days <= 36500) || followUp >= olderOpen) {
  throw new Error('Order review thresholds must be whole days from 1 to 36500, with follow-up before older-open review.');
}
