// server/actions/cms.ts
"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/database/db";
import { restaurants } from "@/database/schema";
import { requireManagerPermission, requireRole } from "@/lib/auth/session";
import { activityLog } from "@/database/schema";
import { z } from "zod";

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

const receiptSettingsSchema = z.object({
  showLogo: z.boolean(),
  showAddress: z.boolean(),
  showCustomerDetails: z.boolean(),
  showQrCode: z.boolean(),
  showFooterText: z.boolean(),
  customFooterText: z.string().max(300),
  layoutOrder: z.array(z.enum(["header", "orderInfo", "customerInfo", "items", "totals", "footer"]))
    .length(6)
    .refine((blocks) => new Set(blocks).size === 6, "Receipt sections must each appear once."),
}).transform((settings) => ({ ...settings, showQrCode: false }));

const defaultReceiptSettings: ReceiptSettings = {
  showLogo: true,
  showAddress: true,
  showCustomerDetails: true,
  showQrCode: false,
  showFooterText: true,
  customFooterText: "Thank you!",
  layoutOrder: ["header", "orderInfo", "customerInfo", "items", "totals", "footer"],
};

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
    if (!row) return { data: null, restaurant: null, error: "Restaurant could not be found." };
    const raw = row?.receiptSettings;
    const parsed = receiptSettingsSchema.safeParse(raw);
    const settings = parsed.success
      ? { ...defaultReceiptSettings, ...parsed.data }
      : defaultReceiptSettings;

    const restaurant = row ? {
      name: row.name,
      logoUrl: row.logoUrl,
      location: row.location,
      phoneNumber: row.phoneNumber,
    } : null;

    return { data: settings, restaurant };
  } catch (err) {
    console.error("[getReceiptSettings]", err);
    return { data: null, restaurant: null, error: "Failed to fetch receipt settings" };
  }
}

export async function updateReceiptSettings(input: unknown): Promise<{ success: boolean; error?: string }> {
  try {
    const session = await requireRole(["admin"]);
    if (!session.restaurantId) return { success: false, error: "Unauthorized" };
    const parsed = receiptSettingsSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid receipt settings." };

    await db.transaction(async (tx) => {
      const [updated] = await tx.update(restaurants)
        .set({ receiptSettings: parsed.data })
        .where(eq(restaurants.id, session.restaurantId!))
        .returning({ id: restaurants.id });
      if (!updated) throw new Error("Restaurant not found.");
      await tx.insert(activityLog).values({
        userId: session.id,
        restaurantId: session.restaurantId,
        action: "receipt.settings_updated",
        targetType: "restaurant",
        targetId: updated.id,
        metadata: { changedFields: Object.keys(parsed.data) },
      });
    });

    revalidatePath("/admin/cms/receipts");
    return { success: true };
  } catch (err) {
    console.error("[updateReceiptSettings]", err);
    return { success: false, error: "Failed to save receipt settings" };
  }
}
