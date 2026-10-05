"use server";

import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, gte, gt, ilike, inArray, isNull, lte, or, sql, type SQLWrapper } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/database/db";
import { dealSlots, deals, itemVariants, menuItems, restaurants } from "@/database/schema";
import { getBatchStoreAvailability } from "@/lib/storefront/store-availability";
import { resolvePublicRestaurantTenant } from "@/lib/storefront/resolve-public-restaurant-tenant";
import { CITY_DEALS_MAX_PAGE_SIZE, CITY_DEALS_PAGE_SIZE, type CityDealDetail, type CityDealSlot, type CityDealsFilters, type CityDealsPageResult, type CityDealsSmartOptions } from "@/lib/storefront/city-deals-types";
import type { CityMenuSmartFilters } from "@/lib/storefront/city-menu-types";

const smartFiltersSchema = z.object({
  product: z.object({ spicy: z.boolean().default(false), sweet: z.boolean().default(false), vegetarian: z.boolean().default(false), drinks: z.boolean().default(false), featured: z.boolean().default(false), popular: z.boolean().default(false), isNew: z.boolean().default(false) }),
  fulfillment: z.object({ delivery: z.boolean().default(false), pickup: z.boolean().default(false), dineIn: z.boolean().default(false) }),
  availability: z.object({ openNow: z.boolean().default(false) }),
  location: z.object({ nearMe: z.boolean().default(false), latitude: z.number().finite().min(-90).max(90).optional(), longitude: z.number().finite().min(-180).max(180).optional() }),
}).superRefine((value, context) => {
  if ((value.location.latitude === undefined) !== (value.location.longitude === undefined)) context.addIssue({ code: "custom", path: ["location"], message: "Both coordinates are required." });
});

const filtersSchema = z.object({
  citySlug: z.string().trim().min(1).max(100), search: z.string().trim().max(100).default(""),
  restaurantSlug: z.string().trim().min(1).max(150).optional(),
  ids: z.array(z.string().uuid()).max(24).optional(),
  types: z.array(z.enum(["combo", "event"])).max(2).default([]), smartFilters: smartFiltersSchema,
  cursor: z.string().max(300).nullable().default(null), limit: z.number().int().positive().default(CITY_DEALS_PAGE_SIZE),
}).transform((value): CityDealsFilters => ({
  ...value, citySlug: value.citySlug.toLowerCase(), restaurantSlug: value.restaurantSlug?.trim().toLowerCase(), search: value.search.trim().slice(0, 100),
  types: [...new Set(value.types)], limit: Math.min(value.limit, CITY_DEALS_MAX_PAGE_SIZE),
  smartFilters: value.smartFilters.location.nearMe ? value.smartFilters : { ...value.smartFilters, location: { nearMe: false } },
}));

const detailInputSchema = z.object({ citySlug: z.string().trim().min(1).max(100), restaurantSlug: z.string().trim().min(1).max(150), dealId: z.string().uuid() });
const choicesInputSchema = detailInputSchema.extend({ slotId: z.string().uuid(), offset: z.number().int().min(0).max(10000).default(0), search: z.string().trim().max(80).default("") });

interface DealCursor { createdAt: string; id: string; distance?: number }
function decodeCursor(value: string | null): DealCursor | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    const result = z.object({ createdAt: z.string().datetime(), id: z.string().uuid(), distance: z.number().finite().nonnegative().optional() }).safeParse(parsed);
    return result.success ? result.data : null;
  } catch { return null; }
}
function encodeCursor(value: DealCursor): string { return Buffer.from(JSON.stringify(value)).toString("base64url"); }
function escapeLike(value: string): string { return value.replace(/[\\%_]/g, "\\$&"); }

const activeVariant = (slotName: SQLWrapper | string) => sql`exists (
  select 1 from item_variants iv where iv.menu_item_id = ${menuItems.id}
  and iv.is_available = true and iv.is_archived = false
  and lower(trim(iv.name)) = lower(trim(${slotName}))
)`;
const hasAvailableVariant = sql`exists (select 1 from item_variants iv where iv.menu_item_id = ${menuItems.id} and iv.is_available = true and iv.is_archived = false)`;
const hasAnyVariant = sql`exists (select 1 from item_variants iv where iv.menu_item_id = ${menuItems.id} and iv.is_archived = false)`;
const activeCategory = sql`exists (select 1 from categories c where c.id = ${menuItems.categoryId} and c.restaurant_id = ${menuItems.restaurantId} and c.is_active = true and c.is_archived = false)`;

