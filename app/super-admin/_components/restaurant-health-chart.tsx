"use client";

import { Ring, RingCenter, RingChart } from "@/components/charts";
import { eatsChartColors } from "@/components/charts/eats-chart-colors";

const segments = [
  { key: "ready", label: "Ready", color: eatsChartColors.orders },
  { key: "needsSetup", label: "Needs setup", color: eatsChartColors.warning },
  { key: "inactive", label: "Inactive", color: eatsChartColors.neutral },
] as const;

export function RestaurantHealthChart({ data }: { data: { ready: number; needsSetup: number; inactive: number } }) {
  const total = data.ready + data.needsSetup + data.inactive;
  const chartData = segments.map((segment) => ({ label: segment.label, value: data[segment.key], maxValue: Math.max(total, 1), color: segment.color }));

  return (
    <div className="grid grid-cols-[120px_1fr] items-center gap-3 sm:grid-cols-[140px_1fr]">
      <div role="img" aria-label={`${data.ready} ready, ${data.needsSetup} need setup, ${data.inactive} inactive restaurants`}>
        {total > 0 ? (
          <RingChart data={chartData} size={130} strokeWidth={9} ringGap={4} className="mx-auto">
            {chartData.map((segment, index) => <Ring key={segment.label} index={index} color={segment.color} showGlow={false} />)}
            <RingCenter defaultLabel="Restaurants" />
          </RingChart>
        ) : <div className="flex h-[130px] w-[130px] items-center justify-center text-xs text-muted-foreground">No restaurants</div>}
      </div>
      <div className="space-y-3">
        {segments.map((segment) => (
          <div key={segment.key} className="flex items-center justify-between gap-3 text-sm">
            <span className="inline-flex min-w-0 items-center gap-2 text-muted-foreground"><span className="size-2.5 shrink-0 rounded-full" style={{ background: segment.color }} /><span className="truncate">{segment.label}</span></span>
            <span className="font-semibold tabular-nums">{data[segment.key]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
