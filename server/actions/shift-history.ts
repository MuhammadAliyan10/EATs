"use server";

import { db } from "@/database/db";
import { orders, registerShifts, users, financialEvents } from "@/database/schema";
import { requireManagerPermission } from "@/lib/auth/session";
import { and, eq, gte, lte, desc } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

export async function getShiftDetails(shiftId: string) {
  const session = await requireManagerPermission("finance", "read");

  try {
    const openedByAlias = alias(users, "openedByAlias");
    const closedByAlias = alias(users, "closedByAlias");

    const shiftRows = await db
      .select({
        id: registerShifts.id,
        openedAt: registerShifts.openedAt,
        closedAt: registerShifts.closedAt,
        startingFloat: registerShifts.startingFloat,
        expectedCash: registerShifts.expectedCash,
        actualCash: registerShifts.actualCash,
        variance: registerShifts.variance,
        status: registerShifts.status,
        notes: registerShifts.notes,
        openedByName: openedByAlias.name,
        closedByName: closedByAlias.name,
      })
      .from(registerShifts)
      .leftJoin(openedByAlias, and(eq(openedByAlias.id, registerShifts.openedById), eq(openedByAlias.restaurantId, session.restaurantId!)))
      .leftJoin(closedByAlias, and(eq(closedByAlias.id, registerShifts.closedById), eq(closedByAlias.restaurantId, session.restaurantId!)))
      .where(and(eq(registerShifts.id, shiftId), eq(registerShifts.restaurantId, session.restaurantId!)));

    if (shiftRows.length === 0) {
      return { success: false, error: "Shift not found" };
    }

    const shift = shiftRows[0];
    const upperBound = shift.closedAt || new Date();

    const ridersAlias = alias(users, "ridersAlias");
    const waitersAlias = alias(users, "waitersAlias");

    const boundedOrders = await db
      .select({
        id: orders.id,
        customerName: orders.customerName,
        totalAmount: orders.totalAmount,
        paymentMethod: orders.paymentMethod,
        orderType: orders.orderType,
        createdAt: orders.createdAt,
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        riderId: orders.riderId,
        waiterId: orders.waiterId,
        riderName: ridersAlias.name,
        waiterName: waitersAlias.name,
      })
      .from(orders)
      .leftJoin(ridersAlias, and(eq(orders.riderId, ridersAlias.id), eq(ridersAlias.restaurantId, session.restaurantId!)))
      .leftJoin(waitersAlias, and(eq(orders.waiterId, waitersAlias.id), eq(waitersAlias.restaurantId, session.restaurantId!)))
      .where(
        and(
          eq(orders.restaurantId, session.restaurantId!),
          gte(orders.createdAt, shift.openedAt),
          lte(orders.createdAt, upperBound)
        )
      )
      .orderBy(desc(orders.createdAt));

    let totalGross = 0;
    let cashCollected = 0;
    let digitalCollected = 0;
    let cashWithRiders = 0;
    let cashWithWaiters = 0;
    let unpaidCredit = 0;
    
    const unpaidRidersMap = new Map<string, { name: string, amount: number, orders: string[] }>();
    const unpaidWaitersMap = new Map<string, { name: string, amount: number, orders: string[] }>();

    for (const o of boundedOrders) {
      if (o.paymentStatus === "refunded") continue;
      const isLost = ["cancelled", "rejected"].includes(o.status);
      if (o.paymentStatus === "paid") {
        if (!isLost) totalGross += o.totalAmount;
        continue;
      }

      if (isLost) continue;
      totalGross += o.totalAmount;
      if (o.paymentStatus === "collected_by_rider" && (o.paymentMethod === "Cash" || o.paymentMethod === "COD") && o.orderType === "delivery" && o.riderId) {
        // The customer paid the rider; this money is still outside the register.
        cashWithRiders += o.totalAmount;
        const current = unpaidRidersMap.get(o.riderId) || { name: o.riderName || "Unknown", amount: 0, orders: [] };
        current.amount += o.totalAmount;
        current.orders.push(o.id.slice(-6).toUpperCase());
        unpaidRidersMap.set(o.riderId, current);
      } else if (o.paymentStatus === "unpaid" && (o.paymentMethod === "Cash" || o.paymentMethod === "COD") && ["dine_in", "pickup"].includes(o.orderType) && o.waiterId) {
        cashWithWaiters += o.totalAmount;
        const current = unpaidWaitersMap.get(o.waiterId) || { name: o.waiterName || "Unknown", amount: 0, orders: [] };
        current.amount += o.totalAmount;
        current.orders.push(o.id.slice(-6).toUpperCase());
        unpaidWaitersMap.set(o.waiterId, current);
      } else if (o.paymentStatus === "unpaid") {
        unpaidCredit += o.totalAmount;
      }
    }

    const events = await db.select({ amount: financialEvents.amount, paymentMethod: financialEvents.paymentMethod, type: financialEvents.type, direction: financialEvents.direction })
      .from(financialEvents).where(and(eq(financialEvents.restaurantId, session.restaurantId!), eq(financialEvents.shiftId, shift.id)));
    for (const event of events) {
      if (event.type !== "payment" || event.direction !== "in") continue;
      if (event.paymentMethod === "Cash" || event.paymentMethod === "COD") cashCollected += event.amount;
      else digitalCollected += event.amount;
    }

    return {
      success: true,
      data: {
        shift,
        aggregates: {
          totalGross,
          cashCollected,
          digitalCollected,
          cashWithRiders,
          cashWithWaiters,
          unpaidCredit,
        },
        unpaidDetails: {
          riders: Array.from(unpaidRidersMap.values()),
          waiters: Array.from(unpaidWaitersMap.values()),
        },
        orders: boundedOrders,
      }
    };
  } catch (error) {
    console.error("Failed to fetch shift details:", error);
    return { success: false, error: "Internal server error" };
  }
}
