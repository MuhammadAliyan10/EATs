"use server";

import { db } from "@/database/db";
import { users, riderProfiles } from "@/database/schema";
import { requireManagerPermission } from "@/lib/auth/session";
import { eq, sql, and } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { getDatabaseErrorDetails } from "@/lib/db-error";

export async function getRiders() {
  const session = await requireManagerPermission("staff", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    // We need to fetch riders and left join their orders to sum pending cash
    // For simplicity, we can fetch riders and then fetch their pending cash in a separate query,
    // or use a subquery. A separate query is safer with Drizzle neon-http.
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
      })
      .from(users)
      .leftJoin(riderProfiles, eq(users.id, riderProfiles.userId))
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
    await db.execute(sql`
      UPDATE orders 
      SET payment_status = 'paid', updated_at = NOW() 
      WHERE restaurant_id = ${session.restaurantId} AND rider_id = ${riderUserId} AND payment_status = 'collected_by_rider'
    `);
    
    revalidatePath("/admin/riders");
    return { success: true };
  } catch (error) {
    console.error("Failed to settle rider cash:", error);
    return { success: false, error: "Failed to settle cash." };
  }
}

export async function updateRiderStatus(userId: string, status: "available" | "busy" | "offline") {
  const session = await requireManagerPermission("staff", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const target = await db.query.users.findFirst({ where: and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId), eq(users.role, "rider")), columns: { id: true } });
    if (!target) return { success: false, error: "Rider not found." };
    await db
      .insert(riderProfiles)
      .values({
        userId,
        status,
        vehicleType: "bike",
      })
      .onConflictDoUpdate({
        target: riderProfiles.userId,
        set: { status },
      });
    revalidatePath("/admin/riders");
    return { success: true };
  } catch (error) {
    console.error("Failed to update rider status:", error);
    return { success: false, error: "Failed to update rider status." };
  }
}

export async function toggleRiderActive(userId: string, isActive: boolean) {
  const session = await requireManagerPermission("staff", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const result = await db.update(users).set({ isActive, sessionVersion: sql`${users.sessionVersion} + 1` })
      .where(and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId), eq(users.role, "rider")))
      .returning({ id: users.id });
    if (!result.length) return { success: false, error: "Rider not found." };
    revalidatePath("/admin/riders");
    return { success: true };
  } catch (error) {
    console.error("Failed to toggle rider active state:", error);
    return { success: false, error: "Failed to update rider." };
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
