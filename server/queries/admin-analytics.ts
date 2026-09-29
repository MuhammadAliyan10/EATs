import { db } from "@/database/db";
import { orders, orderItems, menuItems, categories, inventoryItems } from "@/database/schema";
import { eq, and, gte, lt, desc, asc, sql, notInArray, inArray, isNotNull } from "drizzle-orm";
import { addDays, subDays } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { unstable_cache } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/rbac";
import type { DashboardKPIs, WeeklyRevenuePoint, TopSellingItem, RecentOrderSummary, LowStockAlert, OrderSourceData } from "@/types/analytics";

const HISTORICAL_ANALYTICS_TTL = 120;
const LIVE_ANALYTICS_TTL = 15;

function tenantCache<T>(key: string, restaurantId: string, load: () => Promise<T>, revalidate = HISTORICAL_ANALYTICS_TTL): Promise<T> {
  return unstable_cache(load, [key, restaurantId], {
    tags: [`dashboard-analytics-${restaurantId}`, `${key}-${restaurantId}`],
    revalidate,
  })();
}

async function requireTenantPermission(domain: "orders" | "menu" | "inventory", action: "read") {
  const session = await requireAdmin();
  if (!session.restaurantId) throw new Error("No restaurant context");
  return hasPermission(session, domain, action) ? session.restaurantId : null;
}

export async function getDashboardKPIs(): Promise<DashboardKPIs> {
  const restaurantId = await requireTenantPermission("orders", "read");
  if (!restaurantId) return { todayRevenue: 0, revenueComparison: 0, todayOrdersCount: 0, pendingOrdersCount: 0, overduePendingCount: 0, delayedOrdersCount: 0, averageOrderValue: 0 };
  return tenantCache("dashboard-kpis", restaurantId, async () => {
    const now = new Date();
    const overdueCutoff = new Date(now.getTime() - 5 * 60_000);
    const timeZone = "Asia/Karachi";
    const todayDate = formatInTimeZone(now, timeZone, "yyyy-MM-dd");
    const todayStart = fromZonedTime(`${todayDate}T00:00:00`, timeZone);
    const todayEnd = addDays(todayStart, 1);
    const yesterdayStart = subDays(todayStart, 1);
    const [todayStatsRaw, yesterdayStatsRaw, operationsStats] = await Promise.all([
      db.select({
        revenue: sql<number>`coalesce(sum(case when ${orders.status} not in ('cancelled', 'rejected') then ${orders.totalAmount} else 0 end), 0)::int`,
        count: sql<number>`count(*) filter (where ${orders.status} not in ('cancelled', 'rejected'))::int`,
      }).from(orders).where(and(eq(orders.restaurantId, restaurantId), gte(orders.createdAt, todayStart), lt(orders.createdAt, todayEnd))),
      db.select({ revenue: sql<number>`coalesce(sum(case when ${orders.status} not in ('cancelled', 'rejected') then ${orders.totalAmount} else 0 end), 0)::int` })
        .from(orders).where(and(eq(orders.restaurantId, restaurantId), gte(orders.createdAt, yesterdayStart), lt(orders.createdAt, todayStart))),
      db.select({
        pendingOrderCount: sql<number>`count(*) filter (where ${orders.status} = 'pending')::int`,
        overduePendingCount: sql<number>`count(case when ${orders.status} = 'pending' and ${orders.createdAt} < ${overdueCutoff} then 1 end)::int`,
        delayedOrdersCount: sql<number>`count(case when ${orders.status} = 'delayed' then 1 end)::int`,
      }).from(orders).where(and(eq(orders.restaurantId, restaurantId), inArray(orders.status, ["pending", "delayed"]))),
    ]);
    const todayRevenue = todayStatsRaw[0]?.revenue ?? 0;
    const yesterdayRevenue = yesterdayStatsRaw[0]?.revenue ?? 0;
    const todayOrdersCount = todayStatsRaw[0]?.count ?? 0;
    const pendingOrdersCount = operationsStats[0]?.pendingOrderCount ?? 0;
    return {
      todayRevenue,
      revenueComparison: yesterdayRevenue > 0 ? ((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100 : null,
      todayOrdersCount,
      pendingOrdersCount,
      overduePendingCount: operationsStats[0]?.overduePendingCount ?? 0,
      delayedOrdersCount: operationsStats[0]?.delayedOrdersCount ?? 0,
      averageOrderValue: todayOrdersCount > 0 ? Math.round(todayRevenue / todayOrdersCount) : 0,
    };
  }, LIVE_ANALYTICS_TTL);
}

export async function getWeeklyRevenueTrend(): Promise<WeeklyRevenuePoint[]> {
  const restaurantId = await requireTenantPermission("orders", "read");
  if (!restaurantId) return [];
  return tenantCache("dashboard-weekly-trend", restaurantId, async () => {
    const timeZone = "Asia/Karachi";
    const todayDate = formatInTimeZone(new Date(), timeZone, "yyyy-MM-dd");
    const pakistanTodayStart = fromZonedTime(`${todayDate}T00:00:00`, timeZone);
    const sevenDaysAgo = subDays(pakistanTodayStart, 6);
    // Use a trusted SQL literal so the SELECT and GROUP BY don't compile the
    // same timezone as different bind parameters (which PostgreSQL treats as
    // different grouping expressions).
    const timeZoneSql = sql.raw("'Asia/Karachi'");
    const result = await db.select({
      date: sql<string>`to_char(date_trunc('day', ${orders.createdAt} AT TIME ZONE 'UTC' AT TIME ZONE ${timeZoneSql}), 'Mon DD')`,
      revenue: sql<number>`coalesce(sum(${orders.totalAmount}), 0)::int`,
      orders: sql<number>`count(${orders.id})::int`,
    }).from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), gte(orders.createdAt, sevenDaysAgo), notInArray(orders.status, ["cancelled", "rejected"])))
      .groupBy(sql`1`)
      .orderBy(sql`min(${orders.createdAt})`);
    return Array.from({ length: 7 }, (_, index) => {
      const date = subDays(new Date(), 6 - index);
      const dateLabel = formatInTimeZone(date, timeZone, "MMM dd");
      const found = result.find((row) => row.date === dateLabel);
      return { date: dateLabel, revenue: found?.revenue ?? 0, orders: found?.orders ?? 0 };
    });
  });
}

