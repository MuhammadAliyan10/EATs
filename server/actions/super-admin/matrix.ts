"use server";

import { db } from "@/database/db";
import { restaurants, orders, tenantBillingLedger } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { sql } from "drizzle-orm";
import { eq, sum, count, desc, gte, lt } from "drizzle-orm";

export async function getMatrixAnalytics() {
  const session = await getSession();

  if (!session || session.role !== "admin" || session.restaurantId !== null) {
    throw new Error("Unauthorized: God Mode Required");
  }

  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

  // 1. Last 12 Months Data Generation (Restricted to 1 year to prevent memory bloat)
  const allOrders = await db.query.orders.findMany({
    columns: { 
      totalAmount: true, 
      createdAt: true, 
      orderType: true,
      deliveryDistanceKm: true,
      deliveryFee: true,
      status: true
    },
    where: gte(orders.createdAt, oneYearAgo)
  });

  const allTenants = await db.query.restaurants.findMany({
    columns: { createdAt: true, id: true, name: true, isActive: true, maxDeliveryRadiusKm: true },
  });

  const allLedger = await db.query.tenantBillingLedger.findMany({
    columns: { amount: true, createdAt: true },
    where: gte(tenantBillingLedger.createdAt, oneYearAgo)
  });

  // Grouping helpers
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date();
    d.setMonth(d.getMonth() - (11 - i));
    return {
      label: d.toLocaleDateString("en-US", { month: "short", year: "numeric" }),
      year: d.getFullYear(),
      month: d.getMonth(),
    };
  });

  // 1. Monthly GMV & Revenue (Last 12 Months)
  const monthlyRevenue = months.map((m) => {
    const monthOrders = allOrders.filter(
      (o) => o.createdAt?.getFullYear() === m.year && o.createdAt?.getMonth() === m.month
    );
    const monthLedger = allLedger.filter(
      (l) => l.createdAt?.getFullYear() === m.year && l.createdAt?.getMonth() === m.month
    );

    const gmv = monthOrders.reduce((acc, o) => acc + (o.totalAmount || 0), 0);
    // Platform revenue is negative ledger amount
    const revenue = monthLedger
      .filter((l) => l.amount < 0)
      .reduce((acc, l) => acc + Math.abs(l.amount), 0);

    return {
      month: m.label,
      gmv,
      revenue,
    };
  });

  // 2. Tenant Onboarding (Last 12 Months)
  const tenantGrowth = months.map((m) => {
    const onboarded = allTenants.filter(
      (t) => t.createdAt?.getFullYear() === m.year && t.createdAt?.getMonth() === m.month
    ).length;

    return {
      month: m.label,
      onboarded,
    };
  });

  // 3. Order Type Distribution (DB Level Aggregation)
  const orderTypesData = await db.select({
    type: orders.orderType,
    count: count()
  })
  .from(orders)
  .groupBy(orders.orderType);

  const orderTypeData = orderTypesData.map(t => ({
    name: t.type ? t.type.charAt(0).toUpperCase() + t.type.slice(1).replace("_", " ") : "Unknown",
    value: t.count
  }));

  // 4. Top Tenants by GMV (DB Level Aggregation)
  const topTenantsData = await db.select({
    name: restaurants.name,
    gmv: sum(orders.totalAmount)
  })
  .from(orders)
  .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
  .groupBy(restaurants.name)
  .orderBy(desc(sum(orders.totalAmount)))
  .limit(5);

  const topTenants = topTenantsData.map(t => ({ 
    name: t.name || 'Unknown', 
    gmv: Number(t.gmv || 0) 
  }));

  // 5. Cumulative Revenue (Area Chart)
  let runningGmv = 0;
  let runningRevenue = 0;
  const cumulativeRevenue = monthlyRevenue.map(m => {
    runningGmv += m.gmv;
    runningRevenue += m.revenue;
    return {
      month: m.month,
      cumulativeGmv: runningGmv,
      cumulativeRevenue: runningRevenue
    };
  });

  // 6. Order Economics (Scatter Chart) - Distance vs Delivery Fee
  const orderEconomics = allOrders
    .filter(o => o.orderType === "delivery" && o.deliveryDistanceKm !== null)
    .slice(-100) // Sample last 100 for performance/cleanliness
    .map(o => ({
      distance: Number(o.deliveryDistanceKm) || 0,
      fee: o.deliveryFee || 0,
      value: o.totalAmount || 0
    }));

  // 7. Platform Health (Radar Chart)
  // Calculate AOV
  const avgOrderValue = allOrders.length > 0 
    ? allOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0) / allOrders.length 
    : 0;
  const aovScore = Math.min(100, (avgOrderValue / 5000) * 100); // Normalize assuming Rs 5000 is excellent AOV

  // Calculate Tenant Activity
  const activeTenants = allTenants.filter(t => t.isActive).length;
  const activityScore = allTenants.length > 0 ? (activeTenants / allTenants.length) * 100 : 0;

  // Calculate Delivery Coverage 
  const avgRadius = allTenants.length > 0
    ? allTenants.reduce((sum, t) => sum + Number(t.maxDeliveryRadiusKm || 0), 0) / allTenants.length
    : 0;
  const coverageScore = Math.min(100, (avgRadius / 15) * 100); // Assume 15km avg is 100%

  // Calculate Completion Rate
  const completedOrders = allOrders.filter(o => o.status === "delivered" || o.status === "approved").length;
  const completionScore = allOrders.length > 0 ? (completedOrders / allOrders.length) * 100 : 0;

  // Calculate Revenue Capture Rate
  const totalGmv = runningGmv;
  const totalRev = runningRevenue;
  const captureScore = totalGmv > 0 ? Math.min(100, ((totalRev / totalGmv) * 100) * 10) : 0; // Assume 10% take rate is 100 score

  const platformHealth = [
    { metric: "AOV Velocity", value: Math.round(aovScore) },
    { metric: "Tenant Activity", value: Math.round(activityScore) },
    { metric: "Delivery Reach", value: Math.round(coverageScore) },
    { metric: "Order Success", value: Math.round(completionScore) },
    { metric: "Monetization", value: Math.round(captureScore) },
  ];

  return {
    monthlyRevenue,
    tenantGrowth,
    orderTypeData,
    topTenants,
    cumulativeRevenue,
    orderEconomics,
    platformHealth
  };
}
