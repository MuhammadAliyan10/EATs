"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";
import { orders, restaurants, tenantBillingLedger } from "@/database/schema";
import { eq, desc, and, gte, sum } from "drizzle-orm";
import { subDays } from "date-fns";
import { unstable_cache } from "next/cache";

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") {
    throw new Error("Unauthorized: God Mode Required");
  }
}

const getPlatformRevenueStatsCached = (periodDays: number) => unstable_cache(
  async () => {
    const periodStart = subDays(new Date(), periodDays);
    const prevPeriodStart = subDays(new Date(), periodDays * 2);

    const [
      allTenants,
      currentOrders,
      prevOrders,
      recentLedger
    ] = await Promise.all([
      db.query.restaurants.findMany({
        columns: { id: true, name: true, slug: true, currentBalance: true, isActive: true },
      }),
      
      db.query.orders.findMany({
        columns: { id: true, subtotal: true, totalAmount: true, createdAt: true, restaurantId: true, status: true },
        where: and(gte(orders.createdAt, periodStart), eq(orders.status, "delivered")),
        with: { restaurant: { columns: { name: true, commissionRate: true, fixedFeePerOrder: true } } },
      }),
      
      db.query.orders.findMany({
        columns: { id: true, subtotal: true, totalAmount: true, status: true, restaurantId: true, createdAt: true },
        where: and(gte(orders.createdAt, prevPeriodStart), eq(orders.status, "delivered")),
        with: { restaurant: { columns: { commissionRate: true, fixedFeePerOrder: true } } },
      }),

      db.query.tenantBillingLedger.findMany({
        with: { restaurant: { columns: { name: true } } },
        orderBy: [desc(tenantBillingLedger.createdAt)],
        limit: 15,
      })
    ]);

    let currentGmv = 0;
    let currentPlatformRevenue = 0;
    let currentRestaurantEarnings = 0;
    const dailyMap: Record<string, { gmv: number; platform: number; restaurant: number }> = {};
    const tenantMap: Record<string, { name: string; gmv: number; platformCut: number; net: number; balance: number }> = {};

    allTenants.forEach(t => {
      tenantMap[t.id] = { name: t.name, gmv: 0, platformCut: 0, net: 0, balance: t.currentBalance };
    });

    currentOrders.forEach(o => {
      if (o.status !== "delivered") return;
      
      const oGmv = o.totalAmount || 0;
      const commission = ((o.subtotal || 0) * Number(o.restaurant.commissionRate)) / 100;
      const fixedFee = o.restaurant.fixedFeePerOrder || 0;
      const pRev = commission + fixedFee;
      const rNet = oGmv - pRev;

      currentGmv += oGmv;
      currentPlatformRevenue += pRev;
      currentRestaurantEarnings += rNet;

      const dateStr = o.createdAt!.toISOString().split("T")[0];
      if (!dailyMap[dateStr]) dailyMap[dateStr] = { gmv: 0, platform: 0, restaurant: 0 };
      dailyMap[dateStr].gmv += oGmv;
      dailyMap[dateStr].platform += pRev;
      dailyMap[dateStr].restaurant += rNet;

      if (tenantMap[o.restaurantId]) {
        tenantMap[o.restaurantId].gmv += oGmv;
        tenantMap[o.restaurantId].platformCut += pRev;
        tenantMap[o.restaurantId].net += rNet;
      }
    });

    let prevGmv = 0;
    let prevPlatformRevenue = 0;
    let prevRestaurantEarnings = 0;

    prevOrders.forEach(o => {
      if (o.createdAt && o.createdAt >= periodStart) return; 
      if (o.status !== "delivered") return;
      
      const oGmv = o.totalAmount || 0;
      const commission = ((o.subtotal || 0) * Number(o.restaurant.commissionRate)) / 100;
      const fixedFee = o.restaurant.fixedFeePerOrder || 0;
      const pRev = commission + fixedFee;
      const rNet = oGmv - pRev;

      prevGmv += oGmv;
      prevPlatformRevenue += pRev;
      prevRestaurantEarnings += rNet;
    });

    const gmvDelta = prevGmv > 0 ? ((currentGmv - prevGmv) / prevGmv) * 100 : 0;
    const platformRevDelta = prevPlatformRevenue > 0 ? ((currentPlatformRevenue - prevPlatformRevenue) / prevPlatformRevenue) * 100 : 0;
    const restaurantEarningsDelta = prevRestaurantEarnings > 0 ? ((currentRestaurantEarnings - prevRestaurantEarnings) / prevRestaurantEarnings) * 100 : 0;

    const totalPendingSettlements = allTenants.filter(t => t.currentBalance > 0).reduce((acc, t) => acc + t.currentBalance, 0);

    const chartData = Object.keys(dailyMap).sort().map(date => ({
      date,
      ...dailyMap[date]
    }));

    const tenantPerformance = Object.values(tenantMap).sort((a, b) => b.gmv - a.gmv);

    return {
      kpis: {
        currentGmv, prevGmv, gmvDelta,
        currentPlatformRevenue, prevPlatformRevenue, platformRevDelta,
        currentRestaurantEarnings, prevRestaurantEarnings, restaurantEarningsDelta,
        totalPendingSettlements
      },
      chartData,
      tenantPerformance,
      recentLedger
    };
  },
  [`super-admin-finance-${periodDays}`],
  { tags: [`super-admin-finance-${periodDays}`], revalidate: 3600 }
)();

export async function getPlatformRevenueStats(periodDays: number = 30) {
  await checkGodMode();
  return getPlatformRevenueStatsCached(periodDays);
}