function menuCandidateJoinCondition() {
  return and(
    eq(menuItems.restaurantId, deals.restaurantId), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), activeCategory,
    or(
      and(sql`${dealSlots.menuItemId} is not null`, eq(menuItems.id, dealSlots.menuItemId)),
      and(sql`${dealSlots.categoryId} is not null`, eq(menuItems.categoryId, dealSlots.categoryId)),
    ),
    or(
      and(sql`${dealSlots.requiredVariantName} is not null`, activeVariant(dealSlots.requiredVariantName)),
      and(isNull(dealSlots.requiredVariantName), or(sql`not ${hasAnyVariant}`, hasAvailableVariant)),
    ),
  );
}

function selectedProductCondition(filters: CityMenuSmartFilters) {
  const product = filters.product;
  const predicates = [
    product.spicy ? sql`${menuItems.tags} @> '{"isSpicy":true}'::jsonb` : null,
    product.sweet ? sql`${menuItems.tags} @> '{"isSweet":true}'::jsonb` : null,
    product.vegetarian ? sql`${menuItems.tags} @> '{"isVeg":true}'::jsonb` : null,
    product.drinks ? sql`${menuItems.tags} @> '{"isDrink":true}'::jsonb` : null,
    product.featured ? eq(menuItems.isFeatured, true) : null,
    product.popular ? sql`${menuItems.tags} @> '{"isPopular":true}'::jsonb` : null,
    product.isNew ? sql`${menuItems.tags} @> '{"isNew":true}'::jsonb` : null,
  ].filter((predicate): predicate is Exclude<typeof predicate, null> => predicate !== null);
  return predicates.length ? and(...predicates) : undefined;
}

async function querySatisfiableSlots(dealIds: string[], filters: CityMenuSmartFilters) {
  if (!dealIds.length) return new Map<string, { valid: boolean; matchesFoodIntent: boolean; composition: string; comparableValue: number | null }>();
  const productMatch = selectedProductCondition(filters);
  const rows = await db.select({
    dealId: dealSlots.dealId,
    slotId: dealSlots.id,
    slotName: dealSlots.slotName,
    quantity: dealSlots.quantity,
    fallbackDisplayName: dealSlots.fallbackDisplayName,
    textValid: sql<boolean>`((${dealSlots.isTextOnly} = true or (${dealSlots.menuItemId} is null and ${dealSlots.categoryId} is null)) and ${dealSlots.fallbackDisplayName} is not null and ${dealSlots.fallbackUnitPrice} is not null)`,
    comparableUnitPrice: sql<number | null>`case
      when ${dealSlots.isTextOnly} = true or (${dealSlots.menuItemId} is null and ${dealSlots.categoryId} is null) then ${dealSlots.fallbackUnitPrice}
      when ${dealSlots.menuItemId} is not null and ${dealSlots.requiredVariantName} is not null then (
        select min(iv.price) from item_variants iv where iv.menu_item_id = ${dealSlots.menuItemId}
          and iv.is_available = true and iv.is_archived = false
          and lower(trim(iv.name)) = lower(trim(${dealSlots.requiredVariantName}))
      )
      when ${dealSlots.menuItemId} is not null and ${dealSlots.requiredVariantName} is null
        and not exists (select 1 from item_variants iv where iv.menu_item_id = ${dealSlots.menuItemId} and iv.is_archived = false)
        then max(${menuItems.basePrice})
      else null end`,
    candidates: sql<number>`count(distinct ${menuItems.id})::int`,
    matchingCandidates: productMatch ? sql<number>`count(distinct ${menuItems.id}) filter (where ${productMatch})::int` : sql<number>`0`,
  }).from(dealSlots)
    .innerJoin(deals, eq(deals.id, dealSlots.dealId))
    .leftJoin(menuItems, menuCandidateJoinCondition())
    .where(inArray(dealSlots.dealId, dealIds))
    .groupBy(dealSlots.id, dealSlots.dealId, dealSlots.slotName, dealSlots.quantity, dealSlots.isTextOnly, dealSlots.fallbackDisplayName, dealSlots.fallbackUnitPrice, dealSlots.menuItemId, dealSlots.categoryId, dealSlots.requiredVariantName);
  const byDeal = new Map<string, Array<{ valid: boolean; matching: boolean; label: string; comparableUnitPrice: number | null; quantity: number }>>();
  for (const row of rows) {
    const entries = byDeal.get(row.dealId) ?? [];
    entries.push({ valid: row.textValid || Number(row.candidates) > 0, matching: Number(row.matchingCandidates) > 0, label: `${row.quantity} × ${row.fallbackDisplayName ?? row.slotName}`, comparableUnitPrice: row.comparableUnitPrice === null ? null : Number(row.comparableUnitPrice), quantity: Number(row.quantity) });
    byDeal.set(row.dealId, entries);
  }
  for (const id of dealIds) if (!byDeal.has(id)) byDeal.set(id, []);
  return new Map([...byDeal].map(([id, slots]) => [id, {
    valid: slots.every((slot) => slot.valid),
    matchesFoodIntent: !productMatch || slots.some((slot) => slot.matching),
    composition: slots.map((slot) => slot.label).join(" + ") || "Special restaurant offer",
    comparableValue: slots.length > 0 && slots.every((slot) => slot.comparableUnitPrice !== null)
      ? slots.reduce((total, slot) => total + (slot.comparableUnitPrice ?? 0) * slot.quantity, 0)
      : null,
  }]));
}

