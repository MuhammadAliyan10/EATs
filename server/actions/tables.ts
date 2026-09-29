"use server";

import { db } from "@/database/db";
import { restaurantTables, orders, restaurants } from "@/database/schema";
import { eq, inArray, and, sql, notInArray, or, isNull } from "drizzle-orm";
import { requireAdmin, requireManagerPermission, getSession } from "@/lib/auth/session";
import { writeActivityLog } from "@/server/services/activity";
import { revalidatePath } from "next/cache";
import { z } from "zod";

export type TableStatus = {
  id: string;
  name: string;
  capacity: number;
  isActive: boolean;
  hallType: "general" | "family";
  tableZone: "general" | "outdoor" | "family";
  isOccupied: boolean;
  activeOrderIds: string[];
};

const tableInputSchema = z.object({
  name: z.string().trim().min(1).max(20),
  capacity: z.number().int().min(1).max(50),
  hallType: z.enum(["general", "family"]),
  tableZone: z.enum(["general", "outdoor", "family"]),
  isActive: z.boolean(),
}).strict().refine((value) => value.tableZone !== "family" || value.hallType === "family", {
  path: ["hallType"],
  message: "Family zone tables must be in the family hall.",
}).refine((value) => value.tableZone !== "outdoor" || value.hallType === "general", {
  path: ["hallType"],
  message: "Outdoor tables must be in the general hall.",
});

const activeDineInStatuses = ["pending", "approved", "preparing", "ready_for_pickup", "delayed", "out_for_delivery"] as const;

async function requireRestaurantAdmin() {
  const session = await requireAdmin();
  if (session.role !== "admin" || !session.restaurantId) throw new Error("Only the restaurant admin can manage tables.");
  return session;
}

export async function getRestaurantTables() {
  try {
    const session = await requireRestaurantAdmin();
    const [tables, activeOrders] = await Promise.all([
      db.select().from(restaurantTables).where(eq(restaurantTables.restaurantId, session.restaurantId)),
      db.select({ id: orders.id, tableId: orders.tableId, tableNumber: orders.tableNumber }).from(orders).where(and(
        eq(orders.restaurantId, session.restaurantId),
        eq(orders.orderType, "dine_in"),
        inArray(orders.status, [...activeDineInStatuses]),
      )),
    ]);
    const activeOrderCountByTable = new Map<string, number>();
    const tableNameToId = new Map(tables.map((table) => [table.name, table.id]));
    for (const order of activeOrders) {
      const tableId = order.tableId ?? (order.tableNumber ? tableNameToId.get(order.tableNumber) : undefined);
      if (tableId) activeOrderCountByTable.set(tableId, (activeOrderCountByTable.get(tableId) ?? 0) + 1);
    }

    return {
      success: true as const,
      data: tables.map((table) => ({
        ...table,
        activeOrderCount: activeOrderCountByTable.get(table.id) ?? 0,
      })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })),
    };
  } catch (error: unknown) {
    return { success: false as const, error: error instanceof Error ? error.message : "Could not load tables." };
  }
}

