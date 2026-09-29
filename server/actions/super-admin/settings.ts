"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";
import { platformSettings } from "@/database/schema";
import { revalidatePath } from "next/cache";
import { z } from "zod";

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") {
    throw new Error("Unauthorized: God Mode Required");
  }
}

export type SystemSettingsConfig = {
  metaApiToken: string;
  whatsappPhoneNumberId: string;
  stripeSecretKey: string;
  defaultCommissionRate: string;
};

const DEFAULT_CONFIG: SystemSettingsConfig = {
  metaApiToken: "",
  whatsappPhoneNumberId: "",
  stripeSecretKey: "",
  defaultCommissionRate: "5.00",
};

const systemSettingsSchema = z.object({
  metaApiToken: z.string().max(4096),
  whatsappPhoneNumberId: z.string().trim().max(120),
  stripeSecretKey: z.string().max(4096),
  defaultCommissionRate: z.string().trim().regex(/^\d{1,3}(?:\.\d{1,2})?$/)
    .refine((value) => Number(value) <= 100, "Commission must be between 0 and 100."),
});

export async function getSystemSettings() {
  await checkGodMode();

  const settings = await db.query.platformSettings.findMany();
  
  const config = { ...DEFAULT_CONFIG };
  for (const setting of settings) {
    switch (setting.key) {
      case "metaApiToken": config.metaApiToken = setting.value; break;
      case "whatsappPhoneNumberId": config.whatsappPhoneNumberId = setting.value; break;
      case "stripeSecretKey": config.stripeSecretKey = setting.value; break;
      case "defaultCommissionRate": config.defaultCommissionRate = setting.value; break;
    }
  }

  return config;
}

export async function saveSystemSettings(input: unknown) {
  await checkGodMode();
  const parsed = systemSettingsSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid system settings." };

  for (const [key, value] of Object.entries(parsed.data)) {
    const valString = String(value);
    
    await db.insert(platformSettings)
      .values({ key, value: valString })
      .onConflictDoUpdate({
        target: platformSettings.key,
        set: { value: valString, updatedAt: new Date() }
      });
  }

  revalidatePath("/super-admin/settings");
  return { success: true };
}
