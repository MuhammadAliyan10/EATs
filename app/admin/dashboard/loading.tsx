import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="flex flex-col justify-between gap-4 border-b pb-5 md:flex-row md:items-center">
        <div className="space-y-2"><Skeleton className="h-9 w-64" /><Skeleton className="h-4 w-80 max-w-full" /></div>
        <Skeleton className="h-24 w-full md:w-[420px]" />
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[142px] w-full" />)}</div>
      <div className="grid gap-6 lg:grid-cols-3"><Skeleton className="h-[520px] w-full lg:col-span-2" /><Skeleton className="h-[520px] w-full" /></div>
      <div className="grid gap-6 lg:grid-cols-2"><Skeleton className="h-[320px] w-full" /><Skeleton className="h-[320px] w-full" /></div>
      <Skeleton className="h-[420px] w-full" />
    </div>
  );
}
