"use server";

import { db } from "@/database/db";
import { restaurantTables, restaurantTableCategories, restaurantTableSessions, orders, restaurants } from "@/database/schema";
import { eq, inArray, and, sql, notInArray, or, isNull } from "drizzle-orm";
import { requireAdmin, requireManagerPermission, getSession } from "@/lib/auth/session";
import { writeActivityLog } from "@/server/services/activity";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import { createTableQrToken } from "@/lib/storefront/table-qr-token";
import { ACTIVE_DINE_IN_ORDER_STATUSES } from "@/lib/orders/fsm";

export type TableStatus = {
  id: string;
  name: string;
  capacity: number;
  isActive: boolean;
  categoryId: string;
  categoryName: string;
  isOccupied: boolean;
  activeOrderCount: number;
  activeSessionId: string | null;
};

export type RestaurantTableCategory = { id: string; name: string; tableCount: number };

const tableInputSchema = z.object({
  name: z.string().trim().min(1).max(20),
  capacity: z.number().int().min(1).max(50),
  categoryId: z.string().uuid(),
  isActive: z.boolean(),
});

const tableCategorySchema = z.string().trim().min(1).max(40);

const activeDineInStatuses = ACTIVE_DINE_IN_ORDER_STATUSES;

async function requireRestaurantAdmin() {
  const session = await requireAdmin();
  if (session.role !== "admin" || !session.restaurantId) throw new Error("Only the restaurant admin can manage tables.");
  return session;
}

async function ensureGeneralCategory(restaurantId: string) {
  await db.insert(restaurantTableCategories)
    .values({ restaurantId, name: "General" })
    .onConflictDoNothing();
}

export async function createRestaurantTableCategory(input: unknown) {
  try {
    const session = await requireRestaurantAdmin();
    const parsed = tableCategorySchema.safeParse(input);
    if (!parsed.success) return { success: false as const, error: "Place name must be between 1 and 40 characters." };
    const name = parsed.data;
    let categoryId = "";

    await db.transaction(async (tx) => {
      const [tenant] = await tx.select({ id: restaurants.id }).from(restaurants)
        .where(eq(restaurants.id, session.restaurantId)).for("update");
      if (!tenant) throw new Error("Restaurant not found.");
      await tx.insert(restaurantTableCategories).values({ restaurantId: session.restaurantId, name: "General" }).onConflictDoNothing();
      const duplicate = await tx.select({ id: restaurantTableCategories.id }).from(restaurantTableCategories).where(and(
        eq(restaurantTableCategories.restaurantId, session.restaurantId),
        sql`lower(trim(${restaurantTableCategories.name})) = lower(trim(${name}))`,
      )).limit(1);
      if (duplicate.length) throw new Error("A place with this name already exists.");

      const [created] = await tx.insert(restaurantTableCategories).values({ restaurantId: session.restaurantId, name })
        .returning({ id: restaurantTableCategories.id });
      if (!created) throw new Error("Place could not be created.");
      categoryId = created.id;
    });

    await writeActivityLog("Table Place Created", "restaurant_table_category", categoryId, { name });
    revalidatePath("/admin/tables");
    revalidatePath("/admin/orders");
    return { success: true as const, category: { id: categoryId, name } };
  } catch (error: unknown) {
    return { success: false as const, error: error instanceof Error ? error.message : "Could not create place." };
  }
}

