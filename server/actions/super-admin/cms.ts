"use server";

import { and, asc, count, desc, eq, ilike, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/database/db";
import { activityLog, categories, cities, deals, marketplaceContent, marketplaceContentEntries, menuItems, restaurants } from "@/database/schema";
import { getSession } from "@/lib/auth/session";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import { deleteMarketplaceAsset } from "@/lib/s3";

const entrySchema = z.object({ type: z.enum(["restaurant", "item", "deal"]), id: z.string().uuid() });
const inputSchema = z.object({
  id: z.string().uuid().optional(), expectedUpdatedAt: z.string().datetime().optional(),
  type: z.enum(["hero", "banner", "collection", "announcement"]),
  collectionType: z.enum(["restaurants", "items", "deals"]).optional(),
  internalName: z.string().trim().min(2).max(120), title: z.string().trim().min(2).max(100),
  subtitle: z.string().trim().max(180).default(""), message: z.string().trim().max(500).default(""),
  imageUrl: z.string().trim().max(500).default(""), mobileImageUrl: z.string().trim().max(500).default(""),
  ctaLabel: z.string().trim().max(40).default(""), ctaType: z.enum(["none", "restaurant", "restaurants", "menu", "deals"]).default("none"),
  ctaRestaurantId: z.string().uuid().optional(), targetRestaurantId: z.string().uuid().nullable().default(null), citySlug: z.string().max(100).nullable().default(null),
  capability: z.enum(["all", "delivery", "pickup", "dine_in"]).default("all"),
  status: z.enum(["draft", "scheduled", "published", "archived"]), priority: z.coerce.number().int().min(-100).max(100).default(0),
  sectionOrder: z.coerce.number().int().min(0).max(1000).default(0),
  startsAt: z.string().datetime().nullable().default(null), endsAt: z.string().datetime().nullable().default(null),
  entries: z.array(entrySchema).max(12).default([]),
}).superRefine((data, ctx) => {
  if (data.endsAt && data.startsAt && Date.parse(data.endsAt) <= Date.parse(data.startsAt)) ctx.addIssue({ code: "custom", path: ["endsAt"], message: "End must be after start." });
  if (data.type !== "collection" && data.capability !== "all") ctx.addIssue({ code: "custom", path: ["capability"], message: "Capability targeting is only available for curated collections." });
  if (data.type === "collection" && !data.collectionType) ctx.addIssue({ code: "custom", path: ["collectionType"], message: "Choose a collection type." });
  if (data.type !== "collection" && data.entries.length) ctx.addIssue({ code: "custom", path: ["entries"], message: "Only collections can contain selected entities." });
  if (data.type !== "announcement" && data.targetRestaurantId) ctx.addIssue({ code: "custom", path: ["targetRestaurantId"], message: "Only announcements can target a restaurant page." });
  if (data.entries.length > 0 && data.type === "collection") {
    const expected = data.collectionType === "restaurants" ? "restaurant" : data.collectionType === "items" ? "item" : "deal";
    if (data.entries.some((entry) => entry.type !== expected)) ctx.addIssue({ code: "custom", path: ["entries"], message: "Collection entries must match its selected type." });
  }
  const isPublishing = data.status === "published" || data.status === "scheduled";
  if (isPublishing && data.ctaType === "restaurant" && !data.ctaRestaurantId) ctx.addIssue({ code: "custom", path: ["ctaRestaurantId"], message: "Choose a restaurant destination." });
  if (isPublishing && data.type === "hero" && (!data.imageUrl || data.ctaType === "none")) ctx.addIssue({ code: "custom", path: ["imageUrl"], message: "A hero needs an image and a valid destination." });
  if (isPublishing && data.type === "banner" && data.ctaType === "none") ctx.addIssue({ code: "custom", path: ["ctaType"], message: "A promotional banner needs a valid destination." });
});

async function requireSuperAdmin() {
  const session = await getSession();
  if (!session || session.role !== "super-admin") throw new Error("Unauthorized: Super Admin access required.");
  return session;
}

function invalidateMarketplace() {
  updateTag("marketplace-content");
  revalidatePath("/[citySlug]", "page");
  revalidatePath("/[citySlug]/[restaurantSlug]", "page");
  revalidatePath("/super-admin/cms");
}

function isSafeMarketplaceImage(url: string) {
  if (!url) return true;
  const base = process.env.NEXT_PUBLIC_R2_PUBLIC_URL?.replace(/\/+$/, "");
  return Boolean(base && url.startsWith(`${base}/marketplace/`) && z.string().url().safeParse(url).success);
}

function getMarketplaceAssetKey(url: string): string | null {
  const baseValue = process.env.NEXT_PUBLIC_R2_PUBLIC_URL;
  if (!baseValue || !url) return null;
  try {
    const asset = new URL(url);
    const base = new URL(baseValue);
    if (asset.origin !== base.origin || asset.search || asset.hash) return null;
    const prefix = `${base.pathname.replace(/\/+$/, "")}/`;
    if (!asset.pathname.startsWith(prefix)) return null;
    const key = decodeURIComponent(asset.pathname.slice(prefix.length));
    return /^marketplace\/[a-zA-Z0-9_-]{1,128}\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,240}$/.test(key) ? key : null;
  } catch {
    return null;
  }
}

