import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/database/db";
import { billingInvoices, billingPayments, billingPlans, restaurantSubscriptions } from "@/database/schema";
import { displayInvoiceStatus } from "@/lib/super-admin/billing";

export type RestaurantBillingDTO = {
  plan: null | {
    slug: string;
    name: string;
    standardMonthlyPrice: number;
    effectiveMonthlyPrice: number;
    setupFee: number;
    setupFeeOverride: number | null;
    defaultSetupFee: number;
    setupFeeApplied: boolean;
  };
  subscription: null | {
    status: "trial" | "active" | "past_due" | "cancelled";
    trialStartsAt: string | null;
    trialEndsAt: string | null;
    startedAt: string | null;
    nextBillingAt: string | null;
  };
  summary: { outstanding: number; nextAmountDue: number | null };
  invoices: Array<{
    id: string;
    number: string;
    periodStart: string;
    periodEnd: string;
    issuedAt: string;
    dueAt: string;
    subscriptionAmount: number;
    setupFeeAmount: number;
    discountAmount: number;
    totalAmount: number;
    amountPaid: number;
    balance: number;
    status: string;
  }>;
  payments: Array<{
    id: string;
    date: string;
    invoiceNumber: string;
    amount: number;
    method: string;
    reference: string | null;
    kind: "payment" | "reversal";
  }>;
};

function iso(value: Date | null | undefined) {
  return value ? value.toISOString() : null;
}

function safeAmount(value: number | string | null | undefined, label: string) {
  const amount = Number(value ?? 0);
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error(`Invalid ${label} in subscription billing data.`);
  return amount;
}

const paymentTotals = () => db.select({
  invoiceId: billingPayments.invoiceId,
  netPaid: sql<string>`coalesce(sum(case when ${billingPayments.kind} = 'reversal' then -${billingPayments.amount} else ${billingPayments.amount} end), 0)::text`.as("net_paid"),
}).from(billingPayments).groupBy(billingPayments.invoiceId).as("restaurant_billing_payment_totals");

