"use server";

import { db } from "@/database/db";
import { inventoryItems } from "@/database/schema";
import { eq, asc, sql, and } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { inventoryItemSchema, stockAdjustmentSchema, type InventoryItemFormValues, type StockAdjustmentFormValues } from "@/lib/validations/inventory";
import { requireManagerPermission } from "@/lib/auth/session";

export async function getInventoryItems() {
  const session = await requireManagerPermission("inventory", "read");
  try {
    const data = await db
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.restaurantId, session.restaurantId!))
      .orderBy(asc(inventoryItems.itemName));
      
    return { success: true, data };
  } catch (error) {
    console.error("Error fetching inventory items:", error);
    return { success: false, error: "Failed to fetch inventory items" };
  }
}

export async function upsertInventoryItem(data: InventoryItemFormValues, itemId?: string) {
  const session = await requireManagerPermission("inventory", itemId ? "update" : "create");
  try {
    const parsed = inventoryItemSchema.safeParse(data);
    if (!parsed.success) return { success: false, error: "Invalid inventory details." };
    data = parsed.data;
    if (itemId) {
      await db.update(inventoryItems)
        .set({
          itemName: data.itemName,
          unit: data.unit,
          lowStockThreshold: data.lowStockThreshold,
          sku: data.sku || null,
          costPerUnit: data.costPerUnit || 0,
          supplierName: data.supplierName || null,
        })
        .where(and(eq(inventoryItems.id, itemId), eq(inventoryItems.restaurantId, session.restaurantId!)));
    } else {
      await db.insert(inventoryItems)
        .values({
          restaurantId: session.restaurantId!,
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
    const parsed = stockAdjustmentSchema.safeParse(data);
    if (!parsed.success) return { success: false, error: "Invalid stock adjustment." };
    data = parsed.data;
    let updateSql;
    
    if (data.adjustmentType === "add") {
      updateSql = sql`${inventoryItems.stockQuantity} + ${data.quantity}`;
    } else if (data.adjustmentType === "subtract") {
      updateSql = sql`GREATEST(0, ${inventoryItems.stockQuantity} - ${data.quantity})`;
    } else if (data.adjustmentType === "set") {
      updateSql = sql`${data.quantity}`;
    }

    if (updateSql) {
      const updated = await db.update(inventoryItems)
        .set({ stockQuantity: updateSql })
        .where(and(eq(inventoryItems.id, data.inventoryItemId), eq(inventoryItems.restaurantId, session.restaurantId!)))
        .returning({ id: inventoryItems.id });
      if (!updated.length) return { success: false, error: "Inventory item not found." };
        
      // Optionally log notes here if you add an audit_log table
      // if (data.notes) { ... }
    }

    revalidatePath("/admin/inventory");
    revalidatePath("/admin/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Error adjusting stock quantity:", error);
    return { success: false, error: "Failed to adjust stock" };
  }
}

export async function deleteInventoryItem(itemId: string) {
  const session = await requireManagerPermission("inventory", "delete");
  try {
    const deleted = await db.delete(inventoryItems).where(and(eq(inventoryItems.id, itemId), eq(inventoryItems.restaurantId, session.restaurantId!))).returning({ id: inventoryItems.id });
    if (!deleted.length) return { success: false, error: "Inventory item not found." };
    
    revalidatePath("/admin/inventory");
    revalidatePath("/admin/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Error deleting inventory item:", error);
    return { success: false, error: "Failed to delete inventory item" };
  }
}
