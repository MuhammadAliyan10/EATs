"use server";

import { db } from "@/database/db";
import { coupons, menuItems } from "@/database/schema";
import { eq, and, inArray, isNull, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireManagerPermission } from "@/lib/auth/session";
import { STORE_CONSTANTS } from "@/lib/constants";
import { z } from "zod";
import { getDatabaseErrorDetails } from "@/lib/db-error";

const couponInputSchema = z.object({
  code: z.string().trim().min(2).max(50).regex(/^[A-Za-z0-9_-]+$/),
  description: z.string().trim().max(255).optional(),
  discountType: z.enum(["flat", "percent"]),
  discountValue: z.number().int().positive().max(100_000_000),
  applicableItemIds: z.array(z.string().uuid()).max(500).optional(),
  minOrderAmount: z.number().int().nonnegative().max(100_000_000).optional(),
  maxUses: z.number().int().positive().max(10_000_000).optional(),
  validFrom: z.date().optional(),
  validUntil: z.date().optional(),
  isActive: z.boolean().optional(),
}).superRefine((value, ctx) => {
  if (value.discountType === "percent" && value.discountValue > 100) {
    ctx.addIssue({ code: "custom", path: ["discountValue"], message: "Percentage discount cannot exceed 100." });
  }
  if (value.validFrom && value.validUntil && value.validFrom > value.validUntil) {
    ctx.addIssue({ code: "custom", path: ["validUntil"], message: "End date must be after start date." });
  }
});

export interface CouponValidationResult {
  valid: boolean;
  couponId?: string;
  discountType?: "flat" | "percent";
  discountValue?: number;
  applicableItemIds?: string[] | null;
  message?: string;
}

/**
 * Validates a coupon code against the DB and returns discount metadata.
 * Per-item scope: if applicableItemIds is set, discount only applies to those items.
 */
export async function validateCoupon(
  code: string,
  orderTotal: number
): Promise<CouponValidationResult> {
  try {
    if (!/^[A-Za-z0-9_-]{2,50}$/.test(code) || !Number.isSafeInteger(orderTotal) || orderTotal < 0 || !STORE_CONSTANTS.RESTAURANT_ID) {
      return { valid: false, message: "Invalid coupon code" };
    }
    const coupon = await db.query.coupons.findFirst({
      where: and(eq(coupons.code, code.toUpperCase().trim()), eq(coupons.restaurantId, STORE_CONSTANTS.RESTAURANT_ID)),
    });

    if (!coupon) return { valid: false, message: "Invalid coupon code" };
    if (coupon.restaurantId !== STORE_CONSTANTS.RESTAURANT_ID) return { valid: false, message: "Invalid coupon code" };
    if (!coupon.isActive) return { valid: false, message: "This coupon is no longer active" };

    const now = new Date();
    if (coupon.validFrom && coupon.validFrom > now)
      return { valid: false, message: "This coupon is not yet valid" };
    if (coupon.validUntil && coupon.validUntil < now)
      return { valid: false, message: "This coupon has expired" };

    if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses)
      return { valid: false, message: "This coupon has reached its usage limit" };

    if (coupon.minOrderAmount && orderTotal < coupon.minOrderAmount)
      return {
        valid: false,
        message: `Minimum order of Rs. ${coupon.minOrderAmount} required`,
      };

    return {
      valid: true,
      couponId: coupon.id,
      discountType: coupon.discountType as "flat" | "percent",
      discountValue: coupon.discountValue,
      applicableItemIds: coupon.applicableItemIds as string[] | null,
    };
  } catch (error) {
    console.error("Coupon validation error:", error);
    return { valid: false, message: "Failed to validate coupon" };
  }
}

/**
 * Calculates the total discount for an order given a coupon.
 * Per-item scope: applies discount per qualifying item subtotal.
 */
export async function calculateCouponDiscount(
  coupon: CouponValidationResult,
  cartItems: { menuItemId: string; subtotal: number }[]
): Promise<number> {
  if (!coupon.valid) return 0;

  const eligibleItems = coupon.applicableItemIds
    ? cartItems.filter((i) => coupon.applicableItemIds!.includes(i.menuItemId))
    : cartItems;

  const eligibleSubtotal = eligibleItems.reduce((s, i) => s + i.subtotal, 0);

  if (coupon.discountType === "flat") {
    return Math.min(coupon.discountValue!, eligibleSubtotal);
  } else {
    return Math.floor((eligibleSubtotal * coupon.discountValue!) / 100);
  }
}