export async function updateRestaurantTableCategory(categoryId: string, input: unknown) {
  try {
    const session = await requireRestaurantAdmin();
    if (!z.string().uuid().safeParse(categoryId).success) return { success: false as const, error: "Invalid place." };
    const parsed = tableCategorySchema.safeParse(input);
    if (!parsed.success) return { success: false as const, error: "Place name must be between 1 and 40 characters." };
    await db.transaction(async (tx) => {
      await tx.select({ id: restaurants.id }).from(restaurants).where(eq(restaurants.id, session.restaurantId)).for("update");
      const [category] = await tx.select().from(restaurantTableCategories).where(and(
        eq(restaurantTableCategories.id, categoryId), eq(restaurantTableCategories.restaurantId, session.restaurantId),
      )).for("update");
      if (!category) throw new Error("Place not found.");
      if (category.name.toLowerCase() === "general") throw new Error("The default General place cannot be renamed.");
      const [duplicate] = await tx.select({ id: restaurantTableCategories.id }).from(restaurantTableCategories).where(and(
        eq(restaurantTableCategories.restaurantId, session.restaurantId),
        sql`lower(trim(${restaurantTableCategories.name})) = lower(trim(${parsed.data}))`,
        sql`${restaurantTableCategories.id} <> ${categoryId}`,
      )).limit(1);
      if (duplicate) throw new Error("A place with this name already exists.");
      await tx.update(restaurantTableCategories).set({ name: parsed.data }).where(and(
        eq(restaurantTableCategories.id, categoryId), eq(restaurantTableCategories.restaurantId, session.restaurantId),
      ));
    });
    await writeActivityLog("Table Place Renamed", "restaurant_table_category", categoryId, { name: parsed.data });
    revalidatePath("/admin/tables"); revalidatePath("/admin/orders");
    return { success: true as const, name: parsed.data };
  } catch (error: unknown) {
    return { success: false as const, error: error instanceof Error ? error.message : "Could not update place." };
  }
}

export async function deleteRestaurantTableCategory(categoryId: string) {
  try {
    const session = await requireRestaurantAdmin();
    if (!z.string().uuid().safeParse(categoryId).success) return { success: false as const, error: "Invalid place." };
    let categoryName = "";
    await db.transaction(async (tx) => {
      await tx.select({ id: restaurants.id }).from(restaurants).where(eq(restaurants.id, session.restaurantId)).for("update");
      const [category] = await tx.select().from(restaurantTableCategories).where(and(
        eq(restaurantTableCategories.id, categoryId), eq(restaurantTableCategories.restaurantId, session.restaurantId),
      )).for("update");
      if (!category) throw new Error("Place not found.");
      if (category.name.toLowerCase() === "general") throw new Error("The default General place cannot be deleted.");
      const [general] = await tx.select({ id: restaurantTableCategories.id }).from(restaurantTableCategories).where(and(
        eq(restaurantTableCategories.restaurantId, session.restaurantId), sql`lower(${restaurantTableCategories.name}) = 'general'`,
      )).limit(1);
      if (!general) throw new Error("General place is missing. Refresh and try again.");
      const categoryTables = await tx.select({ id: restaurantTables.id, name: restaurantTables.name }).from(restaurantTables).where(and(
        eq(restaurantTables.restaurantId, session.restaurantId), eq(restaurantTables.categoryId, categoryId),
      )).for("update");
      for (const table of categoryTables) {
        const [openSession] = await tx.select({ id: restaurantTableSessions.id }).from(restaurantTableSessions).where(and(
          eq(restaurantTableSessions.restaurantId, session.restaurantId), eq(restaurantTableSessions.tableId, table.id), eq(restaurantTableSessions.isOpen, true),
        )).limit(1);
        if (openSession) throw new Error(`Close the open dine-in session at ${table.name} before deleting this place.`);
        const active = await tx.select({ id: orders.id }).from(orders).where(and(
          eq(orders.restaurantId, session.restaurantId), eq(orders.orderType, "dine_in"),
          inArray(orders.status, [...activeDineInStatuses]),
          or(eq(orders.tableId, table.id), and(isNull(orders.tableId), eq(orders.tableNumber, table.name))),
        )).limit(1);
        if (active.length) throw new Error(`Finish or move the active order on ${table.name} before deleting this place.`);
      }
      if (categoryTables.length) await tx.update(restaurantTables).set({ categoryId: general.id }).where(and(
        eq(restaurantTables.restaurantId, session.restaurantId), eq(restaurantTables.categoryId, categoryId),
      ));
      await tx.delete(restaurantTableCategories).where(and(
        eq(restaurantTableCategories.id, categoryId), eq(restaurantTableCategories.restaurantId, session.restaurantId),
      ));
      categoryName = category.name;
    });
    await writeActivityLog("Table Place Deleted", "restaurant_table_category", categoryId, { name: categoryName });
    revalidatePath("/admin/tables"); revalidatePath("/admin/orders");
    return { success: true as const };
  } catch (error: unknown) {
    return { success: false as const, error: error instanceof Error ? error.message : "Could not delete place." };
  }
}

