import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getSupportedCities } from "@/lib/storefront/supported-cities";

const siteUrl = "https://eatspk.com";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const cities = await getSupportedCities();

  return [
    { url: siteUrl, changeFrequency: "daily", priority: 1 },
    { url: `${siteUrl}/partner`, changeFrequency: "monthly", priority: 0.7 },
    ...cities.flatMap(({ slug }) => {
      const cityUrl = `${siteUrl}/${encodeURIComponent(slug)}`;
      return [
        { url: cityUrl, changeFrequency: "daily" as const, priority: 0.9 },
        { url: `${cityUrl}/restaurants`, changeFrequency: "daily" as const, priority: 0.8 },
        { url: `${cityUrl}/menu`, changeFrequency: "daily" as const, priority: 0.8 },
        { url: `${cityUrl}/deals`, changeFrequency: "daily" as const, priority: 0.7 },
      ];
    }),
  ];
}
