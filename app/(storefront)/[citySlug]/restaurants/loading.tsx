import { Skeleton } from "@/components/ui/skeleton";

export default function RestaurantsLoading() {
  return (
    <div className="min-h-screen bg-zinc-50 pb-24">
      <div className="border-b bg-white px-4 py-5 sm:px-6 sm:py-7">
        <div className="mx-auto w-full max-w-7xl space-y-2">
          <Skeleton className="h-9 w-72 max-w-full" />
          <Skeleton className="h-5 w-64 max-w-full" />
        </div>
      </div>
      <div className="mx-auto w-full max-w-7xl space-y-4 px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="h-9 w-full rounded-full" />
        <Skeleton className="h-8 w-2/3 rounded-full" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => <div key={index} className="overflow-hidden rounded-2xl border bg-white"><Skeleton className="aspect-[16/8] w-full rounded-none" /><div className="space-y-3 p-4"><Skeleton className="h-6 w-3/4" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-4 w-full" /></div></div>)}
        </div>
      </div>
    </div>
  );
}
