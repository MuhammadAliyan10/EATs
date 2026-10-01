"use server";

import { db } from "@/database/db";
import { deals, dealSlots, menuItems, categories, itemVariants } from "@/database/schema";
import { eq, and, gte, lte, or, isNull, inArray } from "drizzle-orm";
import { revalidatePath, unstable_cache, updateTag } from "next/cache";
import { requireManagerPermission, getSession } from "@/lib/auth/session";
import { deleteTenantAsset } from "@/lib/s3";
import { getVerifiedTenantAssetKey, isVerifiedTenantAssetUrl } from "@/lib/storage/tenant-assets";
import { z } from "zod";

const dealSlotSchema = z.object({
  slotName: z.string().trim().min(1).max(150),
  quantity: z.coerce.number().int().min(1).max(100),
  menuItemId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  requiredVariantName: z.string().trim().max(100).nullable().optional(),
  isTextOnly: z.boolean().default(false),
  fallbackDisplayName: z.string().trim().max(150).nullable().optional(),
  fallbackUnitPrice: z.coerce.number().int().min(0).nullable().optional(),
}).superRefine((slot, context) => {
  const hasItem = !!slot.menuItemId;
  const hasCategory = !!slot.categoryId;
  if (slot.isTextOnly) {
    if (hasItem || hasCategory) context.addIssue({ code: "custom", message: "Text-only slots cannot select a menu item or category." });
    if (!slot.fallbackDisplayName?.trim() || slot.fallbackUnitPrice == null) context.addIssue({ code: "custom", message: "Text-only slots need a name and unit price." });
  } else if (hasItem === hasCategory) {
    context.addIssue({ code: "custom", message: "Choose either one menu item or one category for each slot." });
  }
});

const dealFields = {
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(2000).optional(),
  imageUrl: z.string().url().or(z.literal("")).optional(),
  dealType: z.enum(["combo", "event"]),
  eventLabel: z.string().trim().max(100).optional(),
  originalPrice: z.coerce.number().int().min(0),
  dealPrice: z.coerce.number().int().min(0),
  slots: z.array(dealSlotSchema).max(30),
  validFrom: z.coerce.date().optional(),
  validUntil: z.coerce.date().optional(),
  isActive: z.boolean().optional(),
};
const createDealSchema = z.object(dealFields).superRefine((deal, context) => {
  if (deal.dealPrice > deal.originalPrice) context.addIssue({ code: "custom", path: ["dealPrice"], message: "Deal price cannot be higher than the original price." });
  if (deal.validFrom && deal.validUntil && deal.validUntil < deal.validFrom) context.addIssue({ code: "custom", path: ["validUntil"], message: "End date must be on or after the start date." });
  if (deal.dealType === "event" && !deal.eventLabel?.trim()) context.addIssue({ code: "custom", path: ["eventLabel"], message: "Add a label for this event deal." });
});
const updateDealSchema = z.object(dealFields).partial();

