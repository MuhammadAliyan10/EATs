import { db } from "@/database/db";
import { menuItems, restaurants } from "@/database/schema";
import { eq, desc } from "drizzle-orm";
import { ProductCard } from "@/components/storefront/product-card";
import { HorizontalSlider } from "@/components/ui/horizontal-slider";
export async function TrendingItems() {
  const items = await db
    .select({
      id: menuItems.id,
      name: menuItems.name,
      basePrice: menuItems.basePrice,
      imageUrl: menuItems.imageUrl,
      restaurantName: restaurants.name,
      restaurantSlug: restaurants.slug,
      citySlug: restaurants.citySlug,
    })
    .from(menuItems)
    .innerJoin(restaurants, eq(menuItems.restaurantId, restaurants.id))
    .where(eq(menuItems.isAvailable, true))
    .limit(8);

  return (
    <section className="py-20 md:py-24 px-4 max-w-7xl mx-auto w-full bg-zinc-50">
      <HorizontalSlider title="Trending Cravings">
        {items.map((item) => (
          <ProductCard
            key={item.id}
            id={item.id}
            name={item.name}
            restaurantName={item.restaurantName}
            restaurantSlug={item.restaurantSlug}
            citySlug={item.citySlug}
            imageUrl={item.imageUrl ?? undefined}
            price={item.basePrice}
            badge="Trending"
          />
        ))}
      </HorizontalSlider>
    </section>
  );
}