export async function deleteRestaurantTable(tableId: string) {
  try {
    const session = await requireRestaurantAdmin();
    if (!z.string().uuid().safeParse(tableId).success) return { success: false as const, error: "Invalid table." };
    let tableName = "";
    await db.transaction(async (tx) => {
      const [table] = await tx.select().from(restaurantTables).where(and(
        eq(restaurantTables.id, tableId), eq(restaurantTables.restaurantId, session.restaurantId),
      )).for("update");
      if (!table) throw new Error("Table not found.");
      const [openSession] = await tx.select({ id: restaurantTableSessions.id }).from(restaurantTableSessions).where(and(
        eq(restaurantTableSessions.restaurantId, session.restaurantId), eq(restaurantTableSessions.tableId, tableId), eq(restaurantTableSessions.isOpen, true),
      )).limit(1);
      if (openSession) throw new Error("Close the open dine-in session before deleting this table.");
      const [active] = await tx.select({ id: orders.id }).from(orders).where(and(
        eq(orders.restaurantId, session.restaurantId), eq(orders.orderType, "dine_in"),
        inArray(orders.status, [...activeDineInStatuses]),
        or(eq(orders.tableId, tableId), and(isNull(orders.tableId), eq(orders.tableNumber, table.name))),
      )).limit(1);
      if (active) throw new Error("Finish or move the active order before deleting this table.");
      await tx.delete(restaurantTables).where(and(
        eq(restaurantTables.id, tableId), eq(restaurantTables.restaurantId, session.restaurantId),
      ));
      tableName = table.name;
    });
    await writeActivityLog("Restaurant Table Deleted", "restaurant_table", tableId, { name: tableName });
    revalidatePath("/admin/tables"); revalidatePath("/admin/orders");
    return { success: true as const };
  } catch (error: unknown) {
    return { success: false as const, error: error instanceof Error ? error.message : "Could not delete table." };
  }
}

