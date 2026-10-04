"use server";

import { db } from "@/database/db";
import { orderStatusHistory, orders } from "@/database/schema";
import { requireRider } from "@/lib/auth/session";
import { eq, and, desc, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

export async function getRiderActiveOrders() {
  const session = await requireRider();
  try {
    const data = await db.query.orders.findMany({
      where: and(
        eq(orders.restaurantId, session.restaurantId!),
        // Admins see all assigned orders, riders see only theirs
        session.role === "admin" ? undefined : eq(orders.riderId, session.id),
        eq(orders.orderType, "delivery"),
        inArray(orders.status, ["ready_for_pickup", "out_for_delivery"])
      ),
      with: {
        items: true,
      },
      orderBy: [desc(orders.createdAt)],
    });
    
    return { success: true, data };
  } catch (error) {
    console.error("Failed to fetch rider orders:", error);
    return { success: false, error: "Failed to fetch active deliveries" };
  }
}

export async function markOrderDelivered(orderId: string, paymentMethod: string) {
  const session = await requireRider();
  const parsed = z.object({ orderId: z.string().min(1).max(12), paymentMethod: z.enum(["cod", "cash", "card", "jazzcash", "easypaisa", "bank"]) }).safeParse({ orderId, paymentMethod: paymentMethod.toLowerCase() });
  if (!parsed.success) return { success: false, error: "Invalid delivery update." };
  try {
    const selectedMethod = ({ cod: "COD", cash: "Cash", card: "Card", jazzcash: "JazzCash", easypaisa: "EasyPaisa", bank: "Bank" } as const)[parsed.data.paymentMethod];
    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(hashtext(${`register:${session.restaurantId}`}))`);
      const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId!))).limit(1).for("update");
      if (!order) throw new Error("Order not found");
      if (session.role === "rider" && order.riderId !== session.id) throw new Error("UNAUTHORIZED: You are not assigned to this order.");
      // A delivery is not complete until staff has dispatched it. Never let
      // the rider app skip READY → OUT_FOR_DELIVERY in one mutation.
      if (order.orderType !== "delivery" || order.status !== "out_for_delivery") {
        throw new Error("Dispatch this delivery from the order board before marking it delivered.");
      }
      const isCash = selectedMethod === "COD" || selectedMethod === "Cash";
      const alreadySettled = order.paymentStatus === "paid" || order.paymentStatus === "refunded";
      const [updated] = await tx.update(orders).set({
        status: "delivered", paymentMethod: alreadySettled ? order.paymentMethod : selectedMethod,
        paymentStatus: alreadySettled ? order.paymentStatus : isCash ? "collected_by_rider" : order.paymentStatus,
        updatedAt: new Date(), orderVersion: sql<number>`${orders.orderVersion} + 1`,
      }).where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId!), eq(orders.orderVersion, order.orderVersion))).returning({ id: orders.id });
      if (!updated) throw new Error("This delivery was updated on another device. Refresh and try again.");
      await tx.insert(orderStatusHistory).values({ orderId, fromStatus: order.status, toStatus: "delivered", source: "system", changedBy: session.id });
    });

    revalidatePath("/rider");
    return { success: true };
  } catch (error) {
    console.error("Failed to mark order delivered:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to mark order as delivered" };
  }
}
