"use server";

import { createHmac } from "node:crypto";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/database/db";
import {
  cities, customerAccountMerges, customerAccounts, customerAddresses,
  customerExplicitInterests, customerFavoriteItems, customerFavoriteRestaurants,
  customerPreferenceSignals, discoveryTags, menuItemDiscoveryTags,
  menuItems, orders, restaurantDiscoveryTags, restaurants,
} from "@/database/schema";
import { getCustomerSession } from "@/lib/auth/customer-session";
import { anonymousDiscoveryProfileSchema } from "@/lib/customer/anonymous-profile";
import { discoveryTagsFromSearch, DISCOVERY_TAG_SLUGS, MAX_CUSTOMER_EXPLICIT_INTERESTS } from "@/lib/discovery/taxonomy";
import { normalizePakistaniPhone } from "@/lib/phone";

const tagSchema = z.enum(DISCOVERY_TAG_SLUGS);
const MAX_ACCOUNT_FAVORITES = 100;
const addressSchema = z.object({
  id: z.string().uuid().optional(), label: z.string().trim().min(1).max(40),
  address: z.string().trim().min(5).max(500), citySlug: z.string().trim().min(1).max(100),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  instructions: z.string().trim().max(300).nullable().optional(), isDefault: z.boolean(),
}).strict().refine((value) => (value.latitude == null) === (value.longitude == null), "Add both map coordinates or leave both empty.");

function mergeSecret(): string {
  const secret = process.env.CUSTOMER_OTP_SECRET ?? process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error("Customer merge signing is not configured.");
  return secret;
}

function hashAnonymousId(id: string): string {
  return createHmac("sha256", mergeSecret()).update(`eats:anonymous-merge:v1:${id}`).digest("hex");
}

export async function getCustomerDiscoveryData() {
  const customer = await getCustomerSession();
  if (!customer) return { success: false as const, error: "Sign in to manage your preferences." };
  const [interests, addresses, favoriteRestaurants, favoriteItems, tags] = await Promise.all([
    db.select({ slug: customerExplicitInterests.tagSlug }).from(customerExplicitInterests).where(eq(customerExplicitInterests.customerAccountId, customer.id)),
    db.select().from(customerAddresses).where(eq(customerAddresses.customerAccountId, customer.id)).orderBy(desc(customerAddresses.isDefault), desc(customerAddresses.updatedAt)).limit(10),
    db.select({ id: restaurants.id, name: restaurants.name, slug: restaurants.slug, logoUrl: restaurants.logoUrl, citySlug: restaurants.citySlug }).from(customerFavoriteRestaurants).innerJoin(restaurants, eq(restaurants.id, customerFavoriteRestaurants.restaurantId)).where(eq(customerFavoriteRestaurants.customerAccountId, customer.id)).orderBy(desc(customerFavoriteRestaurants.createdAt)).limit(MAX_ACCOUNT_FAVORITES),
    db.select({ id: menuItems.id, name: menuItems.name, slug: menuItems.slug, imageUrl: menuItems.imageUrl, restaurantId: restaurants.id, restaurantName: restaurants.name, restaurantSlug: restaurants.slug, citySlug: restaurants.citySlug }).from(customerFavoriteItems).innerJoin(menuItems, eq(menuItems.id, customerFavoriteItems.menuItemId)).innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId)).where(eq(customerFavoriteItems.customerAccountId, customer.id)).orderBy(desc(customerFavoriteItems.createdAt)).limit(MAX_ACCOUNT_FAVORITES),
    db.select({ slug: discoveryTags.slug, label: discoveryTags.label, group: discoveryTags.group }).from(discoveryTags).where(eq(discoveryTags.isActive, true)).orderBy(discoveryTags.sortOrder, discoveryTags.label),
  ]);
  return { success: true as const, interests: interests.map((item) => item.slug), addresses, favoriteRestaurants, favoriteItems, tags };
}

