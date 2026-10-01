"use client";

import { Cell, Pie, PieChart, Tooltip } from "recharts";
import { ChartContainer } from "@/components/ui/chart";

const segments = [
  { key: "ready", label: "Ready", color: "#059669" },
  { key: "needsSetup", label: "Needs setup", color: "#f59e0b" },
  { key: "inactive", label: "Inactive", color: "#94a3b8" },
] as const;

export function RestaurantHealthChart({ data }: { data: { ready: number; needsSetup: number; inactive: number } }) {
  const total = data.ready + data.needsSetup + data.inactive;
  const chartData = segments.map((segment) => ({ name: segment.label, value: data[segment.key], color: segment.color })).filter((segment) => segment.value > 0);

  return (
    <div className="grid grid-cols-[120px_1fr] items-center gap-3 sm:grid-cols-[140px_1fr]">
      <div role="img" aria-label={`${data.ready} ready, ${data.needsSetup} need setup, ${data.inactive} inactive restaurants`}>
        {total > 0 ? (
          <ChartContainer config={{}} className="mx-auto h-[130px] w-[130px]">
            <PieChart>
              <Pie data={chartData} dataKey="value" nameKey="name" innerRadius={39} outerRadius={57} paddingAngle={2} strokeWidth={1} stroke="hsl(var(--background))">
                {chartData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
              </Pie>
              <Tooltip formatter={(value, name) => [Number(value), name]} contentStyle={{ borderRadius: 10, borderColor: "hsl(var(--border))", fontSize: 12 }} />
            </PieChart>
          </ChartContainer>
        ) : (
          <div className="flex h-[130px] w-[130px] items-center justify-center text-xs text-muted-foreground">No restaurants</div>
        )}
      </div>
      <div className="space-y-3">
        {segments.map((segment) => (
          <div key={segment.key} className="flex items-center justify-between gap-3 text-sm">
            <span className="inline-flex min-w-0 items-center gap-2 text-muted-foreground"><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: segment.color }} /><span className="truncate">{segment.label}</span></span>
            <span className="font-semibold tabular-nums">{data[segment.key]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
