"use server";

import { and, asc, desc, eq, gte, ilike, inArray, lt, sql, sum, type SQL } from "drizzle-orm";
import { db } from "@/database/db";
import { cities, financialEvents, orders, restaurants, tenantBillingLedger } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { exactAverage, percentageChange, resolveFinancePeriod, safeFinanceInteger, type FinanceRange } from "@/lib/super-admin/finance";

async function requireSuperAdmin() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized");
}

const money = (field: SQL) => sql<string>`coalesce(${sum(field)}, 0)::text`;
const integerCount = (field: SQL) => sql<string>`count(${field})::text`;
const periods = ["today", "yesterday", "7d", "30d", "this_month", "last_month", "90d", "this_year", "custom"] as const;

export type RevenueFilters = {
  range?: FinanceRange;
  from?: string;
  to?: string;
  city?: string;
  restaurant?: string;
  plan?: "starter" | "pro" | "enterprise" | "all";
  paymentMethod?: string | "all";
  fulfillment?: "delivery" | "pickup" | "dine_in" | "all";
};

function validateFilters(input: RevenueFilters) {
  const range = periods.includes(input.range ?? "30d") ? (input.range ?? "30d") : "30d";
  const city = input.city?.trim().slice(0, 100) || "";
  const restaurant = input.restaurant?.trim().slice(0, 100) || "";
  const plan = ["starter", "pro", "enterprise", "all"].includes(input.plan ?? "all") ? input.plan ?? "all" : "all";
  const methods = ["COD", "Cash", "Card", "JazzCash", "EasyPaisa", "Bank"] as const;
  const paymentMethod = methods.find((method) => method === input.paymentMethod) ?? "all";
  const fulfillment = ["delivery", "pickup", "dine_in", "all"].includes(input.fulfillment ?? "all") ? input.fulfillment ?? "all" : "all";
  return { range, from: input.from, to: input.to, city, restaurant, plan, paymentMethod, fulfillment } as const;
}

function orderFilters(start: Date, end: Date, filters: ReturnType<typeof validateFilters>): SQL[] {
  const clauses: SQL[] = [eq(orders.status, "delivered"), gte(orders.createdAt, start), lt(orders.createdAt, end)];
  if (filters.city) clauses.push(eq(restaurants.citySlug, filters.city));
  if (filters.restaurant) clauses.push(ilike(restaurants.name, `%${filters.restaurant.replace(/[\\%_]/g, "\\$&")}%`));
  if (filters.plan !== "all") clauses.push(eq(restaurants.subscriptionTier, filters.plan));
  if (filters.paymentMethod !== "all") clauses.push(eq(orders.paymentMethod, filters.paymentMethod));
  if (filters.fulfillment !== "all") clauses.push(eq(orders.orderType, filters.fulfillment));
  return clauses;
}

function platformLedgerFilters(start: Date, end: Date, filters: ReturnType<typeof validateFilters>): SQL[] {
  const clauses: SQL[] = [gte(tenantBillingLedger.createdAt, start), lt(tenantBillingLedger.createdAt, end), lt(tenantBillingLedger.amount, 0), sql`${tenantBillingLedger.entryType} in ('commission', 'fixed_fee')`];
  if (filters.city) clauses.push(eq(restaurants.citySlug, filters.city));
  if (filters.restaurant) clauses.push(ilike(restaurants.name, `%${filters.restaurant.replace(/[\\%_]/g, "\\$&")}%`));
  if (filters.plan !== "all") clauses.push(eq(restaurants.subscriptionTier, filters.plan));
  if (filters.paymentMethod !== "all") clauses.push(eq(orders.paymentMethod, filters.paymentMethod));
  if (filters.fulfillment !== "all") clauses.push(eq(orders.orderType, filters.fulfillment));
  return clauses;
}

function eventFilters(start: Date, end: Date, filters: ReturnType<typeof validateFilters>, eventTypes?: readonly ("payment" | "refund" | "adjustment")[]): SQL[] {
  const clauses: SQL[] = [gte(financialEvents.recordedAt, start), lt(financialEvents.recordedAt, end)];
  if (filters.city) clauses.push(eq(restaurants.citySlug, filters.city));
  if (filters.restaurant) clauses.push(ilike(restaurants.name, `%${filters.restaurant.replace(/[\\%_]/g, "\\$&")}%`));
  if (filters.plan !== "all") clauses.push(eq(restaurants.subscriptionTier, filters.plan));
  if (filters.paymentMethod !== "all") clauses.push(eq(financialEvents.paymentMethod, filters.paymentMethod));
  if (eventTypes) clauses.push(inArray(financialEvents.type, [...eventTypes]));
  return clauses;
}

