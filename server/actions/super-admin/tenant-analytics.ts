"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";
import { orders, restaurants } from "@/database/schema";
import { eq, desc, and, sql, gte } from "drizzle-orm";
import { subDays } from "date-fns";
import { unstable_cache } from "next/cache";

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") {
    throw new Error("Unauthorized: God Mode Required");
  }
}

const getTenantAnalyticsCached = (tenantId: string) => unstable_cache(
  async () => {
    const restaurant = await db.query.restaurants.findFirst({
      where: eq(restaurants.id, tenantId),
    });

    if (!restaurant) throw new Error("Tenant not found");

    const ninetyDaysAgo = subDays(new Date(), 90);

    const tenantOrders = await db.query.orders.findMany({
      where: and(
        eq(orders.restaurantId, tenantId),
        gte(orders.createdAt, ninetyDaysAgo)
      ),
      orderBy: [desc(orders.createdAt)],
    });

    let totalRevenue = 0;
    let totalDelivered = 0;
    
    const sourceCount: Record<string, number> = { website: 0, whatsapp: 0, qr: 0, admin: 0, system: 0 };
    const typeCount: Record<string, number> = { delivery: 0, pickup: 0, dine_in: 0 };
    const dailyData: Record<string, { date: string, orders: number, revenue: number }> = {};

    tenantOrders.forEach(order => {
      if (order.status === "delivered") {
        totalRevenue += order.totalAmount;
        totalDelivered++;
      }

      sourceCount[order.source] = (sourceCount[order.source] || 0) + 1;
      typeCount[order.orderType] = (typeCount[order.orderType] || 0) + 1;

      if (order.createdAt) {
        const dateStr = order.createdAt.toISOString().split("T")[0];
        if (!dailyData[dateStr]) {
          dailyData[dateStr] = { date: dateStr, orders: 0, revenue: 0 };
        }
        dailyData[dateStr].orders += 1;
        if (order.status === "delivered") {
          dailyData[dateStr].revenue += order.totalAmount;
        }
      }
    });

    const chartData = Object.values(dailyData).sort((a, b) => a.date.localeCompare(b.date)).slice(-30);

    const sourceChartData = Object.keys(sourceCount)
      .filter(k => sourceCount[k] > 0)
      .map(key => ({
        name: key.charAt(0).toUpperCase() + key.slice(1),
        value: sourceCount[key]
      }));

    const typeChartData = Object.keys(typeCount)
      .filter(k => typeCount[k] > 0)
      .map(key => ({
        name: key.replace("_", " ").charAt(0).toUpperCase() + key.slice(1),
        value: typeCount[key]
      }));

    return {
      restaurant,
      metrics: {
        totalOrders90d: tenantOrders.length,
        totalDelivered90d: totalDelivered,
        totalRevenue90d: totalRevenue,
        completionRate: tenantOrders.length > 0 ? (totalDelivered / tenantOrders.length) * 100 : 0
      },
      chartData,
      sourceChartData,
      typeChartData,
      recentOrders: tenantOrders.slice(0, 10).map(o => ({
        id: o.id,
        customerName: o.customerName,
        totalAmount: o.totalAmount,
        status: o.status,
        source: o.source,
        createdAt: o.createdAt
      }))
    };
  },
  [`tenant-analytics-${tenantId}`],
  { tags: [`tenant-analytics-${tenantId}`], revalidate: 3600 }
)();

export async function getTenantAnalytics(tenantId: string) {
  await checkGodMode();
  return getTenantAnalyticsCached(tenantId);
}