async function queryCityDeals(filters: CityDealsFilters): Promise<CityDealsPageResult> {
  const conditions = [
    eq(restaurants.citySlug, filters.citySlug), eq(restaurants.isActive, true), eq(deals.isActive, true), eq(deals.isArchived, false),
    or(isNull(deals.validFrom), lte(deals.validFrom, new Date()))!,
    or(isNull(deals.validUntil), gte(deals.validUntil, new Date()))!,
  ];
  if (filters.restaurantSlug) conditions.push(eq(restaurants.slug, filters.restaurantSlug));
  if (filters.ids?.length) conditions.push(inArray(deals.id, filters.ids));
  if (filters.types.length) conditions.push(inArray(deals.dealType, filters.types));
  if (filters.search.length >= 2) {
    const pattern = `%${escapeLike(filters.search)}%`;
    const searchCondition = or(ilike(deals.name, pattern), ilike(deals.description, pattern), ilike(restaurants.name, pattern), ilike(deals.eventLabel, pattern));
    if (searchCondition) conditions.push(searchCondition);
  }
  const fulfillment = filters.smartFilters.fulfillment;
  const serviceConditions = [
    fulfillment.delivery ? sql`${restaurants.features}->>'delivery' = 'true'` : null,
    fulfillment.pickup ? sql`${restaurants.features}->>'pickup' = 'true'` : null,
    fulfillment.dineIn ? sql`${restaurants.features}->>'dineIn' = 'true'` : null,
  ].filter((condition): condition is Exclude<typeof condition, null> => condition !== null);
  if (serviceConditions.length) {
    const serviceCondition = or(...serviceConditions);
    if (serviceCondition) conditions.push(serviceCondition);
  }
  const near = filters.smartFilters.location.nearMe && filters.smartFilters.location.latitude !== undefined && filters.smartFilters.location.longitude !== undefined;
  const distance = near ? sql<number>`6371 * 2 * asin(sqrt(least(1, greatest(0,
    power(sin(radians(${restaurants.latitude}::double precision - ${filters.smartFilters.location.latitude}) / 2), 2)
    + cos(radians(${filters.smartFilters.location.latitude})) * cos(radians(${restaurants.latitude}::double precision))
    * power(sin(radians(${restaurants.longitude}::double precision - ${filters.smartFilters.location.longitude}) / 2), 2)
  ))))` : undefined;
  const cursor = decodeCursor(filters.cursor);
  if (cursor) {
    const createdAt = sql`coalesce(${deals.createdAt}, 'epoch'::timestamp)`;
    const cursorCondition = distance && cursor.distance !== undefined
      ? or(
        sql`${distance} > ${cursor.distance}`,
        and(sql`${distance} = ${cursor.distance}`, sql`${createdAt} < ${new Date(cursor.createdAt)}`),
        and(sql`${distance} = ${cursor.distance}`, sql`${createdAt} = ${new Date(cursor.createdAt)}`, gt(deals.id, cursor.id)),
      )
      : distance ? undefined : or(sql`${createdAt} < ${new Date(cursor.createdAt)}`, and(sql`${createdAt} = ${new Date(cursor.createdAt)}`, gt(deals.id, cursor.id)));
    if (cursorCondition) conditions.push(cursorCondition);
  }
  const batchLimit = Math.min(Math.max(filters.limit * 8, 40), 120);
  const rows = await db.select({
    id: deals.id, name: deals.name, description: deals.description, imageUrl: deals.imageUrl,
    dealType: deals.dealType, eventLabel: deals.eventLabel, originalPrice: deals.originalPrice,
    dealPrice: deals.dealPrice, validUntil: deals.validUntil, createdAt: deals.createdAt,
    restaurantId: restaurants.id, restaurantName: restaurants.name, restaurantSlug: restaurants.slug,
    citySlug: restaurants.citySlug, features: restaurants.features,
    distanceKm: distance ?? sql<number | null>`null`,
  }).from(deals).innerJoin(restaurants, eq(restaurants.id, deals.restaurantId))
    .where(and(...conditions))
    .orderBy(...(distance ? [asc(distance), desc(sql`coalesce(${deals.createdAt}, 'epoch'::timestamp)`), asc(deals.id)] : [desc(sql`coalesce(${deals.createdAt}, 'epoch'::timestamp)`), asc(deals.id)]))
    .limit(batchLimit + 1);
  const hasMoreCandidates = rows.length > batchLimit;
  const candidates = rows.slice(0, batchLimit);
  const satisfiable = await querySatisfiableSlots(candidates.map((row) => row.id), filters.smartFilters);
  const viable = candidates.filter((row) => satisfiable.get(row.id)?.valid && satisfiable.get(row.id)?.matchesFoodIntent);
  const availability = await getBatchStoreAvailability([...new Map(viable.map((row) => [row.restaurantId, { id: row.restaurantId, isActive: true }])).values()]);
  const projected = viable.map((row) => {
    const state = availability.get(row.restaurantId) ?? { isOpen: false, isPaused: false };
    const services = row.features.delivery || row.features.pickup || row.features.dineIn;
    const composition = satisfiable.get(row.id)?.composition ?? "Special restaurant offer";
    return {
      id: row.id, name: row.name, description: row.description, imageUrl: row.imageUrl,
      dealType: row.dealType, eventLabel: row.eventLabel, originalPrice: Number(row.originalPrice),
      dealPrice: Number(row.dealPrice), savings: satisfiable.get(row.id)?.comparableValue === Number(row.originalPrice) && Number(row.originalPrice) > Number(row.dealPrice) ? Number(row.originalPrice) - Number(row.dealPrice) : null,
      validUntil: row.validUntil?.toISOString() ?? null, composition,
      restaurantId: row.restaurantId, restaurantName: row.restaurantName, restaurantSlug: row.restaurantSlug,
      citySlug: row.citySlug, isOpen: state.isOpen, canOrder: state.isOpen && row.features.onlineStore && services,
      createdAt: row.createdAt?.toISOString() ?? new Date(0).toISOString(), distanceKm: row.distanceKm === null ? null : Number(row.distanceKm),
    };
  }).filter((deal) => !filters.smartFilters.availability.openNow || deal.isOpen);
  const items = projected.slice(0, filters.limit).map((deal) => ({
    id: deal.id, name: deal.name, description: deal.description, imageUrl: deal.imageUrl,
    dealType: deal.dealType, eventLabel: deal.eventLabel, originalPrice: deal.originalPrice, dealPrice: deal.dealPrice,
    savings: deal.savings, validUntil: deal.validUntil, composition: deal.composition,
    restaurantId: deal.restaurantId, restaurantName: deal.restaurantName, restaurantSlug: deal.restaurantSlug,
    citySlug: deal.citySlug, isOpen: deal.isOpen, canOrder: deal.canOrder,
  }));
  const lastCandidate = candidates.at(-1);
  const lastVisible = projected.length > filters.limit ? projected[filters.limit - 1] : undefined;
  const cursorSource = lastVisible ? {
    createdAt: lastVisible.createdAt, id: lastVisible.id, distance: lastVisible.distanceKm ?? undefined,
  } : lastCandidate ? {
    createdAt: lastCandidate.createdAt?.toISOString() ?? new Date(0).toISOString(), id: lastCandidate.id,
    distance: lastCandidate.distanceKm === null ? undefined : Number(lastCandidate.distanceKm),
  } : undefined;
  const hasMore = projected.length > filters.limit || hasMoreCandidates;
  return { items, hasMore, nextCursor: hasMore && cursorSource ? encodeCursor({ createdAt: cursorSource.createdAt, id: cursorSource.id, ...(cursorSource.distance === undefined ? {} : { distance: cursorSource.distance }) }) : null };
}