async function validateEntities(data: z.infer<typeof inputSchema>) {
  if (data.citySlug) {
    const [city] = await db.select({ slug: cities.slug, active: cities.isActive }).from(cities).where(eq(cities.slug, data.citySlug)).limit(1);
    if (!city || !city.active) throw new Error("Choose an active marketplace city.");
  }
  const capabilityKey = data.capability === "dine_in" ? "dineIn" : data.capability;
  const capabilitySql = capabilityKey === "all" ? undefined : sql`${restaurants.features}->>'onlineStore' = 'true' and ${restaurants.features}->>${capabilityKey} = 'true'`;
  const orderableSql = sql`${restaurants.features}->>'onlineStore' = 'true' and (${restaurants.features}->>'delivery' = 'true' or ${restaurants.features}->>'pickup' = 'true' or ${restaurants.features}->>'dineIn' = 'true')`;
  let targetRestaurantCitySlug: string | null = null;
  if (data.targetRestaurantId) {
    const [target] = await db.select({ id: restaurants.id, active: restaurants.isActive, city: restaurants.citySlug })
      .from(restaurants).where(eq(restaurants.id, data.targetRestaurantId)).limit(1);
    if (!target) throw new Error("Choose an existing restaurant for this announcement.");
    if (data.status !== "draft" && data.status !== "archived" && !target.active) throw new Error("The target restaurant must be active before publishing this announcement.");
    if (data.citySlug && target.city !== data.citySlug) throw new Error("The target restaurant must belong to the selected city.");
    targetRestaurantCitySlug = target.city;
  }
  if (data.ctaType === "restaurant" && data.ctaRestaurantId) {
    const [row] = await db.select({ id: restaurants.id, active: restaurants.isActive, city: restaurants.citySlug, features: restaurants.features }).from(restaurants).where(eq(restaurants.id, data.ctaRestaurantId)).limit(1);
    if (!row || !row.active || (data.citySlug && row.city !== data.citySlug)) throw new Error("Choose an active restaurant in the selected city.");
    const features = restaurantFeaturesSchema.safeParse(row.features);
    if (!features.success || (data.capability === "delivery" && !features.data.delivery) || (data.capability === "pickup" && !features.data.pickup) || (data.capability === "dine_in" && !features.data.dineIn)) throw new Error("The destination restaurant does not support this campaign context.");
  }
  if (data.status === "draft" || data.status === "archived") return targetRestaurantCitySlug;
  if (data.capability !== "all") {
    const cityFilter = data.citySlug ? eq(restaurants.citySlug, data.citySlug) : undefined;
    const eligible = await db.select({ id: restaurants.id }).from(restaurants).where(and(eq(restaurants.isActive, true), cityFilter, capabilitySql)).limit(1);
    if (!eligible.length) throw new Error("No active restaurant in this audience supports the selected fulfillment context.");
  }
  if (data.type === "hero" && !data.imageUrl) throw new Error("Add an image before publishing this hero.");
  if (data.type === "collection") {
    if (!data.collectionType || data.entries.length === 0) throw new Error("Add at least one eligible item to the collection before publishing.");
    const ids = data.entries.map((entry) => entry.id);
    const cityFilter = data.citySlug ? eq(restaurants.citySlug, data.citySlug) : undefined;
    const featureFilter = capabilitySql;
    if (data.collectionType === "restaurants") {
      const rows = await db.select({ id: restaurants.id }).from(restaurants).where(and(inArray(restaurants.id, ids), eq(restaurants.isActive, true), cityFilter, featureFilter));
      if (rows.length !== ids.length) throw new Error("Every featured restaurant must be active, in the selected city, and support the selected context.");
    } else if (data.collectionType === "items") {
      const rows = await db.select({ id: menuItems.id }).from(menuItems).innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId)).innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, restaurants.id))).where(and(inArray(menuItems.id, ids), eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(restaurants.isActive, true), cityFilter, orderableSql, featureFilter, eq(categories.isActive, true), eq(categories.isArchived, false)));
      if (rows.length !== ids.length) throw new Error("Every featured item must be available, in an active restaurant and category, and match the selected city/context.");
    } else {
      const now = new Date();
      const rows = await db.select({ id: deals.id }).from(deals).innerJoin(restaurants, eq(restaurants.id, deals.restaurantId)).where(and(inArray(deals.id, ids), eq(deals.isActive, true), eq(deals.isArchived, false), eq(restaurants.isActive, true), cityFilter, orderableSql, featureFilter, or(isNull(deals.validFrom), sql`${deals.validFrom} <= ${now}`), or(isNull(deals.validUntil), sql`${deals.validUntil} > ${now}`)));
      if (rows.length !== ids.length) throw new Error("Every featured deal must be active, in date, in an active restaurant, and match the selected city/context.");
    }
  }
  return targetRestaurantCitySlug;
}

