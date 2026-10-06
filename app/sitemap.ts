import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/database/db";
import { cities, restaurants } from "@/database/schema";

const siteUrl = "https://eatspk.com";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const supportedCities = await db.select({ slug: cities.slug })
    .from(cities)
    .where(eq(cities.isActive, true))
    .orderBy(desc(cities.priority), asc(cities.name))
    .limit(100);
  const publicRestaurants = await db.select({ citySlug: restaurants.citySlug, slug: restaurants.slug })
    .from(restaurants)
    .innerJoin(cities, eq(cities.slug, restaurants.citySlug))
    .where(and(eq(restaurants.isActive, true), eq(cities.isActive, true)))
    .orderBy(restaurants.citySlug, restaurants.slug)
    .limit(45_000);

  return [
    { url: siteUrl, changeFrequency: "daily", priority: 1 },
    { url: `${siteUrl}/partner`, changeFrequency: "monthly", priority: 0.7 },
    ...supportedCities.flatMap(({ slug }) => {
      const cityUrl = `${siteUrl}/${encodeURIComponent(slug)}`;
      return [
        { url: cityUrl, changeFrequency: "daily" as const, priority: 0.9 },
        { url: `${cityUrl}/restaurants`, changeFrequency: "daily" as const, priority: 0.8 },
        { url: `${cityUrl}/menu`, changeFrequency: "daily" as const, priority: 0.8 },
        { url: `${cityUrl}/deals`, changeFrequency: "daily" as const, priority: 0.7 },
      ];
    }),
    ...publicRestaurants.map(({ citySlug, slug }) => ({
      url: `${siteUrl}/${encodeURIComponent(citySlug)}/${encodeURIComponent(slug)}`,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