export async function getRestaurantTables() {
  try {
    const session = await requireRestaurantAdmin();
    await ensureGeneralCategory(session.restaurantId);
    const [tables, activeOrders, openSessions] = await Promise.all([
      db.select({
        id: restaurantTables.id,
        name: restaurantTables.name,
        capacity: restaurantTables.capacity,
        isActive: restaurantTables.isActive,
        categoryId: restaurantTables.categoryId,
        categoryName: restaurantTableCategories.name,
      }).from(restaurantTables)
        .innerJoin(restaurantTableCategories, eq(restaurantTables.categoryId, restaurantTableCategories.id))
        .where(eq(restaurantTables.restaurantId, session.restaurantId)),
      db.select({ id: orders.id, tableId: orders.tableId, tableNumber: orders.tableNumber }).from(orders).where(and(
        eq(orders.restaurantId, session.restaurantId),
        eq(orders.orderType, "dine_in"),
        inArray(orders.status, [...activeDineInStatuses]),
      )),
      db.select({ id: restaurantTableSessions.id, tableId: restaurantTableSessions.tableId })
        .from(restaurantTableSessions).where(and(
          eq(restaurantTableSessions.restaurantId, session.restaurantId),
          eq(restaurantTableSessions.isOpen, true),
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
        activeSessionId: openSessions.find((openSession) => openSession.tableId === table.id)?.id ?? null,
        isOccupied: openSessions.some((openSession) => openSession.tableId === table.id),
        activeOrderCount: activeOrderCountByTable.get(table.id) ?? 0,
      })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })),
      categories: (await db.select({ id: restaurantTableCategories.id, name: restaurantTableCategories.name })
        .from(restaurantTableCategories)
        .where(eq(restaurantTableCategories.restaurantId, session.restaurantId))
        .orderBy(restaurantTableCategories.createdAt, restaurantTableCategories.name))
        .map((category) => ({
          ...category,
          tableCount: tables.filter((table) => table.categoryId === category.id).length,
        })),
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
    let categoryName = "";

    await db.transaction(async (tx) => {
      // Serialize low-frequency table configuration writes per restaurant so
      // concurrent admins cannot create the same table name at once.
      const [tenant] = await tx.select({ id: restaurants.id }).from(restaurants)
        .where(eq(restaurants.id, session.restaurantId)).for("update");
      if (!tenant) throw new Error("Restaurant not found.");
      const [category] = await tx.select({ id: restaurantTableCategories.id, name: restaurantTableCategories.name })
        .from(restaurantTableCategories)
        .where(and(eq(restaurantTableCategories.id, values.categoryId), eq(restaurantTableCategories.restaurantId, session.restaurantId)))
        .limit(1);
      if (!category) throw new Error("Choose a valid place for this table.");
      categoryName = category.name;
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
        const [openSession] = await tx.select({ id: restaurantTableSessions.id }).from(restaurantTableSessions).where(and(
          eq(restaurantTableSessions.restaurantId, session.restaurantId), eq(restaurantTableSessions.tableId, tableId), eq(restaurantTableSessions.isOpen, true),
        )).limit(1);
        if (openSession && (existing.name !== values.name || existing.capacity !== values.capacity || existing.categoryId !== values.categoryId || !values.isActive)) {
          throw new Error("Close the open dine-in session before changing or disabling this table.");
        }
        const activeOrders = await tx.select({ id: orders.id }).from(orders).where(and(
          eq(orders.restaurantId, session.restaurantId),
          eq(orders.orderType, "dine_in"),
          inArray(orders.status, [...activeDineInStatuses]),
          or(eq(orders.tableId, tableId), and(isNull(orders.tableId), eq(orders.tableNumber, existing.name))),
        )).limit(1);
        if (activeOrders.length && (existing.name !== values.name || existing.capacity !== values.capacity || existing.categoryId !== values.categoryId || !values.isActive)) {
          throw new Error("This table has an active order. Finish or move the order before editing or disabling it.");
        }
        const [updated] = await tx.update(restaurantTables).set({ ...values, hallType: "general", tableZone: "general" }).where(and(
          eq(restaurantTables.id, tableId), eq(restaurantTables.restaurantId, session.restaurantId),
        )).returning({ id: restaurantTables.id });
        if (!updated) throw new Error("Table could not be updated.");
        changedId = updated.id;
      } else {
        const [created] = await tx.insert(restaurantTables).values({ ...values, hallType: "general", tableZone: "general", restaurantId: session.restaurantId }).returning({ id: restaurantTables.id });
        if (!created) throw new Error("Table could not be created.");
        changedId = created.id;
      }
    });

    await writeActivityLog(tableId ? "Restaurant Table Updated" : "Restaurant Table Created", "restaurant_table", changedId, { ...values, categoryName });
    revalidatePath("/admin/tables");
    revalidatePath("/admin/orders");
    return { success: true as const, tableId: changedId };
  } catch (error: unknown) {
    return { success: false as const, error: error instanceof Error ? error.message : "Could not save table." };
  }
}