export async function getMarketplaceCMS(input: { search?: string; type?: string; city?: string; status?: string; page?: number; pageSize?: number } = {}) {
  await requireSuperAdmin();
  const filters = z.object({ search: z.string().trim().max(100).default(""), type: z.enum(["all", "hero", "banner", "collection", "announcement"]).default("all"), city: z.string().max(100).default("all"), status: z.enum(["all", "draft", "scheduled", "published", "expired", "archived"]).default("all"), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(30) }).parse(input);
  const now = new Date();
  const term = filters.search ? `%${filters.search.replaceAll("%", "\\%").replaceAll("_", "\\_")}%` : null;
  const statusWhere = filters.status === "all" ? undefined
    : filters.status === "expired" ? and(inArray(marketplaceContent.status, ["published", "scheduled"]), lte(marketplaceContent.endsAt, now))
      : eq(marketplaceContent.status, filters.status);
  const where = and(filters.type === "all" ? undefined : eq(marketplaceContent.type, filters.type), filters.city === "all" ? undefined : filters.city === "global" ? isNull(marketplaceContent.citySlug) : eq(marketplaceContent.citySlug, filters.city), statusWhere, term ? or(ilike(marketplaceContent.internalName, term), ilike(marketplaceContent.title, term)) : undefined);
  const [rows, cityRows, stats, overviewRows, totalRows] = await Promise.all([
    db.select().from(marketplaceContent).where(where).orderBy(desc(marketplaceContent.updatedAt), asc(marketplaceContent.sectionOrder)).limit(filters.pageSize).offset((filters.page - 1) * filters.pageSize),
    db.select({ slug: cities.slug, name: cities.name, isActive: cities.isActive }).from(cities).orderBy(asc(cities.name)).limit(200),
    db.select({ status: marketplaceContent.status, total: count() }).from(marketplaceContent).groupBy(marketplaceContent.status),
    db.select({ id: marketplaceContent.id, type: marketplaceContent.type, title: marketplaceContent.title, citySlug: marketplaceContent.citySlug, status: marketplaceContent.status, startsAt: marketplaceContent.startsAt, endsAt: marketplaceContent.endsAt, imageUrl: marketplaceContent.imageUrl }).from(marketplaceContent).where(ne(marketplaceContent.status, "archived")).orderBy(desc(marketplaceContent.updatedAt)).limit(500),
    db.select({ total: count() }).from(marketplaceContent).where(where),
  ]);
  const ids = rows.map((row) => row.id);
  const entries = ids.length ? await db.select().from(marketplaceContentEntries).where(inArray(marketplaceContentEntries.contentId, ids)).orderBy(asc(marketplaceContentEntries.sortOrder)).limit(2400) : [];
  const groupedEntries = new Map<string, typeof entries>();
  entries.forEach((entry) => groupedEntries.set(entry.contentId, [...(groupedEntries.get(entry.contentId) ?? []), entry]));
  const [restaurantRefs, itemRefs, dealRefs] = await Promise.all([
    entries.some((entry) => entry.entityType === "restaurant") ? db.select({ id: restaurants.id, active: restaurants.isActive, citySlug: restaurants.citySlug }).from(restaurants).where(inArray(restaurants.id, entries.flatMap((entry) => entry.restaurantId ? [entry.restaurantId] : []))) : Promise.resolve([]),
    entries.some((entry) => entry.entityType === "item") ? db.select({ id: menuItems.id, available: menuItems.isAvailable, archived: menuItems.isArchived, restaurantActive: restaurants.isActive, citySlug: restaurants.citySlug }).from(menuItems).innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId)).where(inArray(menuItems.id, entries.flatMap((entry) => entry.menuItemId ? [entry.menuItemId] : []))) : Promise.resolve([]),
    entries.some((entry) => entry.entityType === "deal") ? db.select({ id: deals.id, active: deals.isActive, archived: deals.isArchived, validUntil: deals.validUntil, validFrom: deals.validFrom, restaurantActive: restaurants.isActive, citySlug: restaurants.citySlug }).from(deals).innerJoin(restaurants, eq(restaurants.id, deals.restaurantId)).where(inArray(deals.id, entries.flatMap((entry) => entry.dealId ? [entry.dealId] : []))) : Promise.resolve([]),
  ]);
  const refIssues = new Map<string, string[]>();
  for (const entry of entries) {
    let issue: string | null = null;
    if (entry.entityType === "restaurant") {
      const linked = restaurantRefs.find((candidate) => candidate.id === entry.restaurantId);
      if (!linked) issue = "Featured restaurant was deleted.";
      else if (!linked.active) issue = "Featured restaurant is inactive.";
      else if (linked.citySlug !== rows.find((row) => row.id === entry.contentId)?.citySlug && rows.find((row) => row.id === entry.contentId)?.citySlug) issue = "Featured restaurant belongs to another city.";
    } else if (entry.entityType === "item") {
      const linked = itemRefs.find((candidate) => candidate.id === entry.menuItemId);
      if (!linked) issue = "Featured item was deleted.";
      else if (!linked.available || linked.archived || !linked.restaurantActive) issue = "Featured item or its restaurant is unavailable.";
      else if (rows.find((row) => row.id === entry.contentId)?.citySlug && linked.citySlug !== rows.find((row) => row.id === entry.contentId)?.citySlug) issue = "Featured item belongs to another city.";
    } else {
      const linked = dealRefs.find((candidate) => candidate.id === entry.dealId);
      if (!linked) issue = "Featured deal was deleted.";
      else if (!linked.active || linked.archived || !linked.restaurantActive || linked.validFrom && linked.validFrom > new Date() || linked.validUntil && linked.validUntil <= new Date()) issue = "Featured deal has expired or is unavailable.";
      else if (rows.find((row) => row.id === entry.contentId)?.citySlug && linked.citySlug !== rows.find((row) => row.id === entry.contentId)?.citySlug) issue = "Featured deal belongs to another city.";
    }
    if (issue) refIssues.set(entry.contentId, [...(refIssues.get(entry.contentId) ?? []), issue]);
  }
  const nowMs = now.getTime();
  const live = overviewRows.filter((row) => ["published", "scheduled"].includes(row.status) && (!row.startsAt || row.startsAt.getTime() <= nowMs) && (!row.endsAt || row.endsAt.getTime() > nowMs));
  const upcoming = overviewRows.filter((row) => row.status === "scheduled" && row.startsAt && row.startsAt.getTime() > nowMs);
  const expired = overviewRows.filter((row) => ["published", "scheduled"].includes(row.status) && row.endsAt && row.endsAt.getTime() <= nowMs);
  const issues = overviewRows.filter((row) => (row.type === "hero" && !row.imageUrl) || (row.citySlug && !cityRows.some((city) => city.slug === row.citySlug && city.isActive)));
  const total = Number(totalRows[0]?.total ?? 0);
  return { items: rows.map((row) => ({ ...row, displayStatus: ["published", "scheduled"].includes(row.status) && row.endsAt && row.endsAt.getTime() <= nowMs ? "expired" : row.status === "scheduled" && row.startsAt && row.startsAt.getTime() <= nowMs ? "published" : row.status, entries: groupedEntries.get(row.id) ?? [], issues: [...(row.type === "hero" && !row.imageUrl ? ["Hero image is missing"] : []), ...(row.citySlug && !cityRows.some((city) => city.slug === row.citySlug && city.isActive) ? ["Target city is inactive or missing"] : []), ...(refIssues.get(row.id) ?? [])] })), cities: cityRows, page: filters.page, pageSize: filters.pageSize, total, pageCount: Math.ceil(total / filters.pageSize), counts: { published: Number(stats.find((row) => row.status === "published")?.total ?? 0), draft: Number(stats.find((row) => row.status === "draft")?.total ?? 0), scheduled: Number(stats.find((row) => row.status === "scheduled")?.total ?? 0), expired: expired.length, issues: issues.length, live: live.map((row) => ({ id: row.id, type: row.type, title: row.title, citySlug: row.citySlug, endsAt: row.endsAt })), upcoming: upcoming.map((row) => ({ id: row.id, type: row.type, title: row.title, citySlug: row.citySlug, startsAt: row.startsAt })) } };
}

