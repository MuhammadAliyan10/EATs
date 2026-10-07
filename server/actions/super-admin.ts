"use server";

import { db } from "@/database/db";
import { billingInvoices, billingPayments, orders, outboundMessages, restaurants } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { and, count, desc, eq, gte, lt, sql } from "drizzle-orm";
import { loadPlatformRestaurantReadiness } from "@/lib/super-admin/restaurant-readiness";
import { placedOrderFilter, signedSubscriptionPayment, subscriptionPaymentDateFilter } from "@/lib/super-admin/metrics";

const BUSINESS_TIME_ZONE = "Asia/Karachi";
const DAY_MS = 24 * 60 * 60 * 1000;

type OverviewChartPoint = { date: string; label: string; orders: number; platformRevenue: number };
type ReadinessTenant = { id: string; name: string; citySlug: string; issues: string[] };
type CitySnapshot = { citySlug: string; activeRestaurants: number; ordersToday: number; platformRevenue30d: number };

export type SuperAdminOverviewData = {
  generatedAt: number;
  kpis: {
    activeRestaurants: number;
    totalRestaurants: number;
    ordersToday: number;
    ordersYesterday: number;
    platformRevenue30d: number;
    activeCities: number;
    launchIssues: number;
    failedMessages: number;
  };
  health: { ready: number; needsSetup: number; inactive: number };
  readiness: { tenants: ReadinessTenant[]; attentionCount: number };
  chart: OverviewChartPoint[];
  recentOrders: {
    id: string;
    restaurantName: string;
    citySlug: string;
    orderType: string;
    status: string;
    totalAmount: number;
    createdAt: string | null;
  }[];
  cities: CitySnapshot[];
  sectionErrors: string[];
};