/** Load a bounded, tenant-scoped read model from the canonical subscription ledger. */
export async function loadRestaurantBillingDTO(restaurantId: string): Promise<RestaurantBillingDTO> {
  const totals = paymentTotals();
  const [subscriptionRows, invoiceRows, outstandingRows, paymentRows] = await Promise.all([
    db.select({
      subscriptionId: restaurantSubscriptions.id,
      status: restaurantSubscriptions.status,
      trialStartsAt: restaurantSubscriptions.trialStartsAt,
      trialEndsAt: restaurantSubscriptions.trialEndsAt,
      startedAt: restaurantSubscriptions.startedAt,
      nextBillingAt: restaurantSubscriptions.nextBillingAt,
      planSlug: billingPlans.slug,
      planName: billingPlans.name,
      standardMonthlyPrice: billingPlans.monthlyPrice,
      monthlyPriceOverride: restaurantSubscriptions.monthlyPriceOverride,
      setupFee: sql<number>`case when exists (select 1 from billing_invoices where restaurant_id = ${restaurantSubscriptions.restaurantId} and setup_fee_amount > 0 and status not in ('draft', 'cancelled', 'waived')) then 0 else coalesce(${restaurantSubscriptions.setupFeeOverride}, ${billingPlans.setupFee})::int end`,
      setupFeeOverride: restaurantSubscriptions.setupFeeOverride,
      defaultSetupFee: billingPlans.setupFee,
      setupFeeApplied: sql<boolean>`exists (select 1 from billing_invoices where restaurant_id = ${restaurantSubscriptions.restaurantId} and setup_fee_amount > 0 and status not in ('draft', 'cancelled', 'waived'))`,
    }).from(restaurantSubscriptions)
      .innerJoin(billingPlans, eq(billingPlans.slug, restaurantSubscriptions.planSlug))
      .where(eq(restaurantSubscriptions.restaurantId, restaurantId)).limit(1),
    db.select({
      id: billingInvoices.id,
      number: billingInvoices.invoiceNumber,
      periodStart: billingInvoices.billingPeriodStart,
      periodEnd: billingInvoices.billingPeriodEnd,
      issuedAt: billingInvoices.issuedAt,
      dueAt: billingInvoices.dueAt,
      subscriptionAmount: billingInvoices.subscriptionAmount,
      setupFeeAmount: billingInvoices.setupFeeAmount,
      discountAmount: billingInvoices.discountAmount,
      totalAmount: billingInvoices.totalAmount,
      amountPaid: sql<number>`least(${billingInvoices.totalAmount}, greatest(coalesce(${totals.netPaid}::bigint, 0), 0))::int`,
      status: billingInvoices.status,
    }).from(billingInvoices)
      .leftJoin(totals, eq(totals.invoiceId, billingInvoices.id))
      .where(eq(billingInvoices.restaurantId, restaurantId))
      .orderBy(desc(billingInvoices.issuedAt), desc(billingInvoices.id)).limit(10),
    db.select({
      outstanding: sql<string>`coalesce(sum(${billingInvoices.totalAmount} - least(${billingInvoices.totalAmount}, greatest(coalesce(${totals.netPaid}::bigint, 0), 0))) filter (where ${billingInvoices.status} not in ('draft', 'cancelled', 'waived') and ${billingInvoices.totalAmount} > least(${billingInvoices.totalAmount}, greatest(coalesce(${totals.netPaid}::bigint, 0), 0))), 0)::text`,
    }).from(billingInvoices).leftJoin(totals, eq(totals.invoiceId, billingInvoices.id))
      .where(eq(billingInvoices.restaurantId, restaurantId)),
    db.select({
      id: billingPayments.id,
      date: billingPayments.paidAt,
      invoiceNumber: billingInvoices.invoiceNumber,
      amount: billingPayments.amount,
      method: billingPayments.method,
      reference: billingPayments.reference,
      kind: billingPayments.kind,
    }).from(billingPayments).innerJoin(billingInvoices, eq(billingInvoices.id, billingPayments.invoiceId))
      .where(eq(billingInvoices.restaurantId, restaurantId))
      .orderBy(desc(billingPayments.paidAt), desc(billingPayments.id)).limit(10),
  ]);

  const current = subscriptionRows[0];
  const nextBillingAt = current?.status === "trial" ? current.trialEndsAt : current?.nextBillingAt;
  const nextAmountDue = current && nextBillingAt && (current.status === "trial" || current.status === "active" || current.status === "past_due")
    ? safeAmount(current.monthlyPriceOverride ?? current.standardMonthlyPrice, "monthly price")
    : null;
  const now = Date.now();

  return {
    plan: current ? {
      slug: current.planSlug,
      name: current.planName,
      standardMonthlyPrice: safeAmount(current.standardMonthlyPrice, "standard plan price"),
      effectiveMonthlyPrice: safeAmount(current.monthlyPriceOverride ?? current.standardMonthlyPrice, "effective monthly price"),
      setupFee: safeAmount(current.setupFee, "setup fee"),
      setupFeeOverride: current.setupFeeOverride,
      defaultSetupFee: safeAmount(current.defaultSetupFee, "default setup fee"),
      setupFeeApplied: current.setupFeeApplied,
    } : null,
    subscription: current ? {
      status: current.status,
      trialStartsAt: iso(current.trialStartsAt),
      trialEndsAt: iso(current.trialEndsAt),
      startedAt: iso(current.startedAt),
      nextBillingAt: iso(current.nextBillingAt),
    } : null,
    summary: {
      outstanding: safeAmount(outstandingRows[0]?.outstanding, "outstanding subscription balance"),
      nextAmountDue,
    },
    invoices: invoiceRows.map((invoice) => {
      const totalAmount = safeAmount(invoice.totalAmount, "invoice total");
      const amountPaid = safeAmount(invoice.amountPaid, "invoice payment total");
      const balance = Math.max(totalAmount - amountPaid, 0);
      return {
        id: invoice.id,
        number: invoice.number,
        periodStart: invoice.periodStart,
        periodEnd: invoice.periodEnd,
        issuedAt: invoice.issuedAt.toISOString(),
        dueAt: invoice.dueAt.toISOString(),
        subscriptionAmount: safeAmount(invoice.subscriptionAmount, "invoice subscription amount"),
        setupFeeAmount: safeAmount(invoice.setupFeeAmount, "invoice setup fee"),
        discountAmount: safeAmount(invoice.discountAmount, "invoice discount"),
        totalAmount,
        amountPaid,
        balance,
        status: displayInvoiceStatus(invoice.status, balance, invoice.dueAt, new Date(now)),
      };
    }),
    payments: paymentRows.map((payment) => ({
      id: payment.id,
      date: payment.date.toISOString(),
      invoiceNumber: payment.invoiceNumber,
      amount: safeAmount(payment.amount, "payment amount"),
      method: payment.method,
      reference: payment.reference,
      kind: payment.kind,
    })),
  };
}
