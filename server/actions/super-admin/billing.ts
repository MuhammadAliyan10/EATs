"use server";

import { and, asc, desc, eq, gte, gt, ilike, inArray, lt, ne, notInArray, or, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/database/db";
import { activityLog, billingAuditLog, billingInvoices, billingPayments, billingPlans, billingSubscriptionStatusEnum, cities, legalAcceptances, platformAdmins, restaurantSubscriptions, restaurants } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { consumeAdminAttempt } from "@/lib/auth/rate-limit";
import { calculateBillingBalance, calculateCollectionRate, calculateInvoiceTotal, calculateMrr, displayInvoiceStatus, validateBillingPaymentDate } from "@/lib/super-admin/billing";
import { signedSubscriptionPayment, subscriptionPaymentDateFilter } from "@/lib/super-admin/metrics";
import { resolveFinancePeriod, safeFinanceInteger } from "@/lib/super-admin/finance";
import { getPublishedAcceptanceKeys, legalDocumentHash } from "@/lib/legal/acceptance";
import { legalDocumentByKey } from "@/lib/legal/documents";

const BILLING_PATH = "/super-admin/finance/billing";
function revalidateSubscriptionRevenueSurfaces() {
  for (const path of [BILLING_PATH, "/super-admin", "/super-admin/matrix", "/super-admin/finance"]) revalidatePath(path);
}
const planSlugs = ["starter", "pro", "enterprise"] as const;
const ranges = ["this_month", "last_month", "3_months", "6_months", "this_year", "custom"] as const;
const methods = ["cash", "bank_transfer", "jazzcash", "easypaisa", "other"] as const;

async function requireSuperAdmin() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized");
  return session;
}

async function checkWrite(actorId: string) {
  if (!await consumeAdminAttempt("billing", "platform", actorId, 30)) throw new Error("Too many billing changes. Wait a few minutes and try again.");
}

function pageInput(input: { page?: number; pageSize?: number }) {
  return z.object({ page: z.coerce.number().int().min(1).max(100_000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25) }).parse(input);
}

function safeSearch(value: string | undefined) { return value?.trim().slice(0, 100) ?? ""; }

const positiveAmount = z.number().int().safe().nonnegative().max(2_147_483_647);
const dateTime = z.string().datetime({ offset: true });
const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Use a valid calendar date.");

function validateDateRange(from?: string, to?: string) {
  if (from && to && from > to) throw new Error("Start date must be on or before end date.");
}

export type BillingRange = typeof ranges[number];

function billingPeriod(range: BillingRange, from?: string, to?: string) {
  if (range === "3_months" || range === "6_months") {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const start = new Date(`${today}T00:00:00+05:00`);
    start.setUTCMonth(start.getUTCMonth() - (range === "3_months" ? 3 : 6));
    const fromKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(start);
    return resolveFinancePeriod("custom", fromKey, today);
  }
  return resolveFinancePeriod(range === "custom" ? "custom" : range, from, to);
}

const paymentAggregate = () => db.select({
  invoiceId: billingPayments.invoiceId,
  netPaid: sql<string>`coalesce(sum(case when ${billingPayments.kind} = 'reversal' then -${billingPayments.amount} else ${billingPayments.amount} end), 0)::text`.as("net_paid"),
}).from(billingPayments).groupBy(billingPayments.invoiceId).as("billing_payment_totals");

