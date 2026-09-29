"use server";

import { db } from "@/database/db";
import { inventoryItems, inventoryTransactions } from "@/database/schema";
import { eq, asc, sql, and, or, ilike, count } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { inventoryItemSchema, stockAdjustmentSchema, type InventoryItemFormValues, type StockAdjustmentFormValues } from "@/lib/validations/inventory";
import { requireManagerPermission } from "@/lib/auth/session";

export async function getInventoryItems(options: { page?: number; pageSize?: number; search?: string; status?: string } = {}) {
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
      stockCondition,
      search ? or(ilike(inventoryItems.itemName, `%${search}%`), ilike(inventoryItems.sku, `%${search}%`)) : undefined,
    );
    const [total] = await db.select({ value: count() }).from(inventoryItems).where(where);
    const totalCount = Number(total.value);
    const safePage = Math.min(page, Math.max(1, Math.ceil(totalCount / pageSize)));
    const data = await db.select().from(inventoryItems).where(where).orderBy(asc(inventoryItems.itemName)).limit(pageSize).offset((safePage - 1) * pageSize);
    return { success: true, data, total: totalCount, page: safePage, pageSize };
  } catch (error) {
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
    if (itemId) {
      const updated = await db.update(inventoryItems)
        .set({
          itemName: data.itemName,
          unit: data.unit,
          lowStockThreshold: data.lowStockThreshold,
          sku: data.sku || null,
          costPerUnit: data.costPerUnit || 0,
          supplierName: data.supplierName || null,
        })
        .where(and(eq(inventoryItems.id, itemId), eq(inventoryItems.restaurantId, session.restaurantId))).returning({ id: inventoryItems.id });
      if (!updated.length) return { success: false, error: "Inventory item not found." };
    } else {
      await db.insert(inventoryItems)
        .values({
          restaurantId: session.restaurantId,
          itemName: data.itemName,
          unit: data.unit,
          lowStockThreshold: data.lowStockThreshold,
          stockQuantity: data.stockQuantity || 0,
          sku: data.sku || null,
          costPerUnit: data.costPerUnit || 0,
          supplierName: data.supplierName || null,
        });
    }

    revalidatePath("/admin/inventory");
    revalidatePath("/admin/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Error upserting inventory item:", error);
    return { success: false, error: "Failed to save inventory item" };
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
      )).limit(1).for("update");
      if (!item) throw new Error("Inventory item not found.");

      const nextQuantity = data.adjustmentType === "add" ? item.stockQuantity + data.quantity
        : data.adjustmentType === "subtract" ? item.stockQuantity - data.quantity
        : data.quantity;
      if (nextQuantity < 0) throw new Error(`Cannot remove ${data.quantity} ${item.unit}; only ${item.stockQuantity} ${item.unit} are in stock.`);
      if (!Number.isSafeInteger(nextQuantity) || nextQuantity > 2_147_483_647) throw new Error("The resulting stock quantity is too large.");
      const delta = nextQuantity - item.stockQuantity;
      if (delta === 0) return;

      await tx.update(inventoryItems).set({ stockQuantity: nextQuantity }).where(and(
        eq(inventoryItems.id, item.id),
        eq(inventoryItems.restaurantId, session.restaurantId),
      ));
      await tx.insert(inventoryTransactions).values({
        restaurantId: session.restaurantId,
        inventoryItemId: item.id,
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
    return { success: false, error: error instanceof Error && (error.message === "Inventory item not found." || error.message.startsWith("Cannot remove") || error.message === "The resulting stock quantity is too large.") ? error.message : "Failed to adjust stock" };
  }
}

export async function deleteInventoryItem(itemId: string) {
  const session = await requireManagerPermission("inventory", "delete");
  try {
    if (!session.restaurantId) return { success: false, error: "No restaurant context." };
    const deleted = await db.delete(inventoryItems).where(and(eq(inventoryItems.id, itemId), eq(inventoryItems.restaurantId, session.restaurantId))).returning({ id: inventoryItems.id });
    if (!deleted.length) return { success: false, error: "Inventory item not found." };
    
    revalidatePath("/admin/inventory");
    revalidatePath("/admin/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Error deleting inventory item:", error);
    return { success: false, error: "Failed to delete inventory item" };
  }
}
