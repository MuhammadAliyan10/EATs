import { Skeleton } from "@/components/ui/skeleton";

export default function DealsLoading() {
  return (
    <div className="space-y-6">
      {/* Page Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-72" />
        </div>
        <Skeleton className="h-10 w-32" />
      </div>

      {/* Deals Grid Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="bg-card border overflow-hidden shadow-sm flex flex-col">
            {/* Header / Image Area Skeleton */}
            <div className="h-32 bg-muted p-4 border-b">
              <div className="flex justify-between">
                <div className="space-y-2">
                  <Skeleton className="h-5 w-16 rounded" />
                  <Skeleton className="h-5 w-24 rounded" />
                </div>
                <Skeleton className="h-5 w-10 rounded-full" />
              </div>
            </div>
            
            {/* Body Skeleton */}
            <div className="p-4 flex-1 flex flex-col">
              <Skeleton className="h-6 w-3/4 mb-3" />
              <div className="space-y-2 mb-6">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-5/6" />
              </div>
              
              <div className="flex items-end justify-between mt-auto pt-4 border-t border-dashed">
                <div className="flex flex-col gap-1">
                  <Skeleton className="h-3 w-10" />
                  <div className="flex gap-2">
                    <Skeleton className="h-7 w-20" />
                    <Skeleton className="h-4 w-16 mt-2" />
                  </div>
                </div>
                <Skeleton className="h-6 w-16 rounded-full" />
              </div>
            </div>
            
            {/* Footer Actions Skeleton */}
            <div className="bg-muted/30 px-4 py-2.5 border-t flex items-center justify-between">
              <Skeleton className="h-4 w-20" />
              <div className="flex items-center gap-2">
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
