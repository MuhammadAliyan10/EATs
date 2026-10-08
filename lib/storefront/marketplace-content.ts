import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db } from "@/database/db";
import { categories, cities, itemAddOns, itemVariants, marketplaceContent, marketplaceContentEntries, menuItems, restaurants, reviews } from "@/database/schema";
import { getBatchStoreAvailability } from "@/lib/storefront/store-availability";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import type { CityHomeProduct, CityHomeRestaurant } from "@/lib/storefront/city-home-data";
import type { CityDealSummary } from "@/lib/storefront/city-deals-types";
import type { StorefrontMenuNavigationItem } from "@/lib/storefront/menu-navigation-types";
import { isPubliclyVisibleReview } from "@/lib/reviews/visibility";

export type MarketplaceHomeEntity =
  | { type: "restaurant"; id: string; restaurant: CityHomeRestaurant }
  | { type: "item"; id: string; product: CityHomeProduct }
  | { type: "deal"; id: string; deal: CityDealSummary };

/** Customer-safe DTO exposes an opaque campaign ID for aggregate impression/click attribution only. */
export type MarketplaceHomeSection = {
  campaignId: string;
  citySlug: string;
  type: "hero" | "banner" | "collection" | "announcement";
  collectionType: "restaurants" | "items" | "deals" | null;
  title: string;
  subtitle: string | null;
  message: string | null;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  entities: MarketplaceHomeEntity[];
};
export type MarketplaceHomePayload = {
  sections: MarketplaceHomeSection[];
  /** Internal server-only references used to resolve featured deals through the live Deals engine. */
  dealSelections: { id: string; capability: "all" | "delivery" | "pickup" | "dine_in" }[];
};

const MAX_CAMPAIGNS = 12;
const MAX_CAMPAIGN_CANDIDATES = 48;
const MAX_ENTRIES = 144;
const MAX_RESTAURANTS = 32;
const MAX_ITEMS = 48;
const MAX_DEALS = 24;

function safeCampaignImage(url: string | null) {
  if (!url) return null;
  const base = process.env.NEXT_PUBLIC_R2_PUBLIC_URL?.replace(/\/+$/, "");
  return base && url.startsWith(`${base}/marketplace/`) ? url : null;
}

