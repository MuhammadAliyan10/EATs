export type RefundablePaymentStatus = "unpaid" | "paid" | "refunded" | "collected_by_rider";

export type FullRefundDecision =
  | { allowed: true; paidAmount: number; refundedAmount: number; refundableAmount: number }
  | { allowed: false; error: string };

/** The order payment state supports full refunds only; partial refunds are intentionally rejected. */
export function evaluateFullRefund(
  paymentStatus: RefundablePaymentStatus,
  paidAmount: number,
  refundedAmount: number,
): FullRefundDecision {
  if (paymentStatus !== "paid") return { allowed: false, error: "Only paid orders can be refunded." };
  if (!Number.isSafeInteger(paidAmount) || paidAmount <= 0) {
    return { allowed: false, error: "A verified payment record is required before refunding this order." };
  }
  if (!Number.isSafeInteger(refundedAmount) || refundedAmount < 0 || refundedAmount > paidAmount) {
    return { allowed: false, error: "The recorded refund total is invalid. Contact support before retrying." };
  }
  if (refundedAmount > 0) {
    return { allowed: false, error: "Partial refunds are not supported. This order already has a refund recorded." };
  }
  return { allowed: true, paidAmount, refundedAmount, refundableAmount: paidAmount - refundedAmount };
}
