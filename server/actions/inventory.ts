"use server";

import { db } from "@/database/db";
import { inventoryItems, inventoryTransactions } from "@/database/schema";
import { eq, asc, desc, sql, and, or, ilike, count } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { inventoryItemSchema, stockAdjustmentSchema, type InventoryItemFormValues, type StockAdjustmentFormValues } from "@/lib/validations/inventory";
import { requireManagerPermission } from "@/lib/auth/session";
import { calculateStockAfter } from "@/lib/inventory-calculations";
import { getDatabaseErrorDetails } from "@/lib/db-error";

function inventoryMigrationPending(error: unknown): boolean {
  return getDatabaseErrorDetails(error).code === "42703";
}

export async function getInventoryItems(options: { page?: number; pageSize?: number; search?: string; status?: string; archived?: boolean } = {}) {
  const session = await requireManagerPermission("inventory", "read");
  try {
    if (!session.restaurantId) return { success: false, error: "No restaurant context." };
    const pageSize = Math.min(100, Math.max(1, Math.trunc(options.pageSize ?? 25)));
    const page = Math.max(1, Math.trunc(options.page ?? 1));
    const search = options.search?.trim().slice(0, 100);
    const status = options.status ?? "all";
    const stockCondition = status === "in_stock" ? sql`${inventoryItems.stockQuantity} > ${inventoryItems.lowStockThreshold}`
      : status === "low_stock" ? sql`${inventoryItems.stockQuantity} > 0 AND ${inventoryItems.stockQuantity} <= ${inventoryItems.lowStockThreshold}`
      : status === "out_of_stock" ? eq(inventoryItems.stockQuantity, 0) : undefined;
    const where = and(
      eq(inventoryItems.restaurantId, session.restaurantId),
      eq(inventoryItems.isArchived, options.archived === true),
      stockCondition,
      search ? or(ilike(inventoryItems.itemName, `%${search}%`), ilike(inventoryItems.sku, `%${search}%`)) : undefined,
    );
    const [total] = await db.select({ value: count() }).from(inventoryItems).where(where);
    const totalCount = Number(total.value);
    const safePage = Math.min(page, Math.max(1, Math.ceil(totalCount / pageSize)));
    const data = await db.select().from(inventoryItems).where(where).orderBy(asc(inventoryItems.itemName)).limit(pageSize).offset((safePage - 1) * pageSize);
    return { success: true, data, total: totalCount, page: safePage, pageSize };
  } catch (error) {
    if (inventoryMigrationPending(error)) {
      console.error("Inventory integrity migration is pending; item list is unavailable.");
      return { success: false, error: "Inventory setup is incomplete. Apply the pending database migrations before managing stock." };
    }
    console.error("Error fetching inventory items:", error);
    return { success: false, error: "Failed to fetch inventory items" };
  }
}

export async function upsertInventoryItem(data: InventoryItemFormValues, itemId?: string) {
  const session = await requireManagerPermission("inventory", itemId ? "update" : "create");
  try {
    if (!session.restaurantId) return { success: false, error: "No restaurant context." };
    const parsed = inventoryItemSchema.safeParse(data);
    if (!parsed.success) return { success: false, error: "Invalid inventory details." };
    data = parsed.data;
    await db.transaction(async (tx) => {
      if (itemId) {
        const [current] = await tx.select().from(inventoryItems).where(and(
          eq(inventoryItems.id, itemId), eq(inventoryItems.restaurantId, session.restaurantId), eq(inventoryItems.isArchived, false),
        )).limit(1).for("update");
        if (!current) throw new Error("Inventory item not found.");
        if (current.stockQuantity > 0 && current.costPerUnit !== (data.costPerUnit || 0)) {
          throw new Error("Purchase cost changes must come from an invoice import while stock remains on hand.");
        }
        if (current.unit !== data.unit) {
          const [history] = await tx.select({ value: count() }).from(inventoryTransactions).where(and(
            eq(inventoryTransactions.restaurantId, session.restaurantId), eq(inventoryTransactions.inventoryItemId, itemId),
          ));
          if (Number(history.value) > 0 || current.stockQuantity > 0) throw new Error("This item has stock history. Its unit cannot be changed.");
        }
        await tx.update(inventoryItems).set({
          itemName: data.itemName, unit: data.unit, lowStockThreshold: data.lowStockThreshold,
          sku: data.sku || null, costPerUnit: data.costPerUnit || 0, supplierName: data.supplierName || null,
        }).where(and(eq(inventoryItems.id, itemId), eq(inventoryItems.restaurantId, session.restaurantId)));
        return;
      }
      const [created] = await tx.insert(inventoryItems).values({
        restaurantId: session.restaurantId, itemName: data.itemName, unit: data.unit,
        lowStockThreshold: data.lowStockThreshold, stockQuantity: 0, sku: data.sku || null,
        costPerUnit: data.costPerUnit || 0, supplierName: data.supplierName || null,
      }).returning();
      if (data.stockQuantity > 0) {
        await tx.update(inventoryItems).set({ stockQuantity: data.stockQuantity }).where(eq(inventoryItems.id, created.id));
        await tx.insert(inventoryTransactions).values({
          restaurantId: session.restaurantId!, inventoryItemId: created.id, itemNameSnapshot: created.itemName,
          unitSnapshot: created.unit, createdBy: session.id, type: "adjustment", quantityDelta: data.stockQuantity,
          unitCost: data.costPerUnit || 0, referenceId: "Opening stock",
        });
      }
    });

    revalidatePath("/admin/inventory");
    revalidatePath("/admin/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Error upserting inventory item:", error);
    return { success: false, error: error instanceof Error && (error.message === "Inventory item not found." || error.message.includes("unit cannot be changed") || error.message.startsWith("Purchase cost changes")) ? error.message : "Failed to save inventory item" };
  }
}

