// server/actions/menu.ts
"use server";

import { db } from "@/database/db";
import { menuItems, itemVariants, itemAddOns, categories } from "@/database/schema";
import { eq, ilike, and, desc, sql, inArray } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { menuItemSchema, type MenuItemValues } from "@/lib/validations/menu";
import { requireManagerPermission } from "@/lib/auth/session";
import { STORE_CONSTANTS } from "@/lib/constants";
import { deleteImageFromR2 } from "@/lib/s3";

const slugify = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "");

// ── Types ─────────────────────────────────────────────────────────────────────
export interface MenuStats {
  totalItems:    number;
  availableItems: number;
  featuredItems: number;
  avgBasePrice:  number;
  unavailableItems: number;
}

export interface PaginatedMenuItem {
  id:              string;
  name:            string;
  description:     string | null;
  slug:            string;
  categoryId:      string;
  categoryName:    string | null;
  basePrice:       number;
  imageUrl:        string | null;
  isAvailable:     boolean | null;
  isFeatured:      boolean | null;
  preparationTime: number | null;
  tags: {
    isSpicy?:   boolean;
    isVeg?:     boolean;
    isNew?:     boolean;
    isPopular?: boolean;
  } | null;
  createdAt: Date | null;
  updatedAt: Date | null;
  variants: { id: string; name: string; price: number; isAvailable: boolean | null }[];
  addOns:   { id: string; name: string; price: number; isAvailable: boolean | null }[];
}

// ── Queries ───────────────────────────────────────────────────────────────────
export async function getMenuStats(): Promise<{ success: true; data: MenuStats } | { success: false; error: string }> {
  const session = await requireManagerPermission("menu", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const [row] = await db
      .select({
        totalItems:      sql<number>`COUNT(*)::int`,
        availableItems:  sql<number>`COUNT(CASE WHEN ${menuItems.isAvailable} = true THEN 1 END)::int`,
        featuredItems:   sql<number>`COUNT(CASE WHEN ${menuItems.isFeatured} = true THEN 1 END)::int`,
        avgBasePrice:    sql<number>`COALESCE(AVG(${menuItems.basePrice}), 0)`,
      })
      .from(menuItems)
      .where(eq(menuItems.restaurantId, session.restaurantId));

    return {
      success: true,
      data: {
        totalItems:       Number(row.totalItems),
        availableItems:   Number(row.availableItems),
        featuredItems:    Number(row.featuredItems),
        avgBasePrice:     Math.round(Number(row.avgBasePrice)),
        unavailableItems: Number(row.totalItems) - Number(row.availableItems),
      },
    };
  } catch (error) {
    console.error("Error fetching menu stats:", error);
    return { success: false, error: "Failed to fetch menu stats" };
  }
}