/** Return only the signed-in customer's checkout details and a default address for this city. */
export async function getCustomerCheckoutDefaults(rawCitySlug: unknown) {
  const citySlug = z.string().trim().min(1).max(100).safeParse(rawCitySlug);
  if (!citySlug.success) return { success: false as const, error: "Choose a valid city." };
  const customer = await getCustomerSession();
  if (!customer) return { success: true as const, data: null };

  const [address] = await db.select({
    address: customerAddresses.address,
    instructions: customerAddresses.instructions,
    latitude: customerAddresses.latitude,
    longitude: customerAddresses.longitude,
  }).from(customerAddresses).where(and(
    eq(customerAddresses.customerAccountId, customer.id),
    eq(customerAddresses.citySlug, citySlug.data),
    eq(customerAddresses.isDefault, true),
  )).limit(1);

  const latitude = address?.latitude == null ? null : Number(address.latitude);
  const longitude = address?.longitude == null ? null : Number(address.longitude);
  return {
    success: true as const,
    data: {
      customerName: customer.fullName,
      customerPhone: customer.phone,
      deliveryAddress: address?.address ?? "",
      deliveryNotes: address?.instructions ?? "",
      latitude: latitude !== null && Number.isFinite(latitude) ? latitude : null,
      longitude: longitude !== null && Number.isFinite(longitude) ? longitude : null,
    },
  };
}

export async function saveCustomerInterests(rawTags: unknown) {
  const customer = await getCustomerSession();
  if (!customer) return { success: false, unauthenticated: true as const, error: "Sign in to sync your interests across devices." };
  const parsed = z.array(tagSchema).max(MAX_CUSTOMER_EXPLICIT_INTERESTS).safeParse(rawTags);
  if (!parsed.success || new Set(parsed.data ?? []).size !== (parsed.data ?? []).length) return { success: false, error: "Choose up to 10 unique interests." };
  try {
    await db.transaction(async (tx) => {
      await tx.delete(customerExplicitInterests).where(eq(customerExplicitInterests.customerAccountId, customer.id));
      if (parsed.data.length) await tx.insert(customerExplicitInterests).values(parsed.data.map((tagSlug) => ({ customerAccountId: customer.id, tagSlug })));
    });
    revalidatePath("/account"); revalidatePath("/account/interests");
    return { success: true };
  } catch {
    return { success: false, error: "Could not save interests. Please try again." };
  }
}

/** Load only the explicit taste selection before opening the lightweight feed editor. */
export async function getCustomerExplicitInterests() {
  const customer = await getCustomerSession();
  if (!customer) return { success: false as const, unauthenticated: true as const, interests: [] as string[] };
  try {
    const rows = await db.select({ tag: customerExplicitInterests.tagSlug })
      .from(customerExplicitInterests)
      .where(eq(customerExplicitInterests.customerAccountId, customer.id))
      .limit(MAX_CUSTOMER_EXPLICIT_INTERESTS);
    return { success: true as const, interests: rows.map(({ tag }) => tag) };
  } catch {
    return { success: false as const, unauthenticated: false as const, interests: [] as string[] };
  }
}

/** Remove behavioral affinity summaries without changing explicit interests or business history. */
export async function resetCustomerInferredPreferences() {
  const customer = await getCustomerSession();
  if (!customer) return { success: false as const, error: "Sign in to reset your recommendations." };
  try {
    await db.delete(customerPreferenceSignals).where(eq(customerPreferenceSignals.customerAccountId, customer.id));
    revalidatePath("/account");
    revalidatePath("/account/interests");
    return { success: true as const };
  } catch {
    return { success: false as const, error: "Could not reset recommendation history. Please try again." };
  }
}

export async function updateCustomerProfile(rawName: unknown) {
  const customer = await getCustomerSession();
  if (!customer) return { success: false, error: "Sign in to update your profile." };
  const parsed = z.string().trim().min(2).max(120).regex(/[^\s]/u).safeParse(rawName);
  if (!parsed.success) return { success: false, error: "Enter a name between 2 and 120 characters." };
  const [updated] = await db.update(customerAccounts).set({ fullName: parsed.data, updatedAt: new Date() }).where(eq(customerAccounts.id, customer.id)).returning({ id: customerAccounts.id });
  if (!updated) return { success: false, error: "Could not update your profile." };
  revalidatePath("/account"); revalidatePath("/account/profile");
  return { success: true };
}

