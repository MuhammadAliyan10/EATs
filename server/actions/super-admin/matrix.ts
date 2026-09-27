"use server";

import { db } from "@/database/db";
import { restaurants, orders, tenantBillingLedger, users } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { eq, sum, count, desc, gte, lt, and } from "drizzle-orm";

export async function getMatrixAnalytics(periodDays: number = 90) {
  const session = await getSession();
  if (!session || session.role !== "admin" || session.restaurantId !== null) {
    throw new Error("Unauthorized: God Mode Required");
  }

  const oneYearAgo   = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
  const periodStart  = new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000);
  const prevPeriodStart = new Date(Date.now() - periodDays * 2 * 24 * 60 * 60 * 1000);

  const [allOrders, allTenants, allLedger, prevPeriodOrders, ordersByTenant] = await Promise.all([
    db.query.orders.findMany({
      columns: { totalAmount: true, createdAt: true, orderType: true, deliveryDistanceKm: true, deliveryFee: true, status: true, restaurantId: true },
      where: gte(orders.createdAt, oneYearAgo),
    }),
    db.query.restaurants.findMany({
      columns: { id: true, name: true, isActive: true, createdAt: true, maxDeliveryRadiusKm: true, subscriptionTier: true, commissionRate: true },
    }),
    db.query.tenantBillingLedger.findMany({
      columns: { amount: true, createdAt: true },
      where: gte(tenantBillingLedger.createdAt, oneYearAgo),
    }),
    // Previous period for MoM comparison
    db.query.orders.findMany({
      columns: { totalAmount: true, status: true },
      where: and(gte(orders.createdAt, prevPeriodStart), lt(orders.createdAt, periodStart)),
    }),
    // Per-tenant GMV
    db.select({ name: restaurants.name, gmv: sum(orders.totalAmount), orderCount: count() })
      .from(orders)
      .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
      .groupBy(restaurants.name)
      .orderBy(desc(sum(orders.totalAmount)))
      .limit(8),
  ]);

  const currentPeriodOrders = allOrders.filter(o => o.createdAt && o.createdAt >= periodStart);

  // ── Period KPIs ────────────────────────────────────────────────────────────
  const currentGmv   = currentPeriodOrders.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0);
  const prevGmv      = prevPeriodOrders.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0);
  const currentOrders = currentPeriodOrders.length;
  const prevOrders   = prevPeriodOrders.length;
  const currentAov   = currentOrders > 0 ? currentGmv / currentOrders : 0;
  const prevAov      = prevOrders > 0 ? prevGmv / prevOrders : 0;

  const currentDelivered = currentPeriodOrders.filter(o => o.status === "delivered").length;
  const prevDelivered    = prevPeriodOrders.filter(o => o.status === "delivered").length;
  const currentRate      = currentOrders > 0 ? (currentDelivered / currentOrders) * 100 : 0;
  const prevRate         = prevOrders > 0 ? (prevDelivered / prevOrders) * 100 : 0;

  const gmvDelta      = prevGmv > 0      ? ((currentGmv - prevGmv) / prevGmv) * 100         : 0;
  const ordersDelta   = prevOrders > 0   ? ((currentOrders - prevOrders) / prevOrders) * 100 : 0;
  const aovDelta      = prevAov > 0      ? ((currentAov - prevAov) / prevAov) * 100           : 0;
  const rateDelta     = prevRate > 0     ? ((currentRate - prevRate) / prevRate) * 100         : 0;

  // ── 12-month timeline ──────────────────────────────────────────────────────
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date();
    d.setMonth(d.getMonth() - (11 - i));
    return { label: d.toLocaleDateString("en-US", { month: "short", year: "2-digit" }), year: d.getFullYear(), month: d.getMonth() };
  });

  const monthlyRevenue = months.map(m => {
    const mo = allOrders.filter(o => o.createdAt?.getFullYear() === m.year && o.createdAt?.getMonth() === m.month);
    const ml = allLedger.filter(l => l.createdAt?.getFullYear() === m.year && l.createdAt?.getMonth() === m.month);
    const gmv     = mo.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0);
    const revenue = ml.filter(l => l.amount < 0).reduce((s, l) => s + Math.abs(l.amount), 0);
    const orderCount = mo.length;
    const aov     = orderCount > 0 ? gmv / orderCount : 0;
    return { month: m.label, gmv, revenue, orderCount, aov: Math.round(aov) };
  });

  // ── Daily (last 30 days) ───────────────────────────────────────────────────
  const dailyData = Array.from({ length: 30 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (29 - i));
    const dateStr = d.toISOString().split("T")[0];
    const dayOrders = allOrders.filter(o => (o.createdAt as Date)?.toISOString().startsWith(dateStr));
    const gmv = dayOrders.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0);
    return { date: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }), gmv, orders: dayOrders.length };
  });

  // ── Tenant growth ──────────────────────────────────────────────────────────
  const tenantGrowth = months.map(m => ({
    month: m.label,
    onboarded: allTenants.filter(t => t.createdAt?.getFullYear() === m.year && t.createdAt?.getMonth() === m.month).length,
    cumulative: allTenants.filter(t => {
      const cd = t.createdAt; if (!cd) return false;
      return cd.getFullYear() < m.year || (cd.getFullYear() === m.year && cd.getMonth() <= m.month);
    }).length,
  }));

  // ── Order type breakdown ───────────────────────────────────────────────────
  const typeMap: Record<string, number> = {};
  allOrders.forEach(o => { const k = o.orderType ?? "unknown"; typeMap[k] = (typeMap[k] ?? 0) + 1; });
  const orderTypeData = Object.entries(typeMap).map(([name, value]) => ({
    name: name.charAt(0).toUpperCase() + name.slice(1).replace("_", " "),
    value,
  }));

  // ── Status breakdown ───────────────────────────────────────────────────────
  const statusMap: Record<string, number> = {};
  currentPeriodOrders.forEach(o => { statusMap[o.status] = (statusMap[o.status] ?? 0) + 1; });
  const statusBreakdown = Object.entries(statusMap).map(([status, count]) => ({ status, count }));

  // ── Top tenants ────────────────────────────────────────────────────────────
  const topTenants = ordersByTenant.map(t => ({ name: t.name ?? "Unknown", gmv: Number(t.gmv ?? 0), orderCount: Number(t.orderCount ?? 0) }));

  // ── Cumulative ─────────────────────────────────────────────────────────────
  let rGmv = 0, rRev = 0;
  const cumulativeRevenue = monthlyRevenue.map(m => {
    rGmv += m.gmv; rRev += m.revenue;
    return { month: m.month, cumulativeGmv: rGmv, cumulativeRevenue: rRev };
  });

  // ── Delivery economics ─────────────────────────────────────────────────────
  const orderEconomics = allOrders
    .filter(o => o.orderType === "delivery" && o.deliveryDistanceKm !== null)
    .slice(-150)
    .map(o => ({ distance: Number(o.deliveryDistanceKm ?? 0), fee: o.deliveryFee ?? 0, value: Number(o.totalAmount ?? 0) }));

  // ── Health radar ───────────────────────────────────────────────────────────
  const activeTenants = allTenants.filter(t => t.isActive).length;
  const avgRadius     = allTenants.reduce((s, t) => s + Number(t.maxDeliveryRadiusKm ?? 0), 0) / (allTenants.length || 1);
  const avgAov        = allOrders.length > 0 ? allOrders.reduce((s, o) => s + Number(o.totalAmount ?? 0), 0) / allOrders.length : 0;
  const deliveredAll  = allOrders.filter(o => o.status === "delivered").length;
  const completionRate = allOrders.length > 0 ? (deliveredAll / allOrders.length) * 100 : 0;

  const platformHealth = [
    { metric: "AOV",            value: Math.min(100, Math.round((avgAov / 5000) * 100)) },
    { metric: "Active Tenants", value: Math.min(100, Math.round((activeTenants / (allTenants.length || 1)) * 100)) },
    { metric: "Coverage",       value: Math.min(100, Math.round((avgRadius / 15) * 100)) },
    { metric: "Fulfillment",    value: Math.round(completionRate) },
    { metric: "Monetization",   value: Math.min(100, Math.round(((rRev / (rGmv || 1)) * 100) * 10)) },
  ];

  return {
    kpis: {
      currentGmv, prevGmv, gmvDelta,
      currentOrders, prevOrders, ordersDelta,
      currentAov, prevAov, aovDelta,
      currentRate, prevRate, rateDelta,
    },
    monthlyRevenue,
    dailyData,
    tenantGrowth,
    orderTypeData,
    statusBreakdown,
    topTenants,
    cumulativeRevenue,
    orderEconomics,
    platformHealth,
    activeTenants,
    totalTenants: allTenants.length,
  };
}
