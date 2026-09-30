import { db } from "@/database/db";
import { restaurants, categories, menuItems } from "@/database/schema";
import { eq, and } from "drizzle-orm";
import { MenuClient } from "@/components/storefront/menu/MenuClient";

export default async function MenuPage({
  params,
  searchParams,
}: {
  params: Promise<{ citySlug: string }>;
  searchParams: Promise<{ search?: string }>;
}) {
  const [{ citySlug }, query] = await Promise.all([params, searchParams]);

  // Fetch active restaurants in this city with their items
  const cityRestaurants = await db.query.restaurants.findMany({
    where: and(eq(restaurants.isActive, true), eq(restaurants.citySlug, citySlug)),
    with: {
      menuItems: {
        where: eq(menuItems.isAvailable, true),
        with: {
          variants: true,
          addOns: true,
        },
      },
    },
  });

  const allItems = cityRestaurants.flatMap(r => 
    r.menuItems.map(i => ({ ...i, restaurant: r }))
  );

  // Fetch active categories
  const allCategories = await db.query.categories.findMany({
    where: eq(categories.isActive, true),
    orderBy: (categories, { asc }) => [asc(categories.name)],
  });

  // Group items & convert to strictly primitive types
  const groupedMenu = allCategories.map(cat => {
    const items = allItems
      .filter(item => item.categoryId === cat.id)
      .map(item => ({
        id: String(item.id),
        restaurantId: String(item.restaurant.id),
        name: String(item.name),
        description: String(item.description || ""),
        basePrice: Number(item.basePrice),
        imageUrl: String(item.imageUrl || ""),
        restaurantName: String(item.restaurant.name),
        restaurantSlug: String(item.restaurant.slug),
        citySlug: String(item.restaurant.citySlug),
        isAvailable: Boolean(item.isAvailable ?? true),
        variants: item.variants ? item.variants.map((v) => ({
          id: String(v.id),
          name: String(v.name),
          price: Number(v.price),
        })) : [],
        addOns: item.addOns ? item.addOns.map((a) => ({
          id: String(a.id),
          name: String(a.name),
          price: Number(a.price),
        })) : [],
      }));
    return {
      categoryId: String(cat.id),
      categoryName: String(cat.name),
      items,
    };
  }).filter(group => group.items.length > 0);

  return (
    <div className="min-h-screen bg-zinc-50 pb-28">
      <MenuClient 
        citySlug={citySlug} 
        initialData={groupedMenu} 
        initialQuery={query.search ?? ""}
      />
    </div>
  );
}