/** Records one use after a successful order. The update is atomic and tenant scoped. */
export async function incrementCouponUsage(code: string) {
  const restaurantId = STORE_CONSTANTS.RESTAURANT_ID;
  if (!restaurantId || !/^[A-Za-z0-9_-]{2,50}$/.test(code)) return;
  try {
    await db.update(coupons)
      .set({ usedCount: sql`${coupons.usedCount} + 1` })
      .where(and(
        eq(coupons.code, code.toUpperCase().trim()),
        eq(coupons.restaurantId, restaurantId),
        eq(coupons.isActive, true),
        or(isNull(coupons.maxUses), sql`${coupons.usedCount} < ${coupons.maxUses}`),
      ));
  } catch (error) {
    console.error("Failed to increment coupon usage:", error);
  }
}

// ─── Admin CRUD ───────────────────────────────────────────────────────────────

export async function listCoupons() {
  try {
    const session = await requireManagerPermission("coupons", "read");
    if (!session.restaurantId) throw new Error("No restaurant context");

    const data = await db.query.coupons.findMany({
      where: eq(coupons.restaurantId, session.restaurantId),
      orderBy: (coupons, { desc }) => [desc(coupons.createdAt)],
    });
    return { success: true, data };
  } catch (error) {
    console.error("Error listing coupons:", error);
    return { success: false, error: "Failed to list coupons" };
  }
}

export async function getCouponMenuItems() {
  const session = await requireManagerPermission("coupons", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const data = await db.select({ id: menuItems.id, name: menuItems.name }).from(menuItems)
    .where(eq(menuItems.restaurantId, session.restaurantId))
    .orderBy(menuItems.name);
  return data;
}

export async function createCoupon(data: {
  code: string;
  description?: string;
  discountType: "flat" | "percent";
  discountValue: number;
  applicableItemIds?: string[];
  minOrderAmount?: number;
  maxUses?: number;
  validFrom?: Date;
  validUntil?: Date;
  isActive?: boolean;
}) {
  try {
    const session = await requireManagerPermission("coupons", "create");
    if (!session.restaurantId) throw new Error("No restaurant context");

    const parsed = couponInputSchema.safeParse(data);
    if (!parsed.success) return { success: false, error: "Invalid coupon details." };
    if (parsed.data.applicableItemIds?.length) {
      const ownedItems = await db.select({ id: menuItems.id }).from(menuItems).where(and(
        eq(menuItems.restaurantId, session.restaurantId),
        inArray(menuItems.id, parsed.data.applicableItemIds),
      ));
      if (ownedItems.length !== new Set(parsed.data.applicableItemIds).size) return { success: false, error: "One or more coupon items are invalid." };
    }

    const result = await db
      .insert(coupons)
      .values({
        ...parsed.data,
        restaurantId: session.restaurantId,
        code: data.code.toUpperCase().trim(),
        isActive: data.isActive ?? true,
      })
      .returning();
    revalidatePath("/admin/coupons");
    return { success: true, data: result[0] };
  } catch (error: unknown) {
    if (getDatabaseErrorDetails(error).message?.includes("unique")) {
      return { success: false, error: "A coupon with this code already exists" };
    }
    console.error("Error creating coupon:", error);
    return { success: false, error: "Failed to create coupon" };
  }
}

export async function updateCoupon(
  id: string,
  data: Partial<{
    code: string;
    description: string;
    discountType: "flat" | "percent";
    discountValue: number;
    applicableItemIds: string[];
    minOrderAmount: number;
    maxUses: number;
    validFrom: Date;
    validUntil: Date;
    isActive: boolean;
  }>
) {
  try {
    const session = await requireManagerPermission("coupons", "update");
    if (!session.restaurantId) throw new Error("No restaurant context");

    const parsed = couponInputSchema.partial().safeParse(data);
    if (!parsed.success) return { success: false, error: "Invalid coupon details." };
    if (parsed.data.applicableItemIds?.length) {
      const ownedItems = await db.select({ id: menuItems.id }).from(menuItems).where(and(
        eq(menuItems.restaurantId, session.restaurantId),
        inArray(menuItems.id, parsed.data.applicableItemIds),
      ));
      if (ownedItems.length !== new Set(parsed.data.applicableItemIds).size) return { success: false, error: "One or more coupon items are invalid." };
    }

    const result = await db
      .update(coupons)
      .set({ ...parsed.data, code: parsed.data.code?.toUpperCase().trim() })
      .where(and(eq(coupons.id, id), eq(coupons.restaurantId, session.restaurantId)))
      .returning();
    revalidatePath("/admin/coupons");
    return { success: true, data: result[0] };
  } catch (error) {
    console.error("Error updating coupon:", error);
    return { success: false, error: "Failed to update coupon" };
  }
}

export async function deleteCoupon(id: string) {
  try {
    const session = await requireManagerPermission("coupons", "delete");
    if (!session.restaurantId) throw new Error("No restaurant context");

    await db.delete(coupons).where(and(eq(coupons.id, id), eq(coupons.restaurantId, session.restaurantId)));
    revalidatePath("/admin/coupons");
    return { success: true };
  } catch (error) {
    console.error("Error deleting coupon:", error);
    return { success: false, error: "Failed to delete coupon" };
  }
}
