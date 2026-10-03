import "server-only";

import { unstable_cache } from "next/cache";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/database/db";
import { cities } from "@/database/schema";

const readSupportedCitySlugs = unstable_cache(
  async () => {
    const rows = await db
      .select({ slug: cities.slug, name: cities.name, mapRegionCode: cities.mapRegionCode })
      .from(cities)
      .where(eq(cities.isActive, true))
      .orderBy(desc(cities.priority), asc(cities.name))
      .limit(100);

    return rows;
  },
  ["public-supported-cities-v3"],
  { revalidate: 600, tags: ["cities", "public-supported-cities"] },
);

export async function getSupportedCities(): Promise<{ slug: string; name: string; mapRegionCode: string | null }[]> {
  return (await readSupportedCitySlugs()).map(({ slug, name, mapRegionCode }) => ({ slug, name, mapRegionCode }));
}