function cachedCityDeals(filters: CityDealsFilters) {
  return unstable_cache(() => queryCityDeals(filters), ["public-city-deals-v1", JSON.stringify(filters)], { revalidate: 30, tags: [`public-city-deals-${filters.citySlug}`] })();
}

export async function getCityDealsPage(input: unknown): Promise<CityDealsPageResult> {
  const parsed = filtersSchema.safeParse(input);
  if (!parsed.success) return { items: [], nextCursor: null, hasMore: false };
  const filters = parsed.data;
  if (filters.smartFilters.availability.openNow || filters.smartFilters.location.nearMe) return queryCityDeals(filters);
  return cachedCityDeals(filters);
}

/** Resolve CMS-selected deal references through the same live eligibility and deal engine as the Deals page. */
export async function getCityDealsByIds(input: unknown): Promise<CityDealsPageResult> {
  const parsed = z.object({
    citySlug: z.string().trim().min(1).max(100), ids: z.array(z.string().uuid()).max(24),
    capability: z.enum(["all", "delivery", "pickup", "dine_in"]).default("all"),
  }).safeParse(input);
  if (!parsed.success || !parsed.data.ids.length) return { items: [], nextCursor: null, hasMore: false };
  const capability = parsed.data.capability;
  const filters: CityDealsFilters = {
    citySlug: parsed.data.citySlug.toLowerCase(), ids: parsed.data.ids, search: "", types: [], cursor: null, limit: parsed.data.ids.length,
    smartFilters: {
      product: { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false },
      fulfillment: { delivery: capability === "delivery", pickup: capability === "pickup", dineIn: capability === "dine_in" },
      availability: { openNow: false }, location: { nearMe: false },
    },
  };
  const result = await queryCityDeals(filters);
  const rank = new Map(parsed.data.ids.map((id, index) => [id, index]));
  return { ...result, items: result.items.sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER)) };
}

