"use client";

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { OrderSourceData } from "@/types/analytics";
import { formatCurrency } from "@/lib/utils";
import { Pie } from "@visx/shape";

interface OrderSourceChartProps { data: OrderSourceData[] }

const SOURCE_DETAILS: Record<string, { label: string }> = {
  website: { label: "Website" },
  whatsapp: { label: "WhatsApp" },
  qr: { label: "QR menu" },
  admin: { label: "Staff entered" },
  system: { label: "Other" },
};

export function OrderSourceChart({ data }: OrderSourceChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const sources = data.map((item) => {
    const key = String(item.source ?? "other").toLowerCase();
    const details = SOURCE_DETAILS[key] ?? { label: key.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()) };
    return { ...item, key, ...details };
  }).sort((left, right) => right.orders - left.orders);
  const totalOrders = sources.reduce((sum, item) => sum + item.orders, 0);
  const chartColors = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
  const pieData = sources.map((source, index) => ({
    ...source,
    value: source.orders,
    color: chartColors[index % chartColors.length],
  })).filter((source) => source.value > 0);
  const activeSource = hoveredIndex === null ? null : pieData[hoveredIndex];

  return (
    <Card className="h-full border-0 shadow-sm ring-1 ring-border/70">
      <CardHeader><CardTitle>Where orders come from</CardTitle><CardDescription>Orders and their total value by channel over the last 30 days.</CardDescription></CardHeader>
      <CardContent>
        {totalOrders === 0 ? <div className="flex h-[250px] items-center justify-center text-center text-sm text-muted-foreground">No orders to compare yet.</div> : <div className="space-y-5">
          <div className="rounded-xl bg-muted/40 px-4 py-3"><p className="text-xs text-muted-foreground">Orders in view</p><p className="text-2xl font-bold">{totalOrders.toLocaleString()}</p></div>
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center sm:gap-5">
            <div className="relative size-[190px] shrink-0" onMouseLeave={() => setHoveredIndex(null)}>
              <svg aria-label="Orders by channel" className="size-full overflow-visible" role="img" viewBox="0 0 190 190">
                <Pie data={pieData} pieValue={(item) => item.value} outerRadius={88} innerRadius={55} padAngle={0.025} cornerRadius={3}>
                  {({ arcs, path }) => arcs.map((arc, index) => {
                    const selected = hoveredIndex === index;
                    const dimmed = hoveredIndex !== null && !selected;
                    return <path
                      key={arc.data.key}
                      d={path(arc) ?? ""}
                      fill={arc.data.color}
                      opacity={dimmed ? 0.36 : 1}
                      transform={`translate(95 95) scale(${selected ? 1.04 : 1})`}
                      className="cursor-pointer outline-none transition-[opacity,transform] duration-150"
                      onMouseEnter={() => setHoveredIndex(index)}
                      onFocus={() => setHoveredIndex(index)}
                      onBlur={() => setHoveredIndex(null)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setHoveredIndex(index);
                        }
                      }}
                      tabIndex={0}
                      role="button"
                      aria-label={`${arc.data.label}: ${arc.data.value} orders`}
                    />;
                  })}
                </Pie>
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-semibold tabular-nums">{(activeSource?.orders ?? totalOrders).toLocaleString()}</span>
                <span className="max-w-24 truncate text-xs text-muted-foreground">{activeSource?.label ?? "Orders"}</span>
              </div>
            </div>
            <ul className="grid w-full gap-1.5 sm:min-w-0">
              {pieData.map((source, index) => {
                const isHovered = hoveredIndex === index;
                const isDimmed = hoveredIndex !== null && !isHovered;
                return <li key={source.key}>
                  <button
                    type="button"
                    className={`flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${isDimmed ? "opacity-50" : ""}`}
                    onMouseEnter={() => setHoveredIndex(index)}
                    onMouseLeave={() => setHoveredIndex(null)}
                    onFocus={() => setHoveredIndex(index)}
                    onBlur={() => setHoveredIndex(null)}
                    aria-pressed={isHovered}
                  >
                    <span className="inline-flex min-w-0 items-center gap-2"><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: source.color }} /><span className="truncate font-medium">{source.label}</span></span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{source.orders.toLocaleString()} · {Math.round((source.orders / totalOrders) * 100)}%</span>
                  </button>
                </li>;
              })}
            </ul>
          </div>
          <div className="space-y-2 border-t pt-3">{sources.map((source, index) => <div key={source.key} className="flex items-center justify-between gap-3 text-sm"><span className="inline-flex min-w-0 items-center gap-2 truncate text-muted-foreground"><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: chartColors[index % chartColors.length] }} />{source.label}</span><span className="shrink-0 text-right font-medium tabular-nums">{formatCurrency(source.revenue)}</span></div>)}</div>
        </div>}
      </CardContent>
    </Card>
  );
}