export async function getBillingOverview(input: { range?: BillingRange; from?: string; to?: string } = {}) {
  await requireSuperAdmin();
  const parsed = z.object({ range: z.enum(ranges).default("this_month"), from: dateKey.optional(), to: dateKey.optional() }).parse(input);
  validateDateRange(parsed.from, parsed.to);
  const period = billingPeriod(parsed.range, parsed.from, parsed.to);
  const now = new Date();
  const week = new Date(now.getTime() + 7 * 86_400_000);
  const payTotals = paymentAggregate();
  const [planRows, monthPaid, monthInvoices, balances, paying, trials, statusTotals, trendInvoices, trendPayments, cityOptions, planOptions] = await Promise.all([
    db.select({ status: restaurantSubscriptions.status, monthlyPrice: sql<string>`coalesce(${restaurantSubscriptions.monthlyPriceOverride}, ${billingPlans.monthlyPrice})::text` }).from(restaurantSubscriptions).innerJoin(billingPlans, eq(billingPlans.slug, restaurantSubscriptions.planSlug)),
    db.select({ received: sql<string>`coalesce(sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)}), 0)::text` }).from(billingPayments).where(subscriptionPaymentDateFilter(billingPayments.paidAt, period.start, period.end)),
    db.select({ amount: sql<string>`coalesce(sum(${billingInvoices.totalAmount}), 0)::text`, count: sql<string>`count(*)::text` }).from(billingInvoices).where(and(gte(billingInvoices.issuedAt, period.start), lt(billingInvoices.issuedAt, period.end), sql`${billingInvoices.status} not in ('draft', 'cancelled', 'waived')`)),
    db.select({
      outstanding: sql<string>`coalesce(sum(${billingInvoices.totalAmount} - coalesce(${payTotals.netPaid}::bigint, 0)) filter (where ${billingInvoices.status} not in ('draft', 'cancelled', 'waived') and ${billingInvoices.totalAmount} > coalesce(${payTotals.netPaid}::bigint, 0)), 0)::text`,
      overdue: sql<string>`coalesce(sum(${billingInvoices.totalAmount} - coalesce(${payTotals.netPaid}::bigint, 0)) filter (where ${billingInvoices.status} not in ('draft', 'cancelled', 'waived') and ${billingInvoices.dueAt} < ${now} and ${billingInvoices.totalAmount} > coalesce(${payTotals.netPaid}::bigint, 0)), 0)::text`,
      maturedDue: sql<string>`coalesce(sum(${billingInvoices.totalAmount}) filter (where ${billingInvoices.status} not in ('draft', 'cancelled', 'waived') and ${billingInvoices.dueAt} < ${now}), 0)::text`,
      maturedInvoicePaid: sql<string>`coalesce(sum(coalesce(${payTotals.netPaid}::bigint, 0)) filter (where ${billingInvoices.status} not in ('draft', 'cancelled', 'waived') and ${billingInvoices.dueAt} < ${now}), 0)::text`,
    }).from(billingInvoices).leftJoin(payTotals, eq(payTotals.invoiceId, billingInvoices.id)),
    db.select({ count: sql<string>`count(*)::text` }).from(restaurantSubscriptions).innerJoin(billingPlans, eq(billingPlans.slug, restaurantSubscriptions.planSlug)).where(and(eq(restaurantSubscriptions.status, "active"), sql`coalesce(${restaurantSubscriptions.monthlyPriceOverride}, ${billingPlans.monthlyPrice}) > 0`)),
    db.select({ count: sql<string>`count(*)::text` }).from(restaurantSubscriptions).where(and(eq(restaurantSubscriptions.status, "trial"), gte(restaurantSubscriptions.trialEndsAt, now), lt(restaurantSubscriptions.trialEndsAt, week))),
    db.select({
      paid: sql<string>`coalesce(sum(least(${billingInvoices.totalAmount}, greatest(coalesce(${payTotals.netPaid}::bigint, 0), 0))), 0)::text`,
      pending: sql<string>`coalesce(sum(case when ${billingInvoices.dueAt} >= ${now} and ${billingInvoices.totalAmount} > coalesce(${payTotals.netPaid}::bigint, 0) then ${billingInvoices.totalAmount} - coalesce(${payTotals.netPaid}::bigint, 0) else 0 end), 0)::text`,
      overdue: sql<string>`coalesce(sum(case when ${billingInvoices.dueAt} < ${now} and ${billingInvoices.totalAmount} > coalesce(${payTotals.netPaid}::bigint, 0) then ${billingInvoices.totalAmount} - coalesce(${payTotals.netPaid}::bigint, 0) else 0 end), 0)::text`,
    }).from(billingInvoices).leftJoin(payTotals, eq(payTotals.invoiceId, billingInvoices.id)).where(sql`${billingInvoices.status} not in ('cancelled', 'waived', 'draft')`),
    db.select({ month: sql<string>`to_char(date_trunc('month', ${billingInvoices.issuedAt} at time zone 'Asia/Karachi'), 'YYYY-MM')`, amount: sql<string>`coalesce(sum(${billingInvoices.totalAmount}), 0)::text` }).from(billingInvoices).where(and(gte(billingInvoices.issuedAt, period.start), lt(billingInvoices.issuedAt, period.end), sql`${billingInvoices.status} not in ('cancelled', 'waived', 'draft')`)).groupBy(sql`date_trunc('month', ${billingInvoices.issuedAt} at time zone 'Asia/Karachi')`).orderBy(asc(sql`date_trunc('month', ${billingInvoices.issuedAt} at time zone 'Asia/Karachi')`)),
    db.select({ month: sql<string>`to_char(date_trunc('month', ${billingPayments.paidAt} at time zone 'Asia/Karachi'), 'YYYY-MM')`, amount: sql<string>`coalesce(sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)}), 0)::text` }).from(billingPayments).where(subscriptionPaymentDateFilter(billingPayments.paidAt, period.start, period.end)).groupBy(sql`date_trunc('month', ${billingPayments.paidAt} at time zone 'Asia/Karachi')`).orderBy(asc(sql`date_trunc('month', ${billingPayments.paidAt} at time zone 'Asia/Karachi')`)),
    db.select({ name: cities.name, slug: cities.slug }).from(cities).orderBy(asc(cities.name)),
    db.select({ slug: billingPlans.slug, name: billingPlans.name, monthlyPrice: billingPlans.monthlyPrice, setupFee: billingPlans.setupFee, isActive: billingPlans.isActive }).from(billingPlans).orderBy(asc(billingPlans.name)),
  ]);
  const mrr = calculateMrr(planRows.map((row) => ({ status: row.status, monthlyPrice: safeFinanceInteger(row.monthlyPrice) })));
  const invoiced = safeFinanceInteger(monthInvoices[0]?.amount);
  const received = safeFinanceInteger(monthPaid[0]?.received);
  const trend = new Map<string, { invoiced: number; received: number }>();
  for (const row of trendInvoices) trend.set(row.month, { invoiced: safeFinanceInteger(row.amount), received: 0 });
  for (const row of trendPayments) { const point = trend.get(row.month) ?? { invoiced: 0, received: 0 }; point.received = safeFinanceInteger(row.amount); trend.set(row.month, point); }
  return {
    range: parsed.range,
    period: { start: period.start.toISOString(), end: period.end.toISOString(), timezone: "Asia/Karachi" },
    kpis: {
      mrr,
      receivedThisMonth: received,
      invoicedThisPeriod: invoiced,
      outstanding: safeFinanceInteger(balances[0]?.outstanding),
      overdue: safeFinanceInteger(balances[0]?.overdue),
      payingRestaurants: safeFinanceInteger(paying[0]?.count),
      trialsEndingSoon: safeFinanceInteger(trials[0]?.count),
      collectionRate: calculateCollectionRate(safeFinanceInteger(balances[0]?.maturedInvoicePaid), safeFinanceInteger(balances[0]?.maturedDue)),
      invoicedCount: safeFinanceInteger(monthInvoices[0]?.count),
    },
    statusMix: [
      { label: "Paid", value: safeFinanceInteger(statusTotals[0]?.paid) },
      { label: "Pending", value: safeFinanceInteger(statusTotals[0]?.pending) },
      { label: "Overdue", value: safeFinanceInteger(statusTotals[0]?.overdue) },
    ],
    trend: [...trend.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, values]) => ({ month, ...values })),
    cities: cityOptions,
    plans: planOptions,
  };
}

export type BillingInvoiceFilters = { page?: number; pageSize?: number; search?: string; city?: string; plan?: string; status?: string; from?: string; to?: string };

