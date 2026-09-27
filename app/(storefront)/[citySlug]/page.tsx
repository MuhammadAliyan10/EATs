import { db } from "@/database/db";
import { restaurants, menuItems } from "@/database/schema";
import { eq, and } from "drizzle-orm";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Clock, Navigation, MapPin, SearchX, LocateFixed } from "lucide-react";
import { calculateDistanceKm } from "@/lib/utils/delivery-math";
import { DealsCarousel } from "@/components/storefront/home/DealsCarousel";
import { ItemShelf } from "@/components/storefront/feed/ItemShelf";
import { ProductCard } from "@/components/storefront/feed/ProductCard";
import { FeaturedRestaurants } from "@/components/storefront/home/FeaturedRestaurants";
import { EndOfFeed } from "@/components/storefront/home/EndOfFeed";

// Capitalize helper
function capitalize(s: string) {
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export default async function CityPortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ citySlug: string }>;
  searchParams: Promise<{ lat?: string; lng?: string }>;
}) {
  const { citySlug } = await params;
  const { lat, lng } = await searchParams;
  
  const allRestaurants = await db.query.restaurants.findMany({
    where: and(eq(restaurants.isActive, true), eq(restaurants.citySlug, citySlug)),
    with: {
      menuItems: {
        where: eq(menuItems.isAvailable, true),
      },
    },
    orderBy: (restaurants, { asc }) => [asc(restaurants.name)],
  });

  const formattedCityName = capitalize(citySlug.replace("-", " "));
  
  let activeRestaurants = allRestaurants;
  const hasLocation = !!(lat && lng);
  const userLat = hasLocation ? parseFloat(lat) : null;
  const userLng = hasLocation ? parseFloat(lng) : null;

  if (userLat !== null && userLng !== null && !isNaN(userLat) && !isNaN(userLng)) {
    activeRestaurants = allRestaurants.filter((rest) => {
      const distance = calculateDistanceKm(
        userLat,
        userLng,
        Number(rest.latitude),
        Number(rest.longitude)
      );
      return distance <= Number(rest.maxDeliveryRadiusKm);
    });
  }

  // Data Slicing (Mock/Logic)
  const allItems = activeRestaurants.flatMap((rest) =>
    rest.menuItems.map((item) => ({
      id: item.id,
      name: item.name,
      description: item.description || "",
      price: item.basePrice,
      imageUrl: item.imageUrl || "",
      restaurantName: rest.name,
      restaurantLink: `/${rest.citySlug}/${rest.slug}`,
      isAvailable: item.isAvailable ?? true,
      isFeatured: item.isFeatured ?? false,
    }))
  );

  const trendingItems = allItems.filter((i) => i.isFeatured).slice(0, 8);
  // Fallback if not enough featured items
  if (trendingItems.length < 4 && allItems.length > 4) {
    const existingIds = new Set(trendingItems.map((i) => i.id));
    const fallbacks = allItems.filter((i) => !existingIds.has(i.id)).slice(0, 8 - trendingItems.length);
    trendingItems.push(...fallbacks);
  }

  const dealItems = allItems.filter((i) => !i.isFeatured && i.price < 600).slice(0, 8);
  if (dealItems.length === 0 && allItems.length > 8) {
    const existingIds = new Set(dealItems.map((i) => i.id));
    const fallbacks = allItems.filter((i) => !existingIds.has(i.id)).slice(8, 16);
    dealItems.push(...fallbacks);
  }

  const budgetItems = allItems.filter((i) => i.price <= 600).slice(0, 8);

  const restaurantsData = activeRestaurants.map((rest) => ({
    id: rest.id,
    name: rest.name,
    slug: rest.slug,
    citySlug: rest.citySlug,
    imageUrl: "https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&q=80&w=800",
    rating: 4.8,
    deliveryTime: "25-40 min",
    deliveryFee: `Rs. ${rest.baseDeliveryFee}`,
  }));

  return (
    <div className="min-h-screen bg-zinc-50 pb-8 md:pb-16 pt-2">
      
      {/* Edge-to-Edge Mobile Hero Area */}
      <div className="w-full max-w-7xl mx-auto">
        <DealsCarousel />
      </div>

      <div className="container mx-auto px-4 max-w-7xl mt-6">
        
        {hasLocation && (
          <div className="mb-6 flex items-center gap-2 text-sm text-primary bg-primary/10 w-fit px-3 py-1.5 rounded-full font-medium">
            <LocateFixed className="w-4 h-4" />
            Showing restaurants delivering to your location
          </div>
        )}
      </div>

      {/* Feed Sections that respect container space */}
      <div className="w-full max-w-7xl mx-auto mt-2 px-4">
        {/* Empty State */}
        {activeRestaurants.length === 0 || allItems.length === 0 ? (
          <div className="bg-white rounded-3xl border border-zinc-200 p-12 text-center shadow-sm flex flex-col items-center justify-center max-w-2xl mx-auto my-20 mx-4">
            <div className="w-20 h-20 bg-zinc-100 rounded-full flex items-center justify-center text-zinc-400 mb-6">
              <SearchX className="w-10 h-10" />
            </div>
            {hasLocation && allRestaurants.length > 0 ? (
              <>
                <h2 className="text-3xl font-black text-zinc-900 mb-4 tracking-tight">
                  Out of delivery range
                </h2>
                <p className="text-zinc-500 text-lg mb-8 max-w-md">
                  No restaurants currently deliver to this exact location. Try a different address!
                </p>
              </>
            ) : (
              <>
                <h2 className="text-3xl font-black text-zinc-900 mb-4 tracking-tight">
                  We aren&apos;t in this city yet!
                </h2>
                <p className="text-zinc-500 text-lg mb-8 max-w-md">
                  We&apos;re constantly expanding our delivery zones. Check back later to see if we&apos;ve added {formattedCityName}.
                </p>
              </>
            )}
            <Button asChild size="lg" className="h-14 px-8 text-lg font-bold rounded-xl">
              <Link href="/">
                Explore Other Cities
              </Link>
            </Button>
          </div>
        ) : (
          <>
            {/* Section 1: Trending Now */}
            <ItemShelf 
              title="Trending Now" 
              items={trendingItems} 
            />

            {/* Section 2: Exclusive Deals */}
            <ItemShelf 
              title="Today's Deals" 
              subtitle="Grab them before they're gone" 
              items={dealItems} 
            />

            {/* Section 3: Featured Restaurants */}
            <div className="mt-8">
              <FeaturedRestaurants restaurants={restaurantsData} />
            </div>

            {/* Section 4: Pocket Friendly */}
            <ItemShelf 
              title="Pocket Friendly" 
              subtitle="Delicious meals under Rs. 600" 
              items={budgetItems} 
            />

            {/* Section 5: End of Feed CTA */}
            <EndOfFeed citySlug={citySlug} />
          </>
        )}
      </div>
    </div>
  );
}
