"use server";

import { db } from "@/database/db";
import { users, orders } from "@/database/schema";
import { eq, desc, sql, and } from "drizzle-orm";
import { requireManagerPermission } from "@/lib/auth/session";

export async function getCustomers() {
  const session = await requireManagerPermission("staff", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const customersData = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        phone: users.phone,
        isActive: users.isActive,
        createdAt: users.createdAt,
        totalOrders: sql<number>`count(${orders.id})::int`,
        lifetimeSpend: sql<number>`COALESCE(sum(case when ${orders.status} = 'delivered' then ${orders.totalAmount} else 0 end), 0)::int`,
      })
      .from(users)
      .leftJoin(orders, and(eq(users.id, orders.customerId), eq(orders.restaurantId, session.restaurantId)))
      .where(and(eq(users.role, "customer"), eq(users.restaurantId, session.restaurantId)))
      .groupBy(users.id)
      .orderBy(desc(users.createdAt));

    return { success: true, data: customersData };
  } catch (error) {
    console.error("Error fetching customers:", error);
    return { success: false, error: "Failed to fetch customers" };
  }
}

export async function toggleCustomerStatus(userId: string, isActive: boolean) {
  const session = await requireManagerPermission("staff", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const result = await db.update(users).set({ isActive, sessionVersion: sql`${users.sessionVersion} + 1` })
      .where(and(eq(users.id, userId), eq(users.restaurantId, session.restaurantId), eq(users.role, "customer")))
      .returning({ id: users.id });
    if (!result.length) return { success: false, error: "Customer not found." };
    return { success: true };
  } catch (error) {
    console.error("Failed to toggle customer status:", error);
    return { success: false, error: "Failed to update customer account." };
  }
}