export async function getPaginatedMenu(page = 1, limit = 10, search = "", categoryId = "") {
  const session = await requireManagerPermission("menu", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const offset = (page - 1) * limit;

    const conditions = [eq(menuItems.restaurantId, session.restaurantId)];
    if (search)                             conditions.push(ilike(menuItems.name, `%${search}%`));
    if (categoryId && categoryId !== "all") conditions.push(eq(menuItems.categoryId, categoryId));
    const whereClause = and(...conditions);

    const [{ count: totalCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(menuItems)
      .where(whereClause);

    const items = await db.query.menuItems.findMany({
      where: whereClause,
      with: {
        category: { columns: { name: true } },
        variants: true,
        addOns: true,
      },
      orderBy: [desc(menuItems.createdAt)],
      limit,
      offset,
    });

    const formattedItems: PaginatedMenuItem[] = items.map((item) => ({
      ...item,
      categoryName: item.category?.name ?? null,
      variants: item.variants || [],
      addOns:   item.addOns || [],
    }));

    return {
      success: true,
      data: {
        items: formattedItems,
        totalCount,
        totalPages:  Math.ceil(totalCount / limit),
        currentPage: page,
      },
    };
  } catch (error) {
    console.error("Error fetching menu:", error);
    return { success: false, error: "Failed to fetch menu items" };
  }
}

export async function upsertMenuItem(data: MenuItemValues, itemId?: string) {
  const session = await requireManagerPermission("menu", itemId ? "update" : "create");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const parsed = menuItemSchema.safeParse(data);
    if (!parsed.success) return { success: false, error: "Invalid menu item details." };
    data = parsed.data;
    const category = await db.query.categories.findFirst({
      columns: { id: true },
      where: and(eq(categories.id, data.categoryId), eq(categories.restaurantId, session.restaurantId)),
    });
    if (!category) return { success: false, error: "Category not found in this restaurant." };
    const slug = slugify(data.name);
    let targetItemId = itemId;

    const itemPayload = {
      restaurantId:    session.restaurantId,
      name:            data.name,
      description:     data.description ?? null,
      categoryId:      data.categoryId,
      basePrice:       data.basePrice,
      imageUrl:        data.imageUrl ?? null,
      isAvailable:     data.isAvailable,
      isFeatured:      data.isFeatured,
      preparationTime: data.preparationTime ?? null,
      tags:            data.tags ?? { isSpicy: false, isVeg: false, isNew: false, isPopular: false },
      updatedAt:       new Date(),
    };

    if (targetItemId) {
      const existing = await db.query.menuItems.findFirst({
        where: and(eq(menuItems.id, targetItemId), eq(menuItems.restaurantId, session.restaurantId))
      });
      if (!existing) throw new Error("Item not found or access denied.");
      
      if (existing.imageUrl && existing.imageUrl !== data.imageUrl) {
        // Run deletion in background
        deleteImageFromR2(existing.imageUrl).catch(console.error);
      }
      
      await db.update(menuItems).set(itemPayload).where(eq(menuItems.id, targetItemId));
      await Promise.all([
        db.delete(itemVariants).where(eq(itemVariants.menuItemId, targetItemId)),
        db.delete(itemAddOns).where(eq(itemAddOns.menuItemId, targetItemId)),
      ]);
    } else {
      const [newItem] = await db
        .insert(menuItems)
        .values({ ...itemPayload, slug: `${slug}-${Math.floor(Math.random() * 9000) + 1000}` })
        .returning({ id: menuItems.id });
      targetItemId = newItem.id;
    }

    if (data.variants && data.variants.length > 0 && targetItemId) {
      await db.insert(itemVariants).values(
        data.variants.map(v => ({
          menuItemId:  targetItemId as string,
          name:        v.name,
          price:       v.price,
          isAvailable: v.isAvailable,
        }))
      );
    }

    if (data.addOns && data.addOns.length > 0 && targetItemId) {
      await db.insert(itemAddOns).values(
        data.addOns.map(a => ({
          menuItemId:  targetItemId as string,
          name:        a.name,
          price:       a.price,
          isAvailable: a.isAvailable,
        }))
      );
    }

    revalidatePath("/admin/menu");
    updateTag(`public-menu-${session.restaurantId!}`);
    return { success: true };
  } catch (error) {
    console.error("Error upserting menu item:", error);
    return { success: false, error: "Failed to save menu item" };
  }
}

export async function toggleItemAvailability(itemId: string, isAvailable: boolean) {
  const session = await requireManagerPermission("menu", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    await db.update(menuItems).set({ isAvailable, updatedAt: new Date() }).where(and(eq(menuItems.id, itemId), eq(menuItems.restaurantId, session.restaurantId)));
    revalidatePath("/admin/menu");
    updateTag(`public-menu-${session.restaurantId!}`);
    return { success: true };
  } catch (error) {
    console.error("toggleItemAvailability error:", error);
    return { success: false, error: "Failed to update availability" };
  }
}

export async function bulkToggleCategoryAvailability(categoryId: string, isAvailable: boolean) {
  const session = await requireManagerPermission("menu", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    await db
      .update(menuItems)
      .set({ isAvailable, updatedAt: new Date() })
      .where(and(eq(menuItems.categoryId, categoryId), eq(menuItems.restaurantId, session.restaurantId)));
    revalidatePath("/admin/menu");
    updateTag(`public-menu-${session.restaurantId!}`);
    return { success: true };
  } catch (error) {
    console.error("Bulk toggle error:", error);
    return { success: false, error: "Failed to bulk update category" };
  }
}

export async function deleteMenuItem(itemId: string) {
  const session = await requireManagerPermission("menu", "delete");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const existing = await db.query.menuItems.findFirst({
      where: and(eq(menuItems.id, itemId), eq(menuItems.restaurantId, session.restaurantId))
    });

    await db.delete(menuItems).where(and(eq(menuItems.id, itemId), eq(menuItems.restaurantId, session.restaurantId)));
    
    if (existing?.imageUrl) {
      deleteImageFromR2(existing.imageUrl).catch(console.error);
    }

    revalidatePath("/admin/menu");
    updateTag(`public-menu-${session.restaurantId!}`);
    return { success: true };
  } catch {
    try {
      await db.update(menuItems).set({ isAvailable: false }).where(and(eq(menuItems.id, itemId), eq(menuItems.restaurantId, session.restaurantId)));
      revalidatePath("/admin/menu");
      updateTag(`public-menu-${session.restaurantId!}`);
      return {
        success: true,
        warning: "Item is linked to existing orders and was archived instead of deleted.",
      };
    } catch {
      return { success: false, error: "Failed to delete or archive menu item." };
    }
  }
}

