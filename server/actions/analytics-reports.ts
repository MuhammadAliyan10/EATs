"use server";

import { and, countDistinct, eq, gte, inArray, isNotNull, lt, lte, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/database/db";
import { analyticsDailyAggregates, analyticsDailyIdentities, menuItems, orders, orderItems, restaurants, cities } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { growthRate, itemConversion, previousPeriod } from "@/lib/analytics/metrics";

const filterSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  citySlug: z.string().max(120).optional(),
  restaurantId: z.string().uuid().optional(),
  source: z.enum(["all", "marketplace", "search", "direct", "qr", "social", "campaign", "external", "unknown"]).optional(),
  device: z.enum(["all", "mobile", "desktop", "tablet", "other"]).optional(),
}).superRefine((data, ctx) => {
  const from = new Date(`${data.from}T00:00:00Z`), to = new Date(`${data.to}T00:00:00Z`);
  const exactDate = (value: string, date: Date) => Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  if (!exactDate(data.from, from) || !exactDate(data.to, to) || from > to || to.getTime() - from.getTime() > 400 * 86_400_000) ctx.addIssue({ code: "custom", path: ["to"], message: "Choose a valid range up to 400 days." });
});
type Filters = z.infer<typeof filterSchema>;
type AggregateRow = { type: string; source: string; deviceClass: string; eventCount: number; engagedSeconds: number };
const asNumber = (value: unknown) => { const number = Number(value ?? 0); return Number.isFinite(number) ? number : 0; };
const nextBusinessDate = (day: string) => { const date = new Date(`${day}T00:00:00+05:00`); date.setDate(date.getDate() + 1); return date; };

async function readAnalytics(filters: Filters) {
  const where = and(
    gte(analyticsDailyAggregates.day, filters.from), lte(analyticsDailyAggregates.day, filters.to),
    filters.citySlug && filters.citySlug !== "all" ? eq(analyticsDailyAggregates.citySlug, filters.citySlug) : undefined,
    filters.restaurantId ? eq(analyticsDailyAggregates.restaurantId, filters.restaurantId) : undefined,
    filters.source && filters.source !== "all" ? eq(analyticsDailyAggregates.source, filters.source) : undefined,
    filters.device && filters.device !== "all" ? eq(analyticsDailyAggregates.deviceClass, filters.device) : undefined,
  );
  const rows = await db.select({
    type: analyticsDailyAggregates.type, source: analyticsDailyAggregates.source,
    deviceClass: analyticsDailyAggregates.deviceClass,
    eventCount: sql<number>`sum(${analyticsDailyAggregates.eventCount})::int`,
    engagedSeconds: sql<number>`sum(${analyticsDailyAggregates.engagedSeconds})::int`,
  }).from(analyticsDailyAggregates).where(where).groupBy(
    analyticsDailyAggregates.type, analyticsDailyAggregates.source, analyticsDailyAggregates.deviceClass,
  );

  const identityWhere = and(
    gte(analyticsDailyIdentities.day, filters.from), lte(analyticsDailyIdentities.day, filters.to),
    filters.restaurantId ? eq(analyticsDailyIdentities.restaurantId, filters.restaurantId) : eq(analyticsDailyIdentities.restaurantId, ""),
    filters.citySlug && filters.citySlug !== "all" ? eq(analyticsDailyIdentities.citySlug, filters.citySlug) : filters.restaurantId ? undefined : eq(analyticsDailyIdentities.citySlug, ""),
    filters.source && filters.source !== "all" ? eq(analyticsDailyIdentities.source, filters.source) : undefined,
  );
  const identities = await db.select({
    identityType: analyticsDailyIdentities.identityType,
    count: countDistinct(analyticsDailyIdentities.identityHash),
  }).from(analyticsDailyIdentities).where(identityWhere).groupBy(analyticsDailyIdentities.identityType).limit(2);
  return { rows: rows.map((row) => ({ ...row, eventCount: asNumber(row.eventCount), engagedSeconds: asNumber(row.engagedSeconds) })), identities: Object.fromEntries(identities.map((row) => [row.identityType, row.count])) as Record<string, number> };
}