export async function getBillingInvoices(input: BillingInvoiceFilters = {}) {
  await requireSuperAdmin();
  const page = pageInput(input);
  const parsed = z.object({ search: z.string().max(100).optional(), city: z.string().max(120).optional(), plan: z.enum([...planSlugs, "all"]).default("all"), status: z.enum(["all", "draft", "pending", "partially_paid", "paid", "overdue", "waived", "cancelled"]).default("all"), from: dateKey.optional(), to: dateKey.optional() }).parse(input);
  validateDateRange(parsed.from, parsed.to);
  const filters = [parsed.city && parsed.city !== "all" ? eq(restaurants.citySlug, parsed.city) : undefined, parsed.plan !== "all" ? eq(billingInvoices.planSlug, parsed.plan) : undefined, parsed.from ? gte(billingInvoices.issuedAt, new Date(`${parsed.from}T00:00:00+05:00`)) : undefined, parsed.to ? lt(billingInvoices.issuedAt, new Date(`${parsed.to}T23:59:59.999+05:00`)) : undefined];
  const search = safeSearch(parsed.search).replace(/[\\%_]/g, "\\$&");
  const payTotals = paymentAggregate();
  const invoiceBalance = sql`(${billingInvoices.totalAmount} - coalesce(${payTotals.netPaid}::bigint, 0))`;
  const statusCondition = parsed.status === "all" ? undefined : parsed.status === "overdue"
    ? and(lt(billingInvoices.dueAt, new Date()), sql`${invoiceBalance} > 0`, sql`${billingInvoices.status} not in ('cancelled', 'waived', 'draft')`)
    : eq(billingInvoices.status, parsed.status);
  const searchCondition = search ? or(ilike(billingInvoices.invoiceNumber, `%${search}%`), ilike(restaurants.name, `%${search}%`), ilike(cities.name, `%${search}%`), sql`exists (select 1 from billing_payments bp where bp.invoice_id = ${billingInvoices.id} and bp.reference ilike ${`%${search}%`})`) : undefined;
  const where = and(...filters, statusCondition, searchCondition);
  const [rows, totalRows] = await Promise.all([
    db.select({ id: billingInvoices.id, invoiceNumber: billingInvoices.invoiceNumber, restaurantId: restaurants.id, restaurantName: restaurants.name, cityName: cities.name, citySlug: cities.slug, planSlug: billingInvoices.planSlug, planName: billingInvoices.planNameSnapshot, periodStart: billingInvoices.billingPeriodStart, periodEnd: billingInvoices.billingPeriodEnd, issuedAt: billingInvoices.issuedAt, dueAt: billingInvoices.dueAt, subscriptionAmount: billingInvoices.subscriptionAmount, setupFeeAmount: billingInvoices.setupFeeAmount, discountAmount: billingInvoices.discountAmount, totalAmount: billingInvoices.totalAmount, status: billingInvoices.status, amountPaid: sql<string>`coalesce(${payTotals.netPaid}, '0')` })
      .from(billingInvoices).innerJoin(restaurants, eq(restaurants.id, billingInvoices.restaurantId)).innerJoin(cities, eq(cities.slug, restaurants.citySlug)).leftJoin(payTotals, eq(payTotals.invoiceId, billingInvoices.id)).where(where).orderBy(desc(billingInvoices.dueAt), desc(billingInvoices.createdAt), desc(billingInvoices.id)).limit(page.pageSize).offset((page.page - 1) * page.pageSize),
    db.select({ total: sql<number>`count(*)::int` }).from(billingInvoices).innerJoin(restaurants, eq(restaurants.id, billingInvoices.restaurantId)).innerJoin(cities, eq(cities.slug, restaurants.citySlug)).leftJoin(payTotals, eq(payTotals.invoiceId, billingInvoices.id)).where(where),
  ]);
  const total = rows.length === 0 && page.page > 1 ? 0 : (totalRows[0]?.total ?? 0);
  return { rows: rows.map((row) => { const amountPaid = safeFinanceInteger(row.amountPaid); const balance = calculateBillingBalance(row.totalAmount, [{ amount: amountPaid, kind: "payment" }]); return { ...row, amountPaid, balance, displayStatus: displayInvoiceStatus(row.status, balance, row.dueAt) }; }), total: totalRows[0]?.total ?? total, page: page.page, pageSize: page.pageSize, pageCount: Math.max(1, Math.ceil((totalRows[0]?.total ?? 0) / page.pageSize)) };
}

export async function getBillingPayments(input: { page?: number; pageSize?: number; search?: string; city?: string; method?: string; from?: string; to?: string } = {}) {
  await requireSuperAdmin();
  const page = pageInput(input);
  const parsed = z.object({ search: z.string().max(100).optional(), city: z.string().max(120).optional(), method: z.enum(["all", ...methods]).default("all"), from: dateKey.optional(), to: dateKey.optional() }).parse(input);
  validateDateRange(parsed.from, parsed.to);
  const search = safeSearch(parsed.search).replace(/[\\%_]/g, "\\$&");
  const paymentStart = parsed.from ? new Date(`${parsed.from}T00:00:00+05:00`) : undefined;
  const paymentEnd = parsed.to ? new Date(new Date(`${parsed.to}T00:00:00+05:00`).getTime() + 86_400_000) : undefined;
  const where = and(parsed.city && parsed.city !== "all" ? eq(restaurants.citySlug, parsed.city) : undefined, parsed.method !== "all" ? eq(billingPayments.method, parsed.method) : undefined, paymentStart ? gte(billingPayments.paidAt, paymentStart) : undefined, paymentEnd ? lt(billingPayments.paidAt, paymentEnd) : undefined, search ? or(ilike(billingInvoices.invoiceNumber, `%${search}%`), ilike(restaurants.name, `%${search}%`), ilike(billingPayments.reference, `%${search}%`)) : undefined);
  const base = db.select({ id: billingPayments.id, kind: billingPayments.kind, invoiceId: billingInvoices.id, invoiceNumber: billingInvoices.invoiceNumber, restaurantName: restaurants.name, cityName: cities.name, amount: billingPayments.amount, method: billingPayments.method, paidAt: billingPayments.paidAt, reference: billingPayments.reference, note: billingPayments.note, recordedByName: platformAdmins.name, recordedAt: billingPayments.recordedAt })
    .from(billingPayments).innerJoin(billingInvoices, eq(billingInvoices.id, billingPayments.invoiceId)).innerJoin(restaurants, eq(restaurants.id, billingInvoices.restaurantId)).innerJoin(cities, eq(cities.slug, restaurants.citySlug)).leftJoin(platformAdmins, eq(platformAdmins.id, billingPayments.recordedBy));
  const [rows, totalRows] = await Promise.all([base.where(where).orderBy(desc(billingPayments.paidAt), desc(billingPayments.id)).limit(page.pageSize).offset((page.page - 1) * page.pageSize), db.select({ total: sql<number>`count(*)::int` }).from(billingPayments).innerJoin(billingInvoices, eq(billingInvoices.id, billingPayments.invoiceId)).innerJoin(restaurants, eq(restaurants.id, billingInvoices.restaurantId)).where(where)]);
  return { rows: rows.map((row) => ({ ...row, signedAmount: row.kind === "reversal" ? -row.amount : row.amount })), total: totalRows[0]?.total ?? 0, page: page.page, pageSize: page.pageSize, pageCount: Math.max(1, Math.ceil((totalRows[0]?.total ?? 0) / page.pageSize)) };
}

