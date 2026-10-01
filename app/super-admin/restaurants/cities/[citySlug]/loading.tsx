import { Skeleton } from "@/components/ui/skeleton";

export default function CityLoading() { return <div className="space-y-5"><Skeleton className="h-8 w-44" /><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div><Skeleton className="h-64 w-full" /></div>; }