async function countReturningVisitors(filters: Filters, tenantRestaurantId?: string) {
  const restaurantId = tenantRestaurantId ?? filters.restaurantId ?? "";
  let citySlug = filters.citySlug && filters.citySlug !== "all" ? filters.citySlug : "";
  if (restaurantId && !citySlug) citySlug = (await db.query.restaurants.findFirst({ where: eq(restaurants.id, restaurantId), columns: { citySlug: true } }))?.citySlug ?? "";
  const result = await db.execute(sql`
    select count(distinct cur.identity_hash)::int as count
    from analytics_daily_identities cur
    where cur.identity_type = 'visitor'
      and cur.day >= ${filters.from} and cur.day <= ${filters.to}
      and cur.restaurant_id = ${restaurantId} and cur.city_slug = ${citySlug}
      ${filters.source && filters.source !== "all" ? sql`and cur.source = ${filters.source}` : sql``}
      and exists (
        select 1 from analytics_daily_identities prior
        where prior.identity_hash = cur.identity_hash
          and prior.identity_type = 'visitor'
          and prior.restaurant_id = ${restaurantId} and prior.city_slug = ${citySlug}
          and prior.day < ${filters.from}
          and prior.day >= to_char((${filters.from}::date - 400), 'YYYY-MM-DD')
      )
  `);
  return asNumber((result.rows[0] as { count?: unknown } | undefined)?.count);
}

function summarize(rows: AggregateRow[], identities: Record<string, number>) {
  const value = (type: string) => rows.filter((row) => row.type === type).reduce((sum, row) => sum + row.eventCount, 0);
  const engaged = rows.filter((row) => row.type === "engagement_summary");
  const seconds = engaged.reduce((sum, row) => sum + row.engagedSeconds, 0);
  return {
    visitors: identities.visitor ?? 0, sessions: identities.session ?? 0,
    returningVisitors: 0,
    restaurantImpressions: value("restaurant_impression"), restaurantVisits: value("restaurant_view"),
    itemViews: value("item_view"), cartAdds: value("add_to_cart"), checkoutStarts: value("checkout_started"), orders: value("order_completed"),
    engagedSeconds: seconds, engagedSamples: value("engagement_summary"),
    averageEngagedSeconds: engaged.length ? Math.round(seconds / Math.max(1, value("engagement_summary"))) : 0,
  };
}

async function requireSuperAdmin() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized: Super Admin access required");
}