function businessDateKey(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function businessDayStart(dateKey: string) {
  return new Date(`${dateKey}T00:00:00+05:00`);
}

function previousDateKey(dateKey: string, daysBack: number) {
  const date = new Date(`${dateKey}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - daysBack);
  return date.toISOString().slice(0, 10);
}

function asNumber(value: unknown) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

function asString(value: unknown) {
  return typeof value === "string" ? value : "";
}

async function requireSuperAdmin() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized: Super Admin access required");
}

export async function getDashboardMetrics(): Promise<SuperAdminOverviewData> {
  await requireSuperAdmin();

  const now = new Date();
  const todayKey = businessDateKey(now);
  const todayStart = businessDayStart(todayKey);
  const tomorrowStart = new Date(todayStart.getTime() + DAY_MS);
  const yesterdayStart = new Date(todayStart.getTime() - DAY_MS);
  const revenueStart = new Date(todayStart.getTime() - 29 * DAY_MS);
  const chartKeys = Array.from({ length: 14 }, (_, index) => previousDateKey(todayKey, 13 - index));
  const chartStart = businessDayStart(chartKeys[0]);

  const sectionErrors: string[] = [];
  const read = async <T,>(section: string, fallback: T, query: () => Promise<T>): Promise<T> => {
    try {
      return await query();
    } catch {
      sectionErrors.push(section);
      return fallback;
    }
  };

  const [restaurantState, todayOrderRows, yesterdayOrderRows, revenueRows, failedRows, orderTrendRows, revenueTrendRows, readinessResult, recentOrderRows, cityRows] = await Promise.all([
    read("restaurant health", { total: 0, active: 0, inactive: 0, activeCities: 0 }, async () => {
      const [row] = await db.select({
        total: count(),
        active: sql<number>`count(*) filter (where ${restaurants.isActive})::int`,
        inactive: sql<number>`count(*) filter (where not ${restaurants.isActive})::int`,
        activeCities: sql<number>`(select count(*)::int from cities where is_active = true)`,
      }).from(restaurants);
      return { total: row?.total ?? 0, active: Number(row?.active ?? 0), inactive: Number(row?.inactive ?? 0), activeCities: Number(row?.activeCities ?? 0) };
    }),
    read("today's orders", 0, async () => {
      const [row] = await db.select({ value: count() }).from(orders).where(and(gte(orders.createdAt, todayStart), lt(orders.createdAt, tomorrowStart), placedOrderFilter(orders.status)));
      return row?.value ?? 0;
    }),
    read("yesterday's orders", 0, async () => {
      const [row] = await db.select({ value: count() }).from(orders).where(and(gte(orders.createdAt, yesterdayStart), lt(orders.createdAt, todayStart), placedOrderFilter(orders.status)));
      return row?.value ?? 0;
    }),
    read("platform revenue", 0, async () => {
      const [row] = await db.select({ value: sql<string>`coalesce(sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)}), 0)::text` })
        .from(billingPayments).innerJoin(billingInvoices, eq(billingInvoices.id, billingPayments.invoiceId))
        .where(subscriptionPaymentDateFilter(billingPayments.paidAt, revenueStart, tomorrowStart));
      return Number(row?.value ?? 0);
    }),
    read("failed messages", 0, async () => {
      const [row] = await db.select({ value: count() }).from(outboundMessages).where(eq(outboundMessages.status, "failed"));
      return row?.value ?? 0;
    }),
    read("orders trend", [] as { date: string; value: number }[], async () => {
      const day = sql<string>`to_char(date_trunc('day', ${orders.createdAt} AT TIME ZONE 'Asia/Karachi'), 'YYYY-MM-DD')`;
      return db.select({ date: day, value: count() }).from(orders)
        .where(and(gte(orders.createdAt, chartStart), lt(orders.createdAt, tomorrowStart), placedOrderFilter(orders.status)))
        .groupBy(sql`1`).orderBy(sql`1`);
    }),
    read("revenue trend", [] as { date: string; value: string }[], async () => {
      const day = sql<string>`to_char(date_trunc('day', ${billingPayments.paidAt} at time zone 'Asia/Karachi'), 'YYYY-MM-DD')`;
      return db.select({ date: day, value: sql<string>`coalesce(sum(${signedSubscriptionPayment(billingPayments.kind, billingPayments.amount)}), 0)::text` })
        .from(billingPayments)
        .where(subscriptionPaymentDateFilter(billingPayments.paidAt, chartStart, tomorrowStart))
        .groupBy(sql`1`).orderBy(sql`1`);
    }),
    read("launch readiness", { active: 0, inactive: 0, ready: 0, needsSetup: 0, attentionCount: 0, tenants: [] as ReadinessTenant[] }, async () => {
      const all = await loadPlatformRestaurantReadiness();
      const active = all.filter((tenant) => tenant.isActive);
      const needsSetupRows = active.filter((tenant) => tenant.readiness.status === "blocked");
      const tenants = needsSetupRows.slice().sort((a, b) => b.readiness.blockers.length - a.readiness.blockers.length || a.name.localeCompare(b.name)).slice(0, 5)
        .map((tenant) => ({ id: tenant.id, name: tenant.name, citySlug: tenant.citySlug, issues: tenant.readiness.blockers.map((item) => item.description) }));
      return { active: active.length, inactive: all.length - active.length, ready: active.filter((tenant) => tenant.readiness.status !== "blocked").length, needsSetup: needsSetupRows.length, attentionCount: needsSetupRows.length, tenants };
    }),
    read("recent orders", [] as SuperAdminOverviewData["recentOrders"], async () => {
      const rows = await db.select({
        id: orders.id,
        restaurantName: restaurants.name,
        citySlug: restaurants.citySlug,
        orderType: orders.orderType,
        status: orders.status,
        totalAmount: orders.totalAmount,
        createdAt: orders.createdAt,
      }).from(orders)
        .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
        .orderBy(desc(orders.createdAt))
        .limit(5);
      return rows.map((row) => ({ ...row, totalAmount: Number(row.totalAmount), createdAt: row.createdAt?.toISOString() ?? null }));
    }),
    read("city snapshot", [] as CitySnapshot[], async () => {
      const result = await db.execute(sql`
        WITH active_by_city AS (
          SELECT city_slug, count(*)::int AS active_restaurants
          FROM restaurants
          WHERE is_active = true AND nullif(trim(city_slug), '') IS NOT NULL
          GROUP BY city_slug
        ), orders_by_city AS (
          SELECT r.city_slug, count(*)::int AS orders_today
          FROM orders o INNER JOIN restaurants r ON r.id = o.restaurant_id
          WHERE r.is_active = true AND o.created_at >= ${todayStart} AND o.created_at < ${tomorrowStart} AND o.status NOT IN ('cancelled', 'rejected')
          GROUP BY r.city_slug
        ), revenue_by_city AS (
          SELECT r.city_slug, coalesce(sum(CASE WHEN p.kind = 'reversal' THEN -p.amount ELSE p.amount END), 0)::text AS platform_revenue_30d
          FROM billing_payments p INNER JOIN billing_invoices i ON i.id = p.invoice_id INNER JOIN restaurants r ON r.id = i.restaurant_id
          WHERE p.paid_at >= ${revenueStart} AND p.paid_at < ${tomorrowStart}
          GROUP BY r.city_slug
        )
        SELECT a.city_slug, a.active_restaurants,
          coalesce(o.orders_today, 0)::int AS orders_today,
          coalesce(v.platform_revenue_30d, 0)::int AS platform_revenue_30d
        FROM active_by_city a
        LEFT JOIN orders_by_city o ON o.city_slug = a.city_slug
        LEFT JOIN revenue_by_city v ON v.city_slug = a.city_slug
        ORDER BY a.active_restaurants DESC, a.city_slug ASC
        LIMIT 5
      `);
      return result.rows.map((row) => {
        const data = row as Record<string, unknown>;
        return {
          citySlug: asString(data.city_slug),
          activeRestaurants: asNumber(data.active_restaurants),
          ordersToday: asNumber(data.orders_today),
          platformRevenue30d: asNumber(data.platform_revenue_30d),
        };
      }).filter((row) => row.citySlug.length > 0);
    }),
  ]);
  const chartOrders = new Map(orderTrendRows.map((row) => [row.date, Number(row.value)]));
  const chartRevenue = new Map(revenueTrendRows.map((row) => [row.date, Number(row.value)]));
  const chart = chartKeys.map((date) => ({
    date,
    label: new Intl.DateTimeFormat("en-PK", { timeZone: BUSINESS_TIME_ZONE, weekday: "short", day: "numeric" }).format(businessDayStart(date)),
    orders: chartOrders.get(date) ?? 0,
    platformRevenue: chartRevenue.get(date) ?? 0,
  }));

  return {
    generatedAt: Date.now(),
    kpis: {
      activeRestaurants: restaurantState.active,
      totalRestaurants: restaurantState.total,
      ordersToday: todayOrderRows,
      ordersYesterday: yesterdayOrderRows,
      platformRevenue30d: revenueRows,
      activeCities: restaurantState.activeCities,
      launchIssues: readinessResult.attentionCount,
      failedMessages: failedRows,
    },
    health: { ready: readinessResult.ready, needsSetup: readinessResult.needsSetup, inactive: readinessResult.inactive },
    readiness: { tenants: readinessResult.tenants, attentionCount: readinessResult.attentionCount },
    chart,
    recentOrders: recentOrderRows,
    cities: cityRows,
    sectionErrors,
  };
}
