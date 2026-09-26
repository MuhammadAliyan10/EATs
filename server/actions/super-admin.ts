"use server";

import { db } from "@/database/db";
import { restaurants, orders, tenantBillingLedger } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { eq, sum, lt, desc, gte, and } from "drizzle-orm";

export async function getDashboardMetrics() {
  const session = await getSession();

  if (!session || session.role !== "admin" || session.restaurantId !== null) {
    throw new Error("Unauthorized: God Mode Required");
  }

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  // Execute all heavy aggregations in parallel
  const [
    tenantsData,
    gmvData,
    revenueData,
    recentLedger,
    recentOrders,
    chartOrders
  ] = await Promise.all([
    // 1. Tenants Health
    db.query.restaurants.findMany({
      columns: {
        id: true,
        slug: true,
        name: true,
        isActive: true,
        currentBalance: true,
      },
      orderBy: (restaurants, { desc }) => [desc(restaurants.currentBalance)],
    }),
    
    // 2. Gross GMV (Last 30 Days)
    db.select({ totalGmv: sum(orders.totalAmount) })
      .from(orders)
      .where(gte(orders.createdAt, thirtyDaysAgo)),
      
    // 3. Platform Revenue (All time negative ledger amounts = platform fees collected)
    db.select({ totalFees: sum(tenantBillingLedger.amount) })
      .from(tenantBillingLedger)
      .where(lt(tenantBillingLedger.amount, 0)),

    // 4. Recent Ledger Activity
    db.query.tenantBillingLedger.findMany({
      with: {
        restaurant: {
          columns: { name: true }
        }
      },
      orderBy: [desc(tenantBillingLedger.createdAt)],
      limit: 5,
    }),

    // 5. Recent Orders
    db.query.orders.findMany({
      with: {
        restaurant: {
          columns: { name: true }
        }
      },
      orderBy: [desc(orders.createdAt)],
      limit: 5,
    }),
    
    // 6. Last 7 Days Orders for Chart
    db.query.orders.findMany({
      columns: { totalAmount: true, createdAt: true },
      where: gte(orders.createdAt, new Date(Date.now() - 7 * 24 * 60 * 60 * 1000))
    })
  ]);

  const totalGmv = gmvData[0]?.totalGmv ? Number(gmvData[0].totalGmv) : 0;
  
  // Convert negative deductions to positive revenue figures
  const platformRevenue = revenueData[0]?.totalFees ? Math.abs(Number(revenueData[0].totalFees)) : 0;

  // Aggregate chart data
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return d.toISOString().split("T")[0]; // YYYY-MM-DD
  });

  const chartData = last7Days.map(dateStr => {
    const dayOrders = chartOrders.filter(o => (o.createdAt as Date).toISOString().startsWith(dateStr));
    const dayGmv = dayOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    return {
      date: new Date(dateStr).toLocaleDateString("en-US", { weekday: "short" }),
      gmv: dayGmv
    };
  });

  return {
    metrics: {
      totalTenants: tenantsData.length,
      grossGmv30d: totalGmv,
      platformRevenue: platformRevenue,
    },
    chartData,
    tenants: tenantsData,
    recentLedger,
    recentOrders
  };
}
