"use client";

import React, { useState, useMemo, useEffect } from "react";
import { Search, ChevronDown, ChevronUp } from "lucide-react";
import { ProductCard } from "@/components/storefront/feed/ProductCard";

interface MenuItem {
  id: string;
  name: string;
  description: string;
  basePrice: number;
  imageUrl: string;
  restaurantName: string;
  restaurantId: string;
  restaurantSlug: string;
  citySlug: string;
  isAvailable: boolean;
  variants?: { id: string; name: string; price: number }[];
  addOns?: { id: string; name: string; price: number }[];
}

interface CategoryGroup {
  categoryId: string;
  categoryName: string;
  items: MenuItem[];
}

interface MenuClientProps {
  citySlug: string;
  initialData: CategoryGroup[];
  initialQuery?: string;
}

export function MenuClient({ citySlug, initialData, initialQuery = "" }: MenuClientProps) {
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [activeCategory, setActiveCategory] = useState<string>("");

  useEffect(() => {
    if (searchQuery) return;

    const observer = new IntersectionObserver(
      (entries) => {
        // Find the visible section with the highest intersection ratio
        const visibleEntries = entries.filter(e => e.isIntersecting);
        if (visibleEntries.length > 0) {
          // Sort by intersection ratio or simply pick the first one visible
          const activeEntry = visibleEntries.reduce((prev, current) => 
            (prev.intersectionRatio > current.intersectionRatio) ? prev : current
          );
          setActiveCategory(activeEntry.target.id);
        }
      },
      {
        rootMargin: "-20% 0px -60% 0px", // Triggers when section is roughly in the top part of viewport
        threshold: [0, 0.25, 0.5, 0.75, 1],
      }
    );

    const sections = document.querySelectorAll("section[id]");
    sections.forEach((section) => observer.observe(section));

    return () => {
      sections.forEach((section) => observer.unobserve(section));
    };
  }, [searchQuery, initialData]);

  const toggleCategory = (categoryId: string) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) {
        next.delete(categoryId);
      } else {
        next.add(categoryId);
      }
      return next;
    });
  };

  const allItems = useMemo(() => initialData.flatMap((group) => group.items), [initialData]);

  const drinksCategory = useMemo(() => 
    initialData.find((group) => group.categoryName.toLowerCase().includes("drink") || group.categoryName.toLowerCase().includes("beverage"))?.items || [],
  [initialData]);

  const getCrossSells = (item: MenuItem) => {
    // Suggested Drinks: items from drinks category from the same restaurant
    const suggestedDrinks = drinksCategory
      .filter((drink) => drink.restaurantSlug === item.restaurantSlug && drink.id !== item.id)
      .flatMap((drink) => {
        if (drink.variants && drink.variants.length > 0) {
          return drink.variants.map((v) => ({
            id: `${drink.id}-${v.id}`,
            name: `${drink.name} (${v.name})`,
            price: drink.basePrice + v.price,
            imageUrl: drink.imageUrl,
          }));
        }
        return [{
          id: drink.id,
          name: drink.name,
          price: drink.basePrice,
          imageUrl: drink.imageUrl,
        }];
      });

    // Recommended Items: items from the same restaurant, excluding current item and drinks, max 5
    const recommendedItems = allItems
      .filter((rec) => 
        rec.restaurantSlug === item.restaurantSlug && 
        rec.id !== item.id && 
        !drinksCategory.some(d => d.id === rec.id)
      )
      .slice(0, 5)
      .map((rec) => ({
        id: rec.id,
        name: rec.name,
        price: rec.basePrice,
        imageUrl: rec.imageUrl,
      }));

    // Find the category this item belongs to
    const categoryName = initialData.find((group) => group.items.some(i => i.id === item.id))?.categoryName;

    return { suggestedDrinks, recommendedItems, categoryName };
  };

  const searchResults = useMemo(() => {
    if (!searchQuery) return [];
    return allItems
      .filter((item) =>
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.restaurantName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.description.toLowerCase().includes(searchQuery.toLowerCase())
      );
  }, [allItems, searchQuery]);

  return (
    <>
      {/* Search Bar - Sticky */}
      <div className="sticky top-14 md:top-16 z-40 bg-background/95 backdrop-blur-md py-4">
        <div className="px-4 w-full max-w-7xl mx-auto relative">
          <Search className="absolute left-7 top-1/2 -translate-y-1/2 text-muted-foreground w-5 h-5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search for food, restaurants..."
            className="w-full h-12 pl-12 pr-4 rounded-full border border-border/50 bg-muted focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all text-sm font-medium"
          />
        </div>

        {/* Categories Navigation */}
        {!searchQuery && (
          <div className="px-4 w-full max-w-7xl mx-auto mt-4">
            <div className="flex overflow-x-auto gap-2 pb-1 scrollbar-hide">
              {initialData.map((group) => {
                const isActive = activeCategory === group.categoryId;
                return (
                  <button
                    key={group.categoryId}
                    onClick={() => {
                      const el = document.getElementById(group.categoryId);
                      if (el) {
                        el.scrollIntoView({ behavior: "smooth" });
                      }
                    }}
                    className={`whitespace-nowrap px-4 py-2 text-xs font-bold rounded-full transition-all active:scale-95 ${
                      isActive
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "bg-muted text-foreground hover:bg-muted/80"
                    }`}
                  >
                    {group.categoryName}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="max-w-7xl mx-auto pb-28 px-4">
        {searchQuery ? (
          /* Search Results */
          <div className="pt-6">
            <h2 className="text-xl font-bold tracking-tight mb-6 text-foreground">
              Search Results
            </h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
              {searchResults.map((item) => {
                const { suggestedDrinks, recommendedItems, categoryName } = getCrossSells(item);
                return (
                  <div key={item.id} className="h-full">
                    <ProductCard
                      id={item.id}
                      name={item.name}
                      description={item.description}
                      price={item.basePrice}
                      imageUrl={item.imageUrl}
                      restaurantName={item.restaurantName}
                      restaurantId={item.restaurantId}
                      restaurantSlug={item.restaurantSlug}
                      citySlug={item.citySlug}
                      restaurantLink={`/${citySlug}/${item.restaurantSlug}`}
                      isAvailable={item.isAvailable}
                      variants={item.variants}
                      addOns={item.addOns}
                      categoryName={categoryName}
                      suggestedDrinks={suggestedDrinks}
                      recommendedItems={recommendedItems}
                    />
                  </div>
                );
              })}
              {searchResults.length === 0 && (
                <div className="col-span-2 md:col-span-3 lg:col-span-4 py-12 flex flex-col items-center justify-center text-center">
                  <Search className="w-10 h-10 text-muted-foreground mb-3 opacity-20" />
                  <h3 className="font-bold text-lg text-zinc-900">No items found</h3>
                  <p className="text-sm text-muted-foreground">
                    Try adjusting your search query.
                  </p>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Capped Preview Feed */
          <div>
            {initialData.map((group) => {
              const isExpanded = expandedCategories.has(group.categoryId);
              const hasMore = group.items.length > 4;
              const itemsToShow = isExpanded ? group.items : group.items.slice(0, 4);

              return (
                <section id={group.categoryId} key={group.categoryId} className="my-8 scroll-mt-48">
                  <h2 className="text-2xl font-black tracking-tight mb-5 text-foreground">
                    {group.categoryName}
                  </h2>
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                    {itemsToShow.map((item) => {
                      const { suggestedDrinks, recommendedItems, categoryName } = getCrossSells(item);
                      return (
                        <div key={item.id} className="h-full">
                          <ProductCard
                            id={item.id}
                            name={item.name}
                            description={item.description}
                            price={item.basePrice}
                            imageUrl={item.imageUrl}
                            restaurantName={item.restaurantName}
                            restaurantId={item.restaurantId}
                            restaurantSlug={item.restaurantSlug}
                            citySlug={item.citySlug}
                            restaurantLink={`/${citySlug}/${item.restaurantSlug}`}
                            isAvailable={item.isAvailable}
                            variants={item.variants}
                            addOns={item.addOns}
                            categoryName={categoryName}
                            suggestedDrinks={suggestedDrinks}
                            recommendedItems={recommendedItems}
                          />
                        </div>
                      );
                    })}
                  </div>

                  {hasMore && (
                    <div className="mt-4">
                      <button
                        onClick={() => toggleCategory(group.categoryId)}
                        className="w-full py-3 px-4 rounded-xl font-bold text-sm bg-muted text-foreground hover:bg-muted/80 transition-colors flex items-center justify-center gap-2 active:scale-[0.98]"
                      >
                        {isExpanded ? (
                          <>
                            Collapse <ChevronUp className="w-4 h-4" />
                          </>
                        ) : (
                          <>
                            View all {group.items.length} {group.categoryName} <ChevronDown className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