export async function getBillingInvoiceDetail(invoiceId: string) {
  await requireSuperAdmin();
  const id = z.string().uuid().parse(invoiceId);
  const [invoice] = await db.select({ id: billingInvoices.id, invoiceNumber: billingInvoices.invoiceNumber, restaurantId: restaurants.id, restaurantName: restaurants.name, cityName: cities.name, planSlug: billingInvoices.planSlug, planName: billingInvoices.planNameSnapshot, periodStart: billingInvoices.billingPeriodStart, periodEnd: billingInvoices.billingPeriodEnd, issuedAt: billingInvoices.issuedAt, dueAt: billingInvoices.dueAt, subscriptionAmount: billingInvoices.subscriptionAmount, setupFeeAmount: billingInvoices.setupFeeAmount, discountAmount: billingInvoices.discountAmount, totalAmount: billingInvoices.totalAmount, status: billingInvoices.status, note: billingInvoices.internalNote, createdByName: platformAdmins.name, closedBy: billingInvoices.closedBy, closeReason: billingInvoices.closeReason, closedAt: billingInvoices.closedAt })
    .from(billingInvoices).innerJoin(restaurants, eq(restaurants.id, billingInvoices.restaurantId)).innerJoin(cities, eq(cities.slug, restaurants.citySlug)).leftJoin(platformAdmins, eq(platformAdmins.id, billingInvoices.createdBy)).where(eq(billingInvoices.id, id)).limit(1);
  if (!invoice) return null;
  const [payments, audit] = await Promise.all([
    db.select({ id: billingPayments.id, kind: billingPayments.kind, reversalOfId: billingPayments.reversalOfId, amount: billingPayments.amount, method: billingPayments.method, paidAt: billingPayments.paidAt, reference: billingPayments.reference, note: billingPayments.note, recordedByName: platformAdmins.name, recordedAt: billingPayments.recordedAt })
      .from(billingPayments).leftJoin(platformAdmins, eq(platformAdmins.id, billingPayments.recordedBy)).where(eq(billingPayments.invoiceId, id)).orderBy(desc(billingPayments.paidAt), desc(billingPayments.id)),
    db.select({ action: billingAuditLog.action, reason: billingAuditLog.reason, details: billingAuditLog.details, createdAt: billingAuditLog.createdAt, actorName: platformAdmins.name }).from(billingAuditLog).leftJoin(platformAdmins, eq(platformAdmins.id, billingAuditLog.actorId)).where(eq(billingAuditLog.invoiceId, id)).orderBy(desc(billingAuditLog.createdAt)),
  ]);
  const paid = payments.reduce((sum, payment) => sum + (payment.kind === "reversal" ? -payment.amount : payment.amount), 0);
  const balance = calculateBillingBalance(invoice.totalAmount, payments.map((payment) => ({ amount: payment.amount, kind: payment.kind })));
  return { ...invoice, amountPaid: paid, balance, displayStatus: displayInvoiceStatus(invoice.status, balance, invoice.dueAt), payments, audit };
}

export async function getBillingSubscriptions(input: { page?: number; pageSize?: number; search?: string; city?: string; plan?: string; status?: string } = {}) {
  await requireSuperAdmin();
  const page = pageInput(input);
  const parsed = z.object({ search: z.string().max(100).optional(), city: z.string().max(120).optional(), plan: z.enum(["all", ...planSlugs]).default("all"), status: z.enum(["all", "trial", "active", "past_due", "cancelled", "unconfigured"]).default("all") }).parse(input);
  const search = safeSearch(parsed.search).replace(/[\\%_]/g, "\\$&");
  const effectiveStatus = sql<string>`case when ${restaurantSubscriptions.status} = 'trial' and ${restaurantSubscriptions.trialEndsAt} < now() then 'past_due' else ${restaurantSubscriptions.status}::text end`;
  const where = and(parsed.city && parsed.city !== "all" ? eq(restaurants.citySlug, parsed.city) : undefined, parsed.plan !== "all" ? sql`coalesce(${restaurantSubscriptions.planSlug}, ${restaurants.subscriptionTier}::text) = ${parsed.plan}` : undefined, parsed.status === "unconfigured" ? sql`${restaurantSubscriptions.id} IS NULL` : parsed.status !== "all" ? eq(effectiveStatus, parsed.status) : undefined, search ? or(ilike(restaurants.name, `%${search}%`), ilike(cities.name, `%${search}%`)) : undefined);
  const base = db.select({ restaurantId: restaurants.id, name: restaurants.name, city: cities.name, citySlug: cities.slug, restaurantPlanSlug: restaurants.subscriptionTier, subscriptionId: restaurantSubscriptions.id, planSlug: restaurantSubscriptions.planSlug, planName: billingPlans.name, monthlyPrice: sql<number>`coalesce(${restaurantSubscriptions.monthlyPriceOverride}, ${billingPlans.monthlyPrice})::int`, setupFeeOverride: restaurantSubscriptions.setupFeeOverride, setupFeeApplied: sql<boolean>`exists (select 1 from billing_invoices where restaurant_id = ${restaurants.id} and setup_fee_amount > 0 and status not in ('draft', 'cancelled', 'waived'))`, defaultSetupFee: billingPlans.setupFee, status: effectiveStatus, trialStartsAt: restaurantSubscriptions.trialStartsAt, trialEndsAt: restaurantSubscriptions.trialEndsAt, startedAt: restaurantSubscriptions.startedAt, nextBillingAt: restaurantSubscriptions.nextBillingAt, foundingPrice: restaurantSubscriptions.foundingPrice, firstMonthFree: restaurantSubscriptions.firstMonthFree })
    .from(restaurants).innerJoin(cities, eq(cities.slug, restaurants.citySlug)).leftJoin(restaurantSubscriptions, eq(restaurantSubscriptions.restaurantId, restaurants.id)).leftJoin(billingPlans, eq(billingPlans.slug, restaurantSubscriptions.planSlug));
  const [rows, totalRows, plans] = await Promise.all([base.where(where).orderBy(asc(restaurants.name), asc(restaurants.id)).limit(page.pageSize).offset((page.page - 1) * page.pageSize), db.select({ total: sql<number>`count(*)::int` }).from(restaurants).innerJoin(cities, eq(cities.slug, restaurants.citySlug)).leftJoin(restaurantSubscriptions, eq(restaurantSubscriptions.restaurantId, restaurants.id)).leftJoin(billingPlans, eq(billingPlans.slug, restaurantSubscriptions.planSlug)).where(where), db.select({ slug: billingPlans.slug, name: billingPlans.name, monthlyPrice: billingPlans.monthlyPrice, setupFee: billingPlans.setupFee, isActive: billingPlans.isActive }).from(billingPlans).orderBy(asc(billingPlans.name))]);
  return { rows: rows.map((row) => ({ ...row, status: row.status ?? "unconfigured", monthlyPrice: row.monthlyPrice ?? 0, setupFeeOverride: row.setupFeeOverride ?? null, setupFeeApplied: row.setupFeeApplied ?? false, defaultSetupFee: row.defaultSetupFee ?? 0, planSlug: row.planSlug ?? row.restaurantPlanSlug, planName: row.planName ?? row.restaurantPlanSlug })), total: totalRows[0]?.total ?? 0, page: page.page, pageSize: page.pageSize, pageCount: Math.max(1, Math.ceil((totalRows[0]?.total ?? 0) / page.pageSize)), plans };
}

