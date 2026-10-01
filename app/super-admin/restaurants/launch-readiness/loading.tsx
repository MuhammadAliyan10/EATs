import { Skeleton } from "@/components/ui/skeleton";

export default function LaunchReadinessLoading() {
  return <section className="space-y-5" aria-label="Loading launch readiness"><Skeleton className="h-10 w-64" /><Skeleton className="h-16 w-full" /><Skeleton className="h-12 w-full" /><div className="space-y-2 rounded-lg border p-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div></section>;
}