const trendBucket = (range: FinanceRange, spanDays: number) => {
  if (range === "today") return "hour";
  if (range === "this_year" || range === "last_month") return "month";
  if (range === "90d" || spanDays > 90) return "week";
  return "day";
};

export async function getPlatformRevenueStats(input: RevenueFilters = {}) {
  await requireSuperAdmin();
  const filters = validateFilters(input);
  const period = resolveFinancePeriod(filters.range, filters.from, filters.to);
  const spanDays = Math.ceil((period.end.getTime() - period.start.getTime()) / 86_400_000);
  const bucket = trendBucket(filters.range, spanDays);

  const aggregateOrders = async (start: Date, end: Date) => {
    const rows = await db.select({
      gmv: money(sql`${orders.totalAmount}`),
      orders: integerCount(sql`${orders.id}`),
      restaurants: sql<string>`count(distinct ${restaurants.id}) filter (where ${restaurants.isActive})::text`,
    }).from(orders).innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
      .where(and(...orderFilters(start, end, filters)));
    const row = rows[0];
    return { gmv: safeFinanceInteger(row?.gmv), orders: safeFinanceInteger(row?.orders), restaurants: safeFinanceInteger(row?.restaurants) };
  };
  const aggregateRevenue = async (start: Date, end: Date) => {
    const rows = await db.select({ revenue: sql<string>`coalesce(sum(-${tenantBillingLedger.amount}), 0)::text` })
      .from(tenantBillingLedger).innerJoin(restaurants, eq(restaurants.id, tenantBillingLedger.restaurantId))
      .leftJoin(orders, eq(orders.id, tenantBillingLedger.orderId))
      .where(and(...platformLedgerFilters(start, end, filters)));
    return safeFinanceInteger(rows[0]?.revenue);
  };

  const [current, previous, currentRevenue, previousRevenue, eventTotals, trendOrders, trendRevenue, restaurantRows, cityRows, cityRevenueRows, paymentRows, fulfillmentRows, cityOptions, legacyPaidRows, deliveredMissingFeeRows] = await Promise.all([
    aggregateOrders(period.start, period.end),
    aggregateOrders(period.previousStart, period.previousEnd),
    aggregateRevenue(period.start, period.end),
    aggregateRevenue(period.previousStart, period.previousEnd),
    db.select({ type: financialEvents.type, direction: financialEvents.direction, amount: sql<string>`coalesce(sum(${financialEvents.amount}), 0)::text`, count: integerCount(sql`${financialEvents.id}`) })
      .from(financialEvents).innerJoin(restaurants, eq(restaurants.id, financialEvents.restaurantId))
      .where(and(...eventFilters(period.start, period.end, filters))).groupBy(financialEvents.type, financialEvents.direction),
    db.select({ bucket: sql<string>`to_char(date_trunc(${sql.raw(`'${bucket}'`)}, ${orders.createdAt} + interval '5 hours'), 'YYYY-MM-DD HH24:MI:SS')`, gmv: money(sql`${orders.totalAmount}`), orders: integerCount(sql`${orders.id}`) })
      .from(orders).innerJoin(restaurants, eq(restaurants.id, orders.restaurantId)).where(and(...orderFilters(period.start, period.end, filters)))
      .groupBy(sql`date_trunc(${sql.raw(`'${bucket}'`)}, ${orders.createdAt} + interval '5 hours')`).orderBy(asc(sql`date_trunc(${sql.raw(`'${bucket}'`)}, ${orders.createdAt} + interval '5 hours')`)),
    db.select({ bucket: sql<string>`to_char(date_trunc(${sql.raw(`'${bucket}'`)}, ${tenantBillingLedger.createdAt} + interval '5 hours'), 'YYYY-MM-DD HH24:MI:SS')`, revenue: sql<string>`coalesce(sum(-${tenantBillingLedger.amount}), 0)::text` })
      .from(tenantBillingLedger).innerJoin(restaurants, eq(restaurants.id, tenantBillingLedger.restaurantId)).leftJoin(orders, eq(orders.id, tenantBillingLedger.orderId))
      .where(and(...platformLedgerFilters(period.start, period.end, filters)))
      .groupBy(sql`date_trunc(${sql.raw(`'${bucket}'`)}, ${tenantBillingLedger.createdAt} + interval '5 hours')`).orderBy(asc(sql`date_trunc(${sql.raw(`'${bucket}'`)}, ${tenantBillingLedger.createdAt} + interval '5 hours')`)),
    db.select({ id: restaurants.id, name: restaurants.name, city: cities.name, gmv: money(sql`${orders.totalAmount}`), orderCount: integerCount(sql`${orders.id}`), platformRevenue: sql<string>`'0'` })
      .from(orders).innerJoin(restaurants, eq(restaurants.id, orders.restaurantId)).innerJoin(cities, eq(cities.slug, restaurants.citySlug))
      .where(and(...orderFilters(period.start, period.end, filters))).groupBy(restaurants.id, restaurants.name, cities.name)
      .orderBy(desc(sql`sum(${orders.totalAmount})`)).limit(10),
    db.select({ city: cities.name, citySlug: cities.slug, gmv: money(sql`${orders.totalAmount}`), orderCount: integerCount(sql`${orders.id}`), restaurantCount: sql<string>`count(distinct ${orders.restaurantId}) filter (where ${restaurants.isActive})::text`, platformRevenue: sql<string>`'0'` })
      .from(orders).innerJoin(restaurants, eq(restaurants.id, orders.restaurantId)).innerJoin(cities, eq(cities.slug, restaurants.citySlug))
      .where(and(...orderFilters(period.start, period.end, filters))).groupBy(cities.name, cities.slug).orderBy(desc(sql`sum(${orders.totalAmount})`)).limit(10),
    db.select({ citySlug: restaurants.citySlug, revenue: sql<string>`coalesce(sum(-${tenantBillingLedger.amount}), 0)::text` })
      .from(tenantBillingLedger).innerJoin(restaurants, eq(restaurants.id, tenantBillingLedger.restaurantId)).leftJoin(orders, eq(orders.id, tenantBillingLedger.orderId))
      .innerJoin(cities, eq(cities.slug, restaurants.citySlug)).where(and(...platformLedgerFilters(period.start, period.end, filters)))
      .groupBy(restaurants.citySlug),
    db.select({ method: financialEvents.paymentMethod, count: integerCount(sql`${financialEvents.id}`), amount: sql<string>`coalesce(sum(${financialEvents.amount}), 0)::text`, sharePct: sql<string>`coalesce(round(sum(${financialEvents.amount}) * 100.0 / nullif(sum(sum(${financialEvents.amount})) over (), 0), 1), 0)::text` })
      .from(financialEvents).innerJoin(restaurants, eq(restaurants.id, financialEvents.restaurantId))
      .where(and(...eventFilters(period.start, period.end, filters, ["payment"]), eq(financialEvents.direction, "in"))).groupBy(financialEvents.paymentMethod).orderBy(desc(sql`sum(${financialEvents.amount})`)),
    db.select({ type: orders.orderType, count: integerCount(sql`${orders.id}`), gmv: money(sql`${orders.totalAmount}`) })
      .from(orders).innerJoin(restaurants, eq(restaurants.id, orders.restaurantId)).where(and(...orderFilters(period.start, period.end, filters))).groupBy(orders.orderType),
    db.select({ name: cities.name, slug: cities.slug }).from(cities).where(eq(cities.isActive, true)).orderBy(asc(cities.name)),
    db.select({ count: sql<string>`count(*)::text` }).from(orders).innerJoin(restaurants, eq(restaurants.id, orders.restaurantId)).where(and(gte(orders.createdAt, period.start), lt(orders.createdAt, period.end), sql`${orders.paymentStatus} in ('paid', 'collected_by_rider', 'refunded')`, sql`not exists (select 1 from financial_events fe where fe.order_id = ${orders.id} and fe.restaurant_id = ${orders.restaurantId} and fe.type = 'payment')`, filters.city ? eq(restaurants.citySlug, filters.city) : undefined, filters.restaurant ? ilike(restaurants.name, `%${filters.restaurant}%`) : undefined, filters.plan !== "all" ? eq(restaurants.subscriptionTier, filters.plan) : undefined, filters.paymentMethod !== "all" ? eq(orders.paymentMethod, filters.paymentMethod) : undefined, filters.fulfillment !== "all" ? eq(orders.orderType, filters.fulfillment) : undefined)),
    db.select({ count: sql<string>`count(*)::text` }).from(orders).innerJoin(restaurants, eq(restaurants.id, orders.restaurantId)).where(and(...orderFilters(period.start, period.end, filters), sql`not exists (select 1 from tenant_billing_ledger l where l.order_id = ${orders.id} and l.restaurant_id = ${orders.restaurantId} and l.entry_type in ('commission', 'fixed_fee'))`)),
  ]);

  const eventMap = new Map(eventTotals.map((row) => [`${row.type}:${row.direction}`, { amount: safeFinanceInteger(row.amount), count: safeFinanceInteger(row.count) }]));
  const refunds = eventMap.get("refund:out")?.amount ?? 0;
  const adjustmentIn = eventMap.get("adjustment:in")?.amount ?? 0;
  const adjustmentOut = eventMap.get("adjustment:out")?.amount ?? 0;
  const trend = new Map<string, { gmv: number; platformRevenue: number; orders: number }>();
  for (const row of trendOrders) trend.set(row.bucket, { gmv: safeFinanceInteger(row.gmv), platformRevenue: 0, orders: safeFinanceInteger(row.orders) });
  for (const row of trendRevenue) {
    const value = trend.get(row.bucket) ?? { gmv: 0, platformRevenue: 0, orders: 0 };
    value.platformRevenue = safeFinanceInteger(row.revenue);
    trend.set(row.bucket, value);
  }
  const restaurantRevenueRows = restaurantRows.length ? await db.select({ restaurantId: tenantBillingLedger.restaurantId, revenue: sql<string>`coalesce(sum(-${tenantBillingLedger.amount}), 0)::text` })
    .from(tenantBillingLedger).innerJoin(restaurants, eq(restaurants.id, tenantBillingLedger.restaurantId)).leftJoin(orders, eq(orders.id, tenantBillingLedger.orderId))
    .where(and(...platformLedgerFilters(period.start, period.end, filters), inArray(tenantBillingLedger.restaurantId, restaurantRows.map((row) => row.id)))).groupBy(tenantBillingLedger.restaurantId) : [];
  const revenueByRestaurant = new Map(restaurantRevenueRows.map((row) => [row.restaurantId, safeFinanceInteger(row.revenue)]));
  const revenueByCity = new Map(cityRevenueRows.map((row) => [row.citySlug, safeFinanceInteger(row.revenue)]));

  return {
    filters: { ...filters, range: filters.range },
    period: { start: period.start.toISOString(), end: period.end.toISOString(), previousStart: period.previousStart.toISOString(), previousEnd: period.previousEnd.toISOString(), timeZone: "Asia/Karachi", bucket },
    kpis: {
      gmv: current.gmv,
      platformRevenue: currentRevenue,
      completedOrders: current.orders,
      averageOrderValue: exactAverage(current.gmv, current.orders),
      refunds,
      refundEvents: eventMap.get("refund:out")?.count ?? 0,
      adjustmentIn,
      adjustmentInEvents: eventMap.get("adjustment:in")?.count ?? 0,
      adjustmentOut,
      adjustmentOutEvents: eventMap.get("adjustment:out")?.count ?? 0,
      activeRevenueRestaurants: current.restaurants,
      previousGmv: previous.gmv,
      previousPlatformRevenue: previousRevenue,
      gmvChangePct: percentageChange(current.gmv, previous.gmv),
      platformRevenueChangePct: percentageChange(currentRevenue, previousRevenue),
      legacyPaidOrdersMissingEvents: safeFinanceInteger(legacyPaidRows[0]?.count),
      deliveredOrdersMissingFeeEntries: safeFinanceInteger(deliveredMissingFeeRows[0]?.count),
    },
    chartData: [...trend.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, ...value })),
    restaurants: restaurantRows.map((row) => { const gmv = safeFinanceInteger(row.gmv); const ordersCount = safeFinanceInteger(row.orderCount); return { id: row.id, name: row.name, city: row.city, gmv, orders: ordersCount, averageOrderValue: exactAverage(gmv, ordersCount), platformRevenue: revenueByRestaurant.get(row.id) ?? 0 }; }),
    cities: cityRows.map((row) => { const gmv = safeFinanceInteger(row.gmv); const ordersCount = safeFinanceInteger(row.orderCount); return { name: row.city, slug: row.citySlug, gmv, orders: ordersCount, averageOrderValue: exactAverage(gmv, ordersCount), activeRestaurants: safeFinanceInteger(row.restaurantCount), platformRevenue: revenueByCity.get(row.citySlug) ?? 0 }; }),
    payments: paymentRows.map((row) => ({ method: row.method, count: safeFinanceInteger(row.count), amount: safeFinanceInteger(row.amount), sharePct: Number(row.sharePct) })),
    fulfillment: fulfillmentRows.map((row) => ({ type: row.type, count: safeFinanceInteger(row.count), gmv: safeFinanceInteger(row.gmv) })),
    citiesFilter: cityOptions,
    dataNotes: [
      "GMV uses delivered orders by order creation time; Platform Revenue uses recorded negative commission/fixed-fee ledger entries by ledger time.",
      "Payment mix includes immutable inbound payment events only. Legacy paid orders without payment events are excluded and counted separately.",
      "Restaurant net payable and payout totals are not presented because the current schema has no period settlement records.",
    ],
  };
}