export async function getCityDealsSmartOptions(citySlug: string): Promise<CityDealsSmartOptions> {
  const normalized = z.string().trim().min(1).max(100).safeParse(citySlug);
  if (!normalized.success) return { spicy: false, sweet: false, vegetarian: false, drinks: false, featured: false, popular: false, isNew: false };
  const rows = await db.select({
    spicy: sql<boolean>`bool_or(${menuItems.tags} @> '{"isSpicy":true}'::jsonb)`,
    sweet: sql<boolean>`bool_or(${menuItems.tags} @> '{"isSweet":true}'::jsonb)`,
    vegetarian: sql<boolean>`bool_or(${menuItems.tags} @> '{"isVeg":true}'::jsonb)`,
    drinks: sql<boolean>`bool_or(${menuItems.tags} @> '{"isDrink":true}'::jsonb)`,
    featured: sql<boolean>`bool_or(${menuItems.isFeatured} = true)`,
    popular: sql<boolean>`bool_or(${menuItems.tags} @> '{"isPopular":true}'::jsonb)`,
    isNew: sql<boolean>`bool_or(${menuItems.tags} @> '{"isNew":true}'::jsonb)`,
  })
    .from(dealSlots).innerJoin(deals, and(eq(dealSlots.dealId, deals.id), eq(deals.isActive, true), eq(deals.isArchived, false)))
    .innerJoin(restaurants, and(eq(restaurants.id, deals.restaurantId), eq(restaurants.citySlug, normalized.data.toLowerCase()), eq(restaurants.isActive, true)))
    .innerJoin(menuItems, menuCandidateJoinCondition())
    .where(and(or(isNull(deals.validFrom), lte(deals.validFrom, new Date())), or(isNull(deals.validUntil), gte(deals.validUntil, new Date()))));
  const row = rows[0];
  return { spicy: Boolean(row?.spicy), sweet: Boolean(row?.sweet), vegetarian: Boolean(row?.vegetarian), drinks: Boolean(row?.drinks), featured: Boolean(row?.featured), popular: Boolean(row?.popular), isNew: Boolean(row?.isNew) };
}

