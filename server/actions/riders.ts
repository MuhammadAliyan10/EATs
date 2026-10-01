"use server";

import { db } from "@/database/db";
import { users, riderProfiles, orders, registerShifts, financialEvents } from "@/database/schema";
import { requireManagerPermission } from "@/lib/auth/session";
import { eq, sql, and, count, isNotNull, notInArray, inArray } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { getDatabaseErrorDetails } from "@/lib/db-error";
import { z } from "zod";

export type RiderRecord = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  isActive: boolean | null;
  riderId: string | null;
  vehicleType: string | null;
  vehiclePlate: string | null;
  status: "available" | "busy" | "offline" | null;
  currentOrderId: string | null;
  activeOrderCount: number;
  deliveryCount: number;
  pendingCash: number;
  displayStatus: "available" | "offline" | "assigned" | "out_for_delivery";
};

export async function getRiders() {
  const session = await requireManagerPermission("staff", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    // We need to fetch riders and left join their orders to sum pending cash
    // For simplicity, we can fetch riders and then fetch their pending cash in a separate query,
    // or use a subquery. A separate query is safer with Drizzle neon-http.
    const activeAssignments = db.select({
      riderId: orders.riderId,
      activeOrderCount: count().as("active_order_count"),
      deliveryCount: sql<number>`count(*) filter (where ${orders.status} = 'out_for_delivery')::int`.as("delivery_count"),
    }).from(orders)
      .where(and(
        eq(orders.restaurantId, session.restaurantId),
        eq(orders.orderType, "delivery"),
        notInArray(orders.status, ["delivered", "cancelled", "rejected"]),
        isNotNull(orders.riderId),
      )).groupBy(orders.riderId).as("active_rider_assignments");
    const ridersData = await db
      .select({
        id: users.id,
        name: users.name,
        phone: users.phone,
        email: users.email,
        isActive: users.isActive,
        riderId: riderProfiles.id,
        vehicleType: riderProfiles.vehicleType,
        vehiclePlate: riderProfiles.vehiclePlate,
        status: riderProfiles.status,
        currentOrderId: riderProfiles.currentOrderId,
        activeOrderCount: sql<number>`coalesce(${activeAssignments.activeOrderCount}, 0)::int`,
        deliveryCount: sql<number>`coalesce(${activeAssignments.deliveryCount}, 0)::int`,
      })
      .from(users)
      .leftJoin(riderProfiles, eq(users.id, riderProfiles.userId))
      .leftJoin(activeAssignments, eq(activeAssignments.riderId, users.id))
      .where(and(eq(users.role, "rider"), eq(users.restaurantId, session.restaurantId)));

    // Fetch pending cash for each rider
    const pendingCashQuery = await db.execute(sql`
      SELECT rider_id, SUM(total_amount) as pending_cash 
      FROM orders 
      WHERE restaurant_id = ${session.restaurantId} AND payment_status = 'collected_by_rider' AND rider_id IS NOT NULL
      GROUP BY rider_id
    `);

    const pendingCashMap = new Map<string, number>();
    for (const row of pendingCashQuery.rows) {
      const riderId = row.rider_id;
      const pendingCash = Number(row.pending_cash);
      if (typeof riderId === "string" && Number.isFinite(pendingCash)) {
        pendingCashMap.set(riderId, pendingCash);
      }
    }

    const data = ridersData.map(rider => ({
      ...rider,
      pendingCash: pendingCashMap.get(rider.id) ?? 0,
      displayStatus: rider.deliveryCount > 0 ? "out_for_delivery" as const : rider.activeOrderCount > 0 ? "assigned" as const : rider.status === "available" && rider.isActive ? "available" as const : "offline" as const,
    }));

    return { success: true, data };
  } catch (error) {
    console.error("Failed to fetch riders:", error);
    return { success: false, error: "Failed to fetch riders." };
  }
}

