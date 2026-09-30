import { Skeleton } from "@/components/ui/skeleton";

export default function RestaurantStorefrontLoading() {
  return (
    <div className="min-h-[calc(100svh-3.5rem)] bg-background" aria-busy="true" aria-label="Loading restaurant menu">
      <header>
        <div className="relative aspect-[16/7] w-full bg-muted sm:aspect-[16/6]">
          <Skeleton className="absolute inset-0 rounded-none" />
          <Skeleton className="absolute left-3 top-3 h-11 w-20 rounded-lg sm:left-5 sm:top-5" />
          <Skeleton className="absolute right-3 top-3 h-8 w-20 rounded-full sm:right-5 sm:top-5" />
        </div>
        <div className="mx-auto max-w-6xl px-4 pb-5 sm:px-6 lg:px-8">
          <div className="relative -mt-6 flex items-end gap-3 sm:gap-4">
            <Skeleton className="size-[76px] shrink-0 rounded-xl border-4 border-background sm:size-20" />
            <div className="min-w-0 flex-1 space-y-2 pb-1">
              <Skeleton className="h-6 w-2/3 max-w-sm" />
              <Skeleton className="h-4 w-3/4 max-w-md" />
            </div>
          </div>
          <Skeleton className="mt-3 h-5 w-2/3 max-w-sm" />
          <div className="mt-3 flex gap-2"><Skeleton className="h-10 w-20 rounded-lg" /><Skeleton className="h-10 w-24 rounded-lg" /><Skeleton className="h-10 w-24 rounded-lg" /></div>
          <div className="mt-3 space-y-2"><Skeleton className="h-4 w-full max-w-3xl" /><Skeleton className="h-4 w-4/5 max-w-2xl" /><Skeleton className="h-4 w-2/3 max-w-xl" /></div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-4 px-4 pb-[calc(env(safe-area-inset-bottom)+6rem)] pt-2 sm:px-6 lg:px-8">
        <Skeleton className="h-7 w-20" />
        <div className="sticky top-0 space-y-2 border-y border-border bg-background py-2" aria-hidden="true">
          <Skeleton className="h-11 w-full rounded-lg" />
          <div className="flex gap-2 overflow-hidden"><Skeleton className="h-10 w-24 shrink-0 rounded-lg" /><Skeleton className="h-10 w-28 shrink-0 rounded-lg" /><Skeleton className="h-10 w-20 shrink-0 rounded-lg" /><Skeleton className="h-10 w-24 shrink-0 rounded-lg" /></div>
        </div>
        {[0, 1].map((section) => <section key={section} className="space-y-3 pt-2" aria-hidden="true">
          <Skeleton className="h-6 w-40" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((item) => <div key={item} className="overflow-hidden rounded-xl border border-border/70">
              <Skeleton className="aspect-[4/3] w-full rounded-none" />
              <div className="space-y-1.5 p-3"><Skeleton className="h-4 w-5/6" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /><Skeleton className="mt-1 h-7 w-20 rounded-md" /></div>
            </div>)}
          </div>
        </section>)}
        <span className="sr-only">Loading restaurant menu</span>
      </main>
    </div>
  );
}
