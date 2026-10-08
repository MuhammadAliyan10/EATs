import { z } from "zod";
import { normalizeSearchQuery } from "@/lib/analytics/events";
import { DISCOVERY_TAG_SLUGS, isDiscoveryTag, MAX_CUSTOMER_EXPLICIT_INTERESTS } from "@/lib/discovery/taxonomy";

export const ANONYMOUS_PROFILE_KEY = "eats.discovery.profile.v1";
export const ANONYMOUS_PROFILE_VERSION = 1;
export const ANONYMOUS_LIMITS = {
  recentSearches: 20,
  recentRestaurants: 20,
  recentItems: 30,
  recentCartItems: 20,
  recentImpressions: 30,
  favoriteRestaurants: 50,
  favoriteItems: 50,
  inferredTags: 12,
} as const;

const uuidSchema = z.string().uuid();
const slugSchema = z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const searchSchema = z.object({
  query: z.string().trim().min(1).max(80),
  citySlug: slugSchema,
  lastUsedAt: z.string().datetime(),
}).strict();
const weightedTagSchema = z.object({ slug: z.enum(DISCOVERY_TAG_SLUGS), weight: z.number().finite().min(0).max(10) }).strict();

export const anonymousDiscoveryProfileSchema = z.object({
  version: z.literal(ANONYMOUS_PROFILE_VERSION),
  anonymousVisitorId: uuidSchema,
  homeCitySlug: slugSchema.optional(),
  explicitInterests: z.array(z.enum(DISCOVERY_TAG_SLUGS)).max(MAX_CUSTOMER_EXPLICIT_INTERESTS),
  recentSearches: z.array(searchSchema).max(ANONYMOUS_LIMITS.recentSearches),
  recentRestaurantIds: z.array(uuidSchema).max(ANONYMOUS_LIMITS.recentRestaurants),
  recentItemIds: z.array(uuidSchema).max(ANONYMOUS_LIMITS.recentItems),
  recentCartItemIds: z.array(uuidSchema).max(ANONYMOUS_LIMITS.recentCartItems).optional(),
  recentImpressionItems: z.array(z.object({ itemId: uuidSchema, citySlug: slugSchema, lastImpressedAt: z.string().datetime(), count: z.number().int().min(1).max(10) }).strict()).max(ANONYMOUS_LIMITS.recentImpressions).optional(),
  favoriteRestaurantIds: z.array(uuidSchema).max(ANONYMOUS_LIMITS.favoriteRestaurants),
  favoriteItemIds: z.array(uuidSchema).max(ANONYMOUS_LIMITS.favoriteItems),
  inferredPreferenceSummary: z.array(weightedTagSchema).max(ANONYMOUS_LIMITS.inferredTags),
  lastUpdatedAt: z.string().datetime(),
}).strict();

export type AnonymousDiscoveryProfile = z.infer<typeof anonymousDiscoveryProfileSchema>;

function createEmptyProfile(anonymousVisitorId = crypto.randomUUID()): AnonymousDiscoveryProfile {
  return {
    version: ANONYMOUS_PROFILE_VERSION,
    anonymousVisitorId,
    explicitInterests: [],
    recentSearches: [],
    recentRestaurantIds: [],
    recentItemIds: [],
    recentCartItemIds: [],
    recentImpressionItems: [],
    favoriteRestaurantIds: [],
    favoriteItemIds: [],
    inferredPreferenceSummary: [],
    lastUpdatedAt: new Date().toISOString(),
  };
}

function uniqueNewest<T>(values: readonly T[], key: (value: T) => string, limit: number): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const value of values) {
    const identity = key(value);
    if (seen.has(identity)) continue;
    seen.add(identity);
    result.push(value);
    if (result.length === limit) break;
  }
  return result;
}

