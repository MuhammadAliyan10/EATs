export type BillingInvoiceState = "draft" | "pending" | "partially_paid" | "paid" | "waived" | "cancelled";
export type BillingPayment = { amount: number; kind: "payment" | "reversal" };

function assertMoney(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${label} must be a non-negative whole PKR amount.`);
  return value;
}

export function calculateInvoiceTotal(subscription: number, setupFee: number, discount: number) {
  assertMoney(subscription, "Subscription amount");
  assertMoney(setupFee, "Setup fee");
  assertMoney(discount, "Discount");
  const subtotal = BigInt(subscription) + BigInt(setupFee);
  if (BigInt(discount) > subtotal) throw new Error("Discount cannot exceed the invoice subtotal.");
  const total = subtotal - BigInt(discount);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Invoice amount exceeds the supported safe integer range.");
  return Number(total);
}

export function calculateBillingBalance(total: number, payments: readonly BillingPayment[]) {
  assertMoney(total, "Invoice total");
  const netPaid = payments.reduce((sum, payment) => {
    assertMoney(payment.amount, "Payment amount");
    return sum + (payment.kind === "reversal" ? -BigInt(payment.amount) : BigInt(payment.amount));
  }, BigInt(0));
  const balance = BigInt(total) - netPaid;
  if (balance < BigInt(0)) throw new Error("Billing payments cannot exceed the invoice total.");
  if (balance > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Invoice balance exceeds the supported safe integer range.");
  return Number(balance);
}

/** Due status is derived from time; the persisted status stores only workflow state. */
export function displayInvoiceStatus(state: BillingInvoiceState, balance: number, dueAt: Date, now = new Date()): BillingInvoiceState | "overdue" {
  assertMoney(balance, "Invoice balance");
  if (state === "waived" || state === "cancelled" || state === "draft") return state;
  if (balance === 0) return "paid";
  if (dueAt.getTime() < now.getTime()) return "overdue";
  if (state === "partially_paid") return "partially_paid";
  return "pending";
}

export function calculateMrr(subscriptions: readonly { status: string; monthlyPrice: number }[]) {
  const total = subscriptions.reduce((sum, subscription) => {
    if (subscription.status !== "active") return sum;
    assertMoney(subscription.monthlyPrice, "Monthly subscription price");
    return sum + BigInt(subscription.monthlyPrice);
  }, BigInt(0));
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("MRR exceeds the supported safe integer range.");
  return Number(total);
}

export function calculateCollectionRate(received: number, maturedAmountDue: number) {
  assertMoney(received, "Received amount");
  assertMoney(maturedAmountDue, "Matured amount due");
  if (!maturedAmountDue) return null;
  return Number((BigInt(received) * BigInt(10_000)) / BigInt(maturedAmountDue)) / 100;
}
