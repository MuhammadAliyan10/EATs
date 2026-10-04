"use client";

import { Area, AreaChart, Bar, BarChart, BarYAxis, ChartTooltip, FunnelChart, Grid, Line, LineChart, Ring, RingCenter, RingChart, XAxis, YAxis } from "@/components/charts";
import { eatsChartColors } from "@/components/charts/eats-chart-colors";

type Series = { key: string; label: string; color: string; format?: (value: number) => string };
const count = (value: number) => value.toLocaleString("en-PK");
const empty = (message: string) => <div className="flex min-h-52 items-center justify-center rounded-md bg-muted/20 px-4 text-center text-sm text-muted-foreground">{message}</div>;

export function EatsTrendChart<T extends object>({ data, xKey, series, area = false, emptyMessage = "No data for this period." }: { data: T[]; xKey: string; series: Series[]; area?: boolean; emptyMessage?: string }) {
  const chartData = data as Record<string, unknown>[];
  if (!chartData.some((point) => series.some((item) => Number(point[item.key] ?? 0) !== 0))) return empty(emptyMessage);
  const chartContent = <>
    <Grid horizontal />
    {series.map((item) => area
      ? <Area key={item.key} dataKey={item.key} fill={item.color} stroke={item.color} fillOpacity={0.18} />
      : <Line key={item.key} dataKey={item.key} stroke={item.color} />)}
    <YAxis numTicks={4} formatValue={(value) => count(Math.round(value))} />
    <XAxis numTicks={6} />
    <ChartTooltip rows={(point) => series.map((item) => ({ color: item.color, label: item.label, value: (item.format ?? count)(Number(point[item.key] ?? 0)) }))} />
  </>;
  return <div className="h-[280px] w-full min-w-0 overflow-hidden">{area
    ? <AreaChart data={chartData} xDataKey={xKey} aspectRatio="2 / 1" style={{ height: "100%", aspectRatio: "auto" }} margin={{ top: 18, right: 24, bottom: 32, left: 42 }}>{chartContent}</AreaChart>
    : <LineChart data={chartData} xDataKey={xKey} aspectRatio="2 / 1" style={{ height: "100%", aspectRatio: "auto" }} margin={{ top: 18, right: 24, bottom: 32, left: 42 }}>{chartContent}</LineChart>}
  </div>;
}

export function EatsBarChart<T extends object>({ data, categoryKey, valueKey, label, color = eatsChartColors.comparison, formatValue = count, emptyMessage = "No data to compare for this period." }: { data: T[]; categoryKey: string; valueKey: string; label: string; color?: string; formatValue?: (value: number) => string; emptyMessage?: string }) {
  const chartData = data as Record<string, unknown>[];
  if (!chartData.some((point) => Number(point[valueKey] ?? 0) !== 0)) return empty(emptyMessage);
  return <div className="h-[280px] w-full"><BarChart data={chartData} xDataKey={categoryKey} orientation="horizontal" aspectRatio="3 / 2" margin={{ top: 16, right: 20, bottom: 22, left: 102 }}>
    <Grid horizontal />
    <Bar dataKey={valueKey} fill={color} lineCap={5} />
    <BarYAxis maxLabels={12} />
    <ChartTooltip showDatePill={false} rows={(point) => [{ color, label, value: formatValue(Number(point[valueKey] ?? 0)) }]} />
  </BarChart></div>;
}

export function EatsRingChart({ data, emptyMessage = "No category data for this period." }: { data: { label: string; value: number; color?: string }[]; emptyMessage?: string }) {
  const visible = data.filter((item) => item.value > 0);
  const total = visible.reduce((sum, item) => sum + item.value, 0);
  if (total === 0) return empty(emptyMessage);
  const chartData = visible.map((item, index) => ({ ...item, maxValue: total, color: item.color ?? [eatsChartColors.traffic, eatsChartColors.comparison, eatsChartColors.orders, eatsChartColors.engagement, eatsChartColors.warning, eatsChartColors.neutral][index % 6] }));
  return <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-center">
    <RingChart data={chartData} size={190} strokeWidth={12} ringGap={5}>
      {chartData.map((item, index) => <Ring key={item.label} index={index} color={item.color} showGlow={false} />)}
      <RingCenter defaultLabel="Total" />
    </RingChart>
    <ul className="grid w-full gap-2 text-sm sm:w-auto">
      {chartData.map((item) => <li key={item.label} className="flex items-center justify-between gap-5">
        <span className="inline-flex items-center gap-2 text-muted-foreground"><span className="size-2.5 rounded-full" style={{ background: item.color }} />{item.label}</span>
        <span className="font-medium tabular-nums">{count(item.value)} <span className="text-muted-foreground">{Math.round(item.value / total * 100)}%</span></span>
      </li>)}
    </ul>
  </div>;
}

export function EatsFunnel({ data, emptyMessage = "No funnel activity for this period." }: { data: { label: string; value: number }[]; emptyMessage?: string }) {
  if (!data.some((item) => item.value > 0)) return empty(emptyMessage);
  return <div className="min-h-[240px] w-full"><FunnelChart data={data} color={eatsChartColors.traffic} layers={2} formatValue={count} formatPercentage={(value) => `${value.toFixed(1)}%`} grid showValues showLabels labelLayout="spread" className="h-[240px] w-full" /></div>;
}