function normalizeProfile(value: unknown): AnonymousDiscoveryProfile | null {
  const parsed = anonymousDiscoveryProfileSchema.safeParse(value);
  if (!parsed.success) return null;
  const data = parsed.data;
  const searches = data.recentSearches.flatMap((search) => {
    const query = normalizeSearchQuery(search.query);
    return query ? [{ ...search, query }] : [];
  });
  return {
    ...data,
    explicitInterests: uniqueNewest(data.explicitInterests.filter(isDiscoveryTag), (tag) => tag, MAX_CUSTOMER_EXPLICIT_INTERESTS),
    recentSearches: uniqueNewest(searches, (search) => `${search.citySlug}:${search.query}`, ANONYMOUS_LIMITS.recentSearches),
    recentRestaurantIds: uniqueNewest(data.recentRestaurantIds, (id) => id, ANONYMOUS_LIMITS.recentRestaurants),
    recentItemIds: uniqueNewest(data.recentItemIds, (id) => id, ANONYMOUS_LIMITS.recentItems),
    recentCartItemIds: uniqueNewest(data.recentCartItemIds ?? [], (id) => id, ANONYMOUS_LIMITS.recentCartItems),
    recentImpressionItems: uniqueNewest(data.recentImpressionItems ?? [], (impression) => `${impression.citySlug}:${impression.itemId}`, ANONYMOUS_LIMITS.recentImpressions),
    favoriteRestaurantIds: uniqueNewest(data.favoriteRestaurantIds, (id) => id, ANONYMOUS_LIMITS.favoriteRestaurants),
    favoriteItemIds: uniqueNewest(data.favoriteItemIds, (id) => id, ANONYMOUS_LIMITS.favoriteItems),
    inferredPreferenceSummary: uniqueNewest(data.inferredPreferenceSummary, (tag) => tag.slug, ANONYMOUS_LIMITS.inferredTags),
  };
}

export function parseAnonymousDiscoveryProfile(value: unknown): AnonymousDiscoveryProfile | null {
  return normalizeProfile(value);
}

/** Local state is advisory and validated every time it is read; it is never auth or canonical account data. */
export function readAnonymousDiscoveryProfile(storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = localStorage): AnonymousDiscoveryProfile {
  try {
    const raw = storage.getItem(ANONYMOUS_PROFILE_KEY);
    if (raw) {
      const parsed = normalizeProfile(JSON.parse(raw) as unknown);
      if (parsed) return parsed;
    }
  } catch {
    // Storage can be blocked or contain malformed JSON; start a clean profile.
  }
  const fresh = createEmptyProfile();
  writeAnonymousDiscoveryProfile(fresh, storage);
  return fresh;
}

/** Read-only snapshot helper for useSyncExternalStore; never writes during render. */
export function readAnonymousFavoriteSnapshot(type: "restaurant" | "item", id: string, storage: Pick<Storage, "getItem"> = localStorage): boolean {
  try {
    const raw = storage.getItem(ANONYMOUS_PROFILE_KEY);
    const profile = raw ? normalizeProfile(JSON.parse(raw) as unknown) : null;
    const ids = type === "restaurant" ? profile?.favoriteRestaurantIds : profile?.favoriteItemIds;
    return ids?.includes(id) ?? false;
  } catch {
    return false;
  }
}

/** A random per-login browser cache namespace; this is not an auth credential. */
export function readCustomerDiscoveryCacheKey(cookie?: string): string {
  const source = cookie ?? (typeof document === "undefined" ? "" : document.cookie);
  const value = source.split(";").map((entry) => entry.trim()).find((entry) => entry.startsWith("eats_customer_cache="))?.slice("eats_customer_cache=".length);
  return value && /^[0-9a-f-]{36}$/i.test(value) ? value : "anonymous";
}

export function writeAnonymousDiscoveryProfile(
  profile: AnonymousDiscoveryProfile,
  storage: Pick<Storage, "setItem" | "removeItem"> = localStorage,
): boolean {
  const parsed = normalizeProfile(profile);
  if (!parsed) return false;
  try {
    storage.setItem(ANONYMOUS_PROFILE_KEY, JSON.stringify({ ...parsed, lastUpdatedAt: new Date().toISOString() }));
    return true;
  } catch {
    return false;
  }
}

export function clearAnonymousTransferState(storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = localStorage): boolean {
  try {
    // A fresh id permits later anonymous activity to merge independently and
    // prevents a previously merged id from being reused after logout/account switch.
    return writeAnonymousDiscoveryProfile(createEmptyProfile(), storage);
  } catch {
    return false;
  }
}

export function recordAnonymousSearch(profile: AnonymousDiscoveryProfile, query: string, citySlug: string, now = new Date()): AnonymousDiscoveryProfile {
  const normalizedQuery = normalizeSearchQuery(query);
  const normalizedCity = slugSchema.safeParse(citySlug);
  if (!normalizedQuery || normalizedQuery.length < 2 || !normalizedCity.success) return profile;
  return normalizeProfile({
    ...profile,
    recentSearches: [{ query: normalizedQuery, citySlug: normalizedCity.data, lastUsedAt: now.toISOString() }, ...profile.recentSearches],
    lastUpdatedAt: now.toISOString(),
  }) ?? profile;
}