export async function searchMarketplaceEntities(input: { type: "restaurants" | "items" | "deals"; query?: string; citySlug?: string; ids?: string[] }) {
  await requireSuperAdmin();
  const parsed = z.object({ type: z.enum(["restaurants", "items", "deals"]), query: z.string().trim().max(80).default(""), citySlug: z.string().max(100).optional(), ids: z.array(z.string().uuid()).max(12).optional() }).parse(input);
  if (parsed.query.length < 2 && !parsed.ids?.length) return [];
  const pattern = `%${parsed.query.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
  const cityFilter = parsed.citySlug ? eq(restaurants.citySlug, parsed.citySlug) : undefined;
  const findById = parsed.ids?.length ? inArray(restaurants.id, parsed.ids) : undefined;
  const findByItemId = parsed.ids?.length ? inArray(menuItems.id, parsed.ids) : undefined;
  const findByDealId = parsed.ids?.length ? inArray(deals.id, parsed.ids) : undefined;
  const textFilter = parsed.query.length >= 2 ? ilike(restaurants.name, pattern) : undefined;
  if (parsed.type === "restaurants") return db.select({ id: restaurants.id, name: restaurants.name, restaurantName: restaurants.name, citySlug: restaurants.citySlug }).from(restaurants).where(and(eq(restaurants.isActive, true), cityFilter, findById ?? textFilter)).orderBy(asc(restaurants.name)).limit(20);
  if (parsed.type === "items") return db.select({ id: menuItems.id, name: menuItems.name, restaurantName: restaurants.name, citySlug: restaurants.citySlug }).from(menuItems).innerJoin(restaurants, eq(restaurants.id, menuItems.restaurantId)).innerJoin(categories, and(eq(categories.id, menuItems.categoryId), eq(categories.restaurantId, restaurants.id))).where(and(eq(menuItems.isAvailable, true), eq(menuItems.isArchived, false), eq(restaurants.isActive, true), eq(categories.isActive, true), eq(categories.isArchived, false), cityFilter, findByItemId ?? (parsed.query.length >= 2 ? ilike(menuItems.name, pattern) : undefined))).orderBy(asc(menuItems.name)).limit(20);
  return db.select({ id: deals.id, name: deals.name, restaurantName: restaurants.name, citySlug: restaurants.citySlug }).from(deals).innerJoin(restaurants, eq(restaurants.id, deals.restaurantId)).where(and(eq(deals.isActive, true), eq(deals.isArchived, false), eq(restaurants.isActive, true), cityFilter, findByDealId ?? (parsed.query.length >= 2 ? ilike(deals.name, pattern) : undefined))).orderBy(asc(deals.name)).limit(20);
}

export async function saveMarketplaceContent(input: unknown) {
  const actor = await requireSuperAdmin();
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Review the content fields and try again.");
  const data = parsed.data;
  const previousImages = data.id
    ? await db.query.marketplaceContent.findFirst({ where: eq(marketplaceContent.id, data.id), columns: { imageUrl: true, mobileImageUrl: true } })
    : undefined;
  const now = new Date();
  if ((data.status === "published" || data.status === "scheduled") && data.endsAt && Date.parse(data.endsAt) <= now.getTime()) {
    throw new Error("This campaign has expired. Choose an end date in the future or save it as a draft.");
  }
  if (data.type === "hero" && (!isSafeMarketplaceImage(data.imageUrl) || !isSafeMarketplaceImage(data.mobileImageUrl))) throw new Error("Images must use the verified Eats Marketplace R2 upload path.");
  if (data.ctaType !== "none" && !data.ctaLabel) throw new Error("Add a label for the selected customer action.");
  const targetRestaurantCitySlug = await validateEntities(data);
  const status = data.status === "published" || data.status === "scheduled"
    ? data.startsAt && Date.parse(data.startsAt) > now.getTime() ? "scheduled" : "published"
    : data.status;
  const values = {
    type: data.type, collectionType: data.type === "collection" ? data.collectionType ?? null : null,
    internalName: data.internalName, title: data.title, subtitle: data.subtitle || null, message: data.message || null,
    imageUrl: data.type === "hero" ? data.imageUrl || null : null, mobileImageUrl: data.type === "hero" ? data.mobileImageUrl || null : null, ctaLabel: data.ctaLabel || null,
    ctaType: data.ctaType === "none" ? null : data.ctaType, ctaRestaurantId: data.ctaType === "restaurant" ? data.ctaRestaurantId ?? null : null,
    targetRestaurantId: data.type === "announcement" ? data.targetRestaurantId : null,
    citySlug: targetRestaurantCitySlug ?? data.citySlug, capability: data.capability, status, priority: data.priority, sectionOrder: data.sectionOrder,
    startsAt: data.startsAt ? new Date(data.startsAt) : null, endsAt: data.endsAt ? new Date(data.endsAt) : null,
    updatedBy: actor.id, updatedAt: now,
    publishedAt: status === "published" ? now : null,
    archivedAt: status === "archived" ? now : null,
  };
  const contentId = await db.transaction(async (tx) => {
    const cityOrderScope = values.citySlug ? eq(marketplaceContent.citySlug, values.citySlug) : isNull(marketplaceContent.citySlug);
    const previous = data.id ? await tx.query.marketplaceContent.findFirst({ where: eq(marketplaceContent.id, data.id), columns: { citySlug: true, sectionOrder: true } }) : undefined;
    const shouldReorder = !previous || previous.citySlug !== values.citySlug || previous.sectionOrder !== data.sectionOrder;
    if (shouldReorder) await tx.update(marketplaceContent).set({ sectionOrder: sql`${marketplaceContent.sectionOrder} + 1`, updatedAt: now })
      .where(and(cityOrderScope, sql`${marketplaceContent.sectionOrder} >= ${data.sectionOrder}`, data.id ? ne(marketplaceContent.id, data.id) : undefined, ne(marketplaceContent.status, "archived")));
    if (data.type === "hero" && status !== "draft" && status !== "archived") {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('eats-marketplace-hero'))`);
      const cityMatch = values.citySlug ? eq(marketplaceContent.citySlug, values.citySlug) : isNull(marketplaceContent.citySlug);
      const overlaps = await tx.select({ id: marketplaceContent.id }).from(marketplaceContent).where(and(ne(marketplaceContent.id, data.id ?? "00000000-0000-0000-0000-000000000000"), eq(marketplaceContent.type, "hero"), cityMatch, inArray(marketplaceContent.status, ["published", "scheduled"]), sql`coalesce(${marketplaceContent.startsAt}, '-infinity'::timestamptz) < coalesce(${values.endsAt}, 'infinity'::timestamptz) and coalesce(${values.startsAt}, now()) < coalesce(${marketplaceContent.endsAt}, 'infinity'::timestamptz)`)).limit(1);
      if (overlaps.length) throw new Error("Another hero is already scheduled for this audience window. City-specific heroes can override a global hero.");
    }
    let id = data.id;
    if (id) {
      if (!data.expectedUpdatedAt) throw new Error("Refresh this content before saving so concurrent edits are not overwritten.");
      const updated = await tx.update(marketplaceContent).set(values).where(and(eq(marketplaceContent.id, id), eq(marketplaceContent.updatedAt, new Date(data.expectedUpdatedAt)))).returning({ id: marketplaceContent.id });
      if (!updated.length) throw new Error("This content changed in another session. Refresh and review the latest version before saving.");
      await tx.delete(marketplaceContentEntries).where(eq(marketplaceContentEntries.contentId, id));
    } else {
      const inserted = await tx.insert(marketplaceContent).values({ ...values, createdBy: actor.id }).returning({ id: marketplaceContent.id });
      id = inserted[0]!.id;
    }
    if (data.entries.length) await tx.insert(marketplaceContentEntries).values(data.entries.map((entry, sortOrder) => ({ contentId: id!, entityType: entry.type, restaurantId: entry.type === "restaurant" ? entry.id : null, menuItemId: entry.type === "item" ? entry.id : null, dealId: entry.type === "deal" ? entry.id : null, sortOrder })));
    await tx.insert(activityLog).values({ userId: null, action: `platform.marketplace_content.${!data.id ? "created" : status === "published" ? "published" : status === "archived" ? "archived" : "updated"}`, targetType: "marketplace_content", targetId: id!, metadata: { actorPlatformAdminId: actor.id, type: data.type, citySlug: values.citySlug, targetRestaurantId: values.targetRestaurantId, status } });
    return id!;
  });
  const retainedImages = new Set([values.imageUrl, values.mobileImageUrl].filter((url): url is string => Boolean(url)));
  const obsoleteImages = [...new Set([previousImages?.imageUrl, previousImages?.mobileImageUrl].filter((url): url is string => typeof url === "string" && url.length > 0 && !retainedImages.has(url)))];
  for (const url of obsoleteImages) {
    const stillReferenced = await db.query.marketplaceContent.findFirst({
      where: or(eq(marketplaceContent.imageUrl, url), eq(marketplaceContent.mobileImageUrl, url)),
      columns: { id: true },
    });
    const key = getMarketplaceAssetKey(url);
    if (!stillReferenced && key) await deleteMarketplaceAsset(key);
  }
  invalidateMarketplace();
  return { success: true as const, id: contentId, status };
}

