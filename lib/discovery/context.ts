import { z } from "zod";
import type { StorefrontFulfillmentType } from "@/lib/storefront/storefront-capabilities";

const coordinatesSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
}).strict();

export type Daypart = "breakfast" | "lunch" | "dinner" | "late_night";

export interface DiscoveryContext {
  citySlug: string;
  timezone: string;
  localHour: number;
  daypart: Daypart;
  dayOfWeek: number;
  coordinates: { latitude: number; longitude: number } | null;
  fulfillment: StorefrontFulfillmentType | null;
  now: Date;
}
export function resolveDaypart(hour: number): Daypart {
  if (hour >= 5 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 16) return "lunch";
  if (hour >= 16 && hour < 22) return "dinner";
  return "late_night";
}

/** Convert a timestamp using the marketplace timezone; never use server host timezone. */
export function getLocalTimeContext(now: Date, timezone: string): { hour: number; dayOfWeek: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(now);
  const hour = Number(parts.find(({ type }) => type === "hour")?.value);
  const weekday = parts.find(({ type }) => type === "weekday")?.value;
  const dayOfWeek = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday ?? "");
  if (!Number.isInteger(hour) || dayOfWeek < 0) throw new Error("Invalid marketplace timezone context.");
  return { hour, dayOfWeek };
}

export function parseDiscoveryCoordinates(value: unknown): DiscoveryContext["coordinates"] {
  const parsed = coordinatesSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function createDiscoveryContext(input: {
  citySlug: string;
  timezone?: string;
  now?: Date;
  coordinates?: unknown;
  fulfillment?: StorefrontFulfillmentType | null;
}): DiscoveryContext {
  const now = input.now ?? new Date();
  const timezone = input.timezone ?? "Asia/Karachi";
  const local = getLocalTimeContext(now, timezone);
  return {
    citySlug: input.citySlug,
    timezone,
    localHour: local.hour,
    daypart: resolveDaypart(local.hour),
    dayOfWeek: local.dayOfWeek,
    coordinates: input.coordinates === undefined || input.coordinates === null ? null : parseDiscoveryCoordinates(input.coordinates),
    fulfillment: input.fulfillment ?? null,
    now,
  };
}
