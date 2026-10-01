import { Skeleton } from "@/components/ui/skeleton";

export default function CoverageLoading() {
  return <div className="space-y-5"><div className="space-y-2 border-b pb-5"><Skeleton className="h-8 w-48" /><Skeleton className="h-4 w-80 max-w-full" /></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">{Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-24" />)}</div><Skeleton className="h-12 w-full" /><div className="grid gap-4 lg:grid-cols-[1.7fr_.8fr]"><Skeleton className="h-[390px] sm:h-[650px]" /><Skeleton className="h-[500px]" /></div></div>;
}
