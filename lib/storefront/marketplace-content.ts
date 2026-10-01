import "server-only";

import { and, asc, desc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db } from "@/database/db";
import { categories, cities, deals, marketplaceContent, marketplaceContentEntries, menuItems, restaurants } from "@/database/schema";

export type MarketplaceHomeEntity = { id: string; title: string; subtitle: string; imageUrl: string | null; href: string; price: number | null; entityType: "restaurant" | "item" | "deal" };
export type MarketplaceHomeSection = {
  id: string; type: "hero" | "banner" | "collection" | "announcement"; collectionType: string | null;
  title: string; subtitle: string | null; message: string | null; imageUrl: string | null; mobileImageUrl: string | null;
  ctaLabel: string | null; ctaHref: string | null; citySlug: string; capability: string; sectionOrder: number; priority: number;
  entities: MarketplaceHomeEntity[];
};

async function readMarketplaceHome(citySlug: string): Promise<MarketplaceHomeSection[]> {
  const [city] = await db.select({ slug: cities.slug }).from(cities).where(and(eq(cities.slug, citySlug), eq(cities.isActive, true))).limit(1);
  if (!city) return [];
  const now = new Date();
  const campaigns = await db.select().from(marketplaceContent)
    .where(and(or(isNull(marketplaceContent.citySlug), eq(marketplaceContent.citySlug, citySlug)), inArray(marketplaceContent.status, ["published", "scheduled"]), or(isNull(marketplaceContent.startsAt), lte(marketplaceContent.startsAt, now)), or(isNull(marketplaceContent.endsAt), sql`${marketplaceContent.endsAt} > ${now}`)))
    .orderBy(sql`case when ${marketplaceContent.citySlug} = ${citySlug} then 0 else 1 end`, desc(marketplaceContent.priority), asc(marketplaceContent.sectionOrder), desc(marketplaceContent.publishedAt), asc(marketplaceContent.id))
    .limit(12);
  if (!campaigns.length) return [];
  const campaignIds = campaigns.map((row) => row.id);
  const entries = await db.select().from(marketplaceContentEntries).where(inArray(marketplaceContentEntries.contentId, campaignIds)).orderBy(asc(marketplaceContentEntries.sortOrder)).limit(144);
  const restaurantIds = entries.flatMap((entry) => entry.restaurantId ? [entry.restaurantId] : []);
  const itemIds = entries.flatMap((entry) => entry.menuItemId ? [entry.menuItemId] : []);
  const dealIds = entries.flatMap((entry) => entry.dealId ? [entry.dealId] : []);
  const capabilityFilter = sql`(${marketplaceContent.capability} = 'all' or (${restaurants.features}->>'onlineStore' = 'true' and ${restaurants.features}->>(case when ${marketplaceContent.capability} = 'dine_in' then 'dineIn' else ${marketplaceContent.capability} end) = 'true'))`;
  const orderableFilter = sql`${restaurants.features}->>'onlineStore' = 'true' and (${restaurants.features}->>'delivery' = 'true' or ${restaurants.features}->>'pickup' = 'true' or ${restaurants.features}->>'dineIn' = 'true')`;
  const itemCapabilityFilter = sql`(${restaurants.features}->>'onlineStore' = 'true' and (${marketplaceContent.capability} = 'all' and (${restaurants.features}->>'delivery' = 'true' or ${restaurants.features}->>'pickup' = 'true' or ${restaurants.features}->>'dineIn' = 'true') or ${restaurants.features}->>(case when ${marketplaceContent.capability} = 'dine_in' then 'dineIn' else ${marketplaceContent.capability} end) = 'true'))`;
  const [restaurantRows, itemRows, dealRows, ctaRows] = await Promise.all([
    restaurantIds.length ? db.select({ id: restaurants.id, name: restaurants.name, slug: restaurants.slug, citySlug: restaurants.citySlug, location: restaurants.location, imageUrl: restaurants.bannerUrl, logoUrl: restaurants.logoUrl, campaignId: marketplaceContentEntries.contentId }).from(marketplaceContentEntries).innerJoin(restaurants, eq(restaurants.id, marketplaceContentEntries.restaurantId)).innerJoin(marketplaceContent, eq(marketplaceContent.id, marketplaceContentEntries.contentId)).where(and(inArray(restaurants.id, restaurantIds), eq(restaurants.isActive, true), eq(restaurants.citySlug, citySlug), eq(marketplaceContentEntries.entityType, "restaurant"), capabilityFilter)) : Promise.resolve([]),
    itemIds.length ? db.select({ id: menuItems.id, name: menuItems.name, imageUrl: menuItems.imageUrl, basePrice: menuItems.basePrice, restaurantName: restaurants.name, campaignId: marketplaceContentEntries.contentId }).from(marketplaceContentEntries).innerJoin(menuItems, eq(menuItems.id, marketplaceContentEntries.menuItemId)).innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId)).innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, restaurants.id))).innerJoin(marketplaceContent, eq(marketplaceContent.id, marketplaceContentEntries.contentId)).where(and(inArray(menuItems.id, itemIds), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(restaurants.isActive, true), eq(restaurants.citySlug, citySlug), eq(categories.isActive, true), eq(categories.isArchived, false), eq(marketplaceContentEntries.entityType, "item"), itemCapabilityFilter)) : Promise.resolve([]),
    dealIds.length ? db.select({ id: deals.id, name: deals.name, imageUrl: deals.imageUrl, dealPrice: deals.dealPrice, restaurantName: restaurants.name, campaignId: marketplaceContentEntries.contentId }).from(marketplaceContentEntries).innerJoin(deals, eq(deals.id, marketplaceContentEntries.dealId)).innerJoin(restaurants, eq(restaurants.id, deals.restaurantId)).innerJoin(marketplaceContent, eq(marketplaceContent.id, marketplaceContentEntries.contentId)).where(and(inArray(deals.id, dealIds), eq(deals.isActive, true), eq(deals.isArchived, false), eq(restaurants.isActive, true), eq(restaurants.citySlug, citySlug), orderableFilter, or(isNull(deals.validFrom), lte(deals.validFrom, now)), or(isNull(deals.validUntil), sql`${deals.validUntil} > ${now}`), eq(marketplaceContentEntries.entityType, "deal"), capabilityFilter)) : Promise.resolve([]),
    campaigns.some((campaign) => campaign.ctaRestaurantId) ? db.select({ id: restaurants.id, slug: restaurants.slug, citySlug: restaurants.citySlug, isActive: restaurants.isActive }).from(restaurants).where(inArray(restaurants.id, campaigns.flatMap((campaign) => campaign.ctaRestaurantId ? [campaign.ctaRestaurantId] : []))) : Promise.resolve([]),
  ]);
  const entityMap = new Map<string, MarketplaceHomeEntity[]>();
  const add = (campaignId: string, entity: MarketplaceHomeEntity) => entityMap.set(campaignId, [...(entityMap.get(campaignId) ?? []), entity]);
  restaurantRows.forEach((row) => add(row.campaignId, { id: row.id, entityType: "restaurant", title: row.name, subtitle: row.location ?? "Explore restaurant", imageUrl: row.imageUrl ?? row.logoUrl, href: `/${row.citySlug}/${row.slug}`, price: null }));
  itemRows.forEach((row) => add(row.campaignId, { id: row.id, entityType: "item", title: row.name, subtitle: row.restaurantName, imageUrl: row.imageUrl, href: `/${citySlug}/menu?q=${encodeURIComponent(row.name)}`, price: row.basePrice }));
  dealRows.forEach((row) => add(row.campaignId, { id: row.id, entityType: "deal", title: row.name, subtitle: row.restaurantName, imageUrl: row.imageUrl, href: `/${citySlug}/deals?q=${encodeURIComponent(row.name)}`, price: row.dealPrice }));
  const ctaRestaurantById = new Map(ctaRows.filter((row) => row.isActive && row.citySlug === citySlug).map((row) => [row.id, row]));
  return campaigns.flatMap((campaign) => {
    const ctaHref = campaign.ctaType === "restaurant" ? (() => { const restaurant = campaign.ctaRestaurantId ? ctaRestaurantById.get(campaign.ctaRestaurantId) : null; return restaurant ? `/${restaurant.citySlug}/${restaurant.slug}` : null; })()
      : campaign.ctaType === "restaurants" ? `/${citySlug}/restaurants`
        : campaign.ctaType === "menu" ? `/${citySlug}/menu`
          : campaign.ctaType === "deals" ? `/${citySlug}/deals` : null;
    const entities = (entityMap.get(campaign.id) ?? []).slice(0, 12);
    if (campaign.type === "collection" && !entities.length) return [];
    if (campaign.ctaType === "restaurant" && !ctaHref) return [];
    return [{ id: campaign.id, type: campaign.type as MarketplaceHomeSection["type"], collectionType: campaign.collectionType, title: campaign.title, subtitle: campaign.subtitle, message: campaign.message, imageUrl: campaign.imageUrl, mobileImageUrl: campaign.mobileImageUrl, ctaLabel: campaign.ctaLabel, ctaHref, citySlug, capability: campaign.capability, sectionOrder: campaign.sectionOrder, priority: campaign.priority, entities }];
  });
}

export function getMarketplaceHomeContent(citySlug: string) {
  return unstable_cache(() => readMarketplaceHome(citySlug), ["marketplace-home-v1", citySlug], { revalidate: 30, tags: ["marketplace-content", `marketplace-city-${citySlug}`] })();
}
