"use client";

import React from "react";
import { RestaurantCard, RestaurantCardProps } from "@/components/storefront/feed/RestaurantCard";

interface FeaturedRestaurantsProps {
  restaurants: RestaurantCardProps[];
}

export function FeaturedRestaurants({ restaurants }: FeaturedRestaurantsProps) {
  if (!restaurants || restaurants.length === 0) return null;

  return (
    <div className="w-full mt-8">
      {/* Header */}
      <h2 className="text-xl font-bold tracking-tight text-foreground mb-3">
        Local Favorites
      </h2>

      {/* Slider Container */}
      <div className="flex overflow-x-auto gap-4 pb-4 snap-x snap-mandatory scrollbar-hide">
        {restaurants.map((restaurant, index) => (
          <RestaurantCard key={`${restaurant.id}-${index}`} {...restaurant} />
        ))}
      </div>
    </div>
  );
}
