"use client";

import React from "react";
import { cn } from "@/lib/utils";

export function QuickCategories() {
  const categories = [
    { id: "all", name: "All", icon: "✨", isActive: true },
    { id: "burgers", name: "Burgers", icon: "🍔", isActive: false },
    { id: "pizza", name: "Pizza", icon: "🍕", isActive: false },
    { id: "popular", name: "Popular", icon: "🔥", isActive: false },
    { id: "delivery", name: "Fast Delivery", icon: "🛵", isActive: false },
    { id: "deals", name: "Deals", icon: "🏷️", isActive: false },
  ];

  return (
    <div className="w-full pb-4">
      <div className="flex overflow-x-auto gap-3 py-2 scrollbar-hide [&::-webkit-scrollbar]:hidden">
        {categories.map((cat) => (
          <button
            key={cat.id}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition-all outline-none",
              cat.isActive
                ? "bg-primary text-primary-foreground shadow-md shadow-primary/20"
                : "bg-white text-zinc-600 border border-zinc-200 shadow-sm hover:border-zinc-300 hover:bg-zinc-50"
            )}
          >
            <span>{cat.icon}</span>
            <span>{cat.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