export async function getSuperAdminTrafficReport(raw: unknown) {
  await requireSuperAdmin();
  const filters = filterSchema.parse(raw);
  const priorRange = previousPeriod(filters.from, filters.to);
  const currentStart = new Date(`${filters.from}T00:00:00+05:00`);
  const currentEnd = nextBusinessDate(filters.to);
  const priorStart = new Date(`${priorRange.from}T00:00:00+05:00`);
  const [{ rows, identities }, cityRows, restaurantRows, trendRows, visitorSources, restaurantMetrics, cityMetrics, returningVisitors, restaurantGmv] = await Promise.all([
    readAnalytics(filters),
    db.select({ slug: cities.slug, name: cities.name }).from(cities).orderBy(cities.name).limit(300),
    db.select({ id: restaurants.id, name: restaurants.name, citySlug: restaurants.citySlug }).from(restaurants).where(and(filters.citySlug && filters.citySlug !== "all" ? eq(restaurants.citySlug, filters.citySlug) : undefined, filters.restaurantId ? eq(restaurants.id, filters.restaurantId) : undefined)).orderBy(restaurants.name).limit(500),
    db.select({ day: analyticsDailyAggregates.day, type: analyticsDailyAggregates.type, count: sql<number>`sum(${analyticsDailyAggregates.eventCount})::int` }).from(analyticsDailyAggregates).where(and(gte(analyticsDailyAggregates.day, filters.from), lte(analyticsDailyAggregates.day, filters.to), filters.citySlug && filters.citySlug !== "all" ? eq(analyticsDailyAggregates.citySlug, filters.citySlug) : undefined, filters.restaurantId ? eq(analyticsDailyAggregates.restaurantId, filters.restaurantId) : undefined)).groupBy(analyticsDailyAggregates.day, analyticsDailyAggregates.type).orderBy(analyticsDailyAggregates.day).limit(4000),
    db.select({ source: analyticsDailyIdentities.source, visitors: countDistinct(analyticsDailyIdentities.identityHash) }).from(analyticsDailyIdentities).where(and(gte(analyticsDailyIdentities.day, filters.from), lte(analyticsDailyIdentities.day, filters.to), eq(analyticsDailyIdentities.identityType, "visitor"), filters.restaurantId ? eq(analyticsDailyIdentities.restaurantId, filters.restaurantId) : eq(analyticsDailyIdentities.restaurantId, ""), filters.citySlug && filters.citySlug !== "all" ? eq(analyticsDailyIdentities.citySlug, filters.citySlug) : filters.restaurantId ? undefined : eq(analyticsDailyIdentities.citySlug, ""), filters.source && filters.source !== "all" ? eq(analyticsDailyIdentities.source, filters.source) : undefined)).groupBy(analyticsDailyIdentities.source).limit(8),
    db.select({ id: analyticsDailyAggregates.restaurantId, city: analyticsDailyAggregates.citySlug, type: analyticsDailyAggregates.type, value: sql<number>`sum(${analyticsDailyAggregates.eventCount})::int`, engagedSeconds: sql<number>`sum(${analyticsDailyAggregates.engagedSeconds})::int` }).from(analyticsDailyAggregates).where(and(gte(analyticsDailyAggregates.day, filters.from), lte(analyticsDailyAggregates.day, filters.to), sql`${analyticsDailyAggregates.restaurantId} <> ''`, filters.citySlug && filters.citySlug !== "all" ? eq(analyticsDailyAggregates.citySlug, filters.citySlug) : undefined, filters.restaurantId ? eq(analyticsDailyAggregates.restaurantId, filters.restaurantId) : undefined)).groupBy(analyticsDailyAggregates.restaurantId, analyticsDailyAggregates.citySlug, analyticsDailyAggregates.type).limit(20000),
    db.select({ city: analyticsDailyAggregates.citySlug, type: analyticsDailyAggregates.type, value: sql<number>`sum(${analyticsDailyAggregates.eventCount})::int` }).from(analyticsDailyAggregates).where(and(gte(analyticsDailyAggregates.day, filters.from), lte(analyticsDailyAggregates.day, filters.to), eq(analyticsDailyAggregates.restaurantId, ""), sql`${analyticsDailyAggregates.citySlug} <> ''`, filters.citySlug && filters.citySlug !== "all" ? eq(analyticsDailyAggregates.citySlug, filters.citySlug) : undefined)).groupBy(analyticsDailyAggregates.citySlug, analyticsDailyAggregates.type).limit(2000),
    countReturningVisitors(filters),
    db.select({ restaurantId: orders.restaurantId, currentGmv: sql<number>`coalesce(sum(case when ${orders.createdAt} >= ${currentStart} then ${orders.totalAmount} else 0 end), 0)::int`, priorGmv: sql<number>`coalesce(sum(case when ${orders.createdAt} < ${currentStart} then ${orders.totalAmount} else 0 end), 0)::int` })
      .from(orders).innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
      .where(and(gte(orders.createdAt, priorStart), lt(orders.createdAt, currentEnd), notInArray(orders.status, ["cancelled", "rejected"]), eq(orders.isWaste, false), filters.citySlug && filters.citySlug !== "all" ? eq(restaurants.citySlug, filters.citySlug) : undefined, filters.restaurantId ? eq(orders.restaurantId, filters.restaurantId) : undefined))
      .groupBy(orders.restaurantId).limit(1000),
  ]);
  const kpis = summarize(rows, identities);
  kpis.returningVisitors = returningVisitors;
  const types = ["restaurant_impression", "restaurant_view", "item_view", "add_to_cart", "checkout_started", "order_completed"];
  const funnel = types.map((type) => ({ type, count: rows.filter((row) => row.type === type).reduce((sum, row) => sum + row.eventCount, 0) }));
  const devices = Object.fromEntries(["mobile", "desktop", "tablet", "other"].map((device) => [device, rows.filter((row) => row.deviceClass === device).reduce((sum, row) => sum + row.eventCount, 0)]));
  const sources = ["marketplace", "search", "direct", "qr", "social", "campaign", "external", "unknown"].map((source) => ({ source, visitors: asNumber(visitorSources.find((row) => row.source === source)?.visitors), visits: rows.filter((row) => row.source === source && row.type === "restaurant_view").reduce((sum, row) => sum + row.eventCount, 0), orders: rows.filter((row) => row.source === source && row.type === "order_completed").reduce((sum, row) => sum + row.eventCount, 0) }));
  const [topItems, itemOrderRows, searchQueryRows, searchTotalRows, campaignMetrics, identityRestaurantRows] = await Promise.all([
    db.select({ itemId: analyticsDailyAggregates.itemId, type: analyticsDailyAggregates.type, count: sql<number>`sum(${analyticsDailyAggregates.eventCount})::int`, name: menuItems.name }).from(analyticsDailyAggregates)
    .leftJoin(menuItems, sql`${menuItems.id}::text = ${analyticsDailyAggregates.itemId}`)
    .where(and(gte(analyticsDailyAggregates.day, filters.from), lte(analyticsDailyAggregates.day, filters.to), inArray(analyticsDailyAggregates.type, ["item_view", "add_to_cart"]), sql`${analyticsDailyAggregates.itemId} <> ''`, filters.citySlug && filters.citySlug !== "all" ? eq(analyticsDailyAggregates.citySlug, filters.citySlug) : undefined, filters.restaurantId ? eq(analyticsDailyAggregates.restaurantId, filters.restaurantId) : undefined))
    .groupBy(analyticsDailyAggregates.itemId, analyticsDailyAggregates.type, menuItems.name).orderBy(sql`sum(${analyticsDailyAggregates.eventCount}) desc`).limit(100),
    db.select({ itemId: orderItems.menuItemId, name: orderItems.itemName, quantity: sql<number>`sum(${orderItems.quantity})::int` }).from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId)).innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(and(gte(orders.createdAt, new Date(`${filters.from}T00:00:00+05:00`)), lt(orders.createdAt, nextBusinessDate(filters.to)), filters.citySlug && filters.citySlug !== "all" ? eq(restaurants.citySlug, filters.citySlug) : undefined, filters.restaurantId ? eq(orders.restaurantId, filters.restaurantId) : undefined, isNotNull(orderItems.menuItemId)))
    .groupBy(orderItems.menuItemId, orderItems.itemName).orderBy(sql`sum(${orderItems.quantity}) desc`).limit(100),
    db.select({ query: analyticsDailyAggregates.searchTerm, count: sql<number>`sum(${analyticsDailyAggregates.eventCount})::int`, zeroResults: sql<number>`sum(${analyticsDailyAggregates.zeroResultCount})::int` }).from(analyticsDailyAggregates)
    .where(and(gte(analyticsDailyAggregates.day, filters.from), lte(analyticsDailyAggregates.day, filters.to), eq(analyticsDailyAggregates.type, "search_performed"), sql`${analyticsDailyAggregates.searchTerm} <> ''`, filters.citySlug && filters.citySlug !== "all" ? eq(analyticsDailyAggregates.citySlug, filters.citySlug) : undefined, filters.restaurantId ? eq(analyticsDailyAggregates.restaurantId, filters.restaurantId) : undefined))
    .groupBy(analyticsDailyAggregates.searchTerm).orderBy(sql`sum(${analyticsDailyAggregates.eventCount}) desc`).limit(50),
    db.select({ searches: sql<number>`coalesce(sum(${analyticsDailyAggregates.eventCount}), 0)::int`, zeroResults: sql<number>`coalesce(sum(${analyticsDailyAggregates.zeroResultCount}), 0)::int` }).from(analyticsDailyAggregates)
      .where(and(gte(analyticsDailyAggregates.day, filters.from), lte(analyticsDailyAggregates.day, filters.to), eq(analyticsDailyAggregates.type, "search_performed"), filters.citySlug && filters.citySlug !== "all" ? eq(analyticsDailyAggregates.citySlug, filters.citySlug) : undefined, filters.restaurantId ? eq(analyticsDailyAggregates.restaurantId, filters.restaurantId) : undefined)),
    db.select({ campaignId: analyticsDailyAggregates.campaignId, type: analyticsDailyAggregates.type, count: sql<number>`sum(${analyticsDailyAggregates.eventCount})::int` }).from(analyticsDailyAggregates)
      .where(and(gte(analyticsDailyAggregates.day, filters.from), lte(analyticsDailyAggregates.day, filters.to), inArray(analyticsDailyAggregates.type, ["campaign_impression", "campaign_clicked", "order_completed"]), sql`${analyticsDailyAggregates.campaignId} <> ''`, filters.citySlug && filters.citySlug !== "all" ? eq(analyticsDailyAggregates.citySlug, filters.citySlug) : undefined, filters.restaurantId ? eq(analyticsDailyAggregates.restaurantId, filters.restaurantId) : undefined))
      .groupBy(analyticsDailyAggregates.campaignId, analyticsDailyAggregates.type).limit(5000),
    db.select({ restaurantId: analyticsDailyIdentities.restaurantId, visitors: countDistinct(analyticsDailyIdentities.identityHash) }).from(analyticsDailyIdentities).where(and(gte(analyticsDailyIdentities.day, filters.from), lte(analyticsDailyIdentities.day, filters.to), eq(analyticsDailyIdentities.identityType, "visitor"), sql`${analyticsDailyIdentities.restaurantId} <> ''`, filters.citySlug && filters.citySlug !== "all" ? eq(analyticsDailyIdentities.citySlug, filters.citySlug) : undefined, filters.restaurantId ? eq(analyticsDailyIdentities.restaurantId, filters.restaurantId) : undefined)).groupBy(analyticsDailyIdentities.restaurantId).limit(1000),
  ]);
  const searchRows = searchQueryRows.map((row) => ({ query: row.query, count: asNumber(row.count), zeroResults: asNumber(row.zeroResults) }));
  const searchTotals = searchTotalRows[0];
  const searchVisits = rows.filter((row) => row.source === "search" && row.type === "restaurant_view").reduce((sum, row) => sum + row.eventCount, 0);
  const campaignMap = new Map<string, { campaignId: string; impressions: number; clicks: number; orders: number }>();
  for (const row of campaignMetrics) {
    const campaign = campaignMap.get(row.campaignId) ?? { campaignId: row.campaignId, impressions: 0, clicks: 0, orders: 0 };
    const count = asNumber(row.count);
    if (row.type === "campaign_impression") campaign.impressions += count;
    if (row.type === "campaign_clicked") campaign.clicks += count;
    if (row.type === "order_completed") campaign.orders += count;
    campaignMap.set(row.campaignId, campaign);
  }
  const campaigns = [...campaignMap.values()];
  const byType = (type: string, key: "id" | "city") => {
    const grouped = new Map<string, number>();
    if (key === "id") for (const row of restaurantMetrics) if (row.type === type) grouped.set(row.id, asNumber(row.value));
    if (key === "city") for (const row of cityMetrics) if (row.type === type) grouped.set(row.city, asNumber(row.value));
    return grouped;
  };
  const uniqueVisitorsByRestaurant = new Map(identityRestaurantRows.map((row) => [row.restaurantId, row.visitors]));
  const visits = byType("restaurant_view", "id"), impressions = byType("restaurant_impression", "id"), carts = byType("add_to_cart", "id"), ordersByRestaurant = byType("order_completed", "id");
  const restaurantEngagement = new Map<string, { seconds: number; samples: number }>();
  for (const row of restaurantMetrics) if (row.type === "engagement_summary") {
    const value = restaurantEngagement.get(row.id) ?? { seconds: 0, samples: 0 };
    value.seconds += asNumber(row.engagedSeconds);
    value.samples += asNumber(row.value);
    restaurantEngagement.set(row.id, value);
  }
  const gmvByRestaurant = new Map(restaurantGmv.map((row) => [row.restaurantId, { current: asNumber(row.currentGmv), previous: asNumber(row.priorGmv) }]));
  const restaurantTable = restaurantRows.map((restaurant) => {
    const engagement = restaurantEngagement.get(restaurant.id);
    const gmv = gmvByRestaurant.get(restaurant.id) ?? { current: 0, previous: 0 };
    const orders = ordersByRestaurant.get(restaurant.id) ?? 0;
    return { ...restaurant, impressions: impressions.get(restaurant.id) ?? 0, visitors: uniqueVisitorsByRestaurant.get(restaurant.id) ?? 0, visits: visits.get(restaurant.id) ?? 0, averageEngagedSeconds: engagement?.samples ? Math.round(engagement.seconds / engagement.samples) : 0, cartAdds: carts.get(restaurant.id) ?? 0, orders, gmv: gmv.current, growth: growthRate(gmv.current, gmv.previous) };
  });
  const cityVisits = byType("restaurant_view", "city");
  const topCities = cityRows.map((city) => ({ ...city, visits: cityVisits.get(city.slug) ?? 0 }));
  const trends = [...new Set(trendRows.map((row) => row.day))].map((day) => ({ day, visits: trendRows.filter((row) => row.day === day && row.type === "restaurant_view").reduce((n, row) => n + asNumber(row.count), 0), orders: trendRows.filter((row) => row.day === day && row.type === "order_completed").reduce((n, row) => n + asNumber(row.count), 0) }));
  return { filters, kpis, funnel, devices, sources, cities: topCities, restaurants: restaurantTable, trends, items: [...topItems.map((row) => ({ itemId: row.itemId, type: row.type, count: asNumber(row.count), name: row.name ?? "Archived item" })), ...itemOrderRows.filter((row) => row.itemId).map((row) => ({ itemId: row.itemId!, type: "ordered_quantity", count: asNumber(row.quantity), name: row.name }))], searches: searchRows, searchSummary: { searches: asNumber(searchTotals?.searches), zeroResultSearches: asNumber(searchTotals?.zeroResults), attributedRestaurantVisits: searchVisits }, campaigns };
}