export async function getBillingRestaurantOptions(searchInput = "") {
  await requireSuperAdmin();
  const search = safeSearch(z.string().max(100).parse(searchInput)).replace(/[\\%_]/g, "\\$&");
  return db.select({ id: restaurants.id, name: restaurants.name, city: cities.name, citySlug: cities.slug, planSlug: restaurantSubscriptions.planSlug, planName: billingPlans.name, monthlyPrice: sql<number>`coalesce(${restaurantSubscriptions.monthlyPriceOverride}, ${billingPlans.monthlyPrice})::int`, setupFee: sql<number>`case when exists (select 1 from billing_invoices where restaurant_id = ${restaurants.id} and setup_fee_amount > 0 and status not in ('draft', 'cancelled', 'waived')) then 0 else coalesce(${restaurantSubscriptions.setupFeeOverride}, ${billingPlans.setupFee})::int end`, firstMonthFree: restaurantSubscriptions.firstMonthFree, firstMonthFreeApplied: restaurantSubscriptions.firstMonthFreeApplied })
    .from(restaurants).innerJoin(cities, eq(cities.slug, restaurants.citySlug)).innerJoin(restaurantSubscriptions, eq(restaurantSubscriptions.restaurantId, restaurants.id)).innerJoin(billingPlans, eq(billingPlans.slug, restaurantSubscriptions.planSlug))
    .where(and(inArray(restaurantSubscriptions.status, ["active", "past_due"]), search ? ilike(restaurants.name, `%${search}%`) : undefined)).orderBy(asc(restaurants.name)).limit(50);
}

export async function updateBillingPlan(input: { slug: string; name: string; monthlyPrice: number; setupFee: number; isActive: boolean }) {
  const actor = await requireSuperAdmin(); await checkWrite(actor.id);
  const parsed = z.object({ slug: z.enum(planSlugs), name: z.string().trim().min(1).max(80), monthlyPrice: positiveAmount, setupFee: positiveAmount, isActive: z.boolean() }).parse(input);
  const [before] = await db.select().from(billingPlans).where(eq(billingPlans.slug, parsed.slug)).limit(1);
  if (!before) throw new Error("Billing plan not found.");
  await db.transaction(async (tx) => {
    await tx.update(billingPlans).set({ name: parsed.name, monthlyPrice: parsed.monthlyPrice, setupFee: parsed.setupFee, isActive: parsed.isActive, updatedAt: new Date() }).where(eq(billingPlans.slug, parsed.slug));
    await tx.insert(activityLog).values({ action: "platform.billing.plan_updated", targetType: "billing_plan", targetId: parsed.slug, metadata: { actorPlatformAdminId: actor.id, before: { name: before.name, monthlyPrice: before.monthlyPrice, setupFee: before.setupFee, isActive: before.isActive }, after: parsed } });
  });
  revalidatePath(BILLING_PATH); return { success: true };
}

export async function updateRestaurantSubscription(input: { restaurantId: string; planSlug: string; status: string; monthlyPriceOverride?: number | null; setupFeeOverride?: number | null; trialStartsAt?: string | null; trialEndsAt?: string | null; startedAt?: string | null; nextBillingAt?: string | null; firstMonthFree: boolean; foundingPrice: boolean }) {
  const actor = await requireSuperAdmin(); await checkWrite(actor.id);
  const parsed = z.object({ restaurantId: z.string().uuid(), planSlug: z.enum(planSlugs), status: z.enum(billingSubscriptionStatusEnum.enumValues), monthlyPriceOverride: positiveAmount.nullable().optional(), setupFeeOverride: positiveAmount.nullable().optional(), trialStartsAt: dateTime.nullable().optional(), trialEndsAt: dateTime.nullable().optional(), startedAt: dateTime.nullable().optional(), nextBillingAt: dateTime.nullable().optional(), firstMonthFree: z.boolean(), foundingPrice: z.boolean() }).parse(input);
  const plan = await db.query.billingPlans.findFirst({ where: eq(billingPlans.slug, parsed.planSlug) });
  if (!plan || !plan.isActive) throw new Error("Choose an active billing plan.");
  const asDate = (value: string | null | undefined) => value ? new Date(value) : null;
  const trialStart = asDate(parsed.trialStartsAt); const trialEnd = asDate(parsed.trialEndsAt);
  if (parsed.status === "trial" && (!trialStart || !trialEnd || trialEnd <= trialStart)) throw new Error("A trial needs a valid start date and an end date after it.");
  const now = new Date();
  const [restaurant] = await db.select({ id: restaurants.id, subscriptionTier: restaurants.subscriptionTier }).from(restaurants).where(eq(restaurants.id, parsed.restaurantId)).limit(1);
  if (!restaurant) throw new Error("Restaurant not found.");
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(restaurantSubscriptions).where(eq(restaurantSubscriptions.restaurantId, parsed.restaurantId)).limit(1);
    const enteringCommercialService = (parsed.status === "active" || parsed.status === "trial") && before?.status !== "active" && before?.status !== "trial";
    const partnerTerms = legalDocumentByKey["restaurant-terms"];
    if (enteringCommercialService && partnerTerms && getPublishedAcceptanceKeys("restaurant_admin").includes("restaurant-terms")) {
      const [acceptance] = await tx.select({ id: legalAcceptances.id }).from(legalAcceptances).where(and(
        eq(legalAcceptances.restaurantId, parsed.restaurantId),
        eq(legalAcceptances.documentKey, "restaurant-terms"),
        eq(legalAcceptances.documentVersion, partnerTerms.version),
        eq(legalAcceptances.contentHash, legalDocumentHash(partnerTerms)),
        eq(legalAcceptances.context, "restaurant_admin"),
        eq(legalAcceptances.action, "accepted"),
      )).limit(1);
      if (!acceptance) throw new Error("The restaurant administrator must accept the current Restaurant Partner Terms before subscription activation.");
    }
    const values = { planSlug: parsed.planSlug, status: parsed.status, monthlyPriceOverride: parsed.monthlyPriceOverride ?? null, setupFeeOverride: parsed.setupFeeOverride ?? null, trialStartsAt: trialStart, trialEndsAt: trialEnd, startedAt: asDate(parsed.startedAt), nextBillingAt: asDate(parsed.nextBillingAt), firstMonthFree: parsed.firstMonthFree, foundingPrice: parsed.foundingPrice, updatedAt: now };
    await tx.insert(restaurantSubscriptions).values({ restaurantId: parsed.restaurantId, ...values }).onConflictDoUpdate({ target: restaurantSubscriptions.restaurantId, set: values });
    await tx.insert(activityLog).values({ action: "platform.billing.subscription_updated", targetType: "restaurant_subscription", targetId: parsed.restaurantId, metadata: { actorPlatformAdminId: actor.id, before: before ?? null, after: values } });
  });
  revalidatePath(BILLING_PATH); revalidatePath(`/super-admin/restaurants/${parsed.restaurantId}`); return { success: true };
}

