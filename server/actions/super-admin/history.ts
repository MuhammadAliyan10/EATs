"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";
import { tenantBillingLedger, restaurants } from "@/database/schema";
import { desc, eq } from "drizzle-orm";

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "admin" || session.restaurantId !== null) {
    throw new Error("Unauthorized: God Mode Required");
  }
}

export async function getTransactionHistory() {
  await checkGodMode();

  // Fetch the latest 500 ledger transactions for the platform
  const history = await db
    .select({
      id: tenantBillingLedger.id,
      amount: tenantBillingLedger.amount,
      balanceAfter: tenantBillingLedger.balanceAfter,
      description: tenantBillingLedger.description,
      orderId: tenantBillingLedger.orderId,
      createdAt: tenantBillingLedger.createdAt,
      restaurantName: restaurants.name,
      restaurantSlug: restaurants.slug,
    })
    .from(tenantBillingLedger)
    .innerJoin(restaurants, eq(tenantBillingLedger.restaurantId, restaurants.id))
    .orderBy(desc(tenantBillingLedger.createdAt))
    .limit(500);

  return history;
}