async function readMarketplaceHome(citySlug: string): Promise<MarketplaceHomePayload> {
  const [city] = await db.select({ slug: cities.slug }).from(cities)
    .where(and(eq(cities.slug, citySlug), eq(cities.isActive, true))).limit(1);
  if (!city) return { sections: [], dealSelections: [] };

  const now = new Date();
  const candidates = await db.select().from(marketplaceContent)
    .where(and(
      or(isNull(marketplaceContent.citySlug), eq(marketplaceContent.citySlug, citySlug)),
      isNull(marketplaceContent.targetRestaurantId),
      or(
        eq(marketplaceContent.status, "published"),
        and(eq(marketplaceContent.status, "scheduled"), isNotNull(marketplaceContent.startsAt)),
      ),
      or(isNull(marketplaceContent.startsAt), lte(marketplaceContent.startsAt, now)),
      or(isNull(marketplaceContent.endsAt), sql`${marketplaceContent.endsAt} > ${now}`),
    ))
    // This matches CMS scope precedence: city placements precede global placements;
    // priority then explicit section order break ties within each scope.
    .orderBy(sql`case when ${marketplaceContent.citySlug} = ${citySlug} then 0 else 1 end`, desc(marketplaceContent.priority), asc(marketplaceContent.sectionOrder), desc(marketplaceContent.publishedAt), asc(marketplaceContent.id))
    .limit(MAX_CAMPAIGN_CANDIDATES);
  const perTypeLimit = { hero: 1, banner: 2, collection: 8, announcement: 3 } as const;
  const campaignCounts = { hero: 0, banner: 0, collection: 0, announcement: 0 };
  let campaignCount = 0;
  const campaigns = candidates.filter((campaign) => {
    const type = campaign.type as keyof typeof perTypeLimit;
    if (!(type in perTypeLimit) || campaignCounts[type] >= perTypeLimit[type] || campaignCount >= MAX_CAMPAIGNS) return false;
    campaignCounts[type] += 1;
    campaignCount += 1;
    return true;
  });
  if (!campaigns.length) return { sections: [], dealSelections: [] };

  const campaignIds = campaigns.map(({ id }) => id);
  const entries = await db.select().from(marketplaceContentEntries)
    .where(inArray(marketplaceContentEntries.contentId, campaignIds))
    .orderBy(asc(marketplaceContentEntries.sortOrder), asc(marketplaceContentEntries.id))
    .limit(MAX_ENTRIES);
  const entriesByCampaign = new Map<string, typeof entries>();
  for (const entry of entries) {
    const group = entriesByCampaign.get(entry.contentId);
    if (group) group.push(entry);
    else entriesByCampaign.set(entry.contentId, [entry]);
  }

  const selected = new Map<string, typeof entries[number]>();
  const typeLimit = { restaurant: MAX_RESTAURANTS, item: MAX_ITEMS, deal: MAX_DEALS } as const;
  const selectedCounts = { restaurant: 0, item: 0, deal: 0 };
  for (const campaign of campaigns) {
    if (campaign.type !== "collection") continue;
    const expected = campaign.collectionType === "restaurants" ? "restaurant" : campaign.collectionType === "items" ? "item" : "deal";
    for (const entry of entriesByCampaign.get(campaign.id) ?? []) {
      if (entry.entityType !== expected || selectedCounts[expected] >= typeLimit[expected]) continue;
      const entityId = entry.restaurantId ?? entry.menuItemId ?? entry.dealId;
      if (!entityId) continue;
      selected.set(`${campaign.id}:${entityId}`, entry);
      selectedCounts[expected] += 1;
    }
  }
  const restaurantIds = [...new Set([...selected.values()].flatMap((entry) => entry.restaurantId ? [entry.restaurantId] : []))];
  const itemIds = [...new Set([...selected.values()].flatMap((entry) => entry.menuItemId ? [entry.menuItemId] : []))];
  const capabilityFilter = sql`(
    ${marketplaceContent.capability} = 'all' or
    (${restaurants.features}->>'onlineStore' = 'true' and ${restaurants.features}->>
      (case when ${marketplaceContent.capability} = 'dine_in' then 'dineIn' else ${marketplaceContent.capability} end) = 'true')
  )`;
  const itemOrderable = sql`${restaurants.features}->>'onlineStore' = 'true' and (
    ${restaurants.features}->>'delivery' = 'true' or ${restaurants.features}->>'pickup' = 'true' or ${restaurants.features}->>'dineIn' = 'true'
  )`;
  const [restaurantRows, itemRows, ctaRows] = await Promise.all([
    restaurantIds.length ? db.select({
      id: restaurants.id, name: restaurants.name, slug: restaurants.slug, citySlug: restaurants.citySlug,
      imageUrl: restaurants.bannerUrl, logoUrl: restaurants.logoUrl, location: restaurants.location,
      latitude: restaurants.latitude, longitude: restaurants.longitude, rating: restaurants.averageRating,
      reviewCount: restaurants.reviewCount, features: restaurants.features, campaignId: marketplaceContentEntries.contentId,
    }).from(marketplaceContentEntries)
      .innerJoin(restaurants, eq(restaurants.id, marketplaceContentEntries.restaurantId))
      .innerJoin(marketplaceContent, eq(marketplaceContent.id, marketplaceContentEntries.contentId))
      .where(and(inArray(restaurants.id, restaurantIds), eq(restaurants.isActive, true), eq(restaurants.citySlug, citySlug), eq(marketplaceContentEntries.entityType, "restaurant"), capabilityFilter)) : Promise.resolve([]),
    itemIds.length ? db.select({
      id: menuItems.id, name: menuItems.name, description: menuItems.description, imageUrl: menuItems.imageUrl,
      basePrice: menuItems.basePrice, restaurantId: restaurants.id, restaurantName: restaurants.name,
      restaurantSlug: restaurants.slug, citySlug: restaurants.citySlug, categoryName: categories.name,
      features: restaurants.features, campaignId: marketplaceContentEntries.contentId,
    }).from(marketplaceContentEntries)
      .innerJoin(menuItems, eq(menuItems.id, marketplaceContentEntries.menuItemId))
      .innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId))
      .innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, menuItems.restaurantId)))
      .innerJoin(marketplaceContent, eq(marketplaceContent.id, marketplaceContentEntries.contentId))
      .where(and(
        inArray(menuItems.id, itemIds), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false),
        eq(restaurants.isActive, true), eq(restaurants.citySlug, citySlug), itemOrderable,
        eq(categories.isActive, true), eq(categories.isArchived, false),
        eq(marketplaceContentEntries.entityType, "item"), capabilityFilter,
      )) : Promise.resolve([]),
    campaigns.some((campaign) => campaign.ctaRestaurantId) ? db.select({
      id: restaurants.id, slug: restaurants.slug, citySlug: restaurants.citySlug, isActive: restaurants.isActive, features: restaurants.features,
    }).from(restaurants).where(inArray(restaurants.id, campaigns.flatMap((campaign) => campaign.ctaRestaurantId ? [campaign.ctaRestaurantId] : []))) : Promise.resolve([]),
  ]);

  const [variants, addOns, ratings] = await Promise.all([
    itemRows.length ? db.select({ id: itemVariants.id, menuItemId: itemVariants.menuItemId, name: itemVariants.name, price: itemVariants.price, isAvailable: itemVariants.isAvailable })
      .from(itemVariants).where(and(inArray(itemVariants.menuItemId, itemRows.map(({ id }) => id)), eq(itemVariants.isArchived, false))).orderBy(asc(itemVariants.price), asc(itemVariants.id)) : Promise.resolve([]),
    itemRows.length ? db.select({ id: itemAddOns.id, menuItemId: itemAddOns.menuItemId, name: itemAddOns.name, price: itemAddOns.price })
      .from(itemAddOns).where(and(inArray(itemAddOns.menuItemId, itemRows.map(({ id }) => id)), eq(itemAddOns.isAvailable, true), eq(itemAddOns.isArchived, false))).orderBy(asc(itemAddOns.name), asc(itemAddOns.id)) : Promise.resolve([]),
    itemRows.length ? db.select({ menuItemId: reviews.menuItemId, rating: sql<number>`round(avg(${reviews.rating})::numeric, 1)::real`, reviewCount: sql<number>`count(*)::int` })
      .from(reviews).where(and(inArray(reviews.menuItemId, itemRows.map(({ id }) => id)), eq(reviews.verifiedPurchase, true), await isPubliclyVisibleReview(reviews.id), sql`${reviews.rating} between 1 and 5`)).groupBy(reviews.menuItemId) : Promise.resolve([]),
  ]);
  const availability = await getBatchStoreAvailability([...new Map([
    ...restaurantRows.map((row) => [row.id, { id: row.id, isActive: true }] as const),
    ...itemRows.map((row) => [row.restaurantId, { id: row.restaurantId, isActive: true }] as const),
  ]).values()], now);

  const variantsByItem = new Map<string, typeof variants>();
  for (const variant of variants) variantsByItem.set(variant.menuItemId, [...(variantsByItem.get(variant.menuItemId) ?? []), variant]);
  const addOnsByItem = new Map<string, typeof addOns>();
  for (const addOn of addOns) addOnsByItem.set(addOn.menuItemId, [...(addOnsByItem.get(addOn.menuItemId) ?? []), addOn]);
  const ratingsByItem = new Map(ratings.map((row) => [row.menuItemId, row]));
  const restaurantEntities = new Map<string, MarketplaceHomeEntity>();
  for (const row of restaurantRows) {
    const state = availability.get(row.id) ?? { isOpen: false, isPaused: false };
    const features = restaurantFeaturesSchema.safeParse(row.features);
    restaurantEntities.set(`${row.campaignId}:${row.id}`, { type: "restaurant", id: row.id, restaurant: {
      id: row.id, name: row.name, slug: row.slug, citySlug: row.citySlug,
      logoUrl: row.logoUrl?.trim() || null,
      imageUrl: row.imageUrl?.trim() || row.logoUrl, location: row.location,
      latitude: row.latitude === null || !Number.isFinite(Number(row.latitude)) ? null : Number(row.latitude), longitude: row.longitude === null || !Number.isFinite(Number(row.longitude)) ? null : Number(row.longitude),
      rating: row.rating && row.rating > 0 ? Number(row.rating) : null, reviewCount: row.reviewCount ?? 0,
      deliveryEnabled: features.success && features.data.delivery, pickupEnabled: features.success && features.data.pickup,
      isOpen: state.isOpen, isPaused: state.isPaused, distanceKm: null,
    } });
  }

  const itemEntities = new Map<string, MarketplaceHomeEntity>();
  for (const row of itemRows) {
    const currentVariants = variantsByItem.get(row.id) ?? [];
    const availableVariants = currentVariants.filter((variant) => variant.isAvailable);
    if (currentVariants.length > 0 && availableVariants.length === 0) continue;
    const rating = ratingsByItem.get(row.id);
    const state = availability.get(row.restaurantId) ?? { isOpen: false, isPaused: false };
    const features = restaurantFeaturesSchema.safeParse(row.features);
    const item: StorefrontMenuNavigationItem = {
      id: row.id, name: row.name, description: row.description, imageUrl: row.imageUrl,
      basePrice: Number(row.basePrice), displayPrice: availableVariants.length ? Number(availableVariants[0]!.price) : Number(row.basePrice),
      displayPriceFrom: availableVariants.length > 0, isAvailable: state.isOpen,
      rating: rating && Number(rating.reviewCount) > 0 ? Number(rating.rating) : null,
      reviewCount: Number(rating?.reviewCount ?? 0),
      variants: availableVariants.map((variant) => ({ id: variant.id, name: variant.name, price: Number(variant.price) })),
      addOns: (addOnsByItem.get(row.id) ?? []).map((addOn) => ({ id: addOn.id, name: addOn.name, price: Number(addOn.price) })),
    };
    const canOrder = state.isOpen && !state.isPaused && Boolean(features.success && features.data.onlineStore && (features.data.delivery || features.data.pickup));
    itemEntities.set(`${row.campaignId}:${row.id}`, { type: "item", id: row.id, product: {
      item, restaurant: { restaurantId: row.restaurantId, restaurantName: row.restaurantName, restaurantSlug: row.restaurantSlug, citySlug: row.citySlug },
      categoryName: row.categoryName, orderCount: 0, distanceKm: null, canOrder,
      dineInOnly: Boolean(features.success && features.data.dineIn && !features.data.delivery && !features.data.pickup),
    } });
  }

  const ctaRestaurantById = new Map(ctaRows.filter((row) => row.isActive && row.citySlug === citySlug).map((row) => [row.id, row]));

  const sections = campaigns.flatMap((campaign) => {
    const ctaCandidate = campaign.ctaRestaurantId ? ctaRestaurantById.get(campaign.ctaRestaurantId) : null;
    const ctaFeatures = ctaCandidate ? restaurantFeaturesSchema.safeParse(ctaCandidate.features) : null;
    const capability = campaign.capability as MarketplaceHomePayload["dealSelections"][number]["capability"];
    const featureKey = capability === "dine_in" ? "dineIn" : capability;
    const ctaCapabilityAllowed = !ctaCandidate || capability === "all" || Boolean(ctaFeatures?.success && ctaFeatures.data.onlineStore && ctaFeatures.data[featureKey as "delivery" | "pickup" | "dineIn"]);
    const ctaRestaurant = ctaCapabilityAllowed ? ctaCandidate : null;
    const ctaHref = campaign.ctaType === "restaurant" ? (ctaRestaurant ? `/${ctaRestaurant.citySlug}/${ctaRestaurant.slug}` : null)
      : campaign.ctaType === "restaurants" ? `/${citySlug}/restaurants`
        : campaign.ctaType === "menu" ? `/${citySlug}/menu`
          : campaign.ctaType === "deals" ? `/${citySlug}/deals` : null;
    const imageUrl = safeCampaignImage(campaign.imageUrl);
    const mobileImageUrl = safeCampaignImage(campaign.mobileImageUrl);
    if (campaign.type === "hero" && (!imageUrl || !ctaHref || !campaign.ctaLabel)) return [];
    if (campaign.type === "banner" && (!ctaHref || !campaign.ctaLabel)) return [];

    const expectedType = campaign.collectionType === "restaurants" ? "restaurant" : campaign.collectionType === "items" ? "item" : "deal";
    const campaignEntities: MarketplaceHomeEntity[] = [];
    for (const entry of entriesByCampaign.get(campaign.id) ?? []) {
      if (entry.entityType !== expectedType) continue;
      const entityId = entry.restaurantId ?? entry.menuItemId ?? entry.dealId;
      if (!entityId || !selected.has(`${campaign.id}:${entityId}`)) continue;
      const entity = expectedType === "restaurant" ? restaurantEntities.get(`${campaign.id}:${entityId}`)
        : expectedType === "item" ? itemEntities.get(`${campaign.id}:${entityId}`)
          : { type: "deal" as const, id: entityId, deal: null as unknown as CityDealSummary };
      if (entity) campaignEntities.push(entity);
    }
    if (campaign.type === "collection" && !campaignEntities.length) return [];
    if (campaign.ctaType === "restaurant" && !ctaHref) return [];
    return [{
      campaignId: campaign.id,
      citySlug,
      type: campaign.type as MarketplaceHomeSection["type"], collectionType: campaign.collectionType as MarketplaceHomeSection["collectionType"],
      title: campaign.title, subtitle: campaign.subtitle, message: campaign.message,
      imageUrl, mobileImageUrl, ctaLabel: campaign.ctaLabel, ctaHref, entities: campaignEntities,
    }];
  });
  const dealSelections = campaigns.flatMap((campaign) => (entriesByCampaign.get(campaign.id) ?? [])
    .filter((entry) => entry.entityType === "deal" && entry.dealId && selected.has(`${campaign.id}:${entry.dealId}`))
    .map((entry) => ({ id: entry.dealId!, capability: campaign.capability as MarketplaceHomePayload["dealSelections"][number]["capability"] })));
  return { sections, dealSelections };
}

