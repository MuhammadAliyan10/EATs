"use server";

import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, exists, gt, ilike, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/database/db";
import { categories, itemAddOns, itemVariants, menuItemDiscoveryTags, menuItems, restaurantDiscoveryTags, restaurants, reviews } from "@/database/schema";
import { getBatchStoreAvailability } from "@/lib/storefront/store-availability";
import { resolvePublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";
import { canShowDrinkUpsell } from "@/lib/store/drink-addons";
import type { CityMenuCustomization, CityMenuFilters, CityMenuPageResult, CityMenuSmartOptions, CityMenuTag } from "@/lib/storefront/city-menu-types";
import { CITY_MENU_MAX_PAGE_SIZE, CITY_MENU_PAGE_SIZE } from "@/lib/storefront/city-menu-types";
import { discoveryTagsFromSearch, type DiscoveryTag } from "@/lib/discovery/taxonomy";
import { isPubliclyVisibleReview } from "@/lib/reviews/visibility";

const smartFiltersSchema = z.object({
  product: z.object({
    spicy: z.boolean().default(false),
    sweet: z.boolean().default(false),
    vegetarian: z.boolean().default(false),
    drinks: z.boolean().default(false),
    featured: z.boolean().default(false),
    popular: z.boolean().default(false),
    isNew: z.boolean().default(false),
  }).default({ spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false }),
  fulfillment: z.object({ delivery: z.boolean().default(false), pickup: z.boolean().default(false), dineIn: z.boolean().default(false) })
    .default({ delivery: false, pickup: false, dineIn: false }),
  availability: z.object({ openNow: z.boolean().default(false) }).default({ openNow: false }),
  location: z.object({
    nearMe: z.boolean().default(false),
    latitude: z.number().finite().min(-90).max(90).optional(),
    longitude: z.number().finite().min(-180).max(180).optional(),
  }).default({ nearMe: false }),
}).superRefine((filters, context) => {
  if ((filters.location.latitude === undefined) !== (filters.location.longitude === undefined)) {
    context.addIssue({ code: "custom", path: ["location", "latitude"], message: "Both coordinates are required." });
  }
});

const filtersSchema = z.object({
  citySlug: z.string().trim().min(1).max(100),
  restaurantSlug: z.string().trim().min(1).max(150).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  search: z.string().trim().max(100).default(""),
  tags: z.array(z.string().trim().min(1).max(60)).max(8).default([]),
  smartFilters: smartFiltersSchema.default({
    product: { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false },
    fulfillment: { delivery: false, pickup: false, dineIn: false },
    availability: { openNow: false },
    location: { nearMe: false },
  }),
  sort: z.enum(["recommended", "top-rated"]).default("recommended"),
  cursor: z.string().max(500).nullable().default(null),
  limit: z.number().int().positive().default(CITY_MENU_PAGE_SIZE),
}).transform((input): CityMenuFilters => ({
  ...input,
  smartFilters: input.smartFilters.location.nearMe
    ? input.smartFilters
    : { ...input.smartFilters, location: { nearMe: false } },
  citySlug: input.citySlug.toLowerCase(),
  ...(input.restaurantSlug ? { restaurantSlug: input.restaurantSlug.toLowerCase() } : {}),
  search: input.search.trim().slice(0, 100),
  tags: [...new Set(input.tags.map((tag) => tag.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")).filter(Boolean))],
  limit: Math.min(input.limit, CITY_MENU_MAX_PAGE_SIZE),
}));

interface MenuCursor {
  id: string;
  featured: boolean;
  rating: number;
  reviewCount: number;
  distance?: number;
}

function decodeCursor(value: string | null): MenuCursor | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    const schema = z.object({ id: z.string().uuid(), featured: z.boolean(), rating: z.number().finite(), reviewCount: z.number().int().nonnegative(), distance: z.number().finite().nonnegative().optional() });
    const result = schema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

function encodeCursor(cursor: MenuCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function itemHasDiscoveryTag(tag: DiscoveryTag): SQL {
  return exists(db.select({ value: sql`1` }).from(menuItemDiscoveryTags).where(and(
    eq(menuItemDiscoveryTags.menuItemId, menuItems.id),
    eq(menuItemDiscoveryTags.tagSlug, tag),
  )));
}

function restaurantHasDiscoveryTag(tag: DiscoveryTag): SQL {
  return exists(db.select({ value: sql`1` }).from(restaurantDiscoveryTags).where(and(
    eq(restaurantDiscoveryTags.restaurantId, restaurants.id),
    eq(restaurantDiscoveryTags.tagSlug, tag),
  )));
}

function cursorCondition(sort: CityMenuFilters["sort"], cursor: MenuCursor, nearMe: boolean, distanceExpression?: SQL<number>) {
  const rating = sql<number>`coalesce("city_menu_item_ratings"."rating", 0)`;
  const reviewCount = sql<number>`coalesce("city_menu_item_ratings"."review_count", 0)`;
  if (nearMe && cursor.distance !== undefined && distanceExpression) {
    if (sort === "top-rated") {
      return or(
        sql`${rating} < ${cursor.rating}`,
        and(sql`${rating} = ${cursor.rating}`, sql`${reviewCount} < ${cursor.reviewCount}`),
        and(sql`${rating} = ${cursor.rating}`, sql`${reviewCount} = ${cursor.reviewCount}`, sql`${distanceExpression} > ${cursor.distance}`),
        and(sql`${rating} = ${cursor.rating}`, sql`${reviewCount} = ${cursor.reviewCount}`, sql`${distanceExpression} = ${cursor.distance}`, gt(menuItems.id, cursor.id)),
      );
    }
    const featured = sql<boolean>`coalesce(${menuItems.isFeatured}, false)`;
    return or(
      sql`${distanceExpression} > ${cursor.distance}`,
      and(sql`${distanceExpression} = ${cursor.distance}`, sql`${featured} < ${cursor.featured}`),
      and(sql`${distanceExpression} = ${cursor.distance}`, sql`${featured} = ${cursor.featured}`, sql`${rating} < ${cursor.rating}`),
      and(sql`${distanceExpression} = ${cursor.distance}`, sql`${featured} = ${cursor.featured}`, sql`${rating} = ${cursor.rating}`, sql`${reviewCount} < ${cursor.reviewCount}`),
      and(sql`${distanceExpression} = ${cursor.distance}`, sql`${featured} = ${cursor.featured}`, sql`${rating} = ${cursor.rating}`, sql`${reviewCount} = ${cursor.reviewCount}`, gt(menuItems.id, cursor.id)),
    );
  }
  if (sort === "top-rated") {
    return or(
      sql`${rating} < ${cursor.rating}`,
      and(sql`${rating} = ${cursor.rating}`, sql`${reviewCount} < ${cursor.reviewCount}`),
      and(sql`${rating} = ${cursor.rating}`, sql`${reviewCount} = ${cursor.reviewCount}`, gt(menuItems.id, cursor.id)),
    );
  }
  const featured = sql<boolean>`coalesce(${menuItems.isFeatured}, false)`;
  return or(
    sql`${featured} < ${cursor.featured}`,
    and(sql`${featured} = ${cursor.featured}`, sql`${rating} < ${cursor.rating}`),
    and(sql`${featured} = ${cursor.featured}`, sql`${rating} = ${cursor.rating}`, sql`${reviewCount} < ${cursor.reviewCount}`),
    and(sql`${featured} = ${cursor.featured}`, sql`${rating} = ${cursor.rating}`, sql`${reviewCount} = ${cursor.reviewCount}`, gt(menuItems.id, cursor.id)),
  );
}

async function queryCityCatalog(filters: CityMenuFilters): Promise<CityMenuPageResult> {
  const ratingStats = db.select({
    menuItemId: reviews.menuItemId,
    rating: sql<number>`round(avg(${reviews.rating})::numeric, 1)::real`.as("rating"),
    reviewCount: sql<number>`count(*)::int`.as("review_count"),
  }).from(reviews)
    .innerJoin(menuItems, eq(menuItems.id, reviews.menuItemId))
    .innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId))
    .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId)))
    .where(and(
      eq(restaurants.citySlug, filters.citySlug), eq(restaurants.isActive, true),
      eq(menuItems.isArchived, false), eq(categories.isActive, true), eq(categories.isArchived, false),
      eq(reviews.verifiedPurchase, true),
      await isPubliclyVisibleReview(reviews.id),
      sql`${reviews.rating} between 1 and 5`,
    ))
    .groupBy(reviews.menuItemId)
    .as("city_menu_item_ratings");

  const variantStats = db.select({
    menuItemId: itemVariants.menuItemId,
    variantCount: sql<number>`count(*)::int`.as("variant_count"),
    availableVariantCount: sql<number>`count(*) filter (where ${itemVariants.isAvailable} = true)::int`.as("available_variant_count"),
    minimumPrice: sql<number | null>`min(${itemVariants.price}) filter (where ${itemVariants.isAvailable} = true)`.as("minimum_price"),
  }).from(itemVariants)
    .innerJoin(menuItems, eq(menuItems.id, itemVariants.menuItemId))
    .innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId))
    .where(and(eq(restaurants.citySlug, filters.citySlug), eq(restaurants.isActive, true), eq(menuItems.isArchived, false), eq(itemVariants.isArchived, false)))
    .groupBy(itemVariants.menuItemId)
    .as("city_menu_variant_stats");

  const addOnStats = db.select({
    menuItemId: itemAddOns.menuItemId,
    addOnCount: sql<number>`count(*)::int`.as("add_on_count"),
  }).from(itemAddOns)
    .innerJoin(menuItems, eq(menuItems.id, itemAddOns.menuItemId))
    .innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId))
    .where(and(eq(restaurants.citySlug, filters.citySlug), eq(restaurants.isActive, true), eq(menuItems.isArchived, false), eq(itemAddOns.isArchived, false), eq(itemAddOns.isAvailable, true)))
    .groupBy(itemAddOns.menuItemId)
    .as("city_menu_addon_stats");

  const conditions = [
    eq(restaurants.citySlug, filters.citySlug),
    eq(restaurants.isActive, true),
    eq(menuItems.isArchived, false),
    eq(menuItems.isAvailable, true),
    eq(categories.isActive, true),
    eq(categories.isArchived, false),
    eq(categories.restaurantId, menuItems.restaurantId),
  ];
  if (filters.restaurantSlug) conditions.push(eq(restaurants.slug, filters.restaurantSlug));
  const productFilters = filters.smartFilters.product;
  if (productFilters.spicy) conditions.push(or(sql`${menuItems.tags} @> '{"isSpicy":true}'::jsonb`, itemHasDiscoveryTag("spicy"))!);
  if (productFilters.sweet) conditions.push(or(sql`${menuItems.tags} @> '{"isSweet":true}'::jsonb`, itemHasDiscoveryTag("sweet"))!);
  if (productFilters.vegetarian) conditions.push(or(sql`${menuItems.tags} @> '{"isVeg":true}'::jsonb`, itemHasDiscoveryTag("vegetarian"))!);
  if (productFilters.drinks) conditions.push(or(sql`${menuItems.tags} @> '{"isDrink":true}'::jsonb`, itemHasDiscoveryTag("drinks"))!);
  if (productFilters.popular) conditions.push(sql`${menuItems.tags} @> '{"isPopular":true}'::jsonb`);
  if (productFilters.isNew) conditions.push(sql`${menuItems.tags} @> '{"isNew":true}'::jsonb`);
  if (productFilters.featured) conditions.push(eq(menuItems.isFeatured, true));

  if (filters.search.length >= 2) {
    const pattern = `%${escapeLike(filters.search)}%`;
    const discoveredTags = discoveryTagsFromSearch(filters.search);
    const keywordMatches = filters.search.toLowerCase().includes("spic") ? sql`${menuItems.tags} @> '{"isSpicy":true}'::jsonb`
      : /\b(veg|vegetarian)\b/i.test(filters.search) ? sql`${menuItems.tags} @> '{"isVeg":true}'::jsonb`
      : filters.search.toLowerCase().includes("sweet") ? sql`${menuItems.tags} @> '{"isSweet":true}'::jsonb`
      : /\b(drink|drinks|beverage)\b/i.test(filters.search) ? sql`${menuItems.tags} @> '{"isDrink":true}'::jsonb`
      : filters.search.toLowerCase().includes("popular") ? sql`${menuItems.tags} @> '{"isPopular":true}'::jsonb`
      : filters.search.toLowerCase().includes("new") ? sql`${menuItems.tags} @> '{"isNew":true}'::jsonb`
      : sql`false`;
    const taxonomyMatches = discoveredTags.length > 0
      ? or(...discoveredTags.flatMap((tag) => [itemHasDiscoveryTag(tag), restaurantHasDiscoveryTag(tag)]))
      : undefined;
    conditions.push(or(
      ilike(menuItems.name, pattern),
      ilike(menuItems.description, pattern),
      ilike(restaurants.name, pattern),
      ilike(categories.name, pattern),
      keywordMatches,
      taxonomyMatches,
    )!);
  }

  if (filters.tags.length > 0) {
    const categoryTag = sql<string>`lower(regexp_replace(trim(${categories.name}), '[^a-zA-Z0-9]+', '-', 'g'))`;
    conditions.push(inArray(categoryTag, filters.tags));
  }
  const fulfillment = filters.smartFilters.fulfillment;
  const servicePredicates = [
    fulfillment.delivery ? sql`${restaurants.features}->>'delivery' = 'true'` : null,
    fulfillment.pickup ? sql`${restaurants.features}->>'pickup' = 'true'` : null,
    fulfillment.dineIn ? sql`${restaurants.features}->>'dineIn' = 'true'` : null,
  ].filter((predicate): predicate is Exclude<typeof predicate, null> => predicate !== null);
  if (servicePredicates.length > 0) conditions.push(or(...servicePredicates)!);

  const nearMe = filters.smartFilters.location.nearMe
    && filters.smartFilters.location.latitude !== undefined
    && filters.smartFilters.location.longitude !== undefined;
  const distanceExpression = nearMe
    ? sql<number>`coalesce(6371 * 2 * asin(sqrt(least(1, greatest(0,
        power(sin(radians(${restaurants.latitude}::double precision - ${filters.smartFilters.location.latitude}) / 2), 2)
        + cos(radians(${filters.smartFilters.location.latitude})) * cos(radians(${restaurants.latitude}::double precision))
        * power(sin(radians(${restaurants.longitude}::double precision - ${filters.smartFilters.location.longitude}) / 2), 2)
      )))), 99999)`
    : undefined;

  const cursor = decodeCursor(filters.cursor);
  if (cursor) conditions.push(cursorCondition(filters.sort, cursor, nearMe, distanceExpression)!);

  const rating = sql<number | null>`"city_menu_item_ratings"."rating"`;
  const reviewCount = sql<number>`coalesce("city_menu_item_ratings"."review_count", 0)`;
  const featured = sql<boolean>`coalesce(${menuItems.isFeatured}, false)`;
  const candidateLimit = filters.smartFilters.availability.openNow
    ? Math.min(Math.max(filters.limit * 4, 48), 96)
    : filters.limit;
  const rows = await db.select({
    id: menuItems.id,
    name: menuItems.name,
    tags: menuItems.tags,
    description: menuItems.description,
    imageUrl: menuItems.imageUrl,
    basePrice: menuItems.basePrice,
    categoryName: categories.name,
    categoryTag: sql<string>`lower(regexp_replace(trim(${categories.name}), '[^a-zA-Z0-9]+', '-', 'g'))`,
    restaurantId: restaurants.id,
    restaurantName: restaurants.name,
    restaurantSlug: restaurants.slug,
    citySlug: restaurants.citySlug,
    isFeatured: featured,
    rating,
    reviewCount,
    variantCount: sql<number>`coalesce("city_menu_variant_stats"."variant_count", 0)`,
    availableVariantCount: sql<number>`coalesce("city_menu_variant_stats"."available_variant_count", 0)`,
    minimumVariantPrice: sql<number | null>`"city_menu_variant_stats"."minimum_price"`,
    addOnCount: sql<number>`coalesce("city_menu_addon_stats"."add_on_count", 0)`,
    features: restaurants.features,
    distanceKm: distanceExpression ?? sql<number | null>`null`,
  }).from(menuItems)
    .innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId))
    .innerJoin(categories, eq(categories.id, menuItems.categoryId))
    .leftJoin(ratingStats, eq(ratingStats.menuItemId, menuItems.id))
    .leftJoin(variantStats, eq(variantStats.menuItemId, menuItems.id))
    .leftJoin(addOnStats, eq(addOnStats.menuItemId, menuItems.id))
    .where(and(...conditions))
    .orderBy(...(distanceExpression && filters.sort === "recommended"
      ? [asc(distanceExpression), desc(featured), desc(sql`coalesce("city_menu_item_ratings"."rating", 0)`), desc(sql`coalesce("city_menu_item_ratings"."review_count", 0)`), asc(menuItems.id)]
      : distanceExpression
        ? [desc(sql`coalesce("city_menu_item_ratings"."rating", 0)`), desc(sql`coalesce("city_menu_item_ratings"."review_count", 0)`), asc(distanceExpression), asc(menuItems.id)]
        : [
          ...(filters.sort === "recommended" ? [desc(featured)] : []),
          desc(sql`coalesce("city_menu_item_ratings"."rating", 0)`),
          desc(sql`coalesce("city_menu_item_ratings"."review_count", 0)`),
          asc(menuItems.id),
        ]))
    .limit(candidateLimit + 1);

  const hasMoreCandidates = rows.length > candidateLimit;
  const candidateRows = rows.slice(0, candidateLimit);
  const availability = await getBatchStoreAvailability(
    [...new Map(candidateRows.map((row) => [row.restaurantId, { id: row.restaurantId, isActive: true }])).values()],
  );

  const items = candidateRows.map((row) => {
    const state = availability.get(row.restaurantId) ?? { isOpen: false, isPaused: false };
    const canDeliver = row.features.delivery;
    const canPickup = row.features.pickup;
    // City catalog cards have no verified table context, so dine-in alone must
    // never enable the normal add-to-cart flow.
    const canOrder = state.isOpen && !state.isPaused && row.features.onlineStore && (canDeliver || canPickup);
    const openVariants = Number(row.variantCount) > 0;
    const displayPrice = openVariants ? (row.minimumVariantPrice === null ? null : Number(row.minimumVariantPrice)) : Number(row.basePrice);
    return {
      id: row.id,
      name: row.name,
      imageUrl: row.imageUrl,
      basePrice: Number(row.basePrice),
      displayPrice,
      displayPriceFrom: openVariants,
      hasCustomization: Number(row.availableVariantCount) > 0 || Number(row.addOnCount) > 0,
      description: row.description,
      categoryName: row.categoryName,
      tags: [row.categoryTag, ...Object.entries(row.tags ?? {}).flatMap(([key, enabled]) => {
        if (!enabled) return [];
        if (key === "isSpicy") return ["spicy"];
        if (key === "isVeg") return ["vegetarian"];
        if (key === "isNew") return ["new"];
        if (key === "isPopular") return ["popular"];
        if (key === "isSweet") return ["sweet"];
        if (key === "isDrink") return ["drinks"];
        return [];
      })],
      rating: row.rating === null ? null : Number(row.rating),
      reviewCount: Number(row.reviewCount),
      restaurantId: row.restaurantId,
      restaurantName: row.restaurantName,
      restaurantSlug: row.restaurantSlug,
      citySlug: row.citySlug,
      isOpen: state.isOpen,
      isPaused: state.isPaused,
      canOrder,
      dineInOnly: row.features.dineIn && !row.features.delivery && !row.features.pickup,
      isAvailable: displayPrice !== null,
    };
  });

  const visible = filters.smartFilters.availability.openNow ? items.filter((item) => item.isOpen) : items;
  const pageItems = visible.slice(0, filters.limit);
  // With Open now enabled, scan a bounded batch and cursor past every checked row
  // when that batch contains fewer than a full page of open restaurants.
  const lastRow = visible.length > filters.limit
    ? candidateRows[items.indexOf(visible[filters.limit - 1]!)]
    : hasMoreCandidates
      ? candidateRows.at(-1)
      : candidateRows.at(-1);
  const hasMore = visible.length > filters.limit || hasMoreCandidates;
  const nextCursor = hasMore && lastRow ? encodeCursor({
    id: lastRow.id,
    featured: Boolean(lastRow.isFeatured),
    rating: Number(lastRow.rating ?? 0),
    reviewCount: Number(lastRow.reviewCount),
    ...(nearMe && lastRow.distanceKm !== null ? { distance: Number(lastRow.distanceKm) } : {}),
  }) : null;

  return { items: pageItems, nextCursor, hasMore, totalShown: pageItems.length };
}