export async function discardUnattachedMarketplaceImage(input: unknown) {
  await requireSuperAdmin();
  const parsed = z.string().url().safeParse(input);
  if (!parsed.success) return { success: false as const, error: "Invalid artwork URL." };
  const key = getMarketplaceAssetKey(parsed.data);
  if (!key) return { success: false as const, error: "Artwork is not in the marketplace upload storage path." };
  const referenced = await db.query.marketplaceContent.findFirst({
    where: or(eq(marketplaceContent.imageUrl, parsed.data), eq(marketplaceContent.mobileImageUrl, parsed.data)),
    columns: { id: true },
  });
  if (!referenced) await deleteMarketplaceAsset(key);
  return { success: true as const };
}

/** Archive removes a placement from customers; restore returns it safely to draft. */
export async function setMarketplaceContentArchived(input: unknown) {
  const actor = await requireSuperAdmin();
  const parsed = z.object({ id: z.string().uuid(), expectedUpdatedAt: z.string().datetime(), archived: z.boolean() }).parse(input);
  const now = new Date();
  const status = parsed.archived ? "archived" : "draft";
  await db.transaction(async (tx) => {
    const [updated] = await tx.update(marketplaceContent).set({
      status,
      archivedAt: parsed.archived ? now : null,
      publishedAt: null,
      updatedBy: actor.id,
      updatedAt: now,
    }).where(and(
      eq(marketplaceContent.id, parsed.id),
      eq(marketplaceContent.updatedAt, new Date(parsed.expectedUpdatedAt)),
      parsed.archived ? ne(marketplaceContent.status, "archived") : eq(marketplaceContent.status, "archived"),
    )).returning({ id: marketplaceContent.id, type: marketplaceContent.type, citySlug: marketplaceContent.citySlug, targetRestaurantId: marketplaceContent.targetRestaurantId });
    if (!updated) throw new Error("This content changed in another session. Refresh the list and try again.");
    await tx.insert(activityLog).values({
      userId: null,
      action: parsed.archived ? "platform.marketplace_content.archived" : "platform.marketplace_content.restored",
      targetType: "marketplace_content",
      targetId: parsed.id,
      metadata: { actorPlatformAdminId: actor.id, type: updated.type, citySlug: updated.citySlug, targetRestaurantId: updated.targetRestaurantId },
    });
  });
  invalidateMarketplace();
  return { success: true as const, status };
}

