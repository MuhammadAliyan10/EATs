"use server";

import { db } from "@/database/db";
import { restaurants, orders } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { and, count, desc, eq, gte, lt, notInArray, sql } from "drizzle-orm";

const excludedStatuses: ("cancelled" | "rejected")[] = ["cancelled", "rejected"];

function percentChange(current: number, previous: number): number | null {
  return previous > 0 ? ((current - previous) / previous) * 100 : null;
}

function pakistanDayKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export async function getMatrixAnalytics(periodDays = 90) {
  const session = await getSession();
  if (!session || session.role !== "super-admin") {
    throw new Error("Unauthorized: Super admin access required");
  }

  const allowedPeriods = [30, 60, 90, 180] as const;
  const safePeriod = allowedPeriods.includes(periodDays as (typeof allowedPeriods)[number]) ? periodDays : 90;
  const now = new Date();
  const periodStart = new Date(now.getTime() - safePeriod * 24 * 60 * 60 * 1000);
  const previousStart = new Date(now.getTime() - safePeriod * 2 * 24 * 60 * 60 * 1000);
  const yearStart = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  const currentPeriodWhere = gte(orders.createdAt, periodStart);
  const currentValidOrdersWhere = and(currentPeriodWhere, notInArray(orders.status, excludedStatuses));
  const previousPeriodWhere = and(gte(orders.createdAt, previousStart), lt(orders.createdAt, periodStart));

  const [currentSummaryRows, previousSummaryRows, dailyRows, orderTypes, statuses, topTenants, newTenantRows, tenantsAtStart, tenantCounts] = await Promise.all([
    db.select({
      gmv: sql<number>`coalesce(sum(case when ${orders.status} not in ('cancelled', 'rejected') then ${orders.totalAmount} else 0 end), 0)::int`,
      orderCount: sql<number>`count(*) filter (where ${orders.status} not in ('cancelled', 'rejected'))::int`,
      delivered: sql<number>`count(*) filter (where ${orders.status} = 'delivered')::int`,
      resolved: sql<number>`count(*) filter (where ${orders.status} in ('delivered', 'cancelled', 'rejected'))::int`,
    }).from(orders).where(currentPeriodWhere),
    db.select({
      gmv: sql<number>`coalesce(sum(case when ${orders.status} not in ('cancelled', 'rejected') then ${orders.totalAmount} else 0 end), 0)::int`,
      orderCount: sql<number>`count(*) filter (where ${orders.status} not in ('cancelled', 'rejected'))::int`,
      delivered: sql<number>`count(*) filter (where ${orders.status} = 'delivered')::int`,
      resolved: sql<number>`count(*) filter (where ${orders.status} in ('delivered', 'cancelled', 'rejected'))::int`,
    }).from(orders).where(previousPeriodWhere),
    db.select({
      date: sql<string>`to_char(date_trunc('day', ${orders.createdAt} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Karachi'), 'YYYY-MM-DD')`,
      gmv: sql<number>`coalesce(sum(case when ${orders.status} not in ('cancelled', 'rejected') then ${orders.totalAmount} else 0 end), 0)::int`,
      orderCount: sql<number>`count(*) filter (where ${orders.status} not in ('cancelled', 'rejected'))::int`,
    }).from(orders).where(gte(orders.createdAt, periodStart)).groupBy(sql`1`).orderBy(sql`1`),
    db.select({ orderType: orders.orderType, orderCount: count() }).from(orders)
      .where(currentValidOrdersWhere).groupBy(orders.orderType).orderBy(desc(count())),
    db.select({ status: orders.status, orderCount: count() }).from(orders)
      .where(gte(orders.createdAt, periodStart)).groupBy(orders.status).orderBy(desc(count())),
    db.select({ id: restaurants.id, name: restaurants.name, gmv: sql<number>`coalesce(sum(${orders.totalAmount}), 0)::int`, orderCount: count() })
      .from(orders).innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
      .where(and(gte(orders.createdAt, periodStart), notInArray(orders.status, excludedStatuses)))
      .groupBy(restaurants.id, restaurants.name).orderBy(desc(sql`sum(${orders.totalAmount})`)).limit(8),
    db.select({ month: sql<string>`to_char(date_trunc('month', ${restaurants.createdAt}), 'YYYY-MM')`, count: count() })
      .from(restaurants).where(gte(restaurants.createdAt, yearStart)).groupBy(sql`1`).orderBy(sql`1`),
    db.select({ count: count() }).from(restaurants).where(lt(restaurants.createdAt, yearStart)),
    db.select({
      total: count(),
      active: sql<number>`count(*) filter (where ${restaurants.isActive} = true)::int`,
    }).from(restaurants),
  ]);

  const current = currentSummaryRows[0] ?? { gmv: 0, orderCount: 0, delivered: 0, resolved: 0 };
  const previous = previousSummaryRows[0] ?? { gmv: 0, orderCount: 0, delivered: 0, resolved: 0 };
  const currentGmv = Number(current.gmv);
  const prevGmv = Number(previous.gmv);
  const currentOrders = Number(current.orderCount);
  const prevOrders = Number(previous.orderCount);
  const currentAov = currentOrders > 0 ? currentGmv / currentOrders : 0;
  const prevAov = prevOrders > 0 ? prevGmv / prevOrders : 0;
  const currentResolved = Number(current.resolved);
  const previousResolved = Number(previous.resolved);
  const currentRate = currentResolved > 0 ? (Number(current.delivered) / currentResolved) * 100 : 0;
  const prevRate = previousResolved > 0 ? (Number(previous.delivered) / previousResolved) * 100 : 0;

  const dailyByDate = new Map(dailyRows.map((row) => [row.date, { gmv: Number(row.gmv), orders: Number(row.orderCount) }]));
  const dailyData = Array.from({ length: safePeriod }, (_, index) => {
    const date = new Date(now);
    date.setDate(now.getDate() - (safePeriod - index - 1));
    const key = pakistanDayKey(date);
    return { date: date.toLocaleDateString("en-PK", { month: "short", day: "numeric", timeZone: "Asia/Karachi" }), gmv: dailyByDate.get(key)?.gmv ?? 0, orders: dailyByDate.get(key)?.orders ?? 0 };
  });

  const monthlyCounts = new Map(newTenantRows.map((row) => [row.month, Number(row.count)]));
  let cumulative = Number(tenantsAtStart[0]?.count ?? 0);
  const tenantGrowth = Array.from({ length: 12 }, (_, index) => {
    const monthDate = new Date(yearStart.getFullYear(), yearStart.getMonth() + index, 1);
    const key = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, "0")}`;
    const onboarded = monthlyCounts.get(key) ?? 0;
    cumulative += onboarded;
    return { month: monthDate.toLocaleDateString("en-PK", { month: "short", timeZone: "UTC" }), onboarded, cumulative };
  });

  const orderTypeData = orderTypes.map((row) => ({
    name: (row.orderType ?? "Other").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
    value: Number(row.orderCount),
  }));
  const statusBreakdown = statuses.map((row) => ({ status: row.status.replaceAll("_", " "), count: Number(row.orderCount) }));
  const topTenantData = topTenants.map((row) => ({ id: row.id, name: row.name, gmv: Number(row.gmv), orderCount: Number(row.orderCount) }));

  return {
    kpis: {
      currentGmv, prevGmv, gmvDelta: percentChange(currentGmv, prevGmv),
      currentOrders, prevOrders, ordersDelta: percentChange(currentOrders, prevOrders),
      currentAov, prevAov, aovDelta: percentChange(currentAov, prevAov),
      currentRate, prevRate, rateDelta: percentChange(currentRate, prevRate),
      currentResolved, prevResolved: previousResolved,
    },
    dailyData,
    tenantGrowth,
    orderTypeData,
    statusBreakdown,
    topTenants: topTenantData,
    activeTenants: Number(tenantCounts[0]?.active ?? 0),
    totalTenants: Number(tenantCounts[0]?.total ?? cumulative),
  };
}
