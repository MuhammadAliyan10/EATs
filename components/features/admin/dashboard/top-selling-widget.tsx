import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { TopSellingItem } from "@/types/analytics";
import { formatCurrency } from "@/lib/utils";

interface TopSellingWidgetProps { data: TopSellingItem[] }

const ITEM_COLORS = ["#f97316", "#6366f1", "#06b6d4", "#10b981", "#f59e0b"];

export function TopSellingWidget({ data }: TopSellingWidgetProps) {
  const maxSold = Math.max(...data.map((item) => item.totalSold), 1);

  return (
    <Card className="h-full border-0 shadow-sm ring-1 ring-border/70">
      <CardHeader><CardTitle>Popular menu items</CardTitle><CardDescription>Best sellers by items sold over the last 30 days.</CardDescription></CardHeader>
      <CardContent>
        {data.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">Sales will show here when orders come in.</p> : <div className="space-y-5">
          {data.map((item, index) => <div key={item.id} className="space-y-2">
            <div className="flex items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white" style={{ backgroundColor: ITEM_COLORS[index % ITEM_COLORS.length] }}>{index + 1}</span><div className="min-w-0"><p className="truncate text-sm font-semibold">{item.name}</p><p className="truncate text-xs text-muted-foreground">{item.categoryName}</p></div></div>
              <div className="shrink-0 text-right"><p className="text-sm font-bold tabular-nums">{item.totalSold.toLocaleString()} sold</p><p className="text-xs text-muted-foreground">{formatCurrency(item.totalRevenue)}</p></div>
            </div>
            <div className="ml-11 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${Math.max(4, (item.totalSold / maxSold) * 100)}%`, backgroundColor: ITEM_COLORS[index % ITEM_COLORS.length] }} /></div>
          </div>)}
        </div>}
      </CardContent>
    </Card>
  );
}