async function issueTableQrLink(tableId: string, regenerate: boolean) {
  try {
    const session = await requireRestaurantAdmin();
    if (!z.string().uuid().safeParse(tableId).success) return { success: false as const, error: "Invalid table." };

    let path = "";
    let tokenChanged = false;
    let tableName = "";
    await db.transaction(async (tx) => {
      const [table] = await tx.select({ id: restaurantTables.id, name: restaurantTables.name, isActive: restaurantTables.isActive, qrToken: restaurantTables.qrToken })
        .from(restaurantTables)
        .where(and(eq(restaurantTables.id, tableId), eq(restaurantTables.restaurantId, session.restaurantId)))
        .for("update");
      if (!table?.isActive) throw new Error("This table is unavailable.");

      const [restaurant] = await tx.select({ slug: restaurants.slug, citySlug: restaurants.citySlug, isActive: restaurants.isActive, features: restaurants.features })
        .from(restaurants)
        .where(eq(restaurants.id, session.restaurantId))
        .limit(1);
      const features = restaurant?.features ? restaurantFeaturesSchema.safeParse(restaurant.features) : null;
      if (!restaurant?.isActive || !features?.success || !features.data.onlineStore || !features.data.qr || !features.data.dineIn) {
        throw new Error("Enable the online storefront, QR, and dine-in features before creating a table QR link.");
      }

      const token = regenerate || !table.qrToken ? createTableQrToken() : table.qrToken;
      if (token !== table.qrToken) {
        await tx.update(restaurantTables).set({ qrToken: token }).where(and(
          eq(restaurantTables.id, table.id), eq(restaurantTables.restaurantId, session.restaurantId),
        ));
        tokenChanged = true;
      }
      tableName = table.name;
      const route = `/${encodeURIComponent(restaurant.citySlug)}/${encodeURIComponent(restaurant.slug)}`;
      path = `${route}?table=${encodeURIComponent(token)}`;
    });

    if (tokenChanged) {
      await writeActivityLog(regenerate ? "Table QR Regenerated" : "Table QR Created", "restaurant_table", tableId, { tableName });
      revalidatePath("/admin/tables");
    }
    return { success: true as const, path };
  } catch (error: unknown) {
    return { success: false as const, error: error instanceof Error ? error.message : "Could not create the table QR link." };
  }
}

export async function getOrCreateTableQrLink(tableId: string) {
  return issueTableQrLink(tableId, false);
}

export async function regenerateTableQrLink(tableId: string) {
  return issueTableQrLink(tableId, true);
}

export async function getTablesWithStatus(): Promise<{ success: boolean; data?: TableStatus[]; error?: string }> {
  try {
    const session = await getSession();
    if (!session?.restaurantId || !["admin", "manager", "waiter"].includes(session.role)) throw new Error("Unauthorized");
    await ensureGeneralCategory(session.restaurantId);
    const tableStatuses = await db.select({
      id: restaurantTables.id,
      name: restaurantTables.name,
      capacity: restaurantTables.capacity,
      isActive: restaurantTables.isActive,
      categoryId: restaurantTables.categoryId,
      categoryName: restaurantTableCategories.name,
      activeSessionId: restaurantTableSessions.id,
      activeOrderCount: sql<number>`count(distinct ${orders.id}) filter (where ${orders.status} in (${sql.join(ACTIVE_DINE_IN_ORDER_STATUSES.map((status) => sql`${status}`), sql`, `)}))::int`,
    }).from(restaurantTables)
      .innerJoin(restaurantTableCategories, eq(restaurantTables.categoryId, restaurantTableCategories.id))
      .leftJoin(restaurantTableSessions, and(
        eq(restaurantTableSessions.tableId, restaurantTables.id),
        eq(restaurantTableSessions.restaurantId, session.restaurantId),
        eq(restaurantTableSessions.isOpen, true),
      ))
      .leftJoin(orders, and(
        eq(orders.restaurantId, session.restaurantId),
        eq(orders.tableSessionId, restaurantTableSessions.id),
      ))
      .where(and(eq(restaurantTables.restaurantId, session.restaurantId), eq(restaurantTables.isActive, true)))
      .groupBy(restaurantTables.id, restaurantTables.name, restaurantTables.capacity, restaurantTables.isActive, restaurantTables.categoryId, restaurantTableCategories.name, restaurantTableSessions.id);

    const normalizedTableStatuses: TableStatus[] = tableStatuses.map(({ activeOrderCount, activeSessionId, ...table }) => ({
      ...table,
      activeSessionId,
      activeOrderCount: Number(activeOrderCount),
      isOccupied: activeSessionId !== null,
    }));

    // Sort by name
    normalizedTableStatuses.sort((a, b) => {
       const aMatch = a.name.match(/\d+/);
       const bMatch = b.name.match(/\d+/);
       if (aMatch && bMatch) {
         return parseInt(aMatch[0]) - parseInt(bMatch[0]);
       }
       return a.name.localeCompare(b.name);
    });

    return { success: true, data: normalizedTableStatuses };
  } catch (error: unknown) {
    console.error("Failed to fetch tables:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to fetch tables" };
  }
}

