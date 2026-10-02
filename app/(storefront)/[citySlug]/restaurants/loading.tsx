import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shared/page-header";

export default function RestaurantsLoading() {
  return (
    <div className="min-h-[calc(100svh-3.5rem)] bg-muted/20 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-12">
      <main className="mx-auto w-full max-w-7xl px-4 pb-8 pt-5 sm:px-6 sm:pt-7 lg:px-8">
        <PageHeader heading={<Skeleton className="h-9 w-72 rounded-md" />} />
        
        <div className="mb-4">
          <Skeleton className="h-11 w-full rounded-full shadow-sm" />
        </div>
        
        <div className="mb-3 flex gap-2 overflow-hidden pb-1">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-24 shrink-0 rounded-full" />
          ))}
        </div>
        
        <div className="mb-4 flex min-h-10 items-center justify-between border-b pb-3">
          <Skeleton className="h-5 w-24 rounded" />
          <Skeleton className="h-9 w-40 rounded" />
        </div>
        
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="overflow-hidden rounded-2xl border bg-card">
              <Skeleton className="aspect-[16/8] w-full rounded-none sm:aspect-[16/7]" />
              <div className="p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <Skeleton className="h-6 w-3/4 rounded" />
                  <Skeleton className="h-5 w-12 shrink-0 rounded" />
                </div>
                <Skeleton className="mt-1 h-4 w-1/2 rounded" />
                <Skeleton className="mt-3 h-4 w-2/3 rounded" />
                <div className="mt-3 flex gap-1.5 border-t pt-3">
                  <Skeleton className="h-6 w-20 rounded-full" />
                  <Skeleton className="h-6 w-20 rounded-full" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
