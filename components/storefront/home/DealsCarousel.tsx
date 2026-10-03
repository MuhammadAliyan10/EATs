"use client";

import React, { useMemo } from "react";
import Image from "next/image";
import Autoplay from "embla-carousel-autoplay";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";

export function DealsCarousel() {
  const deals = [
    {
      id: 1,
      title: "50% OFF",
      subtitle: "Classy Crave Zinger Combo",
      image: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&q=80&w=1200",
    },
    {
      id: 2,
      title: "Rs. 200 OFF",
      subtitle: "On all Family Pizzas",
      image: "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&q=80&w=1200",
    },
    {
      id: 3,
      title: "FREE DRINK",
      subtitle: "With any Loaded Fries",
      image: "https://images.unsplash.com/photo-1576107232684-1279f390859f?auto=format&fit=crop&q=80&w=1200",
    },
  ];

  const plugin = useMemo(() => Autoplay({ delay: 4000, stopOnInteraction: true }), []);

  return (
    <div className="relative w-full overflow-hidden">
      <Carousel
        plugins={[plugin]}
        className="w-full"
        opts={{
          loop: true,
          align: "start",
        }}
      >
        <CarouselContent className="-ml-0">
          {deals.map((deal) => (
            <CarouselItem key={deal.id} className="pl-0 w-full">
              <div className="relative w-full h-[180px] sm:h-[250px] flex flex-col justify-center">
                <Image
                  src={deal.image}
                  alt={deal.subtitle}
                  fill
                  sizes="100vw"
                  className="object-cover"
                  priority={deal.id === 1}
                />
                <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/50 to-transparent" />
                
                <div className="absolute inset-0 flex flex-col justify-center items-start p-6 md:p-12 w-[85%] sm:w-[60%] z-10">
                  <span className="text-[12px] md:text-sm font-bold tracking-wider text-primary uppercase mb-2">
                    LIMITED TIME
                  </span>
                  <h2 className="text-2xl md:text-4xl font-extrabold text-white leading-tight mb-3">
                    {deal.title} <br className="hidden md:block"/> {deal.subtitle}
                  </h2>
                  <button className="bg-primary hover:bg-primary/90 text-primary-foreground px-6 py-2.5 text-sm md:text-base font-bold rounded-full shadow-lg active:scale-95 transition-all">
                    Order Now
                  </button>
                </div>
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        <div className="hidden md:block">
          <CarouselPrevious className="left-4 absolute bg-black/30 text-white border-none hover:bg-black/50" />
          <CarouselNext className="right-4 absolute bg-black/30 text-white border-none hover:bg-black/50" />
        </div>
      </Carousel>
    </div>
  );
}
