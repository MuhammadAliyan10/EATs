"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StorefrontProductCard } from "@/components/storefront/StorefrontProductCard";
import { cn } from "@/lib/utils";
import type { StorefrontMenuItemRestaurant, StorefrontMenuNavigationCategory } from "@/lib/storefront/menu-navigation-types";

type MenuNavigationProps = {
  categories: StorefrontMenuNavigationCategory[];
  restaurant: StorefrontMenuItemRestaurant;
  themeColor: string;
};

const MENU_NAVIGATION_OFFSET_PX = 116;
const PREVIEW_ITEM_COUNT = 4;

function normalizeSearchText(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

export function MenuNavigation({ categories, restaurant, themeColor }: MenuNavigationProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(categories[0]?.id ?? null);
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(() => new Set());
  const searchInputRef = useRef<HTMLInputElement>(null);
  const categorySectionsRef = useRef(new Map<string, HTMLElement>());
  const categoryButtonsRef = useRef(new Map<string, HTMLButtonElement>());
  const normalizedQuery = normalizeSearchText(searchQuery);
  const isSearching = normalizedQuery.length > 0;
  const categoryBadgeColor = /^#[0-9a-fA-F]{6}$/.test(themeColor) ? themeColor : "#FF5733";

  const filteredCategories = useMemo(() => {
    if (!isSearching) return categories;
    return categories.flatMap((category) => {
      const categoryMatches = normalizeSearchText(category.name).includes(normalizedQuery);
      const matchingItems = categoryMatches ? category.items : category.items.filter((item) =>
        normalizeSearchText(item.name).includes(normalizedQuery)
        || normalizeSearchText(item.description ?? "").includes(normalizedQuery),
      );
      return matchingItems.length ? [{ ...category, items: matchingItems }] : [];
    });
  }, [categories, isSearching, normalizedQuery]);

  const matchingItemCount = useMemo(
    () => filteredCategories.reduce((count, category) => count + category.items.length, 0),
    [filteredCategories],
  );

  useEffect(() => {
    if (isSearching || categories.length === 0 || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const activeEntry = entries.filter((entry) => entry.isIntersecting)
        .sort((first, second) => first.boundingClientRect.top - second.boundingClientRect.top)[0];
      const categoryId = activeEntry?.target.getAttribute("data-menu-category-id");
      if (categoryId) setActiveCategoryId(categoryId);
    }, { rootMargin: `-${MENU_NAVIGATION_OFFSET_PX}px 0px -60% 0px`, threshold: 0 });
    for (const category of categories) {
      const section = categorySectionsRef.current.get(category.id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, [categories, isSearching]);

  useEffect(() => {
    if (isSearching || !activeCategoryId) return;
    categoryButtonsRef.current.get(activeCategoryId)?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "nearest",
      inline: "nearest",
    });
  }, [activeCategoryId, isSearching]);

  function goToCategory(categoryId: string) {
    const section = categorySectionsRef.current.get(categoryId);
    if (!section) return;
    setActiveCategoryId(categoryId);
    section.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "start",
    });
  }

  function clearSearch() {
    setSearchQuery("");
    searchInputRef.current?.focus();
  }

  function toggleCategory(categoryId: string) {
    setExpandedCategories((current) => {
      const next = new Set(current);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  }

  function renderGrid(category: StorefrontMenuNavigationCategory, items: StorefrontMenuNavigationCategory["items"]) {
    return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {items.map((item) => <StorefrontProductCard
        key={item.id}
        item={item}
        restaurant={restaurant}
        categoryName={category.name}
        showRestaurantName={false}
        canOrder={restaurant.canOrder && !restaurant.isDigitalMenu}
      />)}
    </div>;
  }

  return (
    <section aria-labelledby="storefront-menu-heading" className="space-y-4">
      <h2 id="storefront-menu-heading" className="text-xl font-bold tracking-tight sm:text-2xl">Menu</h2>
      {categories.length === 0 ? <p role="status" className="py-6 text-sm text-muted-foreground">This menu doesn’t have any available items right now.</p> : <>
        <div className="sticky top-0 z-30 -mx-4 border-y border-border bg-background/95 px-4 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/90 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className="relative mx-auto max-w-6xl">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <label htmlFor="storefront-menu-search" className="sr-only">Search menu</label>
            <Input ref={searchInputRef} id="storefront-menu-search" type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.currentTarget.value)} placeholder="Search menu" autoComplete="off" className="h-11 rounded-lg bg-background pl-10 pr-11 text-sm" />
            {searchQuery ? <Button type="button" variant="ghost" size="icon" onClick={clearSearch} aria-label="Clear menu search" className="absolute right-1 top-1/2 size-9 -translate-y-1/2 rounded-md text-muted-foreground"><X className="size-4" aria-hidden="true" /></Button> : null}
          </div>
          {!isSearching ? <nav aria-label="Menu categories" className="mx-auto mt-2 max-w-6xl">
            <div className="flex snap-x snap-mandatory gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {categories.map((category) => {
                const isActive = activeCategoryId === category.id;
                return <Button key={category.id} ref={(element) => {
                  if (element) categoryButtonsRef.current.set(category.id, element);
                  else categoryButtonsRef.current.delete(category.id);
                }} type="button" variant="ghost" aria-current={isActive ? "location" : undefined} aria-label={`Go to ${category.name}`} onClick={() => goToCategory(category.id)} className={cn(
                  "h-10 max-w-[12rem] shrink-0 snap-start rounded-lg px-3 text-sm font-medium text-foreground hover:bg-muted",
                  isActive && "bg-foreground text-background hover:bg-foreground hover:text-background",
                )} style={isActive ? { backgroundColor: categoryBadgeColor, color: "#fff" } : undefined}><span className="truncate">{category.name}</span></Button>;
              })}
            </div>
          </nav> : null}
        </div>

        {isSearching ? <div className="space-y-4 pt-1">
          <div className="flex items-baseline justify-between gap-3"><h3 className="text-xl font-bold tracking-tight sm:text-2xl">Search results</h3><p className="text-xs text-muted-foreground" aria-live="polite">{matchingItemCount} {matchingItemCount === 1 ? "item" : "items"}</p></div>
          {matchingItemCount === 0 ? <div className="flex flex-col items-center gap-2 py-10 text-center" role="status"><Search className="size-5 text-muted-foreground" aria-hidden="true" /><p className="font-medium">No menu items found</p><p className="text-sm text-muted-foreground">Try another search or clear it to browse the menu.</p><Button type="button" variant="outline" onClick={clearSearch} className="mt-2 h-10 rounded-lg px-4">Clear search</Button></div> : <div className="space-y-5">{filteredCategories.map((category) => <section key={category.id} aria-label={category.name} className="space-y-3"><h4 className="text-sm font-semibold text-muted-foreground">{category.name}</h4>{renderGrid(category, category.items)}</section>)}</div>}
        </div> : <div className="space-y-7">
          {categories.map((category) => {
            const expanded = expandedCategories.has(category.id);
            const visibleItems = expanded ? category.items : category.items.slice(0, PREVIEW_ITEM_COUNT);
            const remaining = category.items.length - PREVIEW_ITEM_COUNT;
            return <section key={category.id} id={`menu-category-${category.id}`} data-menu-category-id={category.id} aria-labelledby={`menu-category-heading-${category.id}`} ref={(element) => {
              if (element) categorySectionsRef.current.set(category.id, element);
              else categorySectionsRef.current.delete(category.id);
            }} style={{ scrollMarginTop: `calc(${MENU_NAVIGATION_OFFSET_PX}px + env(safe-area-inset-top))`, contentVisibility: "auto", containIntrinsicSize: "auto 420px" }} className="space-y-3">
              <h3 id={`menu-category-heading-${category.id}`} className="break-words text-xl font-bold tracking-tight sm:text-2xl">{category.name}</h3>
              {renderGrid(category, visibleItems)}
              {remaining > 0 ? <Button type="button" variant="ghost" onClick={() => toggleCategory(category.id)} className="h-10 rounded-lg px-0 text-sm font-medium text-foreground hover:bg-transparent hover:underline">
                {expanded ? "Show fewer" : `View all ${category.items.length} ${category.name}`}
              </Button> : null}
            </section>;
          })}
        </div>}
      </>}
    </section>
  );
}