export async function adjustStockQuantity(data: StockAdjustmentFormValues) {
  const session = await requireManagerPermission("inventory", "update");
  try {
    if (!session.restaurantId) return { success: false, error: "No restaurant context." };
    const parsed = stockAdjustmentSchema.safeParse(data);
    if (!parsed.success) return { success: false, error: "Invalid stock adjustment." };
    data = parsed.data;
    await db.transaction(async (tx) => {
      const [item] = await tx.select().from(inventoryItems).where(and(
        eq(inventoryItems.id, data.inventoryItemId),
        eq(inventoryItems.restaurantId, session.restaurantId),
        eq(inventoryItems.isArchived, false),
      )).limit(1).for("update");
      if (!item) throw new Error("Inventory item not found.");

      const nextQuantity = data.adjustmentType === "add" ? calculateStockAfter(item.stockQuantity, data.quantity)
        : data.adjustmentType === "subtract" ? calculateStockAfter(item.stockQuantity, -data.quantity)
        : calculateStockAfter(0, data.quantity);
      const delta = nextQuantity - item.stockQuantity;
      if (delta === 0) return;

      await tx.update(inventoryItems).set({ stockQuantity: nextQuantity }).where(and(
        eq(inventoryItems.id, item.id),
        eq(inventoryItems.restaurantId, session.restaurantId),
      ));
      await tx.insert(inventoryTransactions).values({
        restaurantId: session.restaurantId,
        inventoryItemId: item.id,
        itemNameSnapshot: item.itemName,
        unitSnapshot: item.unit,
        createdBy: session.id,
        type: "adjustment",
        quantityDelta: delta,
        unitCost: item.costPerUnit,
        referenceId: data.notes || "Manual adjustment",
      });
    });

    revalidatePath("/admin/inventory");
    revalidatePath("/admin/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Error adjusting stock quantity:", error);
    return { success: false, error: error instanceof Error && (error.message === "Inventory item not found." || error.message === "Stock cannot become negative" || error.message.includes("exceeds the supported limit")) ? error.message : "Failed to adjust stock" };
  }
}

export async function deleteInventoryItem(itemId: string) {
  const session = await requireManagerPermission("inventory", "delete");
  try {
    if (!session.restaurantId) return { success: false, error: "No restaurant context." };
    const archived = await db.update(inventoryItems).set({ isArchived: true, archivedAt: new Date() }).where(and(
      eq(inventoryItems.id, itemId), eq(inventoryItems.restaurantId, session.restaurantId), eq(inventoryItems.isArchived, false),
    )).returning({ id: inventoryItems.id });
    if (!archived.length) return { success: false, error: "Inventory item not found or already archived." };
    
    revalidatePath("/admin/inventory");
    revalidatePath("/admin/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Error archiving inventory item:", error);
    return { success: false, error: "Failed to archive inventory item" };
  }
}

export async function restoreInventoryItem(itemId: string) {
  const session = await requireManagerPermission("inventory", "update");
  if (!session.restaurantId) return { success: false, error: "No restaurant context." };
  try {
    const [restored] = await db.update(inventoryItems).set({ isArchived: false, archivedAt: null }).where(and(
      eq(inventoryItems.id, itemId), eq(inventoryItems.restaurantId, session.restaurantId), eq(inventoryItems.isArchived, true),
    )).returning({ id: inventoryItems.id });
    if (!restored) return { success: false, error: "Archived item not found." };
    revalidatePath("/admin/inventory");
    revalidatePath("/admin/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Error restoring inventory item:", error);
    return { success: false, error: "Failed to restore inventory item" };
  }
}

export async function getInventoryTransactions(options: { page?: number; pageSize?: number; itemId?: string } = {}): Promise<
  { success: true; data: typeof inventoryTransactions.$inferSelect[]; total: number; page: number; pageSize: number } |
  { success: false; error: string }
> {
  const session = await requireManagerPermission("inventory", "read");
  if (!session.restaurantId) return { success: false, error: "No restaurant context." };
  try {
    const pageSize = Math.min(100, Math.max(1, Math.trunc(options.pageSize ?? 25)));
    const page = Math.max(1, Math.trunc(options.page ?? 1));
    const where = and(eq(inventoryTransactions.restaurantId, session.restaurantId), options.itemId ? eq(inventoryTransactions.inventoryItemId, options.itemId) : undefined);
    const [total] = await db.select({ value: count() }).from(inventoryTransactions).where(where);
    const totalCount = Number(total.value);
    const safePage = Math.min(page, Math.max(1, Math.ceil(totalCount / pageSize)));
    const data = await db.select().from(inventoryTransactions).where(where).orderBy(desc(inventoryTransactions.createdAt), desc(inventoryTransactions.id))
      .limit(pageSize).offset((safePage - 1) * pageSize);
    return { success: true, data, total: totalCount, page: safePage, pageSize };
  } catch (error) {
    if (inventoryMigrationPending(error)) {
      console.error("Inventory integrity migration is pending; stock history is unavailable.");
      return { success: false, error: "Inventory setup is incomplete. Apply the pending database migrations before viewing stock history." };
    }
    console.error("Error fetching inventory transactions:", error);
    return { success: false, error: "Failed to fetch inventory history" };
  }
}
