"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { ChevronRight, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

interface HorizontalSliderProps {
  title: string;
  titleHref?: string;
  showAllHref?: string;
  children: React.ReactNode;
  className?: string;
}

export function HorizontalSlider({
  title,
  titleHref = "#",
  showAllHref = "#",
  children,
  className,
}: HorizontalSliderProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const scrollLeft = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: -400, behavior: "smooth" });
    }
  };

  const scrollRight = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: 400, behavior: "smooth" });
    }
  };

  return (
    <div className={cn("w-full", className)}>
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-6 md:mb-8 gap-4">
        <Link href={titleHref} className="flex items-center gap-2 group cursor-pointer outline-none w-fit">
          <h2 className="text-2xl md:text-[28px] font-semibold tracking-tight text-zinc-900">
            {title}
          </h2>
          <ChevronRight className="w-5 h-5 text-zinc-900 mt-1 transition-transform group-hover:translate-x-1" />
        </Link>

        <div className="hidden md:flex items-center gap-4">
          <div className="flex items-center gap-2">
            <button
              onClick={scrollLeft}
              className="h-9 w-9 flex items-center justify-center rounded-full border border-zinc-200 bg-white hover:border-zinc-300 hover:shadow-sm transition-all text-zinc-600 shadow-sm active:scale-95"
              aria-label="Scroll left"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              onClick={scrollRight}
              className="h-9 w-9 flex items-center justify-center rounded-full border border-zinc-200 bg-white hover:border-zinc-300 hover:shadow-sm transition-all text-zinc-600 shadow-sm active:scale-95"
              aria-label="Scroll right"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
          {showAllHref && (
            <Link href={showAllHref} className="text-[15px] font-medium text-zinc-900 hover:underline underline-offset-4">
              Show all
            </Link>
          )}
        </div>
      </div>

      <div
        ref={scrollContainerRef}
        className="flex overflow-x-auto gap-6 pb-8 snap-x snap-mandatory [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] -mx-4 px-4 md:mx-0 md:px-0 scroll-smooth"
      >
        {children}
      </div>
    </div>
  );
}