async function cachedCityCatalog(filters: CityMenuFilters): Promise<CityMenuPageResult> {
  const cacheKey = JSON.stringify(filters);
  const load = unstable_cache(
    () => queryCityCatalog(filters),
    ["public-city-menu-page-v1", cacheKey],
    { revalidate: 30, tags: [`public-city-menu-${filters.citySlug}`] },
  );
  if (filters.smartFilters.availability.openNow || (filters.smartFilters.location.nearMe && filters.smartFilters.location.latitude !== undefined)) return queryCityCatalog(filters);
  return load();
}

/** Server-backed city catalog. Inputs are normalized and capped before querying. */
export async function getCityMenuPage(input: unknown): Promise<CityMenuPageResult> {
  const parsed = filtersSchema.safeParse(input);
  if (!parsed.success) return { items: [], nextCursor: null, hasMore: false, totalShown: 0 };
  const filters = parsed.data;
  return cachedCityCatalog(filters);
}

/** City navigation contains restaurant-owned menu categories only. */
async function queryCityMenuTags(citySlug: string): Promise<CityMenuTag[]> {
  const result = await db.execute(sql`
    SELECT lower(regexp_replace(trim(c.name), '[^a-zA-Z0-9]+', '-', 'g')) AS tag,
           min(initcap(c.name)) AS label,
           count(DISTINCT mi.id)::int AS count
    FROM menu_items mi
    INNER JOIN restaurants r ON r.id = mi.restaurant_id
    INNER JOIN categories c ON c.id = mi.category_id AND c.restaurant_id = mi.restaurant_id
    WHERE r.city_slug = ${citySlug}
      AND r.is_active = true
      AND mi.is_available = true
      AND mi.is_archived = false
      AND c.is_active = true
      AND c.is_archived = false
    GROUP BY lower(regexp_replace(trim(c.name), '[^a-zA-Z0-9]+', '-', 'g'))
    ORDER BY count(DISTINCT mi.id) DESC, min(c.name) ASC
    LIMIT 12
  `);
  return result.rows.flatMap((row) => {
    const value = row.tag;
    const label = row.label;
    const count = Number(row.count);
    return typeof value === "string" && typeof label === "string" && Number.isFinite(count)
      ? [{ value, label, count }]
      : [];
  });
}