async function getDealDetailForTenant(tenantId: string, dealId: string) {
  const now = new Date();
  const [deal] = await db.select({
    id: deals.id, name: deals.name, description: deals.description, imageUrl: deals.imageUrl,
    dealType: deals.dealType, eventLabel: deals.eventLabel, originalPrice: deals.originalPrice,
    dealPrice: deals.dealPrice, validUntil: deals.validUntil,
    restaurantId: restaurants.id, restaurantName: restaurants.name, restaurantSlug: restaurants.slug,
    citySlug: restaurants.citySlug, isActive: restaurants.isActive, features: restaurants.features,
  }).from(deals).innerJoin(restaurants, eq(restaurants.id, deals.restaurantId)).where(and(
    eq(deals.id, dealId), eq(deals.restaurantId, tenantId), eq(deals.isActive, true), eq(deals.isArchived, false), eq(restaurants.isActive, true),
    or(isNull(deals.validFrom), lte(deals.validFrom, now)), or(isNull(deals.validUntil), gte(deals.validUntil, now)),
  )).limit(1);
  return deal;
}

async function getSlotsAndFirstChoices(tenantId: string, dealId: string): Promise<CityDealSlot[]> {
  const slots = await db.select({ id: dealSlots.id, slotName: dealSlots.slotName, quantity: dealSlots.quantity,
    menuItemId: dealSlots.menuItemId, categoryId: dealSlots.categoryId, requiredVariantName: dealSlots.requiredVariantName,
    isTextOnly: dealSlots.isTextOnly, fallbackDisplayName: dealSlots.fallbackDisplayName, fallbackUnitPrice: dealSlots.fallbackUnitPrice,
  }).from(dealSlots).where(eq(dealSlots.dealId, dealId)).orderBy(asc(dealSlots.createdAt), asc(dealSlots.id));
  if (!slots.length) return [];
  const eligible = db.select({
    slotId: sql<string>`${dealSlots.id}`.as("slot_id"), itemId: sql<string>`${menuItems.id}`.as("item_id"),
    name: sql<string>`${menuItems.name}`.as("item_name"), imageUrl: sql<string | null>`${menuItems.imageUrl}`.as("item_image_url"),
    basePrice: sql<number>`${menuItems.basePrice}`.as("item_base_price"),
    rowNumber: sql<number>`row_number() over (partition by ${dealSlots.id} order by ${menuItems.name}, ${menuItems.id})`.as("row_number"),
    totalCount: sql<number>`count(*) over (partition by ${dealSlots.id})::int`.as("total_count"),
  }).from(dealSlots).innerJoin(deals, and(eq(deals.id, dealSlots.dealId), eq(deals.restaurantId, tenantId)))
    .innerJoin(menuItems, menuCandidateJoinCondition())
    .where(eq(dealSlots.dealId, dealId)).as("eligible_deal_choices");
  const bounded = await db.select({ slotId: eligible.slotId, itemId: eligible.itemId, name: eligible.name, imageUrl: eligible.imageUrl, basePrice: eligible.basePrice, totalCount: eligible.totalCount })
    .from(eligible).where(lte(eligible.rowNumber, 8)).orderBy(asc(eligible.name), asc(eligible.itemId));
  const itemIds = [...new Set(bounded.map((choice) => choice.itemId))];
  const variants = itemIds.length ? await db.select({ id: itemVariants.id, menuItemId: itemVariants.menuItemId, name: itemVariants.name, price: itemVariants.price })
    .from(itemVariants).where(and(inArray(itemVariants.menuItemId, itemIds), eq(itemVariants.isAvailable, true), eq(itemVariants.isArchived, false))) : [];
  const choicesBySlot = new Map<string, typeof bounded>();
  for (const choice of bounded) choicesBySlot.set(choice.slotId, [...(choicesBySlot.get(choice.slotId) ?? []), choice]);
  const variantsByItem = new Map<string, typeof variants>();
  for (const variant of variants) variantsByItem.set(variant.menuItemId, [...(variantsByItem.get(variant.menuItemId) ?? []), variant]);
  const counts = new Map<string, number>();
  for (const choice of bounded) counts.set(choice.slotId, Number(choice.totalCount));
  return slots.map((slot) => ({ ...slot, choices: (choicesBySlot.get(slot.id) ?? []).map((choice) => ({
    id: choice.itemId, name: choice.name, imageUrl: choice.imageUrl, basePrice: Number(choice.basePrice),
    variants: (variantsByItem.get(choice.itemId) ?? []).filter((variant) => !slot.requiredVariantName || variant.name.trim().toLowerCase() === slot.requiredVariantName.trim().toLowerCase()).map((variant) => ({ id: variant.id, name: variant.name, price: Number(variant.price) })),
  })).filter((choice) => !slot.requiredVariantName || choice.variants.length > 0), hasMoreChoices: (counts.get(slot.id) ?? 0) > 8 }));
}

