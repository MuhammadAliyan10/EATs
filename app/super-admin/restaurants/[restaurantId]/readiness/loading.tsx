import { Skeleton } from "@/components/ui/skeleton";

export default function ReadinessReviewLoading() {
  return <section className="space-y-4" aria-label="Loading restaurant review"><Skeleton className="h-8 w-36" /><Skeleton className="h-12 w-72" /><div className="grid gap-4 lg:grid-cols-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-36 w-full" />)}</div></section>;
}
