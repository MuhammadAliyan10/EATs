import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { OrderSourceData } from "@/types/analytics";
import { formatCurrency } from "@/lib/utils";
import { EatsBarChart } from "@/components/charts/eats-visualizations";
import { eatsChartColors } from "@/components/charts/eats-chart-colors";

interface OrderSourceChartProps { data: OrderSourceData[] }

const SOURCE_DETAILS: Record<string, { label: string }> = {
  website: { label: "Website" },
  whatsapp: { label: "WhatsApp" },
  qr: { label: "QR menu" },
  admin: { label: "Staff entered" },
  system: { label: "Other" },
};

export function OrderSourceChart({ data }: OrderSourceChartProps) {
  const sources = data.map((item) => {
    const key = String(item.source ?? "other").toLowerCase();
    const details = SOURCE_DETAILS[key] ?? { label: key.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()) };
    return { ...item, key, ...details };
  }).sort((left, right) => right.orders - left.orders);
  const totalOrders = sources.reduce((sum, item) => sum + item.orders, 0);

  return (
    <Card className="h-full border-0 shadow-sm ring-1 ring-border/70">
      <CardHeader><CardTitle>Where orders come from</CardTitle><CardDescription>Orders and their total value by channel over the last 30 days.</CardDescription></CardHeader>
      <CardContent>
        {totalOrders === 0 ? <div className="flex h-[250px] items-center justify-center text-center text-sm text-muted-foreground">No orders to compare yet.</div> : <div className="space-y-5">
          <div className="rounded-xl bg-muted/40 px-4 py-3"><p className="text-xs text-muted-foreground">Orders in view</p><p className="text-2xl font-bold">{totalOrders.toLocaleString()}</p></div>
          <EatsBarChart data={sources.map((source) => ({ label: source.label, orders: source.orders }))} categoryKey="label" valueKey="orders" label="Orders" color={eatsChartColors.orders} emptyMessage="No orders to compare yet." />
          <div className="space-y-2">{sources.map((source) => <div key={source.key} className="flex items-center justify-between gap-3 border-b pb-2 text-sm last:border-0"><span className="truncate font-medium">{source.label}</span><span className="shrink-0 text-right tabular-nums">{formatCurrency(source.revenue)} · {totalOrders ? Math.round((source.orders / totalOrders) * 100) : 0}%</span></div>)}</div>
        </div>}
      </CardContent>
    </Card>
  );
}