function getCachedDealConfiguration(tenantId: string, dealId: string) {
  return unstable_cache(async () => {
    const deal = await getDealDetailForTenant(tenantId, dealId);
    if (!deal) return null;
    return { deal, slots: await getSlotsAndFirstChoices(tenantId, dealId) };
  }, ["public-city-deal-detail-v1", tenantId, dealId], {
    revalidate: 15,
    tags: [`public-deals-${tenantId}`, `public-city-deal-${tenantId}-${dealId}`],
  })();
}

function composition(slots: CityDealSlot[]): string {
  return slots.map((slot) => `${slot.quantity} × ${slot.fallbackDisplayName ?? slot.slotName}`).join(" + ") || "Special restaurant offer";
}

export async function getCityDealDetail(input: unknown): Promise<CityDealDetail | null> {
  const parsed = detailInputSchema.safeParse(input);
  if (!parsed.success) return null;
  const route = parsed.data;
  const tenant = await resolvePublicRestaurantTenant(route.citySlug.toLowerCase(), route.restaurantSlug.toLowerCase());
  if (!tenant) return null;
  const configuration = await getCachedDealConfiguration(tenant.restaurantId, route.dealId);
  if (!configuration) return null;
  const { deal, slots } = configuration;
  const comparableOriginal = slots.length > 0 && slots.every((slot) => {
    if (slot.isTextOnly || (!slot.menuItemId && !slot.categoryId)) return slot.fallbackUnitPrice !== null;
    if (!slot.menuItemId || slot.categoryId) return false;
    const choice = slot.choices[0];
    if (!choice) return false;
    if (slot.requiredVariantName) {
      return choice.variants.some((variant) => variant.name.trim().toLowerCase() === slot.requiredVariantName?.trim().toLowerCase());
    }
    return choice.variants.length === 0;
  }) ? slots.reduce((total, slot) => {
    if (slot.isTextOnly || (!slot.menuItemId && !slot.categoryId)) return total + (slot.fallbackUnitPrice ?? 0) * slot.quantity;
    const choice = slot.choices[0];
    if (!choice) return total;
    const unitPrice = slot.requiredVariantName
      ? choice.variants.find((variant) => variant.name.trim().toLowerCase() === slot.requiredVariantName?.trim().toLowerCase())?.price
      : choice.basePrice;
    return total + (unitPrice ?? 0) * slot.quantity;
  }, 0) : null;
  const originalPrice = Number(deal.originalPrice);
  const state = (await getBatchStoreAvailability([{ id: deal.restaurantId, isActive: deal.isActive }])).get(deal.restaurantId) ?? { isOpen: false, isPaused: false };
  const services = deal.features.delivery || deal.features.pickup || deal.features.dineIn;
  return {
    id: deal.id, name: deal.name, description: deal.description, imageUrl: deal.imageUrl, dealType: deal.dealType,
    eventLabel: deal.eventLabel, originalPrice: Number(deal.originalPrice), dealPrice: Number(deal.dealPrice),
    savings: comparableOriginal === originalPrice && originalPrice > Number(deal.dealPrice) ? originalPrice - Number(deal.dealPrice) : null,
    validUntil: deal.validUntil?.toISOString() ?? null, composition: composition(slots), slots,
    restaurantId: deal.restaurantId, restaurantName: deal.restaurantName, restaurantSlug: deal.restaurantSlug,
    citySlug: deal.citySlug, isOpen: state.isOpen, canOrder: state.isOpen && deal.features.onlineStore && services,
  };
}

