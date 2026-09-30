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
      <div className="mx-auto w-full max-w-7xl space-y-3 px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
        <div className="mb-5 grid grid-cols-[minmax(0,7fr)_minmax(7rem,3fr)] gap-3"><Skeleton className="h-11" /><Skeleton className="h-11" /></div>
        {Array.from({ length: 5 }, (_, index) => <div key={index} className="flex items-center gap-4 rounded-2xl border bg-white p-4 sm:p-5"><Skeleton className="size-[76px] shrink-0 rounded-full sm:size-20" /><div className="flex-1 space-y-2"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-4 w-1/3" /><Skeleton className="h-4 w-1/2" /></div></div>)}
      </div>
    </div>
  );
}
