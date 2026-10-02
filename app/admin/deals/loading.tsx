import { Skeleton } from "@/components/ui/skeleton";

export default function DealsLoading() {
  return (
    <div className="space-y-6">
      {/* Page Header Skeleton */}
      <div className="flex flex-col items-start justify-between gap-2 pb-5 md:flex-row md:items-center border-b mb-5">
        <div className="space-y-2">
          <Skeleton className="h-8 w-48 rounded" />
          <Skeleton className="h-4 w-72 rounded" />
        </div>
        <Skeleton className="h-10 w-32 rounded-md" />
      </div>

      {/* Deals Grid Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="bg-card border overflow-hidden shadow-sm flex flex-col rounded-xl">
            {/* Header / Image Area Skeleton */}
            <div className="relative h-32 bg-muted p-4 border-b">
              <div className="absolute top-3 left-3 flex flex-col gap-1.5 items-start">
                <Skeleton className="h-5 w-16 rounded" />
                <Skeleton className="h-5 w-20 rounded" />
              </div>
              <div className="absolute top-3 right-3">
                <Skeleton className="h-6 w-11 rounded-full" />
              </div>
            </div>
            
            {/* Body Skeleton */}
            <div className="p-4 flex-1 flex flex-col">
              <Skeleton className="h-6 w-3/4 mb-2 rounded-md" />
              <div className="space-y-2 mb-4 flex-1">
                <Skeleton className="h-3 w-full rounded" />
                <Skeleton className="h-3 w-5/6 rounded" />
              </div>
              
              <div className="flex items-end justify-between mt-auto pt-4 border-t border-dashed">
                <div className="flex flex-col gap-1">
                  <Skeleton className="h-3 w-10 rounded" />
                  <div className="flex items-baseline gap-2">
                    <Skeleton className="h-7 w-20 rounded" />
                    <Skeleton className="h-4 w-16 rounded" />
                  </div>
                </div>
                <Skeleton className="h-6 w-16 rounded-full" />
              </div>
            </div>
            
            {/* Footer Actions Skeleton */}
            <div className="bg-muted/30 px-4 py-2.5 border-t flex items-center justify-between">
              <Skeleton className="h-4 w-16 rounded" />
              <div className="flex items-center gap-1">
                <Skeleton className="h-8 w-8 rounded-md" />
                <Skeleton className="h-8 w-8 rounded-md" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