export function recordAnonymousEntity(profile: AnonymousDiscoveryProfile, type: "restaurant" | "item", id: string): AnonymousDiscoveryProfile {
  if (!uuidSchema.safeParse(id).success) return profile;
  return normalizeProfile(type === "restaurant"
    ? { ...profile, recentRestaurantIds: [id, ...profile.recentRestaurantIds] }
    : { ...profile, recentItemIds: [id, ...profile.recentItemIds] }) ?? profile;
}

/** Record one meaningful entity view locally; impressions and scrolls are deliberately excluded. */
export function recordAnonymousEntityView(type: "restaurant" | "item", id: string): void {
  try {
    if (document.cookie.split(";").some((cookie) => cookie.trim() === "eats_customer_mode=1")) return;
    const profile = readAnonymousDiscoveryProfile();
    writeAnonymousDiscoveryProfile(recordAnonymousEntity(profile, type, id));
  } catch {
    // Anonymous discovery is optional and must never block browsing.
  }
}

/** Remember a small local cart-interest signal for guests; the cart stays the source of truth. */
export function recordAnonymousCartItem(id: string): void {
  try {
    if (document.cookie.split(";").some((cookie) => cookie.trim() === "eats_customer_mode=1")) return;
    if (!uuidSchema.safeParse(id).success) return;
    const profile = readAnonymousDiscoveryProfile();
    writeAnonymousDiscoveryProfile(normalizeProfile({ ...profile, recentCartItemIds: [id, ...(profile.recentCartItemIds ?? [])] }) ?? profile);
  } catch {
    // Anonymous taste signals are optional and must never block cart use.
  }
}

/** Keep a bounded local record of meaningfully visible food cards for guest suppression. */
export function recordAnonymousItemImpression(itemId: string, citySlug: string, now = new Date()): void {
  try {
    if (document.cookie.split(";").some((cookie) => cookie.trim() === "eats_customer_mode=1")) return;
    if (!uuidSchema.safeParse(itemId).success || !slugSchema.safeParse(citySlug).success) return;
    const profile = readAnonymousDiscoveryProfile();
    const existing = profile.recentImpressionItems?.find((entry) => entry.itemId === itemId && entry.citySlug === citySlug);
    const impression = { itemId, citySlug, lastImpressedAt: now.toISOString(), count: Math.min(10, (existing?.count ?? 0) + 1) };
    writeAnonymousDiscoveryProfile(normalizeProfile({
      ...profile,
      recentImpressionItems: [impression, ...(profile.recentImpressionItems ?? []).filter((entry) => entry.itemId !== itemId || entry.citySlug !== citySlug)],
    }) ?? profile);
  } catch {
    // Impression history is optional and must never block browsing.
  }
}

export function recordAnonymousSearchQuery(query: string, citySlug: string): void {
  try {
    if (document.cookie.split(";").some((cookie) => cookie.trim() === "eats_customer_mode=1")) return;
    const profile = readAnonymousDiscoveryProfile();
    writeAnonymousDiscoveryProfile(recordAnonymousSearch(profile, query, citySlug));
  } catch {
    // Anonymous discovery is optional and must never block browsing.
  }
}

export function setAnonymousInterest(profile: AnonymousDiscoveryProfile, slug: string, selected: boolean): AnonymousDiscoveryProfile {
  if (!isDiscoveryTag(slug)) return profile;
  const current = profile.explicitInterests.filter((tag) => tag !== slug);
  if (selected && current.length >= MAX_CUSTOMER_EXPLICIT_INTERESTS) return profile;
  return normalizeProfile({ ...profile, explicitInterests: selected ? [slug, ...current] : current }) ?? profile;
}

export function toggleAnonymousFavorite(profile: AnonymousDiscoveryProfile, type: "restaurant" | "item", id: string): AnonymousDiscoveryProfile {
  if (!uuidSchema.safeParse(id).success) return profile;
  const key = type === "restaurant" ? "favoriteRestaurantIds" : "favoriteItemIds";
  const values = profile[key];
  const next = values.includes(id) ? values.filter((value) => value !== id) : [id, ...values];
  return normalizeProfile({ ...profile, [key]: next }) ?? profile;
}