export async function getTopSellingItems(limit = 5): Promise<TopSellingItem[]> {
  const restaurantId = await requireTenantPermission("menu", "read");
  if (!restaurantId) return [];
  const safeLimit = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 20) : 5;
  return tenantCache(`dashboard-top-selling-30d-${safeLimit}`, restaurantId, () => db.select({
    id: menuItems.id,
    name: menuItems.name,
    categoryName: categories.name,
    totalSold: sql<number>`coalesce(sum(${orderItems.quantity}), 0)::int`,
    totalRevenue: sql<number>`coalesce(sum(${orderItems.subtotal}), 0)::int`,
  }).from(orderItems)
    .innerJoin(menuItems, eq(orderItems.menuItemId, menuItems.id))
    .innerJoin(categories, eq(menuItems.categoryId, categories.id))
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(and(eq(orders.restaurantId, restaurantId), eq(menuItems.restaurantId, restaurantId), gte(orders.createdAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)), notInArray(orders.status, ["cancelled", "rejected"])))
    .groupBy(menuItems.id, menuItems.name, categories.name)
    .orderBy(sql`sum(${orderItems.quantity}) desc`)
    .limit(safeLimit));
}

export async function getRecentOrders(limit = 5): Promise<RecentOrderSummary[]> {
  const restaurantId = await requireTenantPermission("orders", "read");
  if (!restaurantId) return [];
  const safeLimit = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 50) : 5;
  const result = await db.select({
      id: orders.id,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      totalAmount: orders.totalAmount,
      source: orders.source,
      orderType: orders.orderType,
      status: orders.status,
      orderVersion: orders.orderVersion,
      createdAt: orders.createdAt,
  }).from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), isNotNull(orders.createdAt)))
      .orderBy(desc(orders.createdAt)).limit(safeLimit);
  const orderIds = result.map((row) => row.id);
  const itemCounts = orderIds.length ? await db.select({
    orderId: orderItems.orderId,
    count: sql<number>`coalesce(sum(${orderItems.quantity}), 0)::int`,
  }).from(orderItems).where(inArray(orderItems.orderId, orderIds)).groupBy(orderItems.orderId) : [];
  const itemCountByOrderId = new Map(itemCounts.map((row) => [row.orderId, row.count]));
  return result.map((row) => ({ ...row, itemsCount: itemCountByOrderId.get(row.id) ?? 0, createdAt: row.createdAt ?? new Date(0) }));
}

export async function getLowStockAlerts(limit = 5): Promise<LowStockAlert[]> {
  const session = await requireAdmin();
  if (!session.restaurantId) throw new Error("No restaurant context");
  const restaurantId = session.restaurantId;
  const canReadInventory = hasPermission(session, "inventory", "read");
  const canReadMenu = hasPermission(session, "menu", "read");
  if (!canReadInventory && !canReadMenu) return [];
  const safeLimit = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 20) : 5;
  return tenantCache(`dashboard-low-stock-${safeLimit}-${canReadInventory}-${canReadMenu}`, restaurantId, async () => {
    const [lowInventory, unavailableItems] = await Promise.all([
      canReadInventory ? db.select({ id: inventoryItems.id, name: inventoryItems.itemName, stockQuantity: inventoryItems.stockQuantity, unit: inventoryItems.unit, lowStockThreshold: inventoryItems.lowStockThreshold })
        .from(inventoryItems).where(and(eq(inventoryItems.restaurantId, restaurantId), sql`${inventoryItems.stockQuantity} <= ${inventoryItems.lowStockThreshold}`)).orderBy(asc(inventoryItems.stockQuantity)).limit(safeLimit) : Promise.resolve([]),
      canReadMenu ? db.select({ id: menuItems.id, name: menuItems.name, isAvailable: menuItems.isAvailable }).from(menuItems)
        .where(and(eq(menuItems.restaurantId, restaurantId), eq(menuItems.isAvailable, false))).orderBy(asc(menuItems.name)).limit(safeLimit) : Promise.resolve([]),
    ]);
    const alerts: LowStockAlert[] = [
      ...lowInventory.map((item) => ({ ...item, isAvailable: true })),
      ...unavailableItems.map((item) => ({ id: item.id, name: item.name, stockQuantity: 0, unit: "N/A", lowStockThreshold: 0, isAvailable: item.isAvailable === true })),
    ];
    return alerts.slice(0, safeLimit);
  }, 30);
}

export async function getOrderSourceDistribution(): Promise<OrderSourceData[]> {
  const restaurantId = await requireTenantPermission("orders", "read");
  if (!restaurantId) return [];
  return tenantCache("dashboard-order-sources-30d", restaurantId, () => db.select({
    source: orders.source,
    revenue: sql<number>`coalesce(sum(${orders.totalAmount}), 0)::int`,
    orders: sql<number>`count(${orders.id})::int`,
  }).from(orders)
    .where(and(eq(orders.restaurantId, restaurantId), gte(orders.createdAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)), notInArray(orders.status, ["cancelled", "rejected"])))
    .groupBy(orders.source));
}