async function validateSlotOwnership(restaurantId: string, slots: z.infer<typeof dealSlotSchema>[]) {
  const itemIds = [...new Set(slots.flatMap((slot) => slot.menuItemId ? [slot.menuItemId] : []))];
  const categoryIds = [...new Set(slots.flatMap((slot) => slot.categoryId ? [slot.categoryId] : []))];
  const [ownedItems, ownedCategories] = await Promise.all([
    itemIds.length ? db.select({ id: menuItems.id }).from(menuItems).where(and(eq(menuItems.restaurantId, restaurantId), inArray(menuItems.id, itemIds), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false))) : [],
    categoryIds.length ? db.select({ id: categories.id }).from(categories).where(and(eq(categories.restaurantId, restaurantId), inArray(categories.id, categoryIds), eq(categories.isActive, true))) : [],
  ]);
  if (ownedItems.length !== itemIds.length || ownedCategories.length !== categoryIds.length) throw new Error("Deal slots can only use this restaurant's menu items and categories.");

  const categoriesWithItems = [...new Set(slots.flatMap((slot) => !slot.isTextOnly && slot.categoryId ? [slot.categoryId] : []))];
  if (categoriesWithItems.length) {
    const populatedCategories = await db.selectDistinct({ id: menuItems.categoryId }).from(menuItems).where(and(
      eq(menuItems.restaurantId, restaurantId), inArray(menuItems.categoryId, categoriesWithItems),
      eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false),
    ));
    if (populatedCategories.length !== categoriesWithItems.length) throw new Error("Every category slot must have at least one available menu item.");
  }

  const constrainedSlots = slots.filter((slot) => !slot.isTextOnly && slot.requiredVariantName?.trim() && (slot.menuItemId || slot.categoryId));
  if (constrainedSlots.length) {
    const fixedItemIds = [...new Set(constrainedSlots.flatMap((slot) => slot.menuItemId ? [slot.menuItemId] : []))];
    const variableCategoryIds = [...new Set(constrainedSlots.flatMap((slot) => slot.categoryId ? [slot.categoryId] : []))];
    const variantRows = await db.select({ itemId: menuItems.id, categoryId: menuItems.categoryId, variantName: itemVariants.name })
      .from(itemVariants)
      .innerJoin(menuItems, eq(itemVariants.menuItemId, menuItems.id))
      .where(and(
        eq(menuItems.restaurantId, restaurantId), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false),
        eq(itemVariants.isAvailable, true),
        or(
          ...(fixedItemIds.length ? [inArray(menuItems.id, fixedItemIds)] : []),
          ...(variableCategoryIds.length ? [inArray(menuItems.categoryId, variableCategoryIds)] : []),
        ),
      ));
    const hasMatchingVariant = (slot: typeof constrainedSlots[number]) => variantRows.some((row) =>
      row.variantName.trim().toLowerCase() === slot.requiredVariantName?.trim().toLowerCase() &&
      (slot.menuItemId ? row.itemId === slot.menuItemId : row.categoryId === slot.categoryId)
    );
    if (constrainedSlots.some((slot) => !hasMatchingVariant(slot))) throw new Error("A deal slot has a variant that is unavailable for its selected item or category.");
  }
}

const getCachedDeals = (restaurantId: string) => unstable_cache(
  async () => {
    try {
      const now = new Date();
      const activeDeals = await db.query.deals.findMany({
        where: and(
          eq(deals.restaurantId, restaurantId),
          eq(deals.isActive, true),
          eq(deals.isArchived, false),
          or(isNull(deals.validFrom), lte(deals.validFrom, now)),
          or(isNull(deals.validUntil), gte(deals.validUntil, now))
        ),
        with: {
          slots: {
            with: {
              menuItem: {
                with: {
                  variants: {
                    where: (v, { eq }) => eq(v.isAvailable, true),
                  }
                }
              },
              category: {
                with: {
                  menuItems: {
                    where: (item, { and, eq }) => and(eq(item.restaurantId, restaurantId), eq(item.isAvailable, true), eq(item.isArchived, false)),
                  }
                }
              },
            }
          }
        },
        orderBy: (deals, { desc }) => [desc(deals.createdAt)],
      });
      const safeDeals = activeDeals.map((deal) => ({
        ...deal,
        slots: deal.slots.map((slot) => ({
          ...slot,
          menuItem: slot.menuItem?.restaurantId === restaurantId && slot.menuItem.isAvailable && !slot.menuItem.isArchived ? slot.menuItem : null,
          category: slot.category?.restaurantId === restaurantId && slot.category.isActive ? {
            ...slot.category,
            menuItems: slot.category.menuItems.filter((item) => item.restaurantId === restaurantId && item.isAvailable && !item.isArchived),
          } : null,
        })),
      }));
      return { success: true, data: safeDeals };
    } catch (error) {
      console.error("Error fetching public deals:", error);
      return { success: false, error: "Failed to load deals" };
    }
  },
  [`public-deals-v2-${restaurantId}`],
  { revalidate: 60, tags: [`public-deals-${restaurantId}`] }
);

export async function getPublicDeals(tenantId?: string) {
  let targetId = tenantId;
  if (!targetId) {
    const session = await getSession();
    targetId = session?.restaurantId;
  }
  if (!targetId) return { success: false, error: "No restaurant context" };
  return getCachedDeals(targetId)();
}