export async function saveCustomerAddress(rawAddress: unknown) {
  const customer = await getCustomerSession();
  if (!customer) return { success: false, error: "Sign in to save an address." };
  const parsed = addressSchema.safeParse(rawAddress);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Check the address details." };
  try {
    const [city] = await db.select({ slug: cities.slug }).from(cities).where(and(eq(cities.slug, parsed.data.citySlug), eq(cities.isActive, true))).limit(1);
    if (!city) return { success: false, error: "Choose an available city." };
    await db.transaction(async (tx) => {
      if (parsed.data.isDefault) await tx.update(customerAddresses).set({ isDefault: false, updatedAt: new Date() }).where(eq(customerAddresses.customerAccountId, customer.id));
      const values = { customerAccountId: customer.id, label: parsed.data.label, address: parsed.data.address, citySlug: city.slug, latitude: parsed.data.latitude?.toString() ?? null, longitude: parsed.data.longitude?.toString() ?? null, instructions: parsed.data.instructions || null, isDefault: parsed.data.isDefault, updatedAt: new Date() };
      if (parsed.data.id) {
        const updated = await tx.update(customerAddresses).set(values).where(and(eq(customerAddresses.id, parsed.data.id), eq(customerAddresses.customerAccountId, customer.id))).returning({ id: customerAddresses.id });
        if (!updated.length) throw new Error("Address not found.");
      } else {
        const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(customerAddresses).where(eq(customerAddresses.customerAccountId, customer.id));
        if (count >= 10) throw new Error("You can save up to 10 addresses.");
        await tx.insert(customerAddresses).values(values);
      }
    });
    revalidatePath("/account/addresses");
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error && error.message === "You can save up to 10 addresses." ? error.message : "Could not save the address. Please try again." };
  }
}

export async function deleteCustomerAddress(rawId: unknown) {
  const customer = await getCustomerSession();
  if (!customer) return { success: false, error: "Sign in to manage addresses." };
  const parsed = z.string().uuid().safeParse(rawId);
  if (!parsed.success) return { success: false, error: "Address not found." };
  await db.delete(customerAddresses).where(and(eq(customerAddresses.id, parsed.data), eq(customerAddresses.customerAccountId, customer.id)));
  revalidatePath("/account/addresses");
  return { success: true };
}

