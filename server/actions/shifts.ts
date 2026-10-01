"use server";

import { db } from "@/database/db";
import { financialEvents, orders, restaurants } from "@/database/schema";
import { and, eq, gte } from "drizzle-orm";
import { requireManagerPermission } from "@/lib/auth/session";
import { calculateExpectedCash } from "@/lib/finance-calculations";
import { closeRegister, getRegisterState, openRegister } from "@/server/actions/finance";

type CurrentShift = NonNullable<Extract<Awaited<ReturnType<typeof getRegisterState>>, { success: true }>["data"]> & { cashSales: number };
type ClosedShift = {
  id: string; openedAt: Date; startingFloat: number; expectedCash: number; actualCash: number | null; variance: number | null;
  cashSales: number; totalVoidAmount: number; totalWasteAmount: number; voidCount: number; restaurantName: string;
};

export async function getCurrentShift(): Promise<{ success: true; data: CurrentShift | null } | { success: false; error: string }> {
  const session = await requireManagerPermission("finance", "read");
  const result = await getRegisterState();
  if (!result.success) return result;
  if (!result.data) return { success: true, data: null };
  const events = await db.select({ type: financialEvents.type, direction: financialEvents.direction, amount: financialEvents.amount, paymentMethod: financialEvents.paymentMethod })
    .from(financialEvents).where(and(eq(financialEvents.restaurantId, session.restaurantId!), eq(financialEvents.shiftId, result.data.id)));
  const expectedCash = calculateExpectedCash(result.data.startingFloat, events);
  return { success: true as const, data: { ...result.data, expectedCash, cashSales: expectedCash - result.data.startingFloat } };
}

export async function openShift(startingFloat: number) {
  return openRegister(startingFloat);
}

/** Keep the legacy shift-manager contract while using the one register close mutation. */
export async function closeShift(shiftId: string, actualCash: number, notes?: string): Promise<{ success: true; data: ClosedShift; alreadyClosed?: boolean } | { success: false; error: string }> {
  const session = await requireManagerPermission("finance", "read");
  const result = await closeRegister(shiftId, actualCash, notes);
  if (!result.success) return result;
  const shift = result.data;
  let restaurantName = session.restaurantName ?? "Restaurant";
  let totalVoidAmount = 0;
  let totalWasteAmount = 0;
  let voidCount = 0;
  try {
    const [restaurant] = await db.select({ name: restaurants.name }).from(restaurants).where(eq(restaurants.id, session.restaurantId!)).limit(1);
    restaurantName = restaurant?.name ?? restaurantName;
    const voidRows = await db.select({ totalAmount: orders.totalAmount, isWaste: orders.isWaste }).from(orders).where(and(
      eq(orders.restaurantId, session.restaurantId!), eq(orders.status, "cancelled"), gte(orders.createdAt, shift.openedAt),
    ));
    totalVoidAmount = voidRows.filter((order) => !order.isWaste).reduce((sum, order) => sum + order.totalAmount, 0);
    totalWasteAmount = voidRows.filter((order) => order.isWaste).reduce((sum, order) => sum + order.totalAmount, 0);
    voidCount = voidRows.length;
  } catch (error) {
    // The register transaction is already committed. Z-report enrichment may
    // fail without changing that business result.
    console.error("Could not enrich committed shift close report:", error);
  }
  return { success: true as const, data: { ...shift, cashSales: shift.expectedCash - shift.startingFloat, totalVoidAmount, totalWasteAmount, voidCount, restaurantName } };
}
