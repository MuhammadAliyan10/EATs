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

export type PlatformConfig = {
  heroTitle: string;
  heroSubtitle: string;
  globalAnnouncement: string;
  maintenanceMode: boolean;
};

const DEFAULT_CONFIG: PlatformConfig = {
  heroTitle: "The All-in-One Restaurant Operating System",
  heroSubtitle: "Powering delivery, dining, and drive-thru for modern food brands.",
  globalAnnouncement: "",
  maintenanceMode: false,
};

export async function getPlatformCMS() {
  await checkGodMode();

  const settings = await db.query.platformSettings.findMany();
  
  const config = { ...DEFAULT_CONFIG };
  
  settings.forEach(setting => {
    try {
      if (setting.key === "maintenanceMode") {
        config.maintenanceMode = setting.value === "true";
      } else {
        (config as any)[setting.key] = setting.value;
      }
    } catch(e) {}
  });

  return config;
}

export async function savePlatformCMS(data: PlatformConfig) {
  await checkGodMode();

  for (const [key, value] of Object.entries(data)) {
    const valString = typeof value === "boolean" ? (value ? "true" : "false") : String(value);
    
    await db.insert(platformSettings)
      .values({ key, value: valString })
      .onConflictDoUpdate({
        target: platformSettings.key,
        set: { value: valString, updatedAt: new Date() }
      });
  }

  revalidatePath("/super-admin/cms");
  return { success: true };
}
