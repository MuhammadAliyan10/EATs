import { Skeleton } from "@/components/ui/skeleton";

function RailSkeleton({ count = 4 }: { count?: number }) {
  return (
    <section className="space-y-3" aria-label="Loading discovery items">
      <Skeleton className="h-6 w-44" />
      <div className="flex gap-3 overflow-hidden">
        {Array.from({ length: count }, (_, index) => (
          <div className="w-[56%] shrink-0 space-y-2 sm:w-[34%] md:w-[27%] lg:w-[22%]" key={index}>
            <Skeleton className="aspect-[4/3] w-full rounded-xl" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-2/5" />
          </div>
        ))}
      </div>
    </section>
  );
}

export default function CityHomeLoading() {
  return (
    <div className="w-full" aria-label="Loading Eats discovery">
      <Skeleton className="h-[228px] w-full rounded-none sm:h-[250px] lg:h-[300px]" />
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-7 px-4 pb-[calc(88px+3.5rem+env(safe-area-inset-bottom))] pt-4 sm:gap-9 sm:px-6 sm:pb-10 lg:gap-10 lg:px-8">
        <div className="flex gap-2 overflow-hidden"><Skeleton className="h-10 w-28 shrink-0 rounded-full" /><Skeleton className="h-10 w-32 shrink-0 rounded-full" /><Skeleton className="h-10 w-24 shrink-0 rounded-full" /><Skeleton className="h-10 w-28 shrink-0 rounded-full" /></div>
        <RailSkeleton />
        <RailSkeleton />
        <RailSkeleton />
      </div>
    </div>
  );
}