async function queryCityMenuSmartOptions(citySlug: string): Promise<CityMenuSmartOptions> {
  const [row] = await db.select({
    spicy: sql<number>`count(*) filter (where ${menuItems.tags}->>'isSpicy' = 'true')::int`,
    sweet: sql<number>`count(*) filter (where ${menuItems.tags}->>'isSweet' = 'true')::int`,
    vegetarian: sql<number>`count(*) filter (where ${menuItems.tags}->>'isVeg' = 'true')::int`,
    drinks: sql<number>`count(*) filter (where ${menuItems.tags}->>'isDrink' = 'true')::int`,
    popular: sql<number>`count(*) filter (where ${menuItems.tags}->>'isPopular' = 'true')::int`,
    isNew: sql<number>`count(*) filter (where ${menuItems.tags}->>'isNew' = 'true')::int`,
    featured: sql<number>`count(*) filter (where ${menuItems.isFeatured} = true)::int`,
  }).from(menuItems)
    .innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId))
    .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId)))
    .where(and(
      eq(restaurants.citySlug, citySlug), eq(restaurants.isActive, true),
      eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false),
      eq(categories.isActive, true), eq(categories.isArchived, false),
    ));
  return {
    spicy: Number(row?.spicy ?? 0) > 0,
    sweet: Number(row?.sweet ?? 0) > 0,
    vegetarian: Number(row?.vegetarian ?? 0) > 0,
    drinks: Number(row?.drinks ?? 0) > 0,
    featured: Number(row?.featured ?? 0) > 0,
    popular: Number(row?.popular ?? 0) > 0,
    isNew: Number(row?.isNew ?? 0) > 0,
  };
}