export async function saveRestaurantTable(input: unknown, tableId?: string) {
  try {
    const session = await requireRestaurantAdmin();
    const parsed = tableInputSchema.safeParse(input);
    if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Invalid table details." };
    if (tableId && !z.string().uuid().safeParse(tableId).success) return { success: false as const, error: "Invalid table." };
    const values = parsed.data;
    let changedId = "";

    await db.transaction(async (tx) => {
      // Serialize low-frequency table configuration writes per restaurant so
      // concurrent admins cannot create the same table name at once.
      const [tenant] = await tx.select({ id: restaurants.id }).from(restaurants)
        .where(eq(restaurants.id, session.restaurantId)).for("update");
      if (!tenant) throw new Error("Restaurant not found.");
      const duplicate = await tx.select({ id: restaurantTables.id }).from(restaurantTables).where(and(
        eq(restaurantTables.restaurantId, session.restaurantId),
        sql`lower(trim(${restaurantTables.name})) = lower(trim(${values.name}))`,
        ...(tableId ? [sql`${restaurantTables.id} <> ${tableId}`] : []),
      )).limit(1);
      if (duplicate.length) throw new Error("A table with this name already exists.");

      if (tableId) {
        const [existing] = await tx.select().from(restaurantTables).where(and(
          eq(restaurantTables.id, tableId), eq(restaurantTables.restaurantId, session.restaurantId),
        )).for("update");
        if (!existing) throw new Error("Table not found.");
        const activeOrders = await tx.select({ id: orders.id }).from(orders).where(and(
          eq(orders.restaurantId, session.restaurantId),
          eq(orders.orderType, "dine_in"),
          inArray(orders.status, [...activeDineInStatuses]),
          or(eq(orders.tableId, tableId), and(isNull(orders.tableId), eq(orders.tableNumber, existing.name))),
        )).limit(1);
        if (activeOrders.length && (existing.name !== values.name || existing.capacity !== values.capacity || existing.hallType !== values.hallType || existing.tableZone !== values.tableZone || !values.isActive)) {
          throw new Error("This table has an active order. Finish or move the order before editing or disabling it.");
        }
        const [updated] = await tx.update(restaurantTables).set(values).where(and(
          eq(restaurantTables.id, tableId), eq(restaurantTables.restaurantId, session.restaurantId),
        )).returning({ id: restaurantTables.id });
        if (!updated) throw new Error("Table could not be updated.");
        changedId = updated.id;
      } else {
        const [created] = await tx.insert(restaurantTables).values({ ...values, restaurantId: session.restaurantId }).returning({ id: restaurantTables.id });
        if (!created) throw new Error("Table could not be created.");
        changedId = created.id;
      }
    });

    await writeActivityLog(tableId ? "Restaurant Table Updated" : "Restaurant Table Created", "restaurant_table", changedId, values);
    revalidatePath("/admin/tables");
    revalidatePath("/admin/orders");
    return { success: true as const, tableId: changedId };
  } catch (error: unknown) {
    return { success: false as const, error: error instanceof Error ? error.message : "Could not save table." };
  }
}

export async function getTablesWithStatus(): Promise<{ success: boolean; data?: TableStatus[]; error?: string }> {
  try {
    const session = await getSession();
    if (!session?.restaurantId || !["admin", "manager", "waiter"].includes(session.role)) throw new Error("Unauthorized");
    const tables = await db.select().from(restaurantTables).where(and(eq(restaurantTables.restaurantId, session.restaurantId), eq(restaurantTables.isActive, true)));
    
    // Get all active dine-in orders
    const activeOrders = await db.select().from(orders).where(
      and(
        eq(orders.restaurantId, session.restaurantId),
        eq(orders.orderType, "dine_in"),
        inArray(orders.status, ["pending", "approved", "preparing", "ready_for_pickup", "delayed"])
      )
    );

    const tableStatuses: TableStatus[] = tables.map(table => {
      const ordersForTable = activeOrders.filter(o => o.tableId === table.id || (o.tableNumber === table.name && !o.tableId));
      return {
        id: table.id,
        name: table.name,
        capacity: table.capacity,
        isActive: table.isActive,
        hallType: table.hallType,
        tableZone: table.tableZone,
        isOccupied: ordersForTable.length > 0,
        activeOrderIds: ordersForTable.map(o => o.id),
      };
    });

    // Sort by name
    tableStatuses.sort((a, b) => {
       const aMatch = a.name.match(/\d+/);
       const bMatch = b.name.match(/\d+/);
       if (aMatch && bMatch) {
         return parseInt(aMatch[0]) - parseInt(bMatch[0]);
       }
       return a.name.localeCompare(b.name);
    });

    return { success: true, data: tableStatuses };
  } catch (error: unknown) {
    console.error("Failed to fetch tables:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to fetch tables" };
  }
}

