"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";
import { orders, restaurants } from "@/database/schema";
import { eq, desc, and, gte } from "drizzle-orm";
import { subDays, startOfDay, startOfWeek, startOfMonth } from "date-fns";

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "admin" || session.restaurantId !== null) {
    throw new Error("Unauthorized: God Mode Required");
  }
}

export async function getPlatformRevenueStats() {
  await checkGodMode();

  // Fetch orders from the last 90 days to calculate trends and stats
  const ninetyDaysAgo = subDays(new Date(), 90);

  const rawOrders = await db
    .select({
      id: orders.id,
      createdAt: orders.createdAt,
      subtotal: orders.subtotal,
      commissionRate: restaurants.commissionRate,
      fixedFeePerOrder: restaurants.fixedFeePerOrder,
      restaurantName: restaurants.name,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(and(
      eq(orders.status, "delivered"),
      gte(orders.createdAt, ninetyDaysAgo)
    ))
    .orderBy(desc(orders.createdAt));

  // Process data
  const now = new Date();
  const startOfTodayDate = startOfDay(now);
  const startOfWeekDate = startOfWeek(now, { weekStartsOn: 1 });
  const startOfMonthDate = startOfMonth(now);

  let todayRevenue = 0;
  let weekRevenue = 0;
  let monthRevenue = 0;
  let total90DayRevenue = 0;

  // Chart data: Group by date string YYYY-MM-DD
  const dailyData: Record<string, number> = {};

  const recentTransactions = rawOrders.slice(0, 50).map(order => {
    const commission = (order.subtotal * Number(order.commissionRate)) / 100;
    const fixedFee = order.fixedFeePerOrder;
    const totalPlatformRevenue = commission + fixedFee;
    
    return {
      orderId: order.id,
      restaurantName: order.restaurantName,
      date: order.createdAt,
      subtotal: order.subtotal,
      commission,
      fixedFee,
      totalPlatformRevenue
    };
  });

  rawOrders.forEach(order => {
    const commission = (order.subtotal * Number(order.commissionRate)) / 100;
    const fixedFee = order.fixedFeePerOrder;
    const rev = commission + fixedFee;

    total90DayRevenue += rev;

    const orderDate = order.createdAt!;
    if (orderDate >= startOfTodayDate) todayRevenue += rev;
    if (orderDate >= startOfWeekDate) weekRevenue += rev;
    if (orderDate >= startOfMonthDate) monthRevenue += rev;

    const dateStr = orderDate.toISOString().split("T")[0];
    if (!dailyData[dateStr]) dailyData[dateStr] = 0;
    dailyData[dateStr] += rev;
  });

  // Convert chart data to array and sort chronologically
  const chartData = Object.keys(dailyData)
    .sort()
    .map(date => ({
      date,
      revenue: dailyData[date]
    }))
    .slice(-30); // Last 30 days of data for the chart

  return {
    todayRevenue,
    weekRevenue,
    monthRevenue,
    total90DayRevenue,
    chartData,
    recentTransactions
  };
}