export async function getCityMenuSmartOptions(citySlug: string): Promise<CityMenuSmartOptions> {
  const parsedCity = z.string().trim().min(1).max(100).safeParse(citySlug);
  if (!parsedCity.success) return { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false };
  const normalizedCity = parsedCity.data.toLowerCase();
  const load = unstable_cache(
    () => queryCityMenuSmartOptions(normalizedCity),
    ["public-city-menu-smart-options-v1", normalizedCity],
    { revalidate: 300, tags: [`public-city-menu-${normalizedCity}`] },
  );
  return load();
}

export async function getCityMenuTags(citySlug: string): Promise<CityMenuTag[]> {
  const parsedCity = z.string().trim().min(1).max(100).safeParse(citySlug);
  if (!parsedCity.success) return [];
  const normalizedCity = parsedCity.data.toLowerCase();
  const load = unstable_cache(
    () => queryCityMenuTags(normalizedCity),
    ["public-city-menu-tags-v1", normalizedCity],
    { revalidate: 300, tags: [`public-city-menu-${normalizedCity}`] },
  );
  return load();
}

const detailInputSchema = z.object({ citySlug: z.string().trim().min(1).max(100), restaurantSlug: z.string().trim().min(1).max(150), itemId: z.string().uuid() });
const reviewInputSchema = detailInputSchema.extend({ page: z.number().int().min(0).max(199).default(0) });

