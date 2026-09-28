import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="w-full pb-12 space-y-6">
      {/* Banner & Header Skeleton */}
      <div className="w-full relative h-[250px] md:h-[350px] rounded-t-xl bg-muted overflow-hidden">
        <Skeleton className="w-full h-full" />
      </div>

      <div className="relative px-4 sm:px-8 lg:px-12 bg-transparent pb-8 w-full">
        <div className="-mt-12 sm:-mt-16 flex flex-row items-center gap-6 relative z-10 w-full mb-8">
          <Skeleton className="w-24 h-24 sm:w-32 sm:h-32 rounded-full border-4 border-background shrink-0" />
          <div className="pt-14 sm:pt-16 flex-1 space-y-2">
            <Skeleton className="h-8 w-48 sm:w-64" />
            <Skeleton className="h-4 w-32" />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          <div className="lg:col-span-2 space-y-8">
            {/* Form Fields Skeleton */}
            <div className="space-y-4">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="space-y-4">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-24 w-full" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          </div>
          <div className="lg:col-span-1 space-y-6">
            <div className="space-y-4">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="space-y-4">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-24 w-full" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