export async function closeDineInTableSession(sessionId: string) {
  const actor = await requireManagerPermission("orders", "update");
  if (!actor.restaurantId || !z.string().uuid().safeParse(sessionId).success) return { success: false as const, error: "Invalid table session." };
  try {
    const closed = await db.transaction(async (tx) => {
      const [tableSession] = await tx.select().from(restaurantTableSessions).where(and(
        eq(restaurantTableSessions.id, sessionId),
        eq(restaurantTableSessions.restaurantId, actor.restaurantId!),
        eq(restaurantTableSessions.isOpen, true),
      )).for("update");
      if (!tableSession) throw new Error("This table session is already closed or no longer exists.");
      const [unfinished] = await tx.select({ id: orders.id }).from(orders).where(and(
        eq(orders.restaurantId, actor.restaurantId!),
        eq(orders.tableSessionId, tableSession.id),
        inArray(orders.status, [...activeDineInStatuses]),
      )).limit(1);
      if (unfinished) throw new Error("Complete or cancel every order in this session before closing the table.");
      const [row] = await tx.update(restaurantTableSessions).set({ isOpen: false, closedAt: new Date(), closedBy: actor.id })
        .where(and(eq(restaurantTableSessions.id, tableSession.id), eq(restaurantTableSessions.isOpen, true)))
        .returning({ id: restaurantTableSessions.id, tableId: restaurantTableSessions.tableId });
      if (!row) throw new Error("The table session changed. Refresh and try again.");
      return row;
    });
    await writeActivityLog("Dine-in Table Session Closed", "restaurant_table_session", closed.id, { tableId: closed.tableId });
    revalidatePath("/admin/tables"); revalidatePath("/admin/orders");
    return { success: true as const };
  } catch (error) {
    return { success: false as const, error: error instanceof Error ? error.message : "Could not close this table session." };
  }
}

