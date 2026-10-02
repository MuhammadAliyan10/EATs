"use server";

import { db } from "@/database/db";
import { categories, menuItems, dealSlots, deals, restaurants } from "@/database/schema";
import { eq, asc, sql, and } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { categorySchema, type CategoryFormValues } from "@/lib/validations/category";
import { requireManagerPermission } from "@/lib/auth/session";

async function invalidatePublicMenu(restaurantId: string) {
  updateTag(`public-menu-${restaurantId}`);
  const [restaurant] = await db.select({ citySlug: restaurants.citySlug }).from(restaurants).where(eq(restaurants.id, restaurantId)).limit(1);
  if (restaurant) {
    updateTag(`public-city-menu-${restaurant.citySlug}`);
    updateTag(`city-home-${restaurant.citySlug}`);
  }
}

export type CategoryWithItemCount = Pick<typeof categories.$inferSelect, "id" | "name" | "slug" | "description" | "sortOrder" | "isActive" | "createdAt"> & { itemCount: number };

export async function getCategoriesWithItemCount() {
  const session = await requireManagerPermission("menu", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const result = await db
      .select({
        id: categories.id,
        name: categories.name,
        slug: categories.slug,
        description: categories.description,
        sortOrder: categories.sortOrder,
        isActive: categories.isActive,
        createdAt: categories.createdAt,
        itemCount: sql<number>`count(${menuItems.id})::int`,
      })
      .from(categories)
      .leftJoin(menuItems, eq(categories.id, menuItems.categoryId))
      .where(eq(categories.restaurantId, session.restaurantId))
      .groupBy(categories.id)
      .orderBy(asc(categories.sortOrder), asc(categories.name));

    return { success: true, data: result };
  } catch (error) {
    console.error("Error fetching categories:", error);
    return { success: false, error: "Failed to fetch categories" };
  }
}

export async function upsertCategory(data: CategoryFormValues, categoryId?: string) {
  const session = await requireManagerPermission("menu", categoryId ? "update" : "create");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    const parsed = categorySchema.safeParse(data);
    if (!parsed.success) return { success: false, error: "Invalid category details." };
    data = parsed.data;
    // Check if slug exists
    const existingSlug = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.slug, data.slug), eq(categories.restaurantId, session.restaurantId)));
      
    if (existingSlug.length > 0 && existingSlug[0].id !== categoryId) {
      return { success: false, error: "A category with this slug already exists. Please choose a different slug." };
    }

    if (categoryId) {
      await db.update(categories)
        .set({
          name: data.name,
          slug: data.slug,
          description: data.description || null,
          sortOrder: data.sortOrder,
          isActive: data.isActive,
        })
        .where(and(eq(categories.id, categoryId), eq(categories.restaurantId, session.restaurantId)));
    } else {
      await db.insert(categories).values({
        restaurantId: session.restaurantId,
        name: data.name,
        slug: data.slug,
        description: data.description || null,
        sortOrder: data.sortOrder,
        isActive: data.isActive,
      });
    }

    revalidatePath("/admin/categories");
    revalidatePath("/admin/menu");
    await invalidatePublicMenu(session.restaurantId);
    return { success: true };
  } catch (error) {
    // The scoped unique index is the concurrency-safe source of truth. The
    // preflight check above gives a fast message, while this handles two
    // requests that try to create the same tenant slug at the same time.
    const databaseError = error as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const pgError = databaseError.cause ?? databaseError;
    if (pgError.code === "23505" && pgError.constraint === "categories_tenant_slug_unique") {
      return { success: false, error: "A category with this slug already exists. Please choose a different slug." };
    }
    console.error("Error upserting category:", error);
    return { success: false, error: "Failed to save category" };
  }
}

export async function toggleCategoryStatus(categoryId: string, isActive: boolean) {
  const session = await requireManagerPermission("menu", "update");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    await db.update(categories)
      .set({ isActive })
      .where(and(eq(categories.id, categoryId), eq(categories.restaurantId, session.restaurantId)));
      
    revalidatePath("/admin/categories");
    revalidatePath("/admin/menu");
    await invalidatePublicMenu(session.restaurantId);
    return { success: true };
  } catch (error) {
    console.error("Error toggling category status:", error);
    return { success: false, error: "Failed to update category status" };
  }
}

export async function deleteCategory(categoryId: string) {
  const session = await requireManagerPermission("menu", "delete");
  if (!session.restaurantId) throw new Error("No restaurant context");
  try {
    // Check for linked items
    const linkedItems = await db
      .select({ id: menuItems.id })
      .from(menuItems)
      .where(and(eq(menuItems.categoryId, categoryId), eq(menuItems.restaurantId, session.restaurantId)))
      .limit(1);

    if (linkedItems.length > 0) {
      return { success: false, warning: "Cannot delete a category with menu items. Reassign or delete its items first." };
    }

    const linkedDealSlots = await db.select({ id: dealSlots.id }).from(dealSlots)
      .innerJoin(deals, eq(dealSlots.dealId, deals.id))
      .where(and(eq(dealSlots.categoryId, categoryId), eq(deals.restaurantId, session.restaurantId)))
      .limit(1);
    if (linkedDealSlots.length > 0) {
      return { success: false, warning: "This category is used in a deal. Update that deal before deleting the category." };
    }

    await db.delete(categories).where(and(eq(categories.id, categoryId), eq(categories.restaurantId, session.restaurantId)));
    
    revalidatePath("/admin/categories");
    revalidatePath("/admin/menu");
    await invalidatePublicMenu(session.restaurantId);
    return { success: true };
  } catch (error) {
    console.error("Error deleting category:", error);
    return { success: false, error: "Failed to delete category" };
  }
}
