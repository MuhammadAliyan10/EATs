"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import type { WeeklyRevenuePoint } from "@/types/analytics";
import { formatCurrency } from "@/lib/utils";

interface RevenueChartProps { data: WeeklyRevenuePoint[] }

const chartConfig = { revenue: { label: "Order value", color: "#6366f1" } } satisfies ChartConfig;
const orderConfig = { orders: { label: "Orders", color: "#06b6d4" } } satisfies ChartConfig;

export function RevenueChart({ data }: RevenueChartProps) {
  const total = data.reduce((sum, point) => sum + point.revenue, 0);
  const bestDay = data.reduce<WeeklyRevenuePoint | null>((best, point) => !best || point.revenue > best.revenue ? point : best, null);
  const totalOrders = data.reduce((sum, point) => sum + point.orders, 0);
  const activeDays = data.filter((point) => point.revenue > 0).length;

  return (
    <Card className="h-full overflow-hidden border-0 shadow-sm ring-1 ring-border/70">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><CardTitle>Order value this week</CardTitle><CardDescription>Daily order totals for the last 7 days, excluding cancelled and rejected orders.</CardDescription></div>
          <div className="rounded-xl bg-indigo-50 px-3 py-2 text-right dark:bg-indigo-950/40"><p className="text-xs text-muted-foreground">7-day order value</p><p className="font-bold text-indigo-700 dark:text-indigo-300">{formatCurrency(total)}</p></div>
        </div>
      </CardHeader>
      <CardContent className="pt-2">
        {totalOrders === 0 ? <div className="flex h-[250px] items-center justify-center text-sm text-muted-foreground">No orders this week yet. They will show here as orders arrive.</div> : (
          <ChartContainer config={chartConfig} className="h-[250px] w-full">
            <AreaChart accessibilityLayer data={data} margin={{ left: 4, right: 10, top: 12, bottom: 0 }}>
              <defs><linearGradient id="adminRevenueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--color-revenue)" stopOpacity={0.3} /><stop offset="95%" stopColor="var(--color-revenue)" stopOpacity={0.02} /></linearGradient></defs>
              <CartesianGrid vertical={false} strokeDasharray="3 5" className="stroke-border" />
              <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} tick={{ fontSize: 11 }} />
              <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11 }} tickFormatter={(value: number) => value >= 1000 ? `Rs. ${Math.round(value / 1000)}k` : `Rs. ${value}`} width={62} />
              <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="line" formatter={(value) => formatCurrency(Number(value))} />} />
              <Area dataKey="revenue" type="monotone" stroke="var(--color-revenue)" strokeWidth={3} fill="url(#adminRevenueFill)" activeDot={{ r: 5 }} />
            </AreaChart>
          </ChartContainer>
        )}
        {totalOrders > 0 && <div className="mt-3 rounded-xl bg-cyan-50/70 px-3 pt-3 dark:bg-cyan-950/20">
          <p className="px-1 text-xs font-medium text-cyan-900 dark:text-cyan-100">Orders each day</p>
          <ChartContainer config={orderConfig} className="h-[105px] w-full">
            <BarChart accessibilityLayer data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
              <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 10 }} width={25} />
              <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
              <Bar dataKey="orders" fill="var(--color-orders)" radius={[5, 5, 0, 0]} maxBarSize={34} />
            </BarChart>
          </ChartContainer>
        </div>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
          <span>{totalOrders.toLocaleString()} orders across {activeDays} {activeDays === 1 ? "day" : "days"}</span>
          {bestDay && bestDay.revenue > 0 && <span>Best day: <strong className="font-semibold text-foreground">{bestDay.date}</strong> · {formatCurrency(bestDay.revenue)}</span>}
        </div>
      </CardContent>
    </Card>
  );
}
