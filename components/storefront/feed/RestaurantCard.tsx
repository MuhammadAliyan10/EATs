import React from "react";
import Link from "next/link";
import Image from "next/image";
import { Star, Clock, Bike } from "lucide-react";

export interface RestaurantCardProps {
  id: string;
  name: string;
  slug: string;
  citySlug: string;
  imageUrl?: string;
  rating?: number;
  deliveryTime?: string;
  deliveryFee?: string;
}

export function RestaurantCard({
  name,
  slug,
  citySlug,
  imageUrl,
  rating = 4.8,
  deliveryTime = "25-40 min",
  deliveryFee = "Rs. 20/km",
}: RestaurantCardProps) {
  const fallbackImage =
    "https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&q=80&w=800";

  return (
    <Link
      href={`/${citySlug}/${slug}`}
      className="w-[260px] sm:w-[280px] shrink-0 snap-center rounded-2xl overflow-hidden relative group block"
    >
      <div className="relative w-full aspect-video bg-muted">
        <Image
          src={imageUrl || fallbackImage}
          alt={name}
          fill
          className="object-cover group-hover:scale-105 transition-transform duration-500"
          sizes="(max-width: 768px) 260px, 280px"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />

        <div className="absolute bottom-0 w-full p-3 flex flex-col gap-1">
          <h3 className="font-bold text-white text-base truncate">{name}</h3>
          <div className="flex items-center text-[11px] text-white/90 gap-2 font-medium">
            <div className="flex items-center gap-1">
              <Star className="w-3 h-3 fill-primary text-primary" />
              <span>{rating}</span>
            </div>
            <span>•</span>
            <div className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>{deliveryTime}</span>
            </div>
            <span>•</span>
            <div className="flex items-center gap-1">
              <Bike className="w-3 h-3" />
              <span>{deliveryFee}</span>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}
