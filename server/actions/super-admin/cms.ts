"use server";

import { db } from "@/database/db";
import { getSession } from "@/lib/auth/session";
import { platformSettings } from "@/database/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

async function checkGodMode() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") {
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

const platformConfigSchema = z.object({
  heroTitle: z.string().trim().min(1).max(160),
  heroSubtitle: z.string().trim().max(500),
  globalAnnouncement: z.string().trim().max(1000),
  maintenanceMode: z.boolean(),
});

export async function getPlatformCMS() {
  await checkGodMode();

  const settings = await db.query.platformSettings.findMany();
  
  const config = { ...DEFAULT_CONFIG };
  for (const setting of settings) {
    switch (setting.key) {
      case "heroTitle": config.heroTitle = setting.value; break;
      case "heroSubtitle": config.heroSubtitle = setting.value; break;
      case "globalAnnouncement": config.globalAnnouncement = setting.value; break;
      case "maintenanceMode": config.maintenanceMode = setting.value === "true"; break;
    }
  }

  return config;
}

export async function savePlatformCMS(input: unknown) {
  await checkGodMode();
  const parsed = platformConfigSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Invalid platform CMS settings." };

  for (const [key, value] of Object.entries(parsed.data)) {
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