export async function updateMenuItemPrice(itemId: string, newPrice: number) {
  const session = await requireManagerPermission("menu", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  if (isNaN(newPrice) || newPrice < 0) return { success: false, error: "Invalid price value." };
  try {
    await db.update(menuItems).set({ basePrice: newPrice, updatedAt: new Date() }).where(and(eq(menuItems.id, itemId), eq(menuItems.restaurantId, session.restaurantId)));
    revalidatePath("/admin/menu");
    updateTag(`public-menu-${session.restaurantId!}`);
    return { success: true };
  } catch (error) {
    console.error("updateMenuItemPrice error:", error);
    return { success: false, error: "Failed to update price." };
  }
}

export async function getCategories() {
  const session = await requireManagerPermission("menu", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const data = await db.select().from(categories).where(eq(categories.restaurantId, session.restaurantId)).orderBy(categories.name);
    return { success: true, data };
  } catch {
    return { success: false, error: "Failed to fetch categories" };
  }
}

// ── POS Specialized ───────────────────────────────────────────────────────────
export async function getPOSMenuData() {
  const session = await requireManagerPermission("menu", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const allCategories = await db.select().from(categories).where(and(eq(categories.restaurantId, session.restaurantId), eq(categories.isActive, true))).orderBy(categories.sortOrder);
    const allItems      = await db.select().from(menuItems).where(and(eq(menuItems.restaurantId, session.restaurantId), eq(menuItems.isAvailable, true)));

    const itemIds = allItems.map(i => i.id);
    const [variants, addOns] = itemIds.length > 0
      ? await Promise.all([
          db.select().from(itemVariants).where(and(inArray(itemVariants.menuItemId, itemIds), eq(itemVariants.isAvailable, true))),
          db.select().from(itemAddOns).where(and(inArray(itemAddOns.menuItemId, itemIds), eq(itemAddOns.isAvailable, true))),
        ])
      : [[], []];

    return { success: true, data: { categories: allCategories, items: allItems, variants, addOns } };
  } catch (error) {
    console.error("Error fetching POS menu data:", error);
    return { success: false, error: "Failed to fetch POS menu data" };
  }
}
