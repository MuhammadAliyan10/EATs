"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";
import { platformSettings } from "@/database/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "admin" || session.restaurantId !== null) {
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

export async function getSystemSettings() {
  await checkGodMode();

  const settings = await db.query.platformSettings.findMany();
  
  const config = { ...DEFAULT_CONFIG };
  
  settings.forEach(setting => {
    try {
      if (keyExists(setting.key, config)) {
        (config as any)[setting.key] = setting.value;
      }
    } catch(e) {}
  });

  return config;
}

function keyExists(key: string, obj: any): key is keyof SystemSettingsConfig {
  return key in obj;
}

export async function saveSystemSettings(data: SystemSettingsConfig) {
  await checkGodMode();

  for (const [key, value] of Object.entries(data)) {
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
