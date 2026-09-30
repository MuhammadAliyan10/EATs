import Link from "next/link";
import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CityHomeDiscovery } from "@/components/storefront/home/CityHomeDiscovery";
import { getCityHomeData } from "@/lib/storefront/city-home-data";

function parseCoordinates(lat?: string, lng?: string) {
  if (!lat || !lng) return null;
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

export default async function CityPortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ citySlug: string }>;
  searchParams: Promise<{ lat?: string; lng?: string }>;
}) {
  const [{ citySlug }, query] = await Promise.all([params, searchParams]);
  const data = await getCityHomeData(citySlug, parseCoordinates(query.lat, query.lng));
  const hasAnyDiscovery = data.hero || data.categories.length || data.popular.length || data.trending.length || data.featured.length || data.deals.length || data.restaurants.length;

  if (!hasAnyDiscovery) {
    const cityName = citySlug.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
    return (
      <div className="mx-auto flex min-h-[55vh] w-full max-w-2xl flex-col items-center justify-center px-5 py-14 text-center">
        <span className="mb-4 flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground"><SearchX className="size-7" aria-hidden="true" /></span>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950">No restaurants in {cityName} yet</h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">We don&apos;t have active restaurants to show here right now. Check back soon.</p>
        <Button asChild className="mt-5"><Link href="/">Explore other cities</Link></Button>
      </div>
    );
  }

  return <CityHomeDiscovery data={data} citySlug={citySlug} />;
}