export async function getMoreCityDealSlotChoices(input: unknown) {
  const parsed = choicesInputSchema.safeParse(input);
  if (!parsed.success) return { items: [], hasMore: false };
  const value = parsed.data;
  const tenant = await resolvePublicRestaurantTenant(value.citySlug.toLowerCase(), value.restaurantSlug.toLowerCase());
  if (!tenant) return { items: [], hasMore: false };
  const deal = await getDealDetailForTenant(tenant.restaurantId, value.dealId);
  if (!deal) return { items: [], hasMore: false };
  const [slot] = await db.select().from(dealSlots).where(and(eq(dealSlots.id, value.slotId), eq(dealSlots.dealId, deal.id))).limit(1);
  if (!slot || slot.isTextOnly) return { items: [], hasMore: false };
  const conditions = [eq(menuItems.restaurantId, tenant.restaurantId), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), activeCategory,
    slot.menuItemId ? eq(menuItems.id, slot.menuItemId) : slot.categoryId ? eq(menuItems.categoryId, slot.categoryId) : sql`false`,
    slot.requiredVariantName ? activeVariant(slot.requiredVariantName) : or(sql`not ${hasAnyVariant}`, hasAvailableVariant)!,
  ];
  if (value.search.trim().length >= 2) conditions.push(ilike(menuItems.name, `%${escapeLike(value.search.trim())}%`));
  const rows = await db.select({ id: menuItems.id, name: menuItems.name, imageUrl: menuItems.imageUrl, basePrice: menuItems.basePrice })
    .from(menuItems).where(and(...conditions)).orderBy(asc(menuItems.name), asc(menuItems.id)).limit(9).offset(value.offset);
  const itemIds = rows.map((row) => row.id);
  const variants = itemIds.length ? await db.select({ id: itemVariants.id, menuItemId: itemVariants.menuItemId, name: itemVariants.name, price: itemVariants.price }).from(itemVariants)
    .where(and(inArray(itemVariants.menuItemId, itemIds), eq(itemVariants.isAvailable, true), eq(itemVariants.isArchived, false))) : [];
  const hasMore = rows.length > 8;
  const items = rows.slice(0, 8).map((row) => ({ ...row, basePrice: Number(row.basePrice), variants: variants.filter((variant) => variant.menuItemId === row.id && (!slot.requiredVariantName || variant.name.trim().toLowerCase() === slot.requiredVariantName.trim().toLowerCase())).map(({ id, name, price }) => ({ id, name, price: Number(price) })) })).filter((row) => !slot.requiredVariantName || row.variants.length > 0);
  return { items, hasMore };
}
