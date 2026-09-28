"use server";

import { db } from "@/database/db";
import { deals, dealSlots } from "@/database/schema";
import { eq, and, gte, or, isNull } from "drizzle-orm";
import { revalidatePath, unstable_cache } from "next/cache";
import { requireAdmin, getSession } from "@/lib/auth/session";
import { deleteImageFromR2 } from "@/lib/s3";

const getCachedDeals = (restaurantId: string) => unstable_cache(
  async () => {
    try {
      const now = new Date();
      const activeDeals = await db.query.deals.findMany({
        where: and(
          eq(deals.restaurantId, restaurantId),
          eq(deals.isActive, true),
          eq(deals.isArchived, false),
          or(isNull(deals.validUntil), gte(deals.validUntil, now))
        ),
        with: {
          slots: {
            with: {
              menuItem: {
                with: {
                  variants: {
                    where: (v: any, { eq }: any) => eq(v.isAvailable, true),
                  }
                }
              },
              category: {
                with: {
                  menuItems: {
                    where: (item: any, { eq }: any) => eq(item.isAvailable, true),
                    with: {
                      variants: {
                        where: (v: any, { eq }: any) => eq(v.isAvailable, true),
                      }
                    }
                  }
                }
              },
            }
          }
        },
        orderBy: (deals, { desc }) => [desc(deals.createdAt)],
      });
      return { success: true, data: activeDeals };
    } catch (error) {
      console.error("Error fetching public deals:", error);
      return { success: false, error: "Failed to load deals" };
    }
  },
  [`public-deals-v2-${restaurantId}`],
  { revalidate: 60, tags: ["public-deals"] }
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
    const session = await requireAdmin();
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
    const session = await requireAdmin();
    if (!session.restaurantId) throw new Error("No restaurant context");

    const result = await db.transaction(async (tx) => {
      const [newDeal] = await tx
        .insert(deals)
        .values({
          restaurantId: session.restaurantId,
          name: data.name,
          description: data.description,
          imageUrl: data.imageUrl,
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
    return { success: true, data: result };
  } catch (error) {
    console.error("Error creating deal:", error);
    return { success: false, error: "Failed to create deal" };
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
    const session = await requireAdmin();
    if (!session.restaurantId) throw new Error("No restaurant context");

    const result = await db.transaction(async (tx) => {
      const { slots, ...dealData } = data;
      
      const existing = await tx.select().from(deals).where(and(eq(deals.id, id), eq(deals.restaurantId, session.restaurantId))).limit(1);
      if (existing.length === 0) throw new Error("Deal not found or access denied");
      
      if (existing[0].imageUrl && data.imageUrl !== undefined && existing[0].imageUrl !== data.imageUrl) {
        deleteImageFromR2(existing[0].imageUrl).catch(console.error);
      }

      const [updatedDeal] = await tx
        .update(deals)
        .set({ ...dealData, updatedAt: new Date() })
        .where(eq(deals.id, id))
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

    revalidatePath("/admin/deals");
    return { success: true, data: result };
  } catch (error) {
    console.error("Error updating deal:", error);
    return { success: false, error: "Failed to update deal" };
  }
}

export async function deleteDeal(id: string) {
  try {
    const session = await requireAdmin();
    if (!session.restaurantId) throw new Error("No restaurant context");

    // Soft Delete
    const existing = await db.query.deals.findFirst({
      where: and(eq(deals.id, id), eq(deals.restaurantId, session.restaurantId))
    });

    await db.update(deals).set({ isArchived: true, isActive: false }).where(and(eq(deals.id, id), eq(deals.restaurantId, session.restaurantId)));
    
    if (existing?.imageUrl) {
      deleteImageFromR2(existing.imageUrl).catch(console.error);
    }
    
    revalidatePath("/admin/deals");
    return { success: true };
  } catch (error) {
    console.error("Error deleting deal:", error);
    return { success: false, error: "Failed to delete deal" };
  }
}
