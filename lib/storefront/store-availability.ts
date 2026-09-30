import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db } from "@/database/db";
import { tenantSettings } from "@/database/schema";
import { businessHoursSchema, isWithinBusinessHours } from "@/lib/store-hours";

export interface StoreAvailability {
  isOpen: boolean;
  isPaused: boolean;
}

const availabilityKeys = ["is_store_open", "store_pause_until", "business_hours"] as const;

export function getCachedStoreAvailability(restaurantId: string, isActive: boolean) {
  return unstable_cache(
    async (): Promise<StoreAvailability> => {
      try {
        const settings = await db.select({ key: tenantSettings.key, value: tenantSettings.value })
          .from(tenantSettings)
          .where(and(
            eq(tenantSettings.restaurantId, restaurantId),
            inArray(tenantSettings.key, [...availabilityKeys]),
          ));
        const values = new Map(settings.map(({ key, value }) => [key, value]));
        const pauseUntil = values.get("store_pause_until");
        const isPaused = pauseUntil !== undefined && Date.parse(pauseUntil) > Date.now();

        if (values.get("is_store_open") === "false" || !isActive || isPaused) {
          return { isOpen: false, isPaused };
        }

        const hoursValue = values.get("business_hours");
        if (hoursValue === undefined) return { isOpen: true, isPaused: false };

        try {
          const hours = businessHoursSchema.safeParse(JSON.parse(hoursValue));
          return {
            isOpen: hours.success && isWithinBusinessHours(hours.data),
            isPaused: false,
          };
        } catch {
          return { isOpen: false, isPaused: false };
        }
      } catch (error) {
        console.error("Failed to get store availability:", error);
        return { isOpen: false, isPaused: false };
      }
    },
    [`store-availability-${restaurantId}`, String(isActive)],
    { revalidate: 30, tags: [`store-status-${restaurantId}`] },
  );
}
