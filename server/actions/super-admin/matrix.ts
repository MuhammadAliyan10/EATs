"use server";

import { db } from "@/database/db";
import { billingInvoices, billingPayments, orders, restaurants } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { and, count, desc, eq, gte, lt, notInArray, sql, type SQLWrapper } from "drizzle-orm";
import { z } from "zod";
import { subMonths } from "date-fns";
import { completedOrderFilter, placedOrderFilter, signedSubscriptionPayment } from "@/lib/super-admin/metrics";
const excludedStatuses = ["cancelled", "rejected"] as const;

const rangeSchema = z.object({
  days: z.union([z.literal(7), z.literal(30), z.literal(90), z.literal(365)]).default(30),
  city: z.string().trim().min(1).max(100).optional(),
});
type RangeInput = z.input<typeof rangeSchema>;
type ParsedRange = z.output<typeof rangeSchema>;

function safeAggregate(value: unknown, field: string): number {
  const number = Number(value ?? 0);
  if (!Number.isSafeInteger(number)) throw new Error(`Unsafe ${field} aggregate returned by database`);
  return number;
}

function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / previous) * 100;
}

async function authorize() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized: Super admin access required");
}

function parseRange(input: RangeInput): ParsedRange {
  return rangeSchema.parse(input);
}

function orderWhere(start: Date, end: Date, city?: string) {
  const conditions = [gte(orders.createdAt, start), lt(orders.createdAt, end), placedOrderFilter(orders.status)];
  if (city) conditions.push(eq(restaurants.citySlug, city));
  return and(...conditions);
}

function subscriptionPaymentWhere(start: Date, end: Date, city?: string) {
  const conditions = [gte(billingPayments.paidAt, start), lt(billingPayments.paidAt, end)];
  if (city) conditions.push(eq(restaurants.citySlug, city));
  return and(...conditions);
}

function rangeDates(days: number) {
  const end = new Date();
  const start = days === 365 ? subMonths(end, 12) : new Date(end.getTime() - days * 86_400_000);
  const previousStart = new Date(start.getTime() - (end.getTime() - start.getTime()));
  return { start, end, previousStart };
}

function dateBucket(days: number, column: SQLWrapper) {
  const zoned = sql`(${column} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Karachi')`;
  if (days <= 30) return sql`date_trunc('day', ${zoned})`;
  if (days <= 90) return sql`date_trunc('week', ${zoned})`;
  return sql`date_trunc('month', ${zoned})`;
}

