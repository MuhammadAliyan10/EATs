"use client";

import Image from "next/image";
import Link from "next/link";
import { Heart, Star } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ProductCardProps {
  id: string;
  name: string;
  restaurantName: string;
  restaurantSlug?: string;
  citySlug?: string;
  imageUrl?: string;
  price: number;
  rating?: number;
  reviewCount?: number;
  deliveryTime?: string;
  badge?: string;
  className?: string;
}

export function ProductCard({
  id,
  name,
  restaurantName,
  restaurantSlug = "store",
  citySlug = "city",
  imageUrl,
  price,
  rating = 4.9,
  reviewCount = 128,
  deliveryTime = "15-20 min",
  badge,
  className
}: ProductCardProps) {
  const linkHref = `/${citySlug}/${restaurantSlug}`;

  return (
    <Link href={linkHref} className={cn("group flex flex-col gap-3 min-w-[280px] w-full max-w-[320px] outline-none snap-start", className)}>
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-zinc-200">
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt={name}
            fill
            sizes="(max-width: 768px) 100vw, 320px"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-zinc-200/50 text-zinc-400">
            <span className="text-5xl">🍔</span>
          </div>
        )}
        
        {badge && (
          <div className="absolute top-3 left-3 z-10 bg-white/95 backdrop-blur-sm px-3 py-1 rounded-full text-xs font-bold text-zinc-900 shadow-sm">
            {badge}
          </div>
        )}

        <button 
          className="absolute top-3 right-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 backdrop-blur-sm text-zinc-600 transition-colors hover:text-red-500 hover:scale-110 active:scale-95 shadow-sm"
          onClick={(e) => { e.preventDefault(); /* handle favorite */ }}
        >
          <Heart className="h-4 w-4" />
        </button>
      </div>

      <div className="flex flex-col">
        <h3 className="font-semibold text-zinc-900 text-[16px] leading-tight line-clamp-2">
          {name}
        </h3>
        <p className="text-[15px] text-zinc-500 mt-1">{restaurantName}</p>
        <p className="text-[15px] text-zinc-500">{deliveryTime}</p>
        
        <div className="flex items-center justify-between mt-2 pt-1">
          <div className="flex items-center gap-1 text-[15px] font-medium text-zinc-900">
            <Star className="h-4 w-4 fill-zinc-900" />
            <span>{rating}</span>
            <span className="text-zinc-500 font-normal">({reviewCount})</span>
          </div>
          <div className="text-[15px] text-zinc-900">
            Rs. {price}
          </div>
        </div>
      </div>
    </Link>
  );
}