export async function toggleCustomerFavorite(kind: "restaurant" | "item", rawId: unknown) {
  const customer = await getCustomerSession();
  if (!customer) return { success: false, error: "Sign in to save favorites." };
  const parsedKind = z.enum(["restaurant", "item"]).safeParse(kind);
  const parsed = z.string().uuid().safeParse(rawId);
  if (!parsedKind.success || !parsed.success) return { success: false, error: "This item could not be saved." };
  const favoriteKind = parsedKind.data;
  const entityQuery = favoriteKind === "restaurant"
    ? db.select({ id: restaurants.id }).from(restaurants).where(and(eq(restaurants.id, parsed.data), eq(restaurants.isActive, true)))
    : db.select({ id: menuItems.id }).from(menuItems).innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId)).where(and(eq(menuItems.id, parsed.data), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(restaurants.isActive, true)));
  const [entity] = await entityQuery.limit(1);
  if (!entity) return { success: false, error: "This listing is no longer available." };
  try {
    const favorited = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`customer-favorites:${customer.id}:${favoriteKind}`}, 0))`);
      if (favoriteKind === "restaurant") {
        const where = and(eq(customerFavoriteRestaurants.customerAccountId, customer.id), eq(customerFavoriteRestaurants.restaurantId, parsed.data));
        const [existing] = await tx.select({ id: customerFavoriteRestaurants.restaurantId }).from(customerFavoriteRestaurants).where(where).limit(1);
        if (existing) {
          await tx.delete(customerFavoriteRestaurants).where(where);
          return false;
        }
        const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(customerFavoriteRestaurants).where(eq(customerFavoriteRestaurants.customerAccountId, customer.id));
        if (count >= MAX_ACCOUNT_FAVORITES) throw new Error("favorite_limit_reached");
        await tx.insert(customerFavoriteRestaurants).values({ customerAccountId: customer.id, restaurantId: parsed.data }).onConflictDoNothing();
        return true;
      }

      const where = and(eq(customerFavoriteItems.customerAccountId, customer.id), eq(customerFavoriteItems.menuItemId, parsed.data));
      const [existing] = await tx.select({ id: customerFavoriteItems.menuItemId }).from(customerFavoriteItems).where(where).limit(1);
      if (existing) {
        await tx.delete(customerFavoriteItems).where(where);
        return false;
      }
      const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(customerFavoriteItems).where(eq(customerFavoriteItems.customerAccountId, customer.id));
      if (count >= MAX_ACCOUNT_FAVORITES) throw new Error("favorite_limit_reached");
      await tx.insert(customerFavoriteItems).values({ customerAccountId: customer.id, menuItemId: parsed.data }).onConflictDoNothing();
      return true;
    });
    revalidatePath("/account/favorites");
    return { success: true, favorited };
  } catch (error) {
    if (error instanceof Error && error.message === "favorite_limit_reached") {
      return { success: false, error: `You can save up to ${MAX_ACCOUNT_FAVORITES} favorites of each type.` };
    }
    return { success: false, error: "Could not update this favorite. Please try again." };
  }
}

/** Idempotent favorite setter for rapid retries and client cache synchronization. */
export async function setCustomerFavorite(kind: "restaurant" | "item", rawId: unknown, desired: unknown) {
  const customer = await getCustomerSession();
  if (!customer) return { success: false as const, unauthenticated: true as const, error: "Sign in to sync favorites across devices." };
  const id = z.string().uuid().safeParse(rawId);
  const target = z.boolean().safeParse(desired);
  if (!id.success || !target.success) return { success: false as const, error: "This listing could not be saved." };
  let favoriteLimitReached = false;
  if (kind === "restaurant") {
    const [active] = await db.select({ id: restaurants.id }).from(restaurants).where(and(eq(restaurants.id, id.data), eq(restaurants.isActive, true))).limit(1);
    if (!active) return { success: false as const, error: "This restaurant is no longer available." };
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`customer-favorites:${customer.id}:restaurant`}, 0))`);
      const where = and(eq(customerFavoriteRestaurants.customerAccountId, customer.id), eq(customerFavoriteRestaurants.restaurantId, id.data));
      if (!target.data) { await tx.delete(customerFavoriteRestaurants).where(where); return; }
      const [existing] = await tx.select({ id: customerFavoriteRestaurants.restaurantId }).from(customerFavoriteRestaurants).where(where).limit(1);
      if (existing) return;
      const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(customerFavoriteRestaurants).where(eq(customerFavoriteRestaurants.customerAccountId, customer.id));
      if (count >= MAX_ACCOUNT_FAVORITES) { favoriteLimitReached = true; return; }
      await tx.insert(customerFavoriteRestaurants).values({ customerAccountId: customer.id, restaurantId: id.data }).onConflictDoNothing();
    });
  } else {
    const [active] = await db.select({ id: menuItems.id }).from(menuItems).innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId)).where(and(eq(menuItems.id, id.data), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(restaurants.isActive, true))).limit(1);
    if (!active) return { success: false as const, error: "This menu item is no longer available." };
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`customer-favorites:${customer.id}:item`}, 0))`);
      const where = and(eq(customerFavoriteItems.customerAccountId, customer.id), eq(customerFavoriteItems.menuItemId, id.data));
      if (!target.data) { await tx.delete(customerFavoriteItems).where(where); return; }
      const [existing] = await tx.select({ id: customerFavoriteItems.menuItemId }).from(customerFavoriteItems).where(where).limit(1);
      if (existing) return;
      const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(customerFavoriteItems).where(eq(customerFavoriteItems.customerAccountId, customer.id));
      if (count >= MAX_ACCOUNT_FAVORITES) { favoriteLimitReached = true; return; }
      await tx.insert(customerFavoriteItems).values({ customerAccountId: customer.id, menuItemId: id.data }).onConflictDoNothing();
    });
  }
  if (favoriteLimitReached) return { success: false as const, error: `You can save up to ${MAX_ACCOUNT_FAVORITES} favorites of each type.` };
  revalidatePath("/account/favorites");
  return { success: true as const, favorited: target.data };
}

export async function mergeAnonymousDiscovery(rawProfile: unknown) {
  const customer = await getCustomerSession();
  if (!customer) return { success: false, error: "Sign in before syncing your saved discovery details." };
  const parsed = anonymousDiscoveryProfileSchema.safeParse(rawProfile);
  if (!parsed.success) return { success: false, error: "Saved discovery details were invalid. Your account is safe; you can continue without syncing them." };
  try {
    const profile = parsed.data;
    const visitorHash = hashAnonymousId(profile.anonymousVisitorId);
    await db.transaction(async (tx) => {
      const [existingMerge] = await tx.select({ customerAccountId: customerAccountMerges.customerAccountId }).from(customerAccountMerges).where(eq(customerAccountMerges.anonymousVisitorHash, visitorHash)).limit(1).for("update");
      if (existingMerge) {
        if (existingMerge.customerAccountId !== customer.id) throw new Error("Anonymous state already belongs to another account.");
        return;
      }
      await tx.insert(customerAccountMerges).values({ anonymousVisitorHash: visitorHash, customerAccountId: customer.id });

      // A verified phone can safely claim guest orders placed with that same number.
      await tx.update(orders).set({ customerAccountId: customer.id })
        .where(and(isNull(orders.customerAccountId), eq(sql<string>`regexp_replace(${orders.customerPhone}, '[^0-9]', '', 'g')`, normalizePakistaniPhone(customer.phone))));

      if (profile.homeCitySlug) {
        const [city] = await tx.select({ id: cities.id }).from(cities).where(and(eq(cities.slug, profile.homeCitySlug), eq(cities.isActive, true))).limit(1);
        if (city) await tx.update(customerAccounts).set({ homeCityId: city.id, updatedAt: new Date() }).where(and(eq(customerAccounts.id, customer.id), isNull(customerAccounts.homeCityId)));
      }

      const current = await tx.select({ tagSlug: customerExplicitInterests.tagSlug }).from(customerExplicitInterests).where(eq(customerExplicitInterests.customerAccountId, customer.id));
      const remaining = Math.max(0, MAX_CUSTOMER_EXPLICIT_INTERESTS - current.length);
      const interests = profile.explicitInterests.filter((tag) => !current.some((entry) => entry.tagSlug === tag)).slice(0, remaining);
      if (interests.length) await tx.insert(customerExplicitInterests).values(interests.map((tagSlug) => ({ customerAccountId: customer.id, tagSlug }))).onConflictDoNothing();

      const restaurantIds = profile.favoriteRestaurantIds.slice(0, 50);
      let validRestaurantIds: string[] = [];
      if (restaurantIds.length) {
        const valid = await tx.select({ id: restaurants.id }).from(restaurants).where(and(inArray(restaurants.id, restaurantIds), eq(restaurants.isActive, true)));
        validRestaurantIds = valid.map(({ id }) => id);
        if (validRestaurantIds.length) await tx.insert(customerFavoriteRestaurants).values(validRestaurantIds.map((id) => ({ customerAccountId: customer.id, restaurantId: id }))).onConflictDoNothing();
      }
      const itemIds = profile.favoriteItemIds.slice(0, 50);
      let validItemIds: string[] = [];
      if (itemIds.length) {
        const valid = await tx.select({ id: menuItems.id }).from(menuItems).innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId)).where(and(inArray(menuItems.id, itemIds), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(restaurants.isActive, true)));
        validItemIds = valid.map(({ id }) => id);
        if (validItemIds.length) await tx.insert(customerFavoriteItems).values(validItemIds.map((id) => ({ customerAccountId: customer.id, menuItemId: id }))).onConflictDoNothing();
      }

      // Derive preference evidence from entity taxonomy; never trust client weights.
      const recentRestaurantIds = profile.recentRestaurantIds.slice(0, 20);
      const recentItemIds = profile.recentItemIds.slice(0, 30);
      const entitySignals = recentRestaurantIds.length ? await tx.select({ tagSlug: restaurantDiscoveryTags.tagSlug }).from(restaurantDiscoveryTags).innerJoin(restaurants, eq(restaurants.id, restaurantDiscoveryTags.restaurantId)).where(and(inArray(restaurantDiscoveryTags.restaurantId, recentRestaurantIds), eq(restaurants.isActive, true))) : [];
      const itemSignals = recentItemIds.length ? await tx.select({ tagSlug: menuItemDiscoveryTags.tagSlug }).from(menuItemDiscoveryTags).innerJoin(menuItems, eq(menuItems.id, menuItemDiscoveryTags.menuItemId)).innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId)).where(and(inArray(menuItemDiscoveryTags.menuItemId, recentItemIds), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(restaurants.isActive, true))) : [];
      const favoriteRestaurantSignals = validRestaurantIds.length ? await tx.select({ tagSlug: restaurantDiscoveryTags.tagSlug }).from(restaurantDiscoveryTags).where(inArray(restaurantDiscoveryTags.restaurantId, validRestaurantIds)) : [];
      const favoriteItemSignals = validItemIds.length ? await tx.select({ tagSlug: menuItemDiscoveryTags.tagSlug }).from(menuItemDiscoveryTags).where(inArray(menuItemDiscoveryTags.menuItemId, validItemIds)) : [];
      const weights = new Map<string, number>();
      for (const signal of [...entitySignals, ...itemSignals]) weights.set(signal.tagSlug, (weights.get(signal.tagSlug) ?? 0) + 1);
      for (const signal of [...favoriteRestaurantSignals, ...favoriteItemSignals]) weights.set(signal.tagSlug, (weights.get(signal.tagSlug) ?? 0) + 3);
      const searchCitySlugs = [...new Set(profile.recentSearches.slice(0, 20).map(({ citySlug }) => citySlug))];
      const activeSearchCities = searchCitySlugs.length ? await tx.select({ slug: cities.slug }).from(cities).where(and(inArray(cities.slug, searchCitySlugs), eq(cities.isActive, true))) : [];
      const activeSearchCitySet = new Set(activeSearchCities.map(({ slug }) => slug));
      for (const search of profile.recentSearches.slice(0, 20)) {
        if (!activeSearchCitySet.has(search.citySlug)) continue;
        for (const tag of discoveryTagsFromSearch(search.query)) weights.set(tag, (weights.get(tag) ?? 0) + 0.5);
      }
      const now = new Date();
      for (const [tagSlug, weight] of weights) {
        const bounded = Math.min(100, Math.min(weight, 30));
        await tx.insert(customerPreferenceSignals).values({ customerAccountId: customer.id, tagSlug, horizon: "recent", weight: bounded, lastSignalAt: now }).onConflictDoUpdate({ target: [customerPreferenceSignals.customerAccountId, customerPreferenceSignals.tagSlug, customerPreferenceSignals.horizon], set: { weight: sql`least(100, ${customerPreferenceSignals.weight} + ${bounded})`, lastSignalAt: now } });
      }
    });
    return { success: true };
  } catch (error) {
    console.error("[customer-discovery] Anonymous state merge failed.");
    return { success: false, error: error instanceof Error && error.message === "Anonymous state already belongs to another account." ? "These saved details were already linked to a different account." : "Could not sync saved details. Please retry from your account." };
  }
}
