import React from "react";
import Link from "next/link";
import { Coffee } from "lucide-react";

export function EndOfFeed({ citySlug }: { citySlug: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center mt-4 mb-28">
      <Coffee className="w-10 h-10 text-muted-foreground/50" />
      <h3 className="text-lg font-bold text-foreground mt-4">Craving something else?</h3>
      <p className="text-sm text-muted-foreground mt-2 max-w-[250px]">
        Explore hundreds of other items in our full menu.
      </p>
      <Link
        href={`/${citySlug}/menu`}
        className="mt-6 bg-secondary text-secondary-foreground px-6 py-2 rounded-full font-semibold text-sm active:scale-95 transition inline-block"
      >
        Browse Full Menu
      </Link>
    </div>
  );
}