export async function settleRiderCash(riderUserId: string) {
  const session = await requireManagerPermission("finance", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    if (!z.string().uuid().safeParse(riderUserId).success) return { success: false, error: "Invalid rider." };
    const settlement = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(hashtext(${`register:${session.restaurantId}`}))`);
      const [rider] = await tx.select({ id: users.id }).from(users).where(and(
        eq(users.id, riderUserId), eq(users.restaurantId, session.restaurantId!), eq(users.role, "rider"),
      )).limit(1);
      if (!rider) throw new Error("Rider not found.");
      const [shift] = await tx.select({ id: registerShifts.id }).from(registerShifts).where(and(
        eq(registerShifts.restaurantId, session.restaurantId!), eq(registerShifts.status, "open"),
      )).limit(1);
      if (!shift) throw new Error("Open the register before settling rider cash.");
      const eligible = await tx.select({ id: orders.id, totalAmount: orders.totalAmount, paymentMethod: orders.paymentMethod })
        .from(orders).where(and(
          eq(orders.restaurantId, session.restaurantId!), eq(orders.riderId, riderUserId),
          eq(orders.paymentStatus, "collected_by_rider"), eq(orders.orderType, "delivery"),
          inArray(orders.paymentMethod, ["Cash", "COD"]),
        )).orderBy(orders.id).for("update");
      for (const order of eligible) {
        if (order.totalAmount > 0) await tx.insert(financialEvents).values({
          restaurantId: session.restaurantId!, orderId: order.id, shiftId: shift.id,
          type: "payment", direction: "in", amount: order.totalAmount, paymentMethod: "Cash",
          idempotencyKey: `rider-cash-settlement:${order.id}`, recordedBy: session.id,
        }).onConflictDoNothing();
      }
      if (eligible.length) await tx.update(orders).set({ paymentStatus: "paid", updatedAt: new Date(), orderVersion: sql<number>`${orders.orderVersion} + 1` })
        .where(and(eq(orders.restaurantId, session.restaurantId!), inArray(orders.id, eligible.map((order) => order.id)), eq(orders.paymentStatus, "collected_by_rider")));
      return { count: eligible.length, amount: eligible.reduce((sum, order) => sum + order.totalAmount, 0) };
    });
    
    revalidatePath("/admin/riders");
    revalidatePath("/admin/finance");
    return { success: true, settledCount: settlement.count, settledAmount: settlement.amount };
  } catch (error) {
    console.error("Failed to settle rider cash:", error);
    return { success: false, error: error instanceof Error && (error.message === "Rider not found." || error.message.startsWith("Open the register")) ? error.message : "Failed to settle cash." };
  }
}

export async function updateRiderStatus(userId: string, status: "available" | "offline") {
  const session = await requireManagerPermission("staff", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  if (!z.enum(["available", "offline"]).safeParse(status).success || !z.string().uuid().safeParse(userId).success) return { success: false, error: "Invalid rider status." };
  try {
    await db.transaction(async (tx) => {
      const [target] = await tx.select({ id: users.id, isActive: users.isActive }).from(users)
        .where(and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId), eq(users.role, "rider"))).for("update");
      if (!target) throw new Error("Rider not found.");
      if (!target.isActive && status === "available") throw new Error("Activate this rider before setting them available.");
      const [activeOrder] = await tx.select({ id: orders.id }).from(orders).where(and(
        eq(orders.restaurantId, session.restaurantId), eq(orders.riderId, userId), eq(orders.orderType, "delivery"),
        notInArray(orders.status, ["delivered", "cancelled", "rejected"]),
      )).limit(1);
      if (activeOrder && status === "offline") throw new Error("This rider has an active delivery. Reassign or complete it first.");
      await tx.insert(riderProfiles).values({ userId, status, vehicleType: "bike" })
        .onConflictDoUpdate({ target: riderProfiles.userId, set: { status } });
    });
    revalidatePath("/admin/riders");
    return { success: true };
  } catch (error) {
    console.error("Failed to update rider status:", error);
    return { success: false, error: error instanceof Error && (error.message === "Rider not found." || error.message.startsWith("Activate this rider") || error.message.startsWith("This rider has an active delivery")) ? error.message : "Failed to update rider status." };
  }
}

export async function toggleRiderActive(userId: string, isActive: boolean) {
  const session = await requireManagerPermission("staff", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  if (!z.string().uuid().safeParse(userId).success || typeof isActive !== "boolean") return { success: false, error: "Invalid rider details." };
  try {
    await db.transaction(async (tx) => {
      const [rider] = await tx.select({ id: users.id }).from(users).where(and(
        eq(users.id, userId), eq(users.restaurantId, session.restaurantId), eq(users.role, "rider"),
      )).for("update");
      if (!rider) throw new Error("Rider not found.");
      if (!isActive) {
        const [activeOrder] = await tx.select({ id: orders.id }).from(orders).where(and(
          eq(orders.restaurantId, session.restaurantId), eq(orders.riderId, userId), eq(orders.orderType, "delivery"),
          notInArray(orders.status, ["delivered", "cancelled", "rejected"]),
        )).limit(1);
        if (activeOrder) throw new Error("Reassign or complete this rider’s active delivery before deactivating them.");
        await tx.update(riderProfiles).set({ status: "offline" }).where(eq(riderProfiles.userId, userId));
      }
      await tx.update(users).set({ isActive, sessionVersion: sql`${users.sessionVersion} + 1` })
        .where(and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId), eq(users.role, "rider")));
    });
    revalidatePath("/admin/riders");
    return { success: true };
  } catch (error) {
    console.error("Failed to toggle rider active state:", error);
    return { success: false, error: error instanceof Error && (error.message === "Rider not found." || error.message.startsWith("Reassign or complete")) ? error.message : "Failed to update rider." };
  }
}

export async function createRider(data: {
  name: string;
  phone: string;
  email: string;
  vehicleType: string;
  vehiclePlate: string;
  password?: string;
}) {
  const session = await requireManagerPermission("staff", "create");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    // Pre-check for both phone and email before hitting DB constraints
    const [byPhone, byEmail] = await Promise.all([
      db.query.users.findFirst({ where: eq(users.phone, data.phone) }),
      data.email ? db.query.users.findFirst({ where: eq(users.email, data.email) }) : Promise.resolve(null),
    ]);

    if (byPhone) return { success: false, error: "A user with this phone number already exists." };
    if (byEmail) return { success: false, error: "A user with this email address already exists." };

    let passwordHash = null;
    if (data.password) {
      passwordHash = await bcrypt.hash(data.password, 10);
    }

    const [newUser] = await db.insert(users).values({
      restaurantId: session.restaurantId,
      name: data.name,
      phone: data.phone,
      email: data.email || null,
      role: "rider",
      passwordHash,
      isActive: true,
    }).returning({ id: users.id });

    await db.insert(riderProfiles).values({
      userId: newUser.id,
      vehicleType: data.vehicleType || "bike",
      vehiclePlate: data.vehiclePlate || null,
      status: "offline",
    });

    revalidatePath("/admin/riders");
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to create rider:", error);
    // Catch any race-condition duplicate that slipped through the pre-check
    const databaseError = getDatabaseErrorDetails(error);
    const isDuplicate = databaseError.code === "23505" || databaseError.message?.includes("duplicate key");
    if (isDuplicate) {
      const detail = databaseError.detail ?? "";
      if (detail.includes("email")) return { success: false, error: "A user with this email address already exists." };
      if (detail.includes("phone")) return { success: false, error: "A user with this phone number already exists." };
      return { success: false, error: "A rider with this phone or email already exists." };
    }
    return { success: false, error: "Failed to create rider." };
  }
}

const updateRiderSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(20),
  email: z.union([z.string().trim().email().max(255), z.literal("")]),
  vehicleType: z.string().trim().min(1).max(50),
  vehiclePlate: z.string().trim().max(50),
  password: z.union([z.string().min(8).max(128), z.literal("")]),
});

export async function updateRider(input: z.infer<typeof updateRiderSchema>) {
  const session = await requireManagerPermission("staff", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const parsed = updateRiderSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Check the rider details and try again." };

  const { id, name, phone, email, vehicleType, vehiclePlate, password } = parsed.data;
  try {
    const [rider] = await db.select({ id: users.id }).from(users).where(and(
      eq(users.id, id), eq(users.restaurantId, session.restaurantId), eq(users.role, "rider"),
    )).limit(1);
    if (!rider) return { success: false as const, error: "Rider not found." };

    const [byPhone, byEmail] = await Promise.all([
      db.select({ id: users.id }).from(users).where(and(eq(users.phone, phone), sql`${users.id} <> ${id}`)).limit(1),
      email ? db.select({ id: users.id }).from(users).where(and(eq(users.email, email), sql`${users.id} <> ${id}`)).limit(1) : Promise.resolve([]),
    ]);
    if (byPhone.length) return { success: false as const, error: "A user with this phone number already exists." };
    if (byEmail.length) return { success: false as const, error: "A user with this email address already exists." };

    const passwordHash = password ? await bcrypt.hash(password, 10) : undefined;
    await db.transaction(async (tx) => {
      await tx.update(users).set({
        name,
        phone,
        email: email || null,
        ...(passwordHash ? { passwordHash, sessionVersion: sql`${users.sessionVersion} + 1` } : {}),
        updatedAt: new Date(),
      }).where(and(eq(users.id, id), eq(users.restaurantId, session.restaurantId), eq(users.role, "rider")));
      await tx.insert(riderProfiles).values({
        userId: id,
        vehicleType,
        vehiclePlate: vehiclePlate || null,
        status: "offline",
      }).onConflictDoUpdate({
        target: riderProfiles.userId,
        set: { vehicleType, vehiclePlate: vehiclePlate || null },
      });
    });

    revalidatePath("/admin/riders");
    return { success: true as const };
  } catch (error) {
    console.error("Failed to update rider:", error);
    const databaseError = getDatabaseErrorDetails(error);
    if (databaseError.code === "23505" || databaseError.message?.includes("duplicate key")) {
      return { success: false as const, error: "A user with this phone number or email already exists." };
    }
    return { success: false as const, error: "Failed to update rider." };
  }
}

/** Revoke rider access without deleting delivery and audit history. */
export async function removeRider(userId: string) {
  const session = await requireManagerPermission("staff", "delete");
  if (!session.restaurantId) throw new Error("No restaurant context");
  if (!z.string().uuid().safeParse(userId).success) return { success: false as const, error: "Invalid rider." };

  try {
    await db.transaction(async (tx) => {
      const [rider] = await tx.select({ id: users.id }).from(users).where(and(
        eq(users.id, userId), eq(users.restaurantId, session.restaurantId), eq(users.role, "rider"),
      )).for("update");
      if (!rider) throw new Error("Rider not found.");
      const [activeOrder] = await tx.select({ id: orders.id }).from(orders).where(and(
        eq(orders.restaurantId, session.restaurantId), eq(orders.riderId, userId), eq(orders.orderType, "delivery"),
        notInArray(orders.status, ["delivered", "cancelled", "rejected"]),
      )).limit(1);
      if (activeOrder) throw new Error("Reassign or complete this rider’s active delivery before removing them.");
      await tx.update(riderProfiles).set({ status: "offline" }).where(eq(riderProfiles.userId, userId));
      await tx.update(users).set({ isActive: false, sessionVersion: sql`${users.sessionVersion} + 1`, updatedAt: new Date() })
        .where(and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId), eq(users.role, "rider")));
    });
    revalidatePath("/admin/riders");
    return { success: true as const };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return {
      success: false as const,
      error: message === "Rider not found." || message.startsWith("Reassign or complete") ? message : "Could not remove rider.",
    };
  }
}
