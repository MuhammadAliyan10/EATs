"use client";

import { useMemo } from "react";
import { useChartStable, useYScale } from "./chart-context";

export function BarLineIndicator({
  data,
  valueKey,
  xKey,
  color = "var(--chart-1)",
}: {
  data: Record<string, unknown>[];
  valueKey: string;
  xKey: string;
  color?: string;
}) {
  const { barScale, bandWidth } = useChartStable();
  const yScale = useYScale();
  const points = useMemo(() => {
    if (!barScale || !bandWidth) return [];
    return data.flatMap((datum) => {
      const value = datum[valueKey];
      const x = barScale(String(datum[xKey] ?? ""));
      if (typeof value !== "number" || x == null) return [];
      return [{ x: x + bandWidth / 2, y: yScale(value) ?? 0 }];
    });
  }, [barScale, bandWidth, data, valueKey, xKey, yScale]);
  if (points.length < 2) return null;
  const line = points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");

  return <g aria-hidden="true" pointerEvents="none">
    <path d={line} fill="none" opacity={0.72} stroke={color} strokeDasharray="4 4" strokeWidth={1.5} />
    {points.map((point, index) => <circle key={index} cx={point.x} cy={point.y} fill="var(--background)" r={2.5} stroke={color} strokeWidth={1.5} />)}
  </g>;
}

Object.assign(BarLineIndicator, { __isPostOverlay: true });
BarLineIndicator.displayName = "BarLineIndicator";