export async function updateRestaurantSetupFeeOverride(input: { restaurantId: string; setupFeeOverride: number | null }) {
  const actor = await requireSuperAdmin();
  await checkWrite(actor.id);
  const parsed = z.object({ restaurantId: z.string().uuid(), setupFeeOverride: positiveAmount.nullable() }).parse(input);
  await db.transaction(async (tx) => {
    const [subscription] = await tx.select().from(restaurantSubscriptions)
      .where(eq(restaurantSubscriptions.restaurantId, parsed.restaurantId)).limit(1).for("update");
    if (!subscription) throw new Error("Set up this restaurant's subscription before changing its setup fee.");
    await tx.update(restaurantSubscriptions).set({ setupFeeOverride: parsed.setupFeeOverride, updatedAt: new Date() })
      .where(eq(restaurantSubscriptions.restaurantId, parsed.restaurantId));
    await tx.insert(activityLog).values({
      action: "platform.billing.setup_fee_override_updated",
      targetType: "restaurant_subscription",
      targetId: parsed.restaurantId,
      metadata: { actorPlatformAdminId: actor.id, before: subscription.setupFeeOverride, after: parsed.setupFeeOverride },
    });
  });
  revalidatePath(BILLING_PATH);
  revalidatePath(`/super-admin/restaurants/${parsed.restaurantId}`);
  return { success: true };
}

