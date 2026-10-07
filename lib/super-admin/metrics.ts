import { sql, type SQLWrapper } from "drizzle-orm";

/** Shared launch definitions for the numbers shown by SuperAdmin reports. */
export const PLATFORM_METRIC_DEFINITIONS = {
  placedOrders: "Orders not cancelled or rejected, grouped by order creation time.",
  completedOrders: "Orders with delivered status, grouped by order creation time.",
  gmv: "Integer-PKR totalAmount for delivered orders; GMV is restaurant commerce volume, not Eats revenue.",
  subscriptionRevenue: "Net recorded subscription invoice payments and reversals, by payment date.",
  mrr: "Monthly price of active paid subscriptions; excludes trials, setup fees, and unpaid invoices.",
  platformRevenue: "Only implemented Eats revenue: net subscription payments and reversals. Order commission is not charged at launch.",
} as const;

export function placedOrderFilter(status: SQLWrapper) {
  return sql`${status} not in ('cancelled', 'rejected')`;
}

export function completedOrderFilter(status: SQLWrapper) {
  return sql`${status} = 'delivered'`;
}

export function signedSubscriptionPayment(kind: SQLWrapper, amount: SQLWrapper) {
  return sql<number>`case when ${kind} = 'reversal' then -${amount} else ${amount} end`;
}

/** Payment recognition always uses the payment's own timestamp and a half-open range. */
export function subscriptionPaymentDateFilter(paidAt: SQLWrapper, start: Date, end: Date) {
  return sql`${paidAt} >= ${start} and ${paidAt} < ${end}`;
}

export function calculatePeriodSubscriptionRevenue(
  payments: readonly { amount: number; kind: "payment" | "reversal"; paidAt: Date | string }[],
  start: Date,
  end: Date,
) {
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end) {
    throw new Error("Subscription revenue period must be a valid half-open date range.");
  }
  return calculateSubscriptionRevenue(payments.filter((payment) => {
    const paidAt = payment.paidAt instanceof Date ? payment.paidAt : new Date(payment.paidAt);
    if (!Number.isFinite(paidAt.getTime())) throw new Error("Subscription payment date must be valid.");
    return paidAt >= start && paidAt < end;
  }));
}

export function isPlacedOrderStatus(status: string) {
  return status !== "cancelled" && status !== "rejected";
}

export function isCompletedOrderStatus(status: string) {
  return status === "delivered";
}

export function calculateSubscriptionRevenue(payments: readonly { amount: number; kind: "payment" | "reversal" }[]) {
  const total = payments.reduce((sum, payment) => {
    if (!Number.isSafeInteger(payment.amount) || payment.amount < 0) throw new Error("Subscription payment must be a non-negative whole PKR amount.");
    return sum + (payment.kind === "reversal" ? -BigInt(payment.amount) : BigInt(payment.amount));
  }, BigInt(0));
  if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < BigInt(Number.MIN_SAFE_INTEGER)) throw new Error("Subscription revenue exceeds the supported safe integer range.");
  return Number(total);
}