export function getMarketplaceHomeContent(citySlug: string) {
  const normalized = citySlug.trim().toLowerCase();
  if (normalized.length > 100 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized)) return Promise.resolve({ sections: [], dealSelections: [] });
  return unstable_cache(() => readMarketplaceHome(normalized), ["marketplace-home-v2", normalized], {
    revalidate: 10, tags: ["marketplace-content", `marketplace-city-${normalized}`],
  })();
}

/** Restaurant profile announcements are isolated from city-wide marketplace placements. */
export function getRestaurantMarketplaceAnnouncements(restaurant: { id: string; citySlug: string }) {
  return unstable_cache(async () => {
    const now = new Date();
    const campaigns = await db.select().from(marketplaceContent).where(and(
      eq(marketplaceContent.targetRestaurantId, restaurant.id),
      eq(marketplaceContent.citySlug, restaurant.citySlug),
      eq(marketplaceContent.type, "announcement"),
      or(eq(marketplaceContent.status, "published"), and(eq(marketplaceContent.status, "scheduled"), isNotNull(marketplaceContent.startsAt))),
      or(isNull(marketplaceContent.startsAt), lte(marketplaceContent.startsAt, now)),
      or(isNull(marketplaceContent.endsAt), sql`${marketplaceContent.endsAt} > ${now}`),
    )).orderBy(desc(marketplaceContent.priority), asc(marketplaceContent.sectionOrder), desc(marketplaceContent.publishedAt), asc(marketplaceContent.id)).limit(3);
    const ctaIds = campaigns.flatMap((campaign) => campaign.ctaRestaurantId ? [campaign.ctaRestaurantId] : []);
    const ctaRestaurants = ctaIds.length ? await db.select({ id: restaurants.id, slug: restaurants.slug, citySlug: restaurants.citySlug, active: restaurants.isActive }).from(restaurants).where(inArray(restaurants.id, ctaIds)) : [];
    const restaurantById = new Map(ctaRestaurants.filter((row) => row.active && row.citySlug === restaurant.citySlug).map((row) => [row.id, row]));
    return campaigns.flatMap((campaign): MarketplaceHomeSection[] => {
      const target = campaign.ctaRestaurantId ? restaurantById.get(campaign.ctaRestaurantId) : null;
      const ctaHref = campaign.ctaType === "restaurant" ? (target ? `/${target.citySlug}/${target.slug}` : null)
        : campaign.ctaType === "restaurants" ? `/${restaurant.citySlug}/restaurants`
          : campaign.ctaType === "menu" ? `/${restaurant.citySlug}/menu`
            : campaign.ctaType === "deals" ? `/${restaurant.citySlug}/deals` : null;
      if (campaign.ctaType === "restaurant" && !ctaHref) return [];
      return [{
        campaignId: campaign.id,
        citySlug: restaurant.citySlug,
        type: "announcement",
        collectionType: null,
        title: campaign.title,
        subtitle: campaign.subtitle,
        message: campaign.message,
        imageUrl: null,
        mobileImageUrl: null,
        ctaLabel: campaign.ctaLabel,
        ctaHref,
        entities: [],
      }];
    });
  }, ["restaurant-announcements-v1", restaurant.id, restaurant.citySlug], {
    revalidate: 10,
    tags: ["marketplace-content", `marketplace-city-${restaurant.citySlug}`],
  })();
}