export async function createBillingInvoice(input: { restaurantId: string; periodStart: string; periodEnd: string; dueAt: string; discountAmount: number; internalNote?: string }) {
  const actor = await requireSuperAdmin(); await checkWrite(actor.id);
  const parsed = z.object({ restaurantId: z.string().uuid(), periodStart: dateKey, periodEnd: dateKey, dueAt: dateTime, discountAmount: positiveAmount, internalNote: z.string().trim().max(1000).optional() }).parse(input);
  if (parsed.periodEnd <= parsed.periodStart) throw new Error("Billing period end must be after its start.");
  const now = new Date(); const dueAt = new Date(parsed.dueAt);
  if (dueAt <= now) throw new Error("Choose a due date in the future.");
  const invoiceNumber = `EATS-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${randomUUID().slice(0, 8).toUpperCase()}`;
  try {
    return await db.transaction(async (tx) => {
      const [snapshot] = await tx.select({ planSlug: restaurantSubscriptions.planSlug, planName: billingPlans.name, monthlyPrice: sql<number>`coalesce(${restaurantSubscriptions.monthlyPriceOverride}, ${billingPlans.monthlyPrice})::int`, setupFeeOverride: restaurantSubscriptions.setupFeeOverride, defaultSetupFee: billingPlans.setupFee, status: restaurantSubscriptions.status, firstMonthFree: restaurantSubscriptions.firstMonthFree, firstMonthFreeApplied: restaurantSubscriptions.firstMonthFreeApplied })
        .from(restaurantSubscriptions).innerJoin(billingPlans, eq(billingPlans.slug, restaurantSubscriptions.planSlug)).where(eq(restaurantSubscriptions.restaurantId, parsed.restaurantId)).limit(1).for("update");
      if (!snapshot) throw new Error("Set up this restaurant's subscription before creating an invoice.");
      if (snapshot.status !== "active" && snapshot.status !== "past_due") throw new Error("Only active paid subscriptions can be invoiced.");
      const [priorSetupFeeInvoice] = await tx.select({ id: billingInvoices.id }).from(billingInvoices)
        .where(and(eq(billingInvoices.restaurantId, parsed.restaurantId), gt(billingInvoices.setupFeeAmount, 0), notInArray(billingInvoices.status, ["draft", "cancelled", "waived"]))).limit(1);
      const setupFee = priorSetupFeeInvoice ? 0 : snapshot.setupFeeOverride ?? snapshot.defaultSetupFee;
      const appliedFreeMonth = snapshot.firstMonthFree && !snapshot.firstMonthFreeApplied ? snapshot.monthlyPrice : 0;
      const discount = parsed.discountAmount + appliedFreeMonth;
      if (!Number.isSafeInteger(discount)) throw new Error("Discount exceeds the supported safe integer range.");
      const totalAmount = calculateInvoiceTotal(snapshot.monthlyPrice, setupFee, discount);
      if (totalAmount > 2_147_483_647 || discount > 2_147_483_647) throw new Error("Invoice amount exceeds the supported PKR limit.");
      const [invoice] = await tx.insert(billingInvoices).values({ invoiceNumber, restaurantId: parsed.restaurantId, planSlug: snapshot.planSlug, planNameSnapshot: snapshot.planName, billingPeriodStart: parsed.periodStart, billingPeriodEnd: parsed.periodEnd, dueAt, subscriptionAmount: snapshot.monthlyPrice, setupFeeAmount: setupFee, discountAmount: discount, totalAmount, status: "pending", internalNote: parsed.internalNote || null, createdBy: actor.id }).returning({ id: billingInvoices.id, invoiceNumber: billingInvoices.invoiceNumber });
      await tx.insert(billingAuditLog).values({ restaurantId: parsed.restaurantId, invoiceId: invoice.id, actorId: actor.id, action: "invoice.created", details: { invoiceNumber, planName: snapshot.planName, subscriptionAmount: snapshot.monthlyPrice, setupFeeAmount: setupFee, discountAmount: discount, totalAmount, periodStart: parsed.periodStart, periodEnd: parsed.periodEnd } });
      await tx.insert(activityLog).values({ action: "platform.billing.invoice_created", targetType: "billing_invoice", targetId: invoice.id, metadata: { actorPlatformAdminId: actor.id, restaurantId: parsed.restaurantId, invoiceNumber, totalAmount } });
      if (appliedFreeMonth > 0 || setupFee > 0) await tx.update(restaurantSubscriptions).set({ ...(appliedFreeMonth > 0 ? { firstMonthFreeApplied: true } : {}), ...(setupFee > 0 ? { setupFeeApplied: true } : {}), updatedAt: now }).where(eq(restaurantSubscriptions.restaurantId, parsed.restaurantId));
      return { success: true, ...invoice };
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("billing_invoices_restaurant_period_unique")) throw new Error("An invoice already exists for this restaurant and billing period.");
    throw error;
  } finally { revalidatePath(BILLING_PATH); }
}

export async function recordBillingPayment(input: { invoiceId: string; amount: number; method: string; paidAt: string; reference?: string; note?: string; idempotencyKey: string }) {
  const actor = await requireSuperAdmin(); await checkWrite(actor.id);
  const parsed = z.object({ invoiceId: z.string().uuid(), amount: positiveAmount.refine((amount) => amount > 0, "Enter a payment amount greater than zero."), method: z.enum(methods), paidAt: dateTime, reference: z.string().trim().max(100).optional(), note: z.string().trim().max(500).optional(), idempotencyKey: z.string().uuid() }).parse(input);
  if (parsed.method !== "cash" && !parsed.reference) throw new Error("Add the transfer or transaction reference for this payment method.");
  const paidAt = new Date(parsed.paidAt);
  const outcome = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`billing-idempotency:${parsed.idempotencyKey}`}))`);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`billing-invoice:${parsed.invoiceId}`}))`);
    const [replayed] = await tx.select().from(billingPayments).where(eq(billingPayments.idempotencyKey, parsed.idempotencyKey)).limit(1);
    if (replayed) {
      if (replayed.kind !== "payment" || replayed.invoiceId !== parsed.invoiceId || replayed.amount !== parsed.amount || replayed.method !== parsed.method || replayed.paidAt.getTime() !== paidAt.getTime() || replayed.reference !== (parsed.reference || null) || replayed.note !== (parsed.note || null)) throw new Error("This payment retry key was already used for a different payment.");
      return { paymentId: replayed.id, replayed: true };
    }
    const [invoice] = await tx.select().from(billingInvoices).where(eq(billingInvoices.id, parsed.invoiceId)).limit(1).for("update");
    if (!invoice || invoice.status === "cancelled" || invoice.status === "waived" || invoice.status === "draft") throw new Error("This invoice is not eligible for payment.");
    if (invoice.status === "paid") throw new Error("This invoice has already been paid.");
    validateBillingPaymentDate(paidAt, invoice.issuedAt);
    const existing = await tx.select({ kind: billingPayments.kind, amount: billingPayments.amount }).from(billingPayments).where(eq(billingPayments.invoiceId, invoice.id));
    const balance = calculateBillingBalance(invoice.totalAmount, existing);
    if (parsed.amount > balance) throw new Error(`Payment amount cannot exceed the remaining balance of PKR ${balance.toLocaleString("en-PK")}.`);
    const [payment] = await tx.insert(billingPayments).values({ invoiceId: invoice.id, amount: parsed.amount, method: parsed.method, paidAt, reference: parsed.reference || null, note: parsed.note || null, idempotencyKey: parsed.idempotencyKey, recordedBy: actor.id }).returning({ id: billingPayments.id });
    const newBalance = balance - parsed.amount;
    await tx.update(billingInvoices).set({ status: newBalance === 0 ? "paid" : "partially_paid" }).where(eq(billingInvoices.id, invoice.id));
    await tx.insert(billingAuditLog).values({ restaurantId: invoice.restaurantId, invoiceId: invoice.id, actorId: actor.id, action: "payment.recorded", details: { paymentId: payment.id, amount: parsed.amount, method: parsed.method, reference: parsed.reference || null, balanceAfter: newBalance } });
    await tx.insert(activityLog).values({ action: "platform.billing.payment_recorded", targetType: "billing_invoice", targetId: invoice.id, metadata: { actorPlatformAdminId: actor.id, paymentId: payment.id, amount: parsed.amount, method: parsed.method, idempotencyKey: parsed.idempotencyKey } });
    return { paymentId: payment.id, replayed: false };
  });
  revalidateSubscriptionRevenueSurfaces(); return { success: true, ...outcome };
}

