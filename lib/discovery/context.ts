import { z } from "zod";
import type { StorefrontFulfillmentType } from "@/lib/storefront/storefront-capabilities";

const coordinatesSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
}).strict();

export type Daypart = "breakfast" | "lunch" | "evening" | "dinner" | "late_night";

export const MARKETPLACE_TIMEZONE = "Asia/Karachi";

export const DAYPART_WINDOWS = [
  { start: 5, end: 11, daypart: "breakfast" },
  { start: 11, end: 16, daypart: "lunch" },
  { start: 16, end: 19, daypart: "evening" },
  { start: 19, end: 24, daypart: "dinner" },
  { start: 0, end: 5, daypart: "late_night" },
] as const satisfies readonly { start: number; end: number; daypart: Daypart }[];

export interface DiscoveryContext {
  citySlug: string;
  timezone: string;
  localHour: number;
  daypart: Daypart;
  dayOfWeek: number;
  localDate: string;
  coordinates: { latitude: number; longitude: number } | null;
  fulfillment: StorefrontFulfillmentType | null;
  now: Date;
}
export function resolveDaypart(hour: number): Daypart {
  const boundedHour = ((Math.trunc(hour) % 24) + 24) % 24;
  return DAYPART_WINDOWS.find(({ start, end }) => boundedHour >= start && boundedHour < end)?.daypart ?? "late_night";
}

/** Convert a timestamp using the marketplace timezone; never use server host timezone. */
export function getLocalTimeContext(now: Date, timezone: string): { hour: number; dayOfWeek: number; dateKey: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    hourCycle: "h23",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const hour = Number(parts.find(({ type }) => type === "hour")?.value);
  const weekday = parts.find(({ type }) => type === "weekday")?.value;
  const dayOfWeek = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday ?? "");
  const dateKey = `${parts.find(({ type }) => type === "year")?.value}-${parts.find(({ type }) => type === "month")?.value}-${parts.find(({ type }) => type === "day")?.value}`;
  if (!Number.isInteger(hour) || dayOfWeek < 0) throw new Error("Invalid marketplace timezone context.");
  return { hour, dayOfWeek, dateKey };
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
  const timezone = input.timezone ?? MARKETPLACE_TIMEZONE;
  const local = getLocalTimeContext(now, timezone);
  return {
    citySlug: input.citySlug,
    timezone,
    localHour: local.hour,
    daypart: resolveDaypart(local.hour),
    dayOfWeek: local.dayOfWeek,
    localDate: local.dateKey,
    coordinates: input.coordinates === undefined || input.coordinates === null ? null : parseDiscoveryCoordinates(input.coordinates),
    fulfillment: input.fulfillment ?? null,
    now,
  };
}