export async function getMatrixAnalytics(input: RangeInput = {}) {
  await authorize();
  const { days, city } = parseRange(input);
  const { start, end, previousStart } = rangeDates(days);
  const currentOrderWhere = orderWhere(start, end, city);
  const currentRevenueWhere = subscriptionPaymentWhere(start, end, city);
  const bucket = dateBucket(days, orders.createdAt);
  const bucketKey = days <= 90
    ? sql<string>`to_char(${bucket}, 'YYYY-MM-DD')`
    : sql<string>`to_char(${bucket}, 'YYYY-MM')`;

  const [orderSummaryRows, revenueSummaryRows, activeRows, cityRows, dailyOrderRows, dailyRevenueRows, onboardingRows] = await Promise.all([
    db.select({
      currentCount: sql<number>`count(*) filter (where ${orders.createdAt} >= ${start})::int`,
      previousCount: sql<number>`count(*) filter (where ${orders.createdAt} < ${start})::int`,
      currentGmv: sql<number>`coalesce(sum(${orders.totalAmount}) filter (where ${orders.createdAt} >= ${start} and ${completedOrderFilter(orders.status)}), 0)::bigint`,
      previousGmv: sql<number>`coalesce(sum(${orders.totalAmount}) filter (where ${orders.createdAt} < ${start} and ${completedOrderFilter(orders.status)}), 0)::bigint`,
      currentCompleted: sql<number>`count(*) filter (where ${orders.createdAt} >= ${start} and ${completedOrderFilter(orders.status)})::int`,
      previousCompleted: sql<number>`count(*) filter (where ${orders.createdAt} < ${start} and ${completedOrderFilter(orders.status)})::int`,
    }).from(orders).innerJoin(restaurants, eq(orders.restaurantId, restaurants.id)).where(orderWhere(previousStart, end, city)),
    db.select({
      currentRevenue: sql<number>`coalesce(sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)}) filter (where ${billingPayments.paidAt} >= ${start}), 0)::bigint`,
      previousRevenue: sql<number>`coalesce(sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)}) filter (where ${billingPayments.paidAt} < ${start}), 0)::bigint`,
    }).from(billingPayments).innerJoin(billingInvoices, eq(billingInvoices.id, billingPayments.invoiceId)).innerJoin(restaurants, eq(billingInvoices.restaurantId, restaurants.id)).where(subscriptionPaymentWhere(previousStart, end, city)),
    db.select({ count: count() }).from(restaurants).where(and(eq(restaurants.isActive, true), city ? eq(restaurants.citySlug, city) : undefined)),
    db.select({ city: restaurants.citySlug }).from(restaurants).where(eq(restaurants.isActive, true)).groupBy(restaurants.citySlug).orderBy(restaurants.citySlug),
    db.select({ bucket: bucketKey, orders: sql<number>`count(*)::int`, gmv: sql<number>`coalesce(sum(${orders.totalAmount}) filter (where ${completedOrderFilter(orders.status)}), 0)::bigint` })
      .from(orders).innerJoin(restaurants, eq(orders.restaurantId, restaurants.id)).where(currentOrderWhere).groupBy(sql`1`).orderBy(sql`1`),
    (() => {
      const revenueBucket = dateBucket(days, billingPayments.paidAt);
      const revenueKey = days <= 90 ? sql<string>`to_char(${revenueBucket}, 'YYYY-MM-DD')` : sql<string>`to_char(${revenueBucket}, 'YYYY-MM')`;
      return db.select({ bucket: revenueKey, revenue: sql<number>`coalesce(sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)}), 0)::bigint` })
        .from(billingPayments).innerJoin(billingInvoices, eq(billingInvoices.id, billingPayments.invoiceId)).innerJoin(restaurants, eq(billingInvoices.restaurantId, restaurants.id))
        .where(currentRevenueWhere).groupBy(sql`1`).orderBy(sql`1`);
    })(),
    (() => {
      const restaurantBucket = dateBucket(days, restaurants.createdAt);
      const key = days <= 90 ? sql<string>`to_char(${restaurantBucket}, 'YYYY-MM-DD')` : sql<string>`to_char(${restaurantBucket}, 'YYYY-MM')`;
      return db.select({ bucket: key, count: count() }).from(restaurants)
        .where(and(gte(restaurants.createdAt, start), lt(restaurants.createdAt, end), city ? eq(restaurants.citySlug, city) : undefined))
        .groupBy(sql`1`).orderBy(sql`1`);
    })(),
  ]);

  const currentOrdersCount = safeAggregate(orderSummaryRows[0]?.currentCount, "current order count");
  const previousOrdersCount = safeAggregate(orderSummaryRows[0]?.previousCount, "previous order count");
  const currentGmv = safeAggregate(orderSummaryRows[0]?.currentGmv, "current GMV");
  const previousGmv = safeAggregate(orderSummaryRows[0]?.previousGmv, "previous GMV");
  const currentCompleted = safeAggregate(orderSummaryRows[0]?.currentCompleted, "current completed orders");
  const previousCompleted = safeAggregate(orderSummaryRows[0]?.previousCompleted, "previous completed orders");
  const currentRevenue = safeAggregate(revenueSummaryRows[0]?.currentRevenue, "current subscription revenue");
  const previousRevenue = safeAggregate(revenueSummaryRows[0]?.previousRevenue, "previous subscription revenue");
  const currentAov = currentCompleted > 0 ? Math.round(currentGmv / currentCompleted) : 0;
  const previousAov = previousCompleted > 0 ? Math.round(previousGmv / previousCompleted) : 0;
  const revenueByBucket = new Map(dailyRevenueRows.map((row) => [row.bucket, safeAggregate(row.revenue, "bucket revenue")]));
  const onboardedByBucket = new Map(onboardingRows.map((row) => [row.bucket, safeAggregate(row.count, "restaurant onboarding count")]));
  const orderBuckets = dailyOrderRows.map((row) => ({
    bucket: row.bucket,
    orders: safeAggregate(row.orders, "bucket order count"),
    gmv: safeAggregate(row.gmv, "bucket GMV"),
    platformRevenue: revenueByBucket.get(row.bucket) ?? 0,
    restaurantsAdded: onboardedByBucket.get(row.bucket) ?? 0,
  }));

  // Fill missing buckets from the first expected bucket through the end so chart gaps mean zero activity.
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" });
  const keyFor = (date: Date) => days <= 90 ? formatter.format(date) : `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  const byBucket = new Map(orderBuckets.map((item) => [item.bucket, item]));
  const revenueByKey = revenueByBucket;
  const filled: typeof orderBuckets = [];
  if (days <= 30) {
    for (let offset = days - 1; offset >= 0; offset -= 1) {
      const date = new Date(end.getTime() - offset * 86_400_000);
      const key = keyFor(date);
      const found = byBucket.get(key);
      filled.push({ bucket: key, orders: found?.orders ?? 0, gmv: found?.gmv ?? 0, platformRevenue: revenueByKey.get(key) ?? 0, restaurantsAdded: onboardedByBucket.get(key) ?? 0 });
    }
  } else if (days === 90) {
    const cursor = new Date(start);
    cursor.setUTCHours(0, 0, 0, 0);
    const weekday = (cursor.getUTCDay() + 6) % 7;
    cursor.setUTCDate(cursor.getUTCDate() - weekday);
    while (cursor < end) {
      const key = keyFor(cursor);
      const found = byBucket.get(key);
      filled.push({ bucket: key, orders: found?.orders ?? 0, gmv: found?.gmv ?? 0, platformRevenue: revenueByKey.get(key) ?? 0, restaurantsAdded: onboardedByBucket.get(key) ?? 0 });
      cursor.setUTCDate(cursor.getUTCDate() + 7);
    }
  } else {
    const cursor = new Date(start.getUTCFullYear(), start.getUTCMonth(), 1);
    while (cursor < end) {
      const key = keyFor(cursor);
      const found = byBucket.get(key);
      filled.push({ bucket: key, orders: found?.orders ?? 0, gmv: found?.gmv ?? 0, platformRevenue: revenueByKey.get(key) ?? 0, restaurantsAdded: onboardedByBucket.get(key) ?? 0 });
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
  }

  // Restaurant state has no history table, so active restaurant count is a current snapshot, not a fake trend.
  const activeCities = city ? (safeAggregate(activeRows[0]?.count, "active restaurant count") > 0 ? 1 : 0) : new Set(cityRows.map((row) => row.city)).size;
  return {
    filters: { days, city: city ?? "all", cities: cityRows.map((row) => row.city) },
    kpis: {
      orders: currentOrdersCount,
      ordersChange: percentChange(currentOrdersCount, previousOrdersCount),
      platformRevenue: currentRevenue,
      platformRevenueChange: percentChange(currentRevenue, previousRevenue),
      averageOrderValue: currentAov,
      averageOrderValueChange: percentChange(currentAov, previousAov),
      activeRestaurants: safeAggregate(activeRows[0]?.count, "active restaurant count"),
      activeCities,
      previousOrders: previousOrdersCount,
      previousRevenue,
      previousAov,
    },
    trend: filled.map((row) => ({ ...row, label: days <= 90
      ? new Date(`${row.bucket}T12:00:00Z`).toLocaleDateString("en-PK", { month: "short", day: "numeric", timeZone: "Asia/Karachi" })
      : new Date(`${row.bucket}-01T12:00:00Z`).toLocaleDateString("en-PK", { month: "short", year: "2-digit", timeZone: "UTC" }) })),
    comparison: { days },
  };
}

export async function getMatrixTabAnalytics(tab: "restaurants" | "cities" | "orders" | "revenue", input: RangeInput = {}) {
  await authorize();
  z.enum(["restaurants", "cities", "orders", "revenue"]).parse(tab);
  const { days, city } = parseRange(input);
  const { start, end } = rangeDates(days);
  const orderPeriod = orderWhere(start, end, city);
  const eligibleOrderPeriod = orderPeriod;
  const ledgerPeriod = subscriptionPaymentWhere(start, end, city);

  if (tab === "restaurants") {
    const [rows, revenueRows] = await Promise.all([db.select({
      id: restaurants.id, name: restaurants.name, city: restaurants.citySlug, active: restaurants.isActive,
      features: restaurants.features, orders: count(orders.id), completed: sql<number>`count(*) filter (where ${completedOrderFilter(orders.status)})::int`, gmv: sql<number>`coalesce(sum(${orders.totalAmount}) filter (where ${completedOrderFilter(orders.status)}), 0)::bigint`,
    }).from(restaurants).leftJoin(orders, and(eq(orders.restaurantId, restaurants.id), gte(orders.createdAt, start), lt(orders.createdAt, end), notInArray(orders.status, [...excludedStatuses])))
      .where(city ? eq(restaurants.citySlug, city) : undefined).groupBy(restaurants.id).orderBy(desc(count(orders.id)), desc(sql`sum(${orders.totalAmount})`), restaurants.name).limit(10),
    db.select({ id: restaurants.id, name: restaurants.name, city: restaurants.citySlug, active: restaurants.isActive, features: restaurants.features, amount: sql<number>`coalesce(sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)}), 0)::bigint` })
      .from(billingPayments).innerJoin(billingInvoices, eq(billingInvoices.id, billingPayments.invoiceId)).innerJoin(restaurants, eq(restaurants.id, billingInvoices.restaurantId)).where(ledgerPeriod)
      .groupBy(restaurants.id, restaurants.name, restaurants.citySlug, restaurants.isActive, restaurants.features).orderBy(desc(sql`sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)})`)).limit(10),
    ]);
    const revenue = new Map(revenueRows.map((row) => [row.id, safeAggregate(row.amount, "restaurant platform revenue")]));
    const candidates = new Map(rows.map((row) => [row.id, row]));
    for (const row of revenueRows) {
      if (!candidates.has(row.id)) candidates.set(row.id, { ...row, orders: 0, completed: 0, gmv: 0 });
    }
    const resultRows = [...candidates.values()];
    return { tab, rows: resultRows.map((row) => {
      const orderCount = safeAggregate(row.orders, "restaurant orders");
      const completedCount = safeAggregate(row.completed, "restaurant completed orders");
      const gmv = safeAggregate(row.gmv, "restaurant GMV");
      const features = row.features;
      const orderingEnabled = Boolean(features?.delivery || features?.pickup || features?.dineIn || features?.whatsapp || features?.qr);
      return { id: row.id, name: row.name, city: row.city, active: row.active, orderingEnabled, orderCount, gmv, platformRevenue: revenue.get(row.id) ?? 0, averageOrderValue: completedCount > 0 ? Math.round(gmv / completedCount) : 0 };
    }),
      profileOnlyCount: resultRows.filter((row) => !(row.features?.delivery || row.features?.pickup || row.features?.dineIn || row.features?.whatsapp || row.features?.qr)).length };
  }

  if (tab === "cities") {
    const [orderRows, revenueRows] = await Promise.all([
      db.select({ city: restaurants.citySlug, activeRestaurants: sql<number>`count(distinct ${restaurants.id}) filter (where ${restaurants.isActive} = true)::int`,
        orders: count(orders.id), completed: sql<number>`count(*) filter (where ${completedOrderFilter(orders.status)})::int`, gmv: sql<number>`coalesce(sum(${orders.totalAmount}) filter (where ${completedOrderFilter(orders.status)}), 0)::bigint` })
        .from(restaurants).leftJoin(orders, and(eq(orders.restaurantId, restaurants.id), gte(orders.createdAt, start), lt(orders.createdAt, end), notInArray(orders.status, [...excludedStatuses])))
        .where(city ? eq(restaurants.citySlug, city) : undefined).groupBy(restaurants.citySlug).orderBy(desc(count(orders.id))).limit(10),
      db.select({ city: restaurants.citySlug, revenue: sql<number>`coalesce(sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)}), 0)::bigint` })
        .from(billingPayments).innerJoin(billingInvoices, eq(billingInvoices.id, billingPayments.invoiceId)).innerJoin(restaurants, eq(billingInvoices.restaurantId, restaurants.id)).where(ledgerPeriod).groupBy(restaurants.citySlug),
    ]);
    const revenue = new Map(revenueRows.map((row) => [row.city, safeAggregate(row.revenue, "city platform revenue")]));
    return { tab, rows: orderRows.map((row) => {
      const orderCount = safeAggregate(row.orders, "city orders");
      const completedCount = safeAggregate(row.completed, "city completed orders");
      return { city: row.city, activeRestaurants: safeAggregate(row.activeRestaurants, "city active restaurants"), orders: orderCount, gmv: safeAggregate(row.gmv, "city GMV"), platformRevenue: revenue.get(row.city) ?? 0, averageOrderValue: completedCount > 0 ? Math.round(safeAggregate(row.gmv, "city GMV") / completedCount) : 0 };
    }) };
  }

  if (tab === "orders") {
    const [typeRows, terminalRows, paymentRows, hourRows] = await Promise.all([
      db.select({ type: orders.orderType, count: count() }).from(orders).innerJoin(restaurants, eq(orders.restaurantId, restaurants.id)).where(eligibleOrderPeriod).groupBy(orders.orderType).orderBy(desc(count())),
      db.select({ status: orders.status, count: count() }).from(orders).innerJoin(restaurants, eq(orders.restaurantId, restaurants.id)).where(and(orderPeriod, sql`${orders.status} in ('delivered', 'cancelled', 'rejected')`)).groupBy(orders.status),
      db.select({ method: orders.paymentMethod, count: count() }).from(orders).innerJoin(restaurants, eq(orders.restaurantId, restaurants.id)).where(eligibleOrderPeriod).groupBy(orders.paymentMethod).orderBy(desc(count())),
      db.select({ hour: sql<number>`extract(hour from (${orders.createdAt} at time zone 'UTC' at time zone 'Asia/Karachi'))::int`, count: count() }).from(orders).innerJoin(restaurants, eq(orders.restaurantId, restaurants.id)).where(eligibleOrderPeriod).groupBy(sql`1`).orderBy(sql`1`),
    ]);
    return { tab, fulfillment: typeRows.map((row) => ({ name: row.type === "dine_in" ? "Dine-in" : row.type === "pickup" ? "Pickup" : "Delivery", value: safeAggregate(row.count, "fulfillment count") })),
      outcomes: terminalRows.map((row) => ({ name: row.status === "delivered" ? "Delivered" : row.status === "cancelled" ? "Cancelled" : "Rejected", value: safeAggregate(row.count, "terminal order count") })),
      paymentMethods: paymentRows.map((row) => ({ name: row.method, value: safeAggregate(row.count, "payment method count") })),
      hourly: hourRows.map((row) => ({ hour: safeAggregate(row.hour, "order hour"), value: safeAggregate(row.count, "hourly order count") })) };
  }

  const [trendRows, cityRows, restaurantRows, eventRows] = await Promise.all([
    (() => { const bucket = dateBucket(days, billingPayments.paidAt); const key = days <= 90 ? sql<string>`to_char(${bucket}, 'YYYY-MM-DD')` : sql<string>`to_char(${bucket}, 'YYYY-MM')`;
      return db.select({ bucket: key, revenue: sql<number>`coalesce(sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)}), 0)::bigint` }).from(billingPayments).innerJoin(billingInvoices, eq(billingInvoices.id, billingPayments.invoiceId)).innerJoin(restaurants, eq(billingInvoices.restaurantId, restaurants.id)).where(ledgerPeriod).groupBy(sql`1`).orderBy(sql`1`); })(),
    db.select({ city: restaurants.citySlug, revenue: sql<number>`coalesce(sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)}), 0)::bigint` }).from(billingPayments).innerJoin(billingInvoices, eq(billingInvoices.id, billingPayments.invoiceId)).innerJoin(restaurants, eq(billingInvoices.restaurantId, restaurants.id)).where(ledgerPeriod).groupBy(restaurants.citySlug).orderBy(desc(sql`sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)})`)).limit(8),
    db.select({ id: restaurants.id, name: restaurants.name, city: restaurants.citySlug, revenue: sql<number>`coalesce(sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)}), 0)::bigint` }).from(billingPayments).innerJoin(billingInvoices, eq(billingInvoices.id, billingPayments.invoiceId)).innerJoin(restaurants, eq(billingInvoices.restaurantId, restaurants.id)).where(ledgerPeriod).groupBy(restaurants.id, restaurants.name, restaurants.citySlug).orderBy(desc(sql`sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)})`)).limit(10),
    db.select({ type: billingPayments.kind, count: count(), amount: sql<number>`coalesce(sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)}), 0)::bigint` }).from(billingPayments).innerJoin(billingInvoices, eq(billingInvoices.id, billingPayments.invoiceId)).innerJoin(restaurants, eq(billingInvoices.restaurantId, restaurants.id)).where(ledgerPeriod).groupBy(billingPayments.kind),
  ]);
  return { tab, trend: trendRows.map((row) => ({ bucket: row.bucket, revenue: safeAggregate(row.revenue, "platform revenue trend") })),
    cities: cityRows.map((row) => ({ city: row.city, revenue: safeAggregate(row.revenue, "city platform revenue") })),
    restaurants: restaurantRows.map((row) => ({ id: row.id, name: row.name, city: row.city, revenue: safeAggregate(row.revenue, "restaurant platform revenue") })),
    paymentTypes: eventRows.map((row) => ({ type: row.type, count: safeAggregate(row.count, "subscription payment count"), signedAmount: safeAggregate(row.amount, "subscription payment amount") })) };
}
