"use server";

import { db } from "@/database/db";
import { restaurants, orders, tenantBillingLedger, users, menuItems, tenantSettings } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { eq, sum, lt, desc, gte, count, ne, and, isNotNull, sql } from "drizzle-orm";
import { businessHoursSchema } from "@/lib/store-hours";

export async function getDashboardMetrics() {
  const session = await getSession();

  if (!session || session.role !== "super-admin") {
    throw new Error("Unauthorized: God Mode Required");
  }

  const now = new Date();
  const thirtyDaysAgo  = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const sevenDaysAgo   = new Date(now.getTime() -  7 * 24 * 60 * 60 * 1000);
  const yesterday      = new Date(now.getTime() -      24 * 60 * 60 * 1000);

  const [
    tenantsData,
    gmv30dData,
    gmvYesterdayData,
    revenueData,
    totalOrdersData,
    ordersYesterdayData,
    recentLedger,
    recentOrders,
    chartOrders,
    totalUsersData,
    orderStatusData,
  ] = await Promise.all([
    // 1. Tenants with tier + subscription
    db.query.restaurants.findMany({
      columns: { id: true, slug: true, name: true, isActive: true, currentBalance: true, subscriptionTier: true, createdAt: true },
      orderBy: (restaurants, { desc }) => [desc(restaurants.currentBalance)],
    }),

    // 2. GMV 30d
    db.select({ v: sum(orders.totalAmount) }).from(orders).where(gte(orders.createdAt, thirtyDaysAgo)),

    // 3. GMV yesterday (for delta)
    db.select({ v: sum(orders.totalAmount) }).from(orders).where(gte(orders.createdAt, yesterday)),

    // 4. Platform Revenue all-time
    db.select({ v: sum(tenantBillingLedger.amount) }).from(tenantBillingLedger).where(lt(tenantBillingLedger.amount, 0)),

    // 5. Total orders
    db.select({ v: count() }).from(orders),

    // 6. Orders yesterday
    db.select({ v: count() }).from(orders).where(gte(orders.createdAt, yesterday)),

    // 7. Recent ledger (8 entries)
    db.query.tenantBillingLedger.findMany({
      with: { restaurant: { columns: { name: true } } },
      orderBy: [desc(tenantBillingLedger.createdAt)],
      limit: 8,
    }),

    // 8. Recent orders (5 entries)
    db.query.orders.findMany({
      with: { restaurant: { columns: { name: true } } },
      columns: { id: true, status: true, totalAmount: true, createdAt: true, source: true },
      orderBy: [desc(orders.createdAt)],
      limit: 5,
    }),

    // 9. Last 7 days orders for chart
    db.query.orders.findMany({
      columns: { totalAmount: true, createdAt: true },
      where: gte(orders.createdAt, sevenDaysAgo),
    }),

    // 10. Total platform users (non super-admin)
    db.select({ v: count() }).from(users).where(ne(users.role, "admin")),

    // 11. Orders by status (last 30d)
    db.query.orders.findMany({
      columns: { status: true },
      where: gte(orders.createdAt, thirtyDaysAgo),
    }),
  ]);

  const grossGmv30d     = Number(gmv30dData[0]?.v ?? 0);
  const gmvYesterday    = Number(gmvYesterdayData[0]?.v ?? 0);
  const platformRevenue = Math.abs(Number(revenueData[0]?.v ?? 0));
  const totalOrders     = Number(totalOrdersData[0]?.v ?? 0);
  const ordersYesterday = Number(ordersYesterdayData[0]?.v ?? 0);
  const totalUsers      = Number(totalUsersData[0]?.v ?? 0);

  // Status breakdown
  const statusCounts: Record<string, number> = {};
  orderStatusData.forEach(o => {
    statusCounts[o.status] = (statusCounts[o.status] ?? 0) + 1;
  });

  // 7-day chart
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (6 - i));
    return d.toISOString().split("T")[0];
  });

  const chartData = last7Days.map(dateStr => {
    const dayOrders = chartOrders.filter(o => (o.createdAt as Date).toISOString().startsWith(dateStr));
    const dayGmv = dayOrders.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0);
    return {
      date: new Date(dateStr).toLocaleDateString("en-US", { weekday: "short" }),
      gmv: dayGmv,
      orders: dayOrders.length,
    };
  });

  const activeTenants   = tenantsData.filter(t => t.isActive).length;
  const inactiveTenants = tenantsData.length - activeTenants;

  return {
    metrics: {
      totalTenants:     tenantsData.length,
      activeTenants,
      inactiveTenants,
      grossGmv30d,
      gmvYesterday,
      platformRevenue,
      totalOrders,
      ordersYesterday,
      totalUsers,
      statusCounts,
    },
    chartData,
    tenants:      tenantsData,
    recentLedger,
    recentOrders,
  };
}

export async function getTenantReadiness() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized: God Mode Required");

  const [tenantRows, adminCounts, menuCounts, hoursRows] = await Promise.all([
    db.select({ id: restaurants.id, name: restaurants.name, isActive: restaurants.isActive, contactName: restaurants.contactName, contactPhone: restaurants.contactPhone, contactEmail: restaurants.contactEmail }).from(restaurants).orderBy(desc(restaurants.createdAt)),
    db.select({ tenantId: users.restaurantId, total: sql<number>`count(*)` }).from(users)
      .where(and(isNotNull(users.restaurantId), eq(users.role, "admin"), eq(users.isActive, true)))
      .groupBy(users.restaurantId),
    db.select({ tenantId: menuItems.restaurantId, total: sql<number>`count(*)` }).from(menuItems)
      .where(eq(menuItems.isArchived, false)).groupBy(menuItems.restaurantId),
    db.select({ restaurantId: tenantSettings.restaurantId, value: tenantSettings.value }).from(tenantSettings).where(eq(tenantSettings.key, "business_hours")),
  ]);

  const admins = new Map(adminCounts.map((row) => [row.tenantId, Number(row.total)]));
  const menus = new Map(menuCounts.map((row) => [row.tenantId, Number(row.total)]));
  const configuredHours = new Set(hoursRows.flatMap((row) => {
    try {
      const hours = businessHoursSchema.safeParse(JSON.parse(row.value));
      return hours.success && hours.data.enabled ? [row.restaurantId] : [];
    } catch { return []; }
  }));
  const allReadiness = tenantRows.map((tenant) => {
    const issues: string[] = [];
    if (tenant.isActive && (admins.get(tenant.id) ?? 0) === 0) issues.push("No active restaurant admin");
    if (tenant.isActive && (menus.get(tenant.id) ?? 0) === 0) issues.push("Menu is empty");
    if (tenant.isActive && !configuredHours.has(tenant.id)) issues.push("Business hours not configured");
    if (tenant.isActive && (!tenant.contactPhone || !tenant.contactName)) issues.push("Restaurant contact is incomplete");
    return { id: tenant.id, name: tenant.name, isActive: tenant.isActive, issues };
  }).filter((tenant) => tenant.issues.length > 0 || !tenant.isActive);

  return { tenants: allReadiness.slice(0, 12), attentionCount: allReadiness.filter((tenant) => tenant.isActive && tenant.issues.length > 0).length };
}