export async function getAllDeals() {
  try {
    const session = await requireManagerPermission("menu", "read");
    if (!session.restaurantId) throw new Error("No restaurant context");

    const allDeals = await db.query.deals.findMany({
      where: and(
        eq(deals.restaurantId, session.restaurantId),
        eq(deals.isArchived, false)
      ),
      with: {
        slots: {
          with: {
            menuItem: true,
            category: true,
          }
        }
      },
      orderBy: (deals, { desc }) => [desc(deals.createdAt)],
    });
    return { success: true, data: allDeals };
  } catch (error) {
    console.error("Error fetching deals:", error);
    return { success: false, error: "Failed to fetch deals" };
  }
}

export async function createDeal(data: {
  name: string;
  description?: string;
  imageUrl?: string;
  dealType: "combo" | "event";
  eventLabel?: string;
  originalPrice: number;
  dealPrice: number;
  slots: { 
    slotName: string; 
    quantity: number; 
    menuItemId?: string | null; 
    categoryId?: string | null; 
    requiredVariantName?: string | null;
    isTextOnly?: boolean;
    fallbackDisplayName?: string | null;
    fallbackUnitPrice?: number | null;
  }[];
  validFrom?: Date;
  validUntil?: Date;
  isActive?: boolean;
}) {
  try {
    const session = await requireManagerPermission("menu", "create");
    if (!session.restaurantId) throw new Error("No restaurant context");
    const parsed = createDealSchema.safeParse(data);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid deal details." };
    data = parsed.data;
    if (data.imageUrl && !isVerifiedTenantAssetUrl(data.imageUrl, session.restaurantId)) {
      return { success: false, error: "Deal image must belong to this restaurant." };
    }
    await validateSlotOwnership(session.restaurantId, parsed.data.slots);

    const result = await db.transaction(async (tx) => {
      const [newDeal] = await tx
        .insert(deals)
        .values({
          restaurantId: session.restaurantId,
          name: data.name,
          description: data.description,
          imageUrl: data.imageUrl || null,
          dealType: data.dealType,
          eventLabel: data.eventLabel,
          originalPrice: data.originalPrice,
          dealPrice: data.dealPrice,
          validFrom: data.validFrom,
          validUntil: data.validUntil,
          isActive: data.isActive ?? true,
        })
        .returning();

      if (data.slots && data.slots.length > 0) {
        await tx.insert(dealSlots).values(
          data.slots.map(slot => ({
            dealId: newDeal.id,
            slotName: slot.slotName,
            quantity: slot.quantity,
            menuItemId: slot.menuItemId || null,
            categoryId: slot.categoryId || null,
            requiredVariantName: slot.requiredVariantName || null,
            isTextOnly: slot.isTextOnly ?? false,
            fallbackDisplayName: slot.fallbackDisplayName || null,
            fallbackUnitPrice: slot.fallbackUnitPrice || null,
          }))
        );
      }

      return newDeal;
    });

    revalidatePath("/admin/deals");
    updateTag(`public-deals-${session.restaurantId}`);
    return { success: true, data: result };
  } catch (error) {
    console.error("Error creating deal:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to create deal" };
  }
}

