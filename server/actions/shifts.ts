"use server";

import { db } from "@/database/db";
import { registerShifts, orders, restaurants } from "@/database/schema";
import { eq, and, sql, desc } from "drizzle-orm";
import { requireManagerPermission } from "@/lib/auth/session";
import { revalidatePath } from "next/cache";

export async function getCurrentShift() {
  const session = await requireManagerPermission("finance", "read");
  
  const activeShift = await db.query.registerShifts.findFirst({
    where: and(
      eq(registerShifts.restaurantId, session.restaurantId!),
      eq(registerShifts.status, "open"),
    ),
    orderBy: [desc(registerShifts.openedAt)],
    with: {
      openedBy: {
        columns: { name: true }
      }
    }
  });

  if (!activeShift) {
    return { success: true, data: null };
  }

  // Calculate current expected cash (starting float + all COD/Cash orders since openedAt)
  const shiftOrders = await db.query.orders.findMany({
    where: and(
      eq(orders.restaurantId, session.restaurantId!),
      eq(orders.paymentMethod, "Cash"),
      eq(orders.paymentStatus, "paid"),
      sql`${orders.createdAt} >= ${activeShift.openedAt}`
    ),
    columns: {
      totalAmount: true
    }
  });

  const cashSales = shiftOrders.reduce((sum, o) => sum + o.totalAmount, 0);
  const expectedCash = activeShift.startingFloat + cashSales;

  return { 
    success: true, 
    data: { 
      ...activeShift, 
      expectedCash,
      cashSales
    } 
  };
}

export async function openShift(startingFloat: number) {
  const session = await requireManagerPermission("finance", "update");
  if (!Number.isSafeInteger(startingFloat) || startingFloat < 0 || startingFloat > 100_000_000) return { success: false, error: "Invalid starting float." };

  try {
    if (!session.restaurantId) throw new Error("No restaurant context");

    const newShift = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`register:${session.restaurantId}`}))`);
      const existing = await tx.query.registerShifts.findFirst({
        where: and(eq(registerShifts.restaurantId, session.restaurantId!), eq(registerShifts.status, "open")),
      });
      if (existing) return null;
      const [created] = await tx.insert(registerShifts).values({
        restaurantId: session.restaurantId!, openedById: session.id, startingFloat,
        expectedCash: startingFloat, status: "open",
      }).returning();
      return created;
    });
    if (!newShift) return { success: false, error: "A shift is already open. Close it first." };

    revalidatePath("/admin/dashboard");
    revalidatePath("/admin/finance");
    return { success: true, data: newShift };
  } catch (error: unknown) {
    console.error("Error opening shift:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to open shift" };
  }
}

export async function closeShift(shiftId: string, actualCash: number, notes?: string) {
  const session = await requireManagerPermission("finance", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  if (!Number.isSafeInteger(actualCash) || actualCash < 0 || actualCash > 100_000_000 || (notes && notes.length > 2000)) return { success: false, error: "Invalid register closing details." };

  try {
    const shift = await db.query.registerShifts.findFirst({
      where: and(eq(registerShifts.id, shiftId), eq(registerShifts.restaurantId, session.restaurantId))
    });

    if (!shift || shift.status === "closed") {
      throw new Error("Shift not found or already closed");
    }

    // Calculate final expected cash
    const shiftOrders = await db.query.orders.findMany({
      where: and(
        eq(orders.restaurantId, session.restaurantId!),
        eq(orders.paymentMethod, "Cash"),
        eq(orders.paymentStatus, "paid"),
        sql`${orders.createdAt} >= ${shift.openedAt}`
      ),
      columns: {
        totalAmount: true
      }
    });

    const cashSales = shiftOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const expectedCash = shift.startingFloat + cashSales;
    const variance = actualCash - expectedCash;

    const [closedShift] = await db.update(registerShifts)
      .set({
        closedById: session.id,
        closedAt: new Date(),
        actualCash,
        expectedCash,
        variance,
        notes: notes || null,
        status: "closed"
      })
      .where(and(eq(registerShifts.id, shiftId), eq(registerShifts.restaurantId, session.restaurantId), eq(registerShifts.status, "open")))
      .returning();
    if (!closedShift) return { success: false, error: "Shift is no longer open." };

    // Fetch Void & Waste stats during this shift for Z-Report
    const voidOrders = await db.query.orders.findMany({
      where: and(
        eq(orders.restaurantId, session.restaurantId),
        eq(orders.status, "cancelled"),
        sql`${orders.createdAt} >= ${shift.openedAt}`
      ),
      columns: {
        id: true,
        totalAmount: true,
        voidReason: true,
        isWaste: true
      }
    });

    const totalVoidAmount = voidOrders.filter(o => !o.isWaste).reduce((sum, o) => sum + o.totalAmount, 0);
    const totalWasteAmount = voidOrders.filter(o => o.isWaste).reduce((sum, o) => sum + o.totalAmount, 0);
    const [restaurant] = await db.select({ name: restaurants.name }).from(restaurants)
      .where(eq(restaurants.id, session.restaurantId)).limit(1);

    revalidatePath("/admin/dashboard");
    revalidatePath("/admin/finance");

    return { 
      success: true, 
      data: {
        ...closedShift,
        cashSales,
        totalVoidAmount,
        totalWasteAmount,
        voidCount: voidOrders.length,
        restaurantName: restaurant?.name ?? session.restaurantName,
      } 
    };
  } catch (error: unknown) {
    console.error("Error closing shift:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to close shift" };
  }
}
