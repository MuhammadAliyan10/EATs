// app/(storefront)/[citySlug]/[restaurantSlug]/loading.tsx
import { Skeleton } from "@/components/ui/skeleton";

export default function RestaurantStorefrontLoading() {
  return (
    <div className="min-h-[calc(100svh-3.5rem)] bg-muted/40" aria-busy="true" aria-label="Loading restaurant menu">
      <header className="bg-background">
        {/* Banner */}
        <div className="relative aspect-[16/7] w-full bg-muted sm:aspect-[16/6]">
          <Skeleton className="absolute inset-0 rounded-none" />
          <Skeleton className="absolute left-3 top-3 h-10 w-20 rounded-lg sm:left-5 sm:top-5" />
          <Skeleton className="absolute right-3 top-3 h-8 w-20 rounded-full sm:right-5 sm:top-5" />
        </div>

        {/* Identity */}
        <div className="mx-auto max-w-6xl px-4 pb-5 pt-1 sm:px-6 sm:pb-6 lg:px-8">
          <div className="relative -mt-5 flex items-end gap-3 sm:-mt-6 sm:gap-4">
            <Skeleton className="size-[76px] shrink-0 rounded-full ring-1 ring-border sm:size-20" />
            <div className="min-w-0 flex-1 space-y-2 pb-1">
              <Skeleton className="h-6 w-2/3 max-w-[200px]" />
              <Skeleton className="h-4 w-3/4 max-w-[260px]" />
            </div>
          </div>

          {/* Tags + service modes */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Skeleton className="h-6 w-16 rounded-sm" />
            <Skeleton className="h-6 w-14 rounded-sm" />
            <Skeleton className="h-6 w-20 rounded-sm" />
            <Skeleton className="h-4 w-4 rounded-full" />
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-5 w-16" />
          </div>

          {/* Location */}
          <Skeleton className="mt-3 h-5 w-3/4 max-w-xs" />

          {/* Action buttons */}
          <div className="mt-4 flex gap-2">
            <Skeleton className="h-11 w-36 flex-1 sm:flex-none" />
            <Skeleton className="h-11 w-20 flex-1 sm:flex-none" />
          </div>

          {/* Social buttons */}
          <div className="mt-3 flex gap-2">
            <Skeleton className="h-8 w-24 rounded-sm" />
            <Skeleton className="h-8 w-24 rounded-sm" />
            <Skeleton className="h-8 w-24 rounded-sm" />
            <Skeleton className="h-8 w-20 rounded-sm" />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-7 px-4 pb-12 pt-5 sm:space-y-8 sm:px-6 lg:px-8">
        {/* Featured section */}
        <section className="space-y-3" aria-hidden="true">
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-4 w-48" />
          <div className="flex gap-3 overflow-hidden">
            {[0, 1, 2].map((i) => (
              <div key={i} className="w-[min(68vw,260px)] shrink-0 overflow-hidden rounded-xl border border-border/70">
                <Skeleton className="aspect-[4/3] w-full rounded-none" />
                <div className="space-y-1.5 p-3">
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="mt-1 h-7 w-20 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Menu photos */}
        <section className="space-y-3" aria-hidden="true">
          <Skeleton className="h-6 w-32" />
          <div className="flex gap-2 overflow-hidden">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-square w-20 shrink-0 rounded-lg" />)}
          </div>
        </section>

        {/* Reviews */}
        <section className="space-y-3" aria-hidden="true">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-4 w-44" />
        </section>

        {/* About */}
        <section className="space-y-1.5" aria-hidden="true">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-full max-w-lg" />
          <Skeleton className="h-4 w-4/5 max-w-md" />
        </section>

        {/* Restaurant information */}
        <section className="space-y-4" aria-hidden="true">
          <Skeleton className="h-6 w-48" />
          <div className="divide-y divide-border/60">
            <div className="flex items-center gap-3 py-4">
              <Skeleton className="size-5 shrink-0 rounded-full" />
              <Skeleton className="h-4 w-28" />
            </div>
            <div className="flex items-center gap-3 py-4">
              <Skeleton className="size-5 shrink-0 rounded-full" />
              <Skeleton className="h-4 w-32" />
            </div>
            <div className="flex items-center gap-3 py-4">
              <Skeleton className="size-5 shrink-0 rounded-full" />
              <Skeleton className="h-4 w-36" />
            </div>
          </div>
        </section>

        {/* Menu */}
        <Skeleton className="h-7 w-20" />
        <div className="sticky top-0 space-y-2 border-y border-border bg-background py-2" aria-hidden="true">
          <Skeleton className="h-11 w-full rounded-lg" />
          <div className="flex gap-2 overflow-hidden">
            <Skeleton className="h-10 w-24 shrink-0 rounded-lg" />
            <Skeleton className="h-10 w-28 shrink-0 rounded-lg" />
            <Skeleton className="h-10 w-20 shrink-0 rounded-lg" />
            <Skeleton className="h-10 w-24 shrink-0 rounded-lg" />
          </div>
        </div>
        {[0, 1].map((section) => (
          <section key={section} className="space-y-3 pt-2" aria-hidden="true">
            <Skeleton className="h-6 w-40" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="overflow-hidden rounded-xl border border-border/70">
                  <Skeleton className="aspect-[4/3] w-full rounded-none" />
                  <div className="space-y-1.5 p-3">
                    <Skeleton className="h-4 w-5/6" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-4/5" />
                    <Skeleton className="mt-1 h-7 w-20 rounded-md" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
        <span className="sr-only">Loading restaurant menu</span>
      </main>
    </div>
  );
}
