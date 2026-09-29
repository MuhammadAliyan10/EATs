// server/actions/cms.ts
"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/database/db";
import { restaurants } from "@/database/schema";
import { requireManagerPermission, requireRole } from "@/lib/auth/session";

export interface ReceiptSettings {
  showLogo:            boolean;
  showAddress:         boolean;
  showCustomerDetails: boolean;
  showQrCode:          boolean;
  showFooterText:      boolean;
  customFooterText:    string;
  layoutOrder:         string[];
}

export interface RestaurantInfo {
  name: string;
  logoUrl: string | null;
  location: string | null;
  phoneNumber: string | null;
}

export async function getReceiptSettings(): Promise<{ data: ReceiptSettings | null; restaurant: RestaurantInfo | null; error?: string }> {
  try {
    const session = await requireManagerPermission("orders", "read");
    if (!session.restaurantId) return { data: null, restaurant: null, error: "Unauthorized" };

    const result = await db
      .select({ 
        receiptSettings: restaurants.receiptSettings,
        name: restaurants.name,
        logoUrl: restaurants.logoUrl,
        location: restaurants.location,
        phoneNumber: restaurants.phoneNumber,
      })
      .from(restaurants)
      .where(eq(restaurants.id, session.restaurantId))
      .limit(1);

    const row = result[0];
    const raw = row?.receiptSettings;
    const defaults: ReceiptSettings = {
      showLogo: true,
      showAddress: true,
      showCustomerDetails: true,
      showQrCode: true,
      showFooterText: true,
      customFooterText: "Thank you!",
      layoutOrder: ["header", "orderInfo", "customerInfo", "items", "totals", "footer"],
    };

    const restaurant = row ? {
      name: row.name,
      logoUrl: row.logoUrl,
      location: row.location,
      phoneNumber: row.phoneNumber,
    } : null;

    return { data: raw ? { ...defaults, ...raw } : defaults, restaurant };
  } catch (err) {
    console.error("[getReceiptSettings]", err);
    return { data: null, restaurant: null, error: "Failed to fetch receipt settings" };
  }
}

export async function updateReceiptSettings(
  data: ReceiptSettings,
): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await requireRole(["admin"]);
    if (!session.restaurantId) return { success: false, error: "Unauthorized" };

    await db
      .update(restaurants)
      .set({ receiptSettings: data })
      .where(eq(restaurants.id, session.restaurantId));

    revalidatePath("/admin/cms/receipts");
    return { success: true };
  } catch (err) {
    console.error("[updateReceiptSettings]", err);
    return { success: false, error: "Failed to save receipt settings" };
  }
}