export async function transferTable(orderId: string, currentVersion: number, newTableId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await requireManagerPermission("orders", "update");
    if (!session.restaurantId) throw new Error("No restaurant context");
    if (!Number.isInteger(currentVersion) || currentVersion < 1) throw new Error("Invalid order version");
    let destinationTableName = "";

    await db.transaction(async (tx) => {
      const [table] = await tx.select().from(restaurantTables)
        .where(and(eq(restaurantTables.id, newTableId), eq(restaurantTables.restaurantId, session.restaurantId), eq(restaurantTables.isActive, true)))
        .for("update");
      if (!table) throw new Error("Target table not found or inactive");
      destinationTableName = table.name;
      if (destinationTableName.length > 20) throw new Error("This table name is too long for order records. Rename it to 20 characters or fewer before transferring orders.");

      const [order] = await tx.select().from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId)))
        .for("update");
      if (!order) throw new Error("Order not found");
      if (order.orderVersion !== currentVersion) throw new Error("CONCURRENCY_CONFLICT: This order changed. Refresh and try again.");
      if (order.orderType !== "dine_in" || ["delivered", "cancelled", "rejected"].includes(order.status)) {
        throw new Error("Only active dine-in orders can be transferred.");
      }

      const occupied = await tx.select({ id: orders.id }).from(orders)
        .where(and(eq(orders.restaurantId, session.restaurantId), or(
          eq(orders.tableId, newTableId),
          and(isNull(orders.tableId), eq(orders.tableNumber, table.name)),
        ), notInArray(orders.status, ["delivered", "cancelled", "rejected"])))
        .limit(1);
      if (occupied.length && order.tableId !== newTableId) throw new Error("That table is already occupied.");

      const updated = await tx.update(orders).set({
        tableId: newTableId,
        tableNumber: table.name,
        updatedAt: new Date(),
        orderVersion: sql<number>`${orders.orderVersion} + 1`,
      }).where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId), eq(orders.orderVersion, currentVersion))).returning({ id: orders.id });
      if (!updated.length) throw new Error("CONCURRENCY_CONFLICT: This order changed. Refresh and try again.");
    });
    await writeActivityLog("Dine-in Table Transferred", "order", orderId, { newTableId, newTableName: destinationTableName });
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to transfer table:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to transfer table" };
  }
}

export async function seedTables(): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await requireAdmin();
    if (!session.restaurantId) throw new Error("No restaurant context");
    
    // Only check for tables in this tenant's scope
    const existing = await db.query.restaurantTables.findMany({
      where: eq(restaurantTables.restaurantId, session.restaurantId),
      limit: 1
    });
    if (existing.length > 0) return { success: true, error: "Tables already seeded" };

    // T1–T8: General hall
    const generalTables = Array.from({ length: 8 }, (_, i) => ({
      restaurantId: session.restaurantId,
      name: `Table ${i + 1}`,
      capacity: 4,
      isActive: true,
      hallType:  "general" as const,
      tableZone: "general"  as const,
    }));

    // T9–T12: OutDoor (displayed in General Hall)
    const outdoorTables = Array.from({ length: 4 }, (_, i) => ({
      restaurantId: session.restaurantId,
      name: `Table ${i + 9}`,
      capacity: 4,
      isActive: true,
      hallType:  "general" as const,
      tableZone: "outdoor"  as const,
    }));

    // T13–T19: Family Hall
    const familyTables = Array.from({ length: 7 }, (_, i) => ({
      restaurantId: session.restaurantId,
      name: `Table ${i + 13}`,
      capacity: 6,
      isActive: true,
      hallType:  "family" as const,
      tableZone: "family"  as const,
    }));

    await db.insert(restaurantTables).values([...generalTables, ...outdoorTables, ...familyTables]);
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to seed tables:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to seed tables" };
  }
}