export async function duplicateMarketplaceContent(id: string) {
  const actor = await requireSuperAdmin();
  const parsed = z.string().uuid().parse(id);
  const source = await db.query.marketplaceContent.findFirst({ where: eq(marketplaceContent.id, parsed) });
  if (!source) throw new Error("Content not found.");
  const entries = await db.select().from(marketplaceContentEntries).where(eq(marketplaceContentEntries.contentId, parsed)).orderBy(asc(marketplaceContentEntries.sortOrder));
  const inserted = await db.transaction(async (tx) => {
    const [copy] = await tx.insert(marketplaceContent).values({ ...source, id: undefined, internalName: `${source.internalName} (copy)`.slice(0, 120), status: "draft", startsAt: null, endsAt: null, publishedAt: null, archivedAt: null, createdBy: actor.id, updatedBy: actor.id, createdAt: new Date(), updatedAt: new Date() }).returning({ id: marketplaceContent.id });
    if (entries.length) await tx.insert(marketplaceContentEntries).values(entries.map((entry) => ({ contentId: copy!.id, entityType: entry.entityType, restaurantId: entry.restaurantId, menuItemId: entry.menuItemId, dealId: entry.dealId, sortOrder: entry.sortOrder })));
    await tx.insert(activityLog).values({ userId: null, action: "platform.marketplace_content.duplicated", targetType: "marketplace_content", targetId: copy!.id, metadata: { actorPlatformAdminId: actor.id, sourceId: parsed } });
    return copy!.id;
  });
  invalidateMarketplace();
  return { success: true as const, id: inserted };
}
