import { Skeleton } from "@/components/ui/skeleton";

function HomeRailSkeleton({ restaurant = false }: { restaurant?: boolean }) {
  return <section className="space-y-3" aria-label="Loading Eats picks">
    <div className="space-y-1"><Skeleton className="h-6 w-40" /><Skeleton className="h-4 w-56" /></div>
    <div className="flex gap-3 overflow-hidden">
      {Array.from({ length: 3 }, (_, index) => <div className={`${restaurant ? "w-[72%] min-[390px]:w-[65%] min-[440px]:w-[57%] sm:w-[42%] md:w-[32%] lg:w-[24%]" : "w-[57%] min-[390px]:w-[53%] min-[440px]:w-[46%] sm:w-[34%] md:w-[27%] lg:w-[22%]"} shrink-0 space-y-2`} key={index}>
        <Skeleton className="aspect-[16/10] w-full rounded-xl" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-2/5" />
      </div>)}
    </div>
  </section>;
}

export default function CityHomeLoading() {
  return <div className="w-full" aria-label="Loading Eats discovery" aria-busy="true">
    <div className="mx-auto w-full max-w-7xl px-4 pb-1 pt-4 sm:px-6 sm:pt-6 lg:px-8">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="mt-2 h-4 w-56" />
      <Skeleton className="mt-3 h-12 w-full max-w-2xl rounded-xl sm:h-[3.25rem]" />
    </div>
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-4 sm:gap-8 sm:px-6 sm:pb-12 lg:gap-9 lg:px-8">
      <div className="flex gap-2 overflow-hidden"><Skeleton className="h-9 w-28 shrink-0 rounded-full" /><Skeleton className="h-9 w-32 shrink-0 rounded-full" /><Skeleton className="h-9 w-24 shrink-0 rounded-full" /></div>
      <HomeRailSkeleton />
      <HomeRailSkeleton />
      <HomeRailSkeleton restaurant />
    </div>
  </div>;
}