export async function transferTable(orderId: string, currentVersion: number, newTableId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await requireManagerPermission("orders", "update");
    if (!session.restaurantId) throw new Error("No restaurant context");
    if (!Number.isInteger(currentVersion) || currentVersion < 1) throw new Error("Invalid order version");
    let destinationTableName = "";
    let transferredSessionId: string | null = null;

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
      if (order.tableId !== newTableId && (order.tableId || order.tableNumber)) {
        const [sourceTable] = await tx.select({ categoryId: restaurantTables.categoryId }).from(restaurantTables)
          .where(and(
            eq(restaurantTables.restaurantId, session.restaurantId),
            order.tableId ? eq(restaurantTables.id, order.tableId) : eq(restaurantTables.name, order.tableNumber ?? ""),
          ))
          .limit(1);
        if (sourceTable && sourceTable.categoryId !== table.categoryId) {
          throw new Error("Choose a free table in the same place.");
        }
      }

      const occupied = await tx.select({ id: orders.id }).from(orders)
        .where(and(eq(orders.restaurantId, session.restaurantId), eq(orders.orderType, "dine_in"), or(
          eq(orders.tableId, newTableId),
          and(isNull(orders.tableId), eq(orders.tableNumber, table.name)),
        ), notInArray(orders.status, ["delivered", "cancelled", "rejected"])))
        .limit(1);
      if (occupied.length && order.tableId !== newTableId) throw new Error("That table is already occupied.");

      const [occupiedSession] = await tx.select({ id: restaurantTableSessions.id }).from(restaurantTableSessions).where(and(
        eq(restaurantTableSessions.restaurantId, session.restaurantId),
        eq(restaurantTableSessions.tableId, newTableId),
        eq(restaurantTableSessions.isOpen, true),
      )).limit(1);
      if (occupiedSession && occupiedSession.id !== order.tableSessionId) throw new Error("That table already has an open dine-in session.");

      if (order.tableSessionId) {
        const [tableSession] = await tx.select({ id: restaurantTableSessions.id, tableId: restaurantTableSessions.tableId })
          .from(restaurantTableSessions).where(and(
            eq(restaurantTableSessions.id, order.tableSessionId),
            eq(restaurantTableSessions.restaurantId, session.restaurantId),
            eq(restaurantTableSessions.isOpen, true),
          )).for("update");
        if (!tableSession) throw new Error("This order's dine-in session is closed. Refresh and try again.");
        if (tableSession.tableId !== newTableId) {
          await tx.update(restaurantTableSessions).set({ tableId: newTableId }).where(and(
            eq(restaurantTableSessions.id, tableSession.id), eq(restaurantTableSessions.isOpen, true),
          ));
          await tx.update(orders).set({
            tableId: newTableId,
            tableNumber: table.name,
            updatedAt: new Date(),
            orderVersion: sql<number>`${orders.orderVersion} + 1`,
          }).where(and(eq(orders.restaurantId, session.restaurantId), eq(orders.tableSessionId, tableSession.id)));
        }
        transferredSessionId = tableSession.id;
      } else {
        const updated = await tx.update(orders).set({
          tableId: newTableId,
          tableNumber: table.name,
          updatedAt: new Date(),
          orderVersion: sql<number>`${orders.orderVersion} + 1`,
        }).where(and(eq(orders.id, orderId), eq(orders.restaurantId, session.restaurantId), eq(orders.orderVersion, currentVersion))).returning({ id: orders.id });
        if (!updated.length) throw new Error("CONCURRENCY_CONFLICT: This order changed. Refresh and try again.");
      }
    });
    await writeActivityLog(transferredSessionId ? "Dine-in Table Session Transferred" : "Dine-in Table Transferred", transferredSessionId ? "restaurant_table_session" : "order", transferredSessionId ?? orderId, { newTableId, newTableName: destinationTableName });
    revalidatePath("/admin/tables");
    revalidatePath("/admin/orders");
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
    await ensureGeneralCategory(session.restaurantId);
    const [general] = await db.select({ id: restaurantTableCategories.id }).from(restaurantTableCategories).where(and(
      eq(restaurantTableCategories.restaurantId, session.restaurantId),
      eq(restaurantTableCategories.name, "General"),
    )).limit(1);
    if (!general) return { success: false, error: "Default place could not be created." };

    const initialTables = Array.from({ length: 19 }, (_, i) => ({
      restaurantId: session.restaurantId!,
      categoryId: general.id,
      name: `Table ${i + 1}`,
      capacity: 4,
      isActive: true,
      hallType:  "general" as const,
      tableZone: "general"  as const,
    }));
    await db.insert(restaurantTables).values(initialTables);
    return { success: true };
  } catch (error: unknown) {
    console.error("Failed to seed tables:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to seed tables" };
  }
}
