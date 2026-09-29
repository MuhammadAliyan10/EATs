"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";
import { restaurants, tenantBillingLedger, orders, activityLog } from "@/database/schema";
import { eq, desc, and, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") {
    throw new Error("Unauthorized: God Mode Required");
  }
  return session;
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
  const actor = await checkGodMode();

  const parsed = z.object({ restaurantId: z.string().uuid(), amount: z.number().int().positive().max(100_000_000), notes: z.string().trim().max(1000) }).parse({ restaurantId, amount: amountToSettle, notes });

  const newBalance = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`settlement:${parsed.restaurantId}`}))`);
    const [restaurant] = await tx.select({ currentBalance: restaurants.currentBalance })
      .from(restaurants)
      .where(eq(restaurants.id, parsed.restaurantId))
      .limit(1);
    if (!restaurant) throw new Error("Restaurant not found");
    const balance = restaurant.currentBalance + parsed.amount;
    if (!Number.isSafeInteger(balance) || balance > 2_147_483_647) throw new Error("Settlement would exceed the supported balance range.");
    await tx.insert(tenantBillingLedger).values({
      restaurantId: parsed.restaurantId,
      entryType: "settlement",
      amount: parsed.amount,
      balanceAfter: balance,
      description: `Settlement: ${parsed.notes || "No note provided"}`,
    });
    await tx.update(restaurants).set({ currentBalance: balance }).where(eq(restaurants.id, parsed.restaurantId));
    await tx.insert(activityLog).values({
      userId: null,
      action: "platform.tenant.settlement_recorded",
      targetType: "restaurant",
      targetId: parsed.restaurantId,
      metadata: { actorPlatformAdminId: actor.id, amount: parsed.amount, note: parsed.notes },
    });
    return balance;
  });

  revalidatePath("/super-admin/finance/settlements");
  return { success: true, newBalance };
}