function publicReviewName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (!trimmed || /[@\d]/.test(trimmed)) return "Customer";
  const [first = "Customer", ...rest] = trimmed.split(" ");
  return rest.length ? `${first} ${rest[0]?.slice(0, 1) ?? ""}.` : first;
}

async function queryProductReviews(restaurantId: string, itemId: string, page: number) {
  const rows = await db.select({
    id: reviews.id,
    customerName: reviews.customerName,
    rating: reviews.rating,
    comment: reviews.comment,
    createdAt: reviews.createdAt,
  }).from(reviews)
    .innerJoin(menuItems, eq(menuItems.id, reviews.menuItemId))
    .where(and(
      eq(reviews.menuItemId, itemId),
      eq(menuItems.restaurantId, restaurantId),
      eq(menuItems.isAvailable, true),
      eq(menuItems.isArchived, false),
      eq(reviews.verifiedPurchase, true),
      await isPubliclyVisibleReview(reviews.id),
      sql`${reviews.rating} between 1 and 5`,
    ))
    .orderBy(desc(reviews.createdAt), desc(reviews.id))
    .limit(6)
    .offset(page * 5);

  return {
    items: rows.slice(0, 5).map((review) => ({
      id: review.id,
      customerName: publicReviewName(review.customerName),
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt?.toISOString() ?? null,
    })),
    hasMore: rows.length > 5,
  };
}

