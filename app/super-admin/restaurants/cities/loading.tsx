import { Skeleton } from "@/components/ui/skeleton";

export default function CitiesLoading() {
  return <div className="space-y-5"><div className="space-y-2"><Skeleton className="h-8 w-40" /><Skeleton className="h-4 w-72" /></div><div className="grid grid-cols-2 gap-2 xl:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div><Skeleton className="h-12 w-full" /><div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div></div>;
}
