"use server";

import { db } from "@/database/db";
import { coupons, menuItems } from "@/database/schema";
import { eq, and, inArray, desc, ilike, count, asc } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireManagerPermission } from "@/lib/auth/session";
import { z } from "zod";
import { getDatabaseErrorDetails } from "@/lib/db-error";
import { resolvePublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";
import { consumePublicAttempt } from "@/lib/auth/rate-limit";

const publicCouponInputSchema = z.object({
  code: z.string().trim().min(2).max(50).regex(/^[A-Za-z0-9_-]+$/),
  orderTotal: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  route: z.object({
    citySlug: z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    restaurantSlug: z.string().trim().min(1).max(150).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  }).strict(),
}).strict();
const couponCalculationSchema = z.object({
  valid: z.boolean(),
  couponId: z.string().uuid().optional(),
  message: z.string().max(200).optional(),
  discountType: z.enum(["flat", "percent"]).optional(),
  discountValue: z.number().int().nonnegative().max(100_000_000).optional(),
  applicableItemIds: z.array(z.string().uuid()).max(500).nullable().optional(),
  cartItems: z.array(z.object({ menuItemId: z.string().uuid(), subtotal: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }).strict()).max(100),
}).strict();

const couponInputFields = z.object({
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
});

const validateCouponDates = <T extends { validFrom?: Date; validUntil?: Date; discountType?: "flat" | "percent"; discountValue?: number }>(value: T, ctx: z.RefinementCtx) => {
  if (value.discountType === "percent" && typeof value.discountValue === "number" && value.discountValue > 100) {
    ctx.addIssue({ code: "custom", path: ["discountValue"], message: "Percentage discount cannot exceed 100." });
  }
  if (value.validFrom && value.validUntil && value.validFrom > value.validUntil) {
    ctx.addIssue({ code: "custom", path: ["validUntil"], message: "End date must be after start date." });
  }
};
const couponInputSchema = couponInputFields.superRefine(validateCouponDates);
const couponUpdateSchema = couponInputFields.partial().superRefine(validateCouponDates);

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
  rawCode: unknown,
  rawOrderTotal: unknown,
  rawRoute: unknown,
): Promise<CouponValidationResult> {
  try {
    const parsed = publicCouponInputSchema.safeParse({ code: rawCode, orderTotal: rawOrderTotal, route: rawRoute });
    if (!parsed.success) {
      return { valid: false, message: "Invalid coupon code" };
    }
    if (!(await consumePublicAttempt("coupon", 40))) return { valid: false, message: "Too many coupon attempts. Please try again later." };
    const { code, orderTotal, route } = parsed.data;
    const tenant = await resolvePublicRestaurantTenant(route.citySlug, route.restaurantSlug);
    if (!tenant) return { valid: false, message: "Invalid coupon code" };
    const coupon = await db.query.coupons.findFirst({
      where: and(eq(coupons.code, code.toUpperCase().trim()), eq(coupons.restaurantId, tenant.restaurantId)),
    });

    if (!coupon) return { valid: false, message: "Invalid coupon code" };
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
  } catch {
    console.error("Coupon validation failed.");
    return { valid: false, message: "Failed to validate coupon" };
  }
}

/**
 * Calculates the total discount for an order given a coupon.
 * Per-item scope: applies discount per qualifying item subtotal.
 */
export async function calculateCouponDiscount(
  rawCoupon: unknown,
  rawCartItems: unknown
): Promise<number> {
  const parsed = couponCalculationSchema.safeParse({ ...(typeof rawCoupon === "object" && rawCoupon !== null ? rawCoupon : {}), cartItems: rawCartItems });
  if (!parsed.success) return 0;
  const { cartItems } = parsed.data;
  const coupon = parsed.data;
  if (!coupon.valid) return 0;

  const eligibleItems = coupon.applicableItemIds?.length
    ? cartItems.filter((i) => coupon.applicableItemIds?.includes(i.menuItemId))
    : cartItems;

  const eligibleSubtotal = eligibleItems.reduce((s, i) => s + i.subtotal, 0);

  const value = coupon.discountValue ?? 0;
  if (!Number.isSafeInteger(eligibleSubtotal) || eligibleSubtotal <= 0 || !Number.isSafeInteger(value) || value <= 0) return 0;
  if (coupon.discountType === "flat") return Math.min(value, eligibleSubtotal);
  if (coupon.discountType === "percent") {
    return Number((BigInt(eligibleSubtotal) * BigInt(Math.min(value, 100))) / BigInt(100));
  }
  return 0;
}

// ─── Admin CRUD ───────────────────────────────────────────────────────────────

export async function listCoupons(options: { page?: number; pageSize?: number; search?: string } = {}) {
  try {
    const session = await requireManagerPermission("coupons", "read");
    if (!session.restaurantId) throw new Error("No restaurant context");

    const pageSize = Math.min(50, Math.max(1, Math.trunc(options.pageSize ?? 25)));
    const page = Math.max(1, Math.trunc(options.page ?? 1));
    const search = options.search?.trim().slice(0, 80);
    const where = and(eq(coupons.restaurantId, session.restaurantId), search ? ilike(coupons.code, `%${search}%`) : undefined);
    const [total] = await db.select({ value: count() }).from(coupons).where(where);
    const totalCount = Number(total.value);
    const safePage = Math.min(page, Math.max(1, Math.ceil(totalCount / pageSize)));
    const data = await db.select().from(coupons).where(where).orderBy(desc(coupons.createdAt)).limit(pageSize).offset((safePage - 1) * pageSize);
    return { success: true, data, total: totalCount, page: safePage, pageSize };
  } catch (error) {
    console.error("Error listing coupons:", error);
    return { success: false, error: "Failed to list coupons" };
  }
}

export async function getCouponMenuItems(search = "", page = 1) {
  const session = await requireManagerPermission("coupons", "read");
  if (!session.restaurantId) throw new Error("No restaurant context");
  const safeSearch = search.trim().slice(0, 80);
  const where = and(eq(menuItems.restaurantId, session.restaurantId), eq(menuItems.isArchived, false), safeSearch ? ilike(menuItems.name, `%${safeSearch}%`) : undefined);
  const [total] = await db.select({ value: count() }).from(menuItems).where(where);
  const totalCount = Number(total?.value ?? 0);
  const pageCount = Math.max(1, Math.ceil(totalCount / 50));
  const safePage = Number.isSafeInteger(page) ? Math.min(Math.max(1, page), pageCount) : 1;
  const data = await db.select({ id: menuItems.id, name: menuItems.name }).from(menuItems)
    .where(where).orderBy(asc(menuItems.name), asc(menuItems.id)).limit(50).offset((safePage - 1) * 50);
  return { items: data, total: totalCount, page: safePage, pageSize: 50 };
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

    const parsed = couponUpdateSchema.safeParse(data);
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