/** Load another small, public-safe review page for a tenant-verified item. */
export async function getCityMenuReviews(input: unknown) {
  const parsed = reviewInputSchema.safeParse(input);
  if (!parsed.success) return { items: [], hasMore: false };
  const tenant = await resolvePublicRestaurantTenant(parsed.data.citySlug.toLowerCase(), parsed.data.restaurantSlug);
  if (!tenant) return { items: [], hasMore: false };
  return queryProductReviews(tenant.restaurantId, parsed.data.itemId, parsed.data.page);
}

/** Resolve the route tenant first, then read customization for one matching item only. */
export async function getCityMenuCustomization(input: unknown): Promise<CityMenuCustomization | null> {
  const parsed = detailInputSchema.safeParse(input);
  if (!parsed.success) return null;
  const { citySlug, restaurantSlug, itemId } = parsed.data;
  const tenant = await resolvePublicRestaurantTenant(citySlug.toLowerCase(), restaurantSlug);
  if (!tenant) return null;

  const [item] = await db.select({
    id: menuItems.id,
    restaurantId: menuItems.restaurantId,
    name: menuItems.name,
    description: menuItems.description,
    imageUrl: menuItems.imageUrl,
    basePrice: menuItems.basePrice,
    tags: menuItems.tags,
    categoryId: categories.id,
    categoryName: categories.name,
  }).from(menuItems)
    .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId)))
    .where(and(
      eq(menuItems.id, itemId), eq(menuItems.restaurantId, tenant.restaurantId),
      eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false),
      eq(categories.isActive, true), eq(categories.isArchived, false),
    ))
    .limit(1);
  if (!item) return null;

  const drinkStats = db.select({
    menuItemId: reviews.menuItemId,
    rating: sql<number>`avg(${reviews.rating})::real`.as("rating"),
    reviewCount: sql<number>`count(*)::int`.as("review_count"),
  }).from(reviews)
    .innerJoin(menuItems, eq(menuItems.id, reviews.menuItemId))
    .where(and(
      eq(menuItems.restaurantId, tenant.restaurantId),
      eq(menuItems.isAvailable, true),
      eq(menuItems.isArchived, false),
      await isPubliclyVisibleReview(reviews.id),
      sql`${reviews.rating} between 1 and 5`,
    ))
    .groupBy(reviews.menuItemId)
    .as("drink_recommendation_stats");
  const recommendationVariantStats = db.select({
    menuItemId: itemVariants.menuItemId,
    configuredCount: sql<number>`count(*) filter (where ${itemVariants.isArchived} = false)::int`.as("configured_count"),
    availableCount: sql<number>`count(*) filter (where ${itemVariants.isAvailable} = true and ${itemVariants.isArchived} = false)::int`.as("available_count"),
    minimumPrice: sql<number | null>`min(${itemVariants.price}) filter (where ${itemVariants.isAvailable} = true and ${itemVariants.isArchived} = false)`.as("minimum_price"),
  }).from(itemVariants)
    .innerJoin(menuItems, eq(menuItems.id, itemVariants.menuItemId))
    .where(eq(menuItems.restaurantId, tenant.restaurantId))
    .groupBy(itemVariants.menuItemId)
    .as("product_recommendation_variants");

  const [variants, addOns, ratingRows, reviewPage, recommendations, drinks] = await Promise.all([
    db.select({ id: itemVariants.id, name: itemVariants.name, price: itemVariants.price })
      .from(itemVariants).where(and(eq(itemVariants.menuItemId, item.id), eq(itemVariants.isAvailable, true), eq(itemVariants.isArchived, false)))
      .orderBy(asc(itemVariants.price), asc(itemVariants.id)),
    db.select({ id: itemAddOns.id, name: itemAddOns.name, price: itemAddOns.price })
      .from(itemAddOns).where(and(eq(itemAddOns.menuItemId, item.id), eq(itemAddOns.isAvailable, true), eq(itemAddOns.isArchived, false)))
      .orderBy(asc(itemAddOns.name), asc(itemAddOns.id)),
    db.select({
      rating: sql<number | null>`round(avg(${reviews.rating})::numeric, 1)::real`,
      reviewCount: sql<number>`count(*)::int`,
    }).from(reviews).where(and(eq(reviews.menuItemId, item.id), eq(reviews.verifiedPurchase, true), await isPubliclyVisibleReview(reviews.id), sql`${reviews.rating} between 1 and 5`)),
    queryProductReviews(tenant.restaurantId, item.id, 0),
    (async () => {
      const stats = db.select({
        menuItemId: reviews.menuItemId,
        rating: sql<number>`avg(${reviews.rating})::real`.as("rating"),
        reviewCount: sql<number>`count(*)::int`.as("review_count"),
      }).from(reviews)
        .innerJoin(menuItems, eq(menuItems.id, reviews.menuItemId))
        .where(and(eq(menuItems.restaurantId, tenant.restaurantId), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(reviews.verifiedPurchase, true), await isPubliclyVisibleReview(reviews.id), sql`${reviews.rating} between 1 and 5`))
        .groupBy(reviews.menuItemId)
        .as("product_recommendation_stats");
      const rows = await db.select({
        id: menuItems.id,
        name: menuItems.name,
        imageUrl: menuItems.imageUrl,
        basePrice: menuItems.basePrice,
        displayPrice: sql<number>`coalesce(${recommendationVariantStats.minimumPrice}, ${menuItems.basePrice})`,
        displayPriceFrom: sql<boolean>`coalesce(${recommendationVariantStats.availableCount}, 0) > 1`,
        isFeatured: menuItems.isFeatured,
        isDrink: sql<boolean>`coalesce(${menuItems.tags}->>'isDrink', 'false') = 'true'`,
        categoryId: menuItems.categoryId,
        categoryName: categories.name,
        rating: sql<number | null>`"product_recommendation_stats"."rating"`,
        reviewCount: sql<number>`coalesce("product_recommendation_stats"."review_count", 0)`,
      }).from(menuItems)
        .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId)))
        .leftJoin(stats, eq(stats.menuItemId, menuItems.id))
        .leftJoin(recommendationVariantStats, eq(recommendationVariantStats.menuItemId, menuItems.id))
        .where(and(
          eq(menuItems.restaurantId, tenant.restaurantId), ne(menuItems.id, item.id),
          eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false),
          eq(categories.isActive, true), eq(categories.isArchived, false),
          sql`coalesce(${menuItems.tags}->>'isDrink', 'false') <> 'true'`,
          or(isNull(recommendationVariantStats.menuItemId), eq(recommendationVariantStats.configuredCount, 0), gt(recommendationVariantStats.availableCount, 0)),
        ))
        .orderBy(sql`case when ${menuItems.categoryId} = ${item.categoryId} then 0 else 1 end`, desc(sql`coalesce("product_recommendation_stats"."rating", 0)`), desc(sql`coalesce("product_recommendation_stats"."review_count", 0)`), desc(menuItems.isFeatured), asc(menuItems.id))
        .limit(24);
      return rows;
    })(),
    !canShowDrinkUpsell({ isSweet: item.tags?.isSweet, isDrink: item.tags?.isDrink })
      ? Promise.resolve([])
      : (async () => {
          try {
          const rows = await db.select({
            id: menuItems.id,
            name: menuItems.name,
            imageUrl: menuItems.imageUrl,
            basePrice: menuItems.basePrice,
            displayPrice: sql<number>`coalesce(${recommendationVariantStats.minimumPrice}, ${menuItems.basePrice})`,
            displayPriceFrom: sql<boolean>`coalesce(${recommendationVariantStats.availableCount}, 0) > 1`,
            hasVariants: sql<boolean>`coalesce(${recommendationVariantStats.configuredCount}, 0) > 0`,
            categoryName: categories.name,
            isFeatured: menuItems.isFeatured,
            rating: drinkStats.rating,
            reviewCount: sql<number>`coalesce(${drinkStats.reviewCount}, 0)`,
          }).from(menuItems)
            .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId)))
            .leftJoin(drinkStats, eq(drinkStats.menuItemId, menuItems.id))
            .leftJoin(recommendationVariantStats, eq(recommendationVariantStats.menuItemId, menuItems.id))
            .where(and(
              eq(menuItems.restaurantId, tenant.restaurantId), ne(menuItems.id, item.id),
              eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false),
              eq(categories.isActive, true), eq(categories.isArchived, false),
              or(isNull(recommendationVariantStats.menuItemId), eq(recommendationVariantStats.configuredCount, 0), gt(recommendationVariantStats.availableCount, 0)),
              sql`${menuItems.tags}->>'isDrink' = 'true'`,
            ))
            .orderBy(asc(categories.sortOrder), asc(menuItems.name), asc(menuItems.id))
            .limit(5);
          return rows;
          } catch {
            // These are optional suggestions; a failure must not block ordering the main item.
            console.error("[storefront product detail] optional drink query failed");
            return [];
          }
        })(),
  ]);

  let drinkVariantQuerySucceeded = true;
  const drinkVariants = drinks.length > 0
    ? await db.select({ menuItemId: itemVariants.menuItemId, id: itemVariants.id, name: itemVariants.name, price: itemVariants.price })
      .from(itemVariants)
      .where(and(inArray(itemVariants.menuItemId, drinks.map((drink) => drink.id)), eq(itemVariants.isAvailable, true), eq(itemVariants.isArchived, false)))
      .orderBy(asc(itemVariants.price), asc(itemVariants.id))
      .catch(() => {
        drinkVariantQuerySucceeded = false;
        console.error("[storefront product detail] optional drink variants query failed");
        return [];
      })
    : [];
  const drinkVariantsByItem = new Map<string, { id: string; name: string; price: number }[]>();
  for (const drinkVariant of drinkVariants) {
    const itemVariantsForDrink = drinkVariantsByItem.get(drinkVariant.menuItemId) ?? [];
    itemVariantsForDrink.push({ id: drinkVariant.id, name: drinkVariant.name, price: Number(drinkVariant.price) });
    drinkVariantsByItem.set(drinkVariant.menuItemId, itemVariantsForDrink);
  }

  return {
    id: item.id,
    restaurantId: tenant.restaurantId,
    restaurantName: tenant.restaurantName,
    restaurantSlug: tenant.restaurantSlug,
    citySlug: tenant.citySlug,
    name: item.name,
    description: item.description ?? "",
    imageUrl: item.imageUrl ?? "",
    price: Number(item.basePrice),
    categoryName: item.categoryName,
    rating: ratingRows[0]?.rating === null || ratingRows[0]?.rating === undefined ? null : Number(ratingRows[0].rating),
    reviewCount: Number(ratingRows[0]?.reviewCount ?? 0),
    tags: { isSweet: item.tags?.isSweet === true, isDrink: item.tags?.isDrink === true },
    variants: variants.map((variant) => ({ ...variant, price: Number(variant.price) })),
    addOns: addOns.map((addOn) => ({ ...addOn, price: Number(addOn.price) })),
    drinks: drinks.filter((drink) => drinkVariantQuerySucceeded || !drink.hasVariants).map((drink) => ({
      id: drink.id, name: drink.name, imageUrl: drink.imageUrl, price: Number(drink.displayPrice),
      displayPriceFrom: drink.displayPriceFrom, rating: drink.rating === null ? null : Number(drink.rating),
      reviewCount: Number(drink.reviewCount), isDrink: true, hasVariants: drink.hasVariants, categoryName: drink.categoryName,
      variants: drinkVariantsByItem.get(drink.id) ?? [],
    })),
    recommendations: recommendations.filter((candidate) => !candidate.isDrink).slice(0, 6).map((candidate) => ({
      id: candidate.id, name: candidate.name, imageUrl: candidate.imageUrl, price: Number(candidate.displayPrice),
      displayPriceFrom: candidate.displayPriceFrom, rating: candidate.rating === null ? null : Number(candidate.rating),
      reviewCount: Number(candidate.reviewCount), isDrink: candidate.isDrink, categoryName: candidate.categoryName,
    })),
    reviews: reviewPage.items,
    hasMoreReviews: reviewPage.hasMore,
  };
}
