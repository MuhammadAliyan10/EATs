"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";
import { restaurants, tenantBillingLedger, orders } from "@/database/schema";
import { eq, desc, and, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "admin" || session.restaurantId !== null) {
    throw new Error("Unauthorized: God Mode Required");
  }
}

export async function getTenantBalances() {
  await checkGodMode();

  // For each restaurant, we want their current balance, name, total orders, and last settlement date
  // Since drizzle doesn't natively support complex group by with all these mixed easily in one pass without raw SQL,
  // we'll fetch restaurants and their basic aggregates.

  const allRestaurants = await db.select({
    id: restaurants.id,
    name: restaurants.name,
    slug: restaurants.slug,
    currentBalance: restaurants.currentBalance,
    commissionRate: restaurants.commissionRate,
    fixedFeePerOrder: restaurants.fixedFeePerOrder,
    isActive: restaurants.isActive,
  }).from(restaurants);

  // We can fetch order counts separately for accuracy or join.
  // For simplicity and speed in this dashboard, we do a raw query for order counts:
  const orderCounts = await db.select({
    restaurantId: orders.restaurantId,
    count: sql<number>`count(${orders.id})`,
  }).from(orders).groupBy(orders.restaurantId);

  const lastSettlements = await db.select({
    restaurantId: tenantBillingLedger.restaurantId,
    lastDate: sql<Date>`max(${tenantBillingLedger.createdAt})`,
  }).from(tenantBillingLedger)
    .where(sql`${tenantBillingLedger.amount} > 0`) // positive amount = settlement/payout
    .groupBy(tenantBillingLedger.restaurantId);

  return allRestaurants.map(r => {
    const ordersMatch = orderCounts.find(o => o.restaurantId === r.id);
    const settlementMatch = lastSettlements.find(s => s.restaurantId === r.id);
    return {
      ...r,
      totalOrders: Number(ordersMatch?.count || 0),
      lastSettlementAt: settlementMatch?.lastDate || null,
    };
  });
}

export async function settleTenantBalance(restaurantId: string, amountToSettle: number, notes: string) {
  await checkGodMode();

  if (amountToSettle <= 0) {
    throw new Error("Settlement amount must be positive.");
  }

  // Get current restaurant
  const restaurant = await db.query.restaurants.findFirst({
    where: eq(restaurants.id, restaurantId),
  });

  if (!restaurant) throw new Error("Restaurant not found");

  const newBalance = restaurant.currentBalance + amountToSettle;

  // Insert ledger entry for the settlement
  await db.insert(tenantBillingLedger).values({
    restaurantId,
    amount: amountToSettle,
    balanceAfter: newBalance,
    description: `Settlement: ${notes}`,
  });

  // Update restaurant balance
  await db.update(restaurants)
    .set({ currentBalance: newBalance })
    .where(eq(restaurants.id, restaurantId));

  revalidatePath("/super-admin/finance/settlements");
  return { success: true, newBalance };
}
