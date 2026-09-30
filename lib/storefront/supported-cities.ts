import "server-only";

import { unstable_cache } from "next/cache";
import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "@/database/db";
import { restaurants } from "@/database/schema";

const readSupportedCitySlugs = unstable_cache(
  async () => {
    const rows = await db
      .select({ slug: restaurants.citySlug })
      .from(restaurants)
      .where(and(eq(restaurants.isActive, true), ne(restaurants.citySlug, "")))
      .groupBy(restaurants.citySlug)
      .orderBy(asc(restaurants.citySlug))
      .limit(100);

    return rows.map(({ slug }) => slug);
  },
  ["public-supported-cities-v1"],
  { revalidate: 600, tags: ["restaurants", "public-supported-cities"] },
);

export async function getSupportedCities(): Promise<{ slug: string; name: string }[]> {
  const slugs = await readSupportedCitySlugs();

  return slugs.map((slug) => {
    const displaySlug = slug.replace(/eats$/i, "");
    return {
      slug,
      name: displaySlug.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()).trim() || slug,
    };
  });
}