export async function reverseBillingPayment(input: { paymentId: string; reason: string; idempotencyKey: string }) {
  const actor = await requireSuperAdmin(); await checkWrite(actor.id);
  const parsed = z.object({ paymentId: z.string().uuid(), reason: z.string().trim().min(5).max(500), idempotencyKey: z.string().uuid() }).parse(input);
  const outcome = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`billing-idempotency:${parsed.idempotencyKey}`}))`);
    const [existingByKey] = await tx.select().from(billingPayments).where(eq(billingPayments.idempotencyKey, parsed.idempotencyKey)).limit(1);
    if (existingByKey) {
      if (existingByKey.kind !== "reversal" || existingByKey.reversalOfId !== parsed.paymentId || existingByKey.note !== `Reversal: ${parsed.reason}`) throw new Error("This correction retry key was already used for a different action.");
      return { replayed: true, reversalId: existingByKey.id };
    }
    const [target] = await tx.select({ invoiceId: billingPayments.invoiceId }).from(billingPayments).where(and(eq(billingPayments.id, parsed.paymentId), eq(billingPayments.kind, "payment"))).limit(1);
    if (!target) throw new Error("Payment not found.");
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`billing-invoice:${target.invoiceId}`}))`);
    const [invoice] = await tx.select().from(billingInvoices).where(eq(billingInvoices.id, target.invoiceId)).limit(1).for("update");
    if (!invoice || invoice.status === "waived" || invoice.status === "cancelled") throw new Error("This invoice cannot accept a payment correction.");
    const [original] = await tx.select().from(billingPayments).where(and(eq(billingPayments.id, parsed.paymentId), eq(billingPayments.kind, "payment"))).limit(1).for("update");
    if (!original) throw new Error("Payment not found.");
    const reversals = await tx.select({ amount: sql<string>`coalesce(sum(${billingPayments.amount}), 0)::text` }).from(billingPayments).where(and(eq(billingPayments.reversalOfId, original.id), eq(billingPayments.kind, "reversal")));
    const remaining = original.amount - safeFinanceInteger(reversals[0]?.amount);
    if (remaining <= 0) throw new Error("This payment has already been fully reversed.");
    const [reversal] = await tx.insert(billingPayments).values({ invoiceId: original.invoiceId, kind: "reversal", reversalOfId: original.id, amount: remaining, method: original.method, paidAt: new Date(), reference: original.reference, note: `Reversal: ${parsed.reason}`, idempotencyKey: parsed.idempotencyKey, recordedBy: actor.id }).returning({ id: billingPayments.id });
    const payments = await tx.select({ kind: billingPayments.kind, amount: billingPayments.amount }).from(billingPayments).where(eq(billingPayments.invoiceId, invoice.id));
    const balance = calculateBillingBalance(invoice.totalAmount, payments);
    await tx.update(billingInvoices).set({ status: balance === 0 ? "paid" : balance < invoice.totalAmount ? "partially_paid" : "pending" }).where(eq(billingInvoices.id, invoice.id));
    await tx.insert(billingAuditLog).values({ restaurantId: invoice.restaurantId, invoiceId: invoice.id, actorId: actor.id, action: "payment.reversed", reason: parsed.reason, details: { originalPaymentId: original.id, reversalPaymentId: reversal.id, amount: remaining, balanceAfter: balance } });
    await tx.insert(activityLog).values({ action: "platform.billing.payment_reversed", targetType: "billing_invoice", targetId: invoice.id, metadata: { actorPlatformAdminId: actor.id, originalPaymentId: original.id, reversalPaymentId: reversal.id, amount: remaining, reason: parsed.reason } });
    return { replayed: false, reversalId: reversal.id };
  });
  revalidateSubscriptionRevenueSurfaces(); return { success: true, ...outcome };
}

export async function closeBillingInvoice(input: { invoiceId: string; action: "waive" | "cancel"; reason: string }) {
  const actor = await requireSuperAdmin(); await checkWrite(actor.id);
  const parsed = z.object({ invoiceId: z.string().uuid(), action: z.enum(["waive", "cancel"]), reason: z.string().trim().min(5).max(500) }).parse(input);
  await db.transaction(async (tx) => {
    const [invoiceContext] = await tx.select({ restaurantId: billingInvoices.restaurantId }).from(billingInvoices).where(eq(billingInvoices.id, parsed.invoiceId)).limit(1);
    if (!invoiceContext) throw new Error("Invoice not found.");
    // Invoice creation locks the subscription first. Keep the same lock order
    // here so cancelling an invoice cannot race with the next invoice issue.
    await tx.select({ id: restaurantSubscriptions.id }).from(restaurantSubscriptions).where(eq(restaurantSubscriptions.restaurantId, invoiceContext.restaurantId)).limit(1).for("update");
    const [invoice] = await tx.select().from(billingInvoices).where(eq(billingInvoices.id, parsed.invoiceId)).limit(1).for("update");
    if (!invoice || invoice.status === "paid" || invoice.status === "cancelled" || invoice.status === "waived") throw new Error("This invoice cannot be changed in its current state.");
    if (parsed.action === "cancel") {
      const payments = await tx.select({ kind: billingPayments.kind, amount: billingPayments.amount }).from(billingPayments).where(eq(billingPayments.invoiceId, invoice.id));
      const remainingBalance = calculateBillingBalance(invoice.totalAmount, payments);
      if (remainingBalance !== invoice.totalAmount) throw new Error("An invoice with a net payment cannot be cancelled. Reverse the payment first or waive the remaining balance.");
    }
    const newStatus = parsed.action === "waive" ? "waived" : "cancelled";
    await tx.update(billingInvoices).set({ status: newStatus, closedBy: actor.id, closedAt: new Date(), closeReason: parsed.reason }).where(eq(billingInvoices.id, invoice.id));
    if (parsed.action === "cancel" && invoice.setupFeeAmount > 0) {
      const [anotherIssuedSetupFee] = await tx.select({ id: billingInvoices.id }).from(billingInvoices)
        .where(and(eq(billingInvoices.restaurantId, invoice.restaurantId), ne(billingInvoices.id, invoice.id), gt(billingInvoices.setupFeeAmount, 0), notInArray(billingInvoices.status, ["draft", "cancelled", "waived"]))).limit(1);
      await tx.update(restaurantSubscriptions).set({ setupFeeApplied: Boolean(anotherIssuedSetupFee), updatedAt: new Date() }).where(eq(restaurantSubscriptions.restaurantId, invoice.restaurantId));
    }
    const actionName = parsed.action === "waive" ? "waived" : "cancelled";
    await tx.insert(billingAuditLog).values({ restaurantId: invoice.restaurantId, invoiceId: invoice.id, actorId: actor.id, action: `invoice.${actionName}`, reason: parsed.reason });
    await tx.insert(activityLog).values({ action: `platform.billing.invoice_${actionName}`, targetType: "billing_invoice", targetId: invoice.id, metadata: { actorPlatformAdminId: actor.id, reason: parsed.reason, invoiceNumber: invoice.invoiceNumber } });
  });
  revalidatePath(BILLING_PATH); return { success: true };
}

export async function getBillingReport(input: BillingInvoiceFilters = {}) {
  const actor = await requireSuperAdmin();
  await checkWrite(actor.id);
  const invoices = await getBillingInvoices({ ...input, page: 1, pageSize: 100 });
  if (invoices.total > 100) throw new Error("Narrow the report filters to 100 invoices or fewer.");
  return invoices;
}