export async function getRestaurantAnalytics(raw: unknown) {
  const session = await getSession();
  if (!session || !(session.role === "admin" || session.role === "manager") || !session.restaurantId) throw new Error("Unauthorized: restaurant analytics access required");
  const filters = filterSchema.parse(raw);
  const scoped = { ...filters, restaurantId: session.restaurantId, citySlug: undefined };
  const previous = previousPeriod(filters.from, filters.to);
  const [{ rows, identities }, returningVisitors, previousData] = await Promise.all([
    readAnalytics(scoped),
    countReturningVisitors(scoped, session.restaurantId),
    readAnalytics({ ...scoped, ...previous }),
  ]);
  const kpis = summarize(rows, identities);
  kpis.returningVisitors = returningVisitors;
  const previousKpis = summarize(previousData.rows, previousData.identities);
  const items = await db.select({ itemId: analyticsDailyAggregates.itemId, type: analyticsDailyAggregates.type, count: sql<number>`sum(${analyticsDailyAggregates.eventCount})::int`, name: menuItems.name }).from(analyticsDailyAggregates)
    .leftJoin(menuItems, sql`${menuItems.id}::text = ${analyticsDailyAggregates.itemId}`)
    .where(and(gte(analyticsDailyAggregates.day, filters.from), lte(analyticsDailyAggregates.day, filters.to), eq(analyticsDailyAggregates.restaurantId, session.restaurantId), inArray(analyticsDailyAggregates.type, ["item_view", "add_to_cart"]), sql`${analyticsDailyAggregates.itemId} <> ''`))
    .groupBy(analyticsDailyAggregates.itemId, analyticsDailyAggregates.type, menuItems.name).orderBy(sql`sum(${analyticsDailyAggregates.eventCount}) desc`).limit(30);
  const ordered = await db.select({ itemId: orderItems.menuItemId, name: orderItems.itemName, quantity: sql<number>`sum(${orderItems.quantity})::int` }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(gte(orders.createdAt, new Date(`${filters.from}T00:00:00+05:00`)), lt(orders.createdAt, nextBusinessDate(filters.to)), eq(orders.restaurantId, session.restaurantId), isNotNull(orderItems.menuItemId)))
    .groupBy(orderItems.menuItemId, orderItems.itemName).orderBy(sql`sum(${orderItems.quantity}) desc`).limit(30);
  const itemStats = new Map<string, { itemId: string; name: string; views: number; cartAdds: number; orders: number }>();
  for (const row of items) {
    const itemId = row.itemId;
    if (!itemId) continue;
    const value = itemStats.get(itemId) ?? { itemId, name: row.name ?? "Archived item", views: 0, cartAdds: 0, orders: 0 };
    if (row.type === "item_view") value.views = asNumber(row.count);
    if (row.type === "add_to_cart") value.cartAdds = asNumber(row.count);
    itemStats.set(itemId, value);
  }
  for (const row of ordered) {
    if (!row.itemId) continue;
    const value = itemStats.get(row.itemId) ?? { itemId: row.itemId, name: row.name ?? "Archived item", views: 0, cartAdds: 0, orders: 0 };
    value.orders = asNumber(row.quantity);
    itemStats.set(row.itemId, value);
  }
  const rankedItems = [...itemStats.values()];
  const growth = {
    visitors: growthRate(kpis.visitors, previousKpis.visitors),
    visits: growthRate(kpis.restaurantVisits, previousKpis.restaurantVisits),
    orders: growthRate(kpis.orders, previousKpis.orders),
  };
  return {
    restaurantName: session.restaurantName,
    filters: { from: filters.from, to: filters.to },
    kpis,
    growth,
    funnel: ["restaurant_impression", "restaurant_view", "item_view", "add_to_cart", "checkout_started", "order_completed"].map((type) => ({ type, count: rows.filter((row) => row.type === type).reduce((sum, row) => sum + row.eventCount, 0) })),
    sources: rows.reduce((acc, row) => { const found = acc.find((item) => item.source === row.source); if (found) found.count += row.eventCount; else acc.push({ source: row.source, count: row.eventCount }); return acc; }, [] as { source: string; count: number }[]),
    devices: rows.reduce((acc, row) => { acc[row.deviceClass] = (acc[row.deviceClass] ?? 0) + row.eventCount; return acc; }, {} as Record<string, number>),
    items: rankedItems,
    highestConvertingItems: rankedItems.filter((item) => item.views >= 5).map((item) => ({ ...item, conversion: itemConversion(item.views, item.orders) })).sort((a, b) => (b.conversion ?? -1) - (a.conversion ?? -1)).slice(0, 10),
  };
}
