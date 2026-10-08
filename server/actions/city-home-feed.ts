"use server";

import { z } from "zod";
import { getCustomerSession } from "@/lib/auth/customer-session";
import { anonymousDiscoveryProfileSchema } from "@/lib/customer/anonymous-profile";
import { getPersonalizedHomeFeed } from "@/lib/storefront/personalized-home-feed";

const inputSchema = z.object({
  citySlug: z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  anonymousProfile: anonymousDiscoveryProfileSchema.optional(),
}).strict().superRefine((value, ctx) => {
  if ((value.latitude === undefined) !== (value.longitude === undefined)) ctx.addIssue({ code: "custom", path: ["latitude"], message: "Both coordinates are required." });
});

/** Server ranks a bounded city feed; the browser only renders selected cards. */
export async function getPersonalizedCityHomeFeed(rawInput: unknown) {
  const parsed = inputSchema.safeParse(rawInput);
  if (!parsed.success) return null;
  try {
    const customer = await getCustomerSession();
    return await getPersonalizedHomeFeed({
      citySlug: parsed.data.citySlug,
      coordinates: parsed.data.latitude !== undefined && parsed.data.longitude !== undefined
        ? { latitude: parsed.data.latitude, longitude: parsed.data.longitude }
        : null,
      customer: customer ? { customerAccountId: customer.id } : null,
      anonymousProfile: customer ? undefined : parsed.data.anonymousProfile,
    });
  } catch (error) {
    console.error("[storefront] Personalized home feed could not be loaded", error);
    return null;
  }
}
