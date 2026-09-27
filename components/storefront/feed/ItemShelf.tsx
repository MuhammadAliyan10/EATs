"use client";

import React from "react";
import Link from "next/link";
import { ProductCard, ProductCardProps } from "@/components/storefront/feed/ProductCard";

interface ItemShelfProps {
  title: string;
  subtitle?: string;
  items: ProductCardProps[];
  seeAllLink?: string;
}

export function ItemShelf({ title, subtitle, items, seeAllLink = "#" }: ItemShelfProps) {
  if (!items || items.length === 0) return null;

  return (
    <div className="w-full mt-8">
      {/* Header */}
      <div className="flex justify-between items-end mb-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground">{title}</h2>
          {subtitle && <p className="text-sm text-muted-foreground mt-0.5">{subtitle}</p>}
        </div>
        <Link href={seeAllLink} className="text-sm font-semibold text-primary hover:underline pb-0.5 shrink-0">
          See all
        </Link>
      </div>

      {/* Slider Container */}
      <div className="flex overflow-x-auto gap-3 pb-4 snap-x snap-mandatory scrollbar-hide [&::-webkit-scrollbar]:hidden">
        {items.map((item, index) => (
          <div key={`${item.id}-${index}`} className="w-[55%] sm:w-[40%] md:w-[30%] shrink-0 snap-start h-full">
            <ProductCard {...item} />
          </div>
        ))}
      </div>
    </div>
  );
}
