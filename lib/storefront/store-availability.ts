import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db } from "@/database/db";
import { tenantSettings } from "@/database/schema";
import { businessHoursSchema, isWithinBusinessHours, type BusinessHours } from "@/lib/store-hours";
import { sql } from "drizzle-orm";

export async function lockStorefrontSettings(tx: Pick<typeof db, "execute">, restaurantId: string): Promise<void> {
  // Serializes availability writers and protects absent-key inserts.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${restaurantId}, 0))`);
}

export async function shareStorefrontSettings(tx: Pick<typeof db, "execute">, restaurantId: string): Promise<void> {
  // Checkouts share this lock with one another, while excluding availability writers.
  await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtextextended(${restaurantId}, 0))`);
}

export interface StoreAvailability {
  isOpen: boolean;
  isPaused: boolean;
  businessHours?: BusinessHours | null;
}

const availabilityKeys = ["is_store_open", "store_pause_until", "business_hours"] as const;

export function resolveStoreAvailability(values: ReadonlyMap<string, string>, isActive: boolean, now = new Date()): StoreAvailability {
  const pauseUntil = values.get("store_pause_until");
  const isPaused = pauseUntil !== undefined && Number.isFinite(Date.parse(pauseUntil)) && Date.parse(pauseUntil) > now.getTime();
  if (!isActive || values.get("is_store_open") === "false" || isPaused) return { isOpen: false, isPaused, businessHours: readBusinessHours(values.get("business_hours")) };
  const hoursValue = values.get("business_hours");
  const businessHours = readBusinessHours(hoursValue);
  if (hoursValue === undefined) return { isOpen: true, isPaused: false, businessHours: null };
  return { isOpen: businessHours ? isWithinBusinessHours(businessHours, now) : false, isPaused: false, businessHours };
}

function readBusinessHours(value: string | undefined): BusinessHours | null {
  if (value === undefined) return null;
  try {
    const parsed = businessHoursSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function getBatchStoreAvailability(
  restaurantRows: ReadonlyArray<{ id: string; isActive: boolean }>,
  now = new Date(),
): Promise<Map<string, StoreAvailability>> {
  const result = new Map<string, StoreAvailability>();
  if (restaurantRows.length === 0) return result;
  const restaurantIds = restaurantRows.map(({ id }) => id);
  try {
    const settings = await db.select({ restaurantId: tenantSettings.restaurantId, key: tenantSettings.key, value: tenantSettings.value })
      .from(tenantSettings)
      .where(and(inArray(tenantSettings.restaurantId, restaurantIds), inArray(tenantSettings.key, [...availabilityKeys])));
    const valuesByRestaurant = new Map<string, Map<string, string>>();
    for (const setting of settings) {
      const values = valuesByRestaurant.get(setting.restaurantId) ?? new Map<string, string>();
      values.set(setting.key, setting.value);
      valuesByRestaurant.set(setting.restaurantId, values);
    }
    for (const restaurant of restaurantRows) {
      result.set(restaurant.id, resolveStoreAvailability(valuesByRestaurant.get(restaurant.id) ?? new Map(), restaurant.isActive, now));
    }
  } catch (error) {
    console.error("Failed to get batch store availability:", error);
    for (const restaurant of restaurantRows) result.set(restaurant.id, { isOpen: false, isPaused: false });
  }
  return result;
}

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
        return resolveStoreAvailability(new Map(settings.map(({ key, value }) => [key, value])), isActive);
      } catch (error) {
        console.error("Failed to get store availability:", error);
        return { isOpen: false, isPaused: false };
      }
    },
    [`store-availability-${restaurantId}`, String(isActive)],
    { revalidate: 30, tags: [`store-status-${restaurantId}`] },
  );
}
