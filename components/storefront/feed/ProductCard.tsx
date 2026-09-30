"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ItemCustomizationDrawer } from "@/components/storefront/menu/ItemCustomizationDrawer";

export interface ProductCardProps {
  id: string;
  name: string;
  description: string;
  price: number;
  imageUrl: string;
  restaurantName: string;
  restaurantId: string;
  restaurantSlug: string;
  citySlug: string;
  restaurantLink?: string;
  isAvailable?: boolean;
  variants?: { id: string; name: string; price: number }[];
  addOns?: { id: string; name: string; price: number }[];
  categoryName?: string;
  suggestedDrinks?: { id: string; name: string; price: number; imageUrl?: string }[];
  recommendedItems?: { id: string; name: string; price: number; imageUrl?: string }[];
}

export function ProductCard({
  id,
  name,
  description,
  price,
  imageUrl,
  restaurantName,
  restaurantId,
  restaurantSlug,
  citySlug,
  restaurantLink,
  isAvailable = true,
  variants,
  addOns,
  categoryName,
  suggestedDrinks,
  recommendedItems,
}: ProductCardProps) {
  const product = {
    id,
    name,
    description,
    price,
    imageUrl,
    restaurantName,
    restaurantId,
    restaurantSlug,
    citySlug,
    categoryName,
    variants,
    addOns,
    suggestedDrinks,
    recommendedItems,
  };

  return (
    <ItemCustomizationDrawer
      product={product}
      trigger={
        <div className="flex flex-col bg-card rounded-md overflow-hidden shadow-sm border border-border/40 transition-all active:scale-[0.98] h-full cursor-pointer hover:border-primary/50 text-left">
          {/* Top: Image Section */}
          <div className="relative w-full aspect-video bg-card pt-2 px-2 shrink-0">
            <div className="relative w-full h-full rounded-t-md overflow-hidden bg-muted">
              <Image
                src={imageUrl || "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&q=80&w=600"}
                alt={name}
                fill
                sizes="(max-width: 768px) 50vw, 30vw"
                className="object-cover"
              />

              {!isAvailable && (
                <div className="absolute inset-0 bg-black/60 flex items-center justify-center backdrop-blur-[2px]">
                  <span className="bg-background/90 text-foreground font-black px-4 py-1.5 rounded-full text-sm uppercase tracking-wider">
                    Sold Out
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Bottom: Content Section */}
          <div className="p-3 flex flex-col gap-1 flex-grow">
            <div className="flex-grow flex flex-col justify-start">
              <h3 className="font-bold text-sm leading-tight truncate text-foreground">
                {name}
              </h3>
              {restaurantLink ? (
                <p className="text-[10px] text-muted-foreground truncate hover:underline">
                  {restaurantName}
                </p>
              ) : (
                <p className="text-[10px] text-muted-foreground truncate">
                  {restaurantName}
                </p>
              )}
            </div>

            {/* Conversion Zone */}
            <div className="flex flex-wrap items-center justify-between mt-2 pt-2 border-t border-border/30 shrink-0 gap-2">
              <span className="font-extrabold text-base tracking-tight text-foreground">
                Rs. {price}
              </span>
              <div
                className="flex-1 min-w-[100px] text-center bg-primary text-primary-foreground text-[11px] font-bold px-3 py-1.5 rounded-full shadow-sm disabled:opacity-50 whitespace-nowrap"
              >
                {isAvailable ? "Add to bucket" : "Unavailable"}
              </div>
            </div>
          </div>
        </div>
      }
    />
  );
}
