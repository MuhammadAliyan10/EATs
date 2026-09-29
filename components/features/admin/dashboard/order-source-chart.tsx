import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { OrderSourceData } from "@/types/analytics";
import { formatCurrency } from "@/lib/utils";

interface OrderSourceChartProps { data: OrderSourceData[] }

const SOURCE_DETAILS: Record<string, { label: string; color: string }> = {
  website: { label: "Website", color: "#6366f1" },
  whatsapp: { label: "WhatsApp", color: "#22c55e" },
  qr: { label: "QR menu", color: "#06b6d4" },
  admin: { label: "Staff entered", color: "#f59e0b" },
  system: { label: "Other", color: "#8b5cf6" },
};

export function OrderSourceChart({ data }: OrderSourceChartProps) {
  const sources = data.map((item) => {
    const key = String(item.source ?? "other").toLowerCase();
    const details = SOURCE_DETAILS[key] ?? { label: key.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()), color: "#8b5cf6" };
    return { ...item, key, ...details };
  }).sort((left, right) => right.orders - left.orders);
  const totalOrders = sources.reduce((sum, item) => sum + item.orders, 0);

  return (
    <Card className="h-full border-0 shadow-sm ring-1 ring-border/70">
      <CardHeader><CardTitle>Where orders come from</CardTitle><CardDescription>Orders and their total value by channel over the last 30 days.</CardDescription></CardHeader>
      <CardContent>
        {totalOrders === 0 ? <div className="flex h-[250px] items-center justify-center text-center text-sm text-muted-foreground">No orders to compare yet.</div> : <div className="space-y-5">
          <div className="rounded-xl bg-muted/40 px-4 py-3"><p className="text-xs text-muted-foreground">Orders in view</p><p className="text-2xl font-bold">{totalOrders.toLocaleString()}</p></div>
          {sources.map((source) => <div key={source.key} className="space-y-2">
            <div className="flex items-center justify-between gap-3 text-sm"><span className="flex min-w-0 items-center gap-2 font-medium"><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: source.color }} /><span className="truncate">{source.label}</span></span><span className="shrink-0 text-right tabular-nums"><strong>{source.orders.toLocaleString()}</strong><span className="ml-2 text-xs text-muted-foreground">{totalOrders ? Math.round((source.orders / totalOrders) * 100) : 0}%</span></span></div>
            <div className="h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full transition-[width]" style={{ width: `${totalOrders ? (source.orders / totalOrders) * 100 : 0}%`, backgroundColor: source.color }} /></div>
            <p className="text-right text-xs text-muted-foreground">{formatCurrency(source.revenue)} order value</p>
          </div>)}
        </div>}
      </CardContent>
    </Card>
  );
}