export async function updateDeal(
  id: string,
  data: Partial<{
    name: string;
    description: string;
    imageUrl: string;
    dealType: "combo" | "event";
    eventLabel: string;
    originalPrice: number;
    dealPrice: number;
    slots: { 
      slotName: string; 
      quantity: number; 
      menuItemId?: string | null; 
      categoryId?: string | null; 
      requiredVariantName?: string | null;
      isTextOnly?: boolean;
      fallbackDisplayName?: string | null;
      fallbackUnitPrice?: number | null;
    }[];
    validFrom: Date;
    validUntil: Date;
    isActive: boolean;
  }>
) {
  try {
    const session = await requireManagerPermission("menu", "update");
    if (!session.restaurantId) throw new Error("No restaurant context");
    const parsed = updateDealSchema.safeParse(data);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid deal details." };
    data = parsed.data;
    if (data.imageUrl && !isVerifiedTenantAssetUrl(data.imageUrl, session.restaurantId)) {
      return { success: false, error: "Deal image must belong to this restaurant." };
    }
    if (!z.string().uuid().safeParse(id).success) return { success: false, error: "Invalid deal." };
    if (parsed.data.slots) await validateSlotOwnership(session.restaurantId, parsed.data.slots);

    let imageToDelete: string | null = null;
    const result = await db.transaction(async (tx) => {
      const { slots, ...dealData } = data;
      
      const existing = await tx.select().from(deals).where(and(eq(deals.id, id), eq(deals.restaurantId, session.restaurantId))).limit(1);
      if (existing.length === 0) throw new Error("Deal not found or access denied");
      const nextOriginalPrice = dealData.originalPrice ?? existing[0].originalPrice;
      const nextDealPrice = dealData.dealPrice ?? existing[0].dealPrice;
      if (nextDealPrice > nextOriginalPrice) throw new Error("Deal price cannot be higher than the original price.");
      const nextValidFrom = dealData.validFrom ?? existing[0].validFrom;
      const nextValidUntil = dealData.validUntil ?? existing[0].validUntil;
      if (nextValidFrom && nextValidUntil && nextValidUntil < nextValidFrom) throw new Error("End date must be on or after the start date.");
      if ((dealData.dealType ?? existing[0].dealType) === "event" && !(dealData.eventLabel ?? existing[0].eventLabel)?.trim()) {
        throw new Error("Add a label for this event deal.");
      }
      
      if (existing[0].imageUrl && data.imageUrl !== undefined && existing[0].imageUrl !== data.imageUrl) {
        imageToDelete = existing[0].imageUrl;
      }

      const [updatedDeal] = await tx
        .update(deals)
        .set({ ...dealData, imageUrl: dealData.imageUrl === "" ? null : dealData.imageUrl, updatedAt: new Date() })
        .where(and(eq(deals.id, id), eq(deals.restaurantId, session.restaurantId)))
        .returning();

      if (slots !== undefined) {
        // Replace all slots
        await tx.delete(dealSlots).where(eq(dealSlots.dealId, id));
        if (slots.length > 0) {
          await tx.insert(dealSlots).values(
            slots.map(slot => ({
              dealId: id,
              slotName: slot.slotName,
              quantity: slot.quantity,
              menuItemId: slot.menuItemId || null,
              categoryId: slot.categoryId || null,
              requiredVariantName: slot.requiredVariantName || null,
              isTextOnly: slot.isTextOnly ?? false,
              fallbackDisplayName: slot.fallbackDisplayName || null,
              fallbackUnitPrice: slot.fallbackUnitPrice || null,
            }))
          );
        }
      }

      return updatedDeal;
    });

    const obsoleteKey = imageToDelete ? getVerifiedTenantAssetKey(imageToDelete, session.restaurantId) : null;
    if (obsoleteKey) deleteTenantAsset({ restaurantId: session.restaurantId, key: obsoleteKey }).catch(console.error);

    revalidatePath("/admin/deals");
    updateTag(`public-deals-${session.restaurantId}`);
    return { success: true, data: result };
  } catch (error) {
    console.error("Error updating deal:", error);
    return { success: false, error: error instanceof Error ? error.message : "Failed to update deal" };
  }
}

export async function deleteDeal(id: string) {
  try {
    const session = await requireManagerPermission("menu", "delete");
    if (!session.restaurantId) throw new Error("No restaurant context");
    if (!z.string().uuid().safeParse(id).success) return { success: false, error: "Invalid deal." };

    // Soft Delete
    const existing = await db.query.deals.findFirst({
      where: and(eq(deals.id, id), eq(deals.restaurantId, session.restaurantId))
    });

    await db.update(deals).set({ isArchived: true, isActive: false }).where(and(eq(deals.id, id), eq(deals.restaurantId, session.restaurantId)));
    
    if (existing?.imageUrl) {
      const key = getVerifiedTenantAssetKey(existing.imageUrl, session.restaurantId);
      if (key) deleteTenantAsset({ restaurantId: session.restaurantId, key }).catch(console.error);
    }
    
    revalidatePath("/admin/deals");
    updateTag(`public-deals-${session.restaurantId}`);
    return { success: true };
  } catch (error) {
    console.error("Error deleting deal:", error);
    return { success: false, error: "Failed to delete deal" };
  }
}
