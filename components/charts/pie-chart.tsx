"use client";

import { Pie } from "@visx/shape";
import { Children, isValidElement, type ReactNode } from "react";

export interface PieChartDatum {
  label?: string;
  name?: string;
  value: number;
  [key: string]: unknown;
}

export function RadialGradient({
  id,
  from,
  to,
}: {
  id: string;
  from: string;
  to: string;
}) {
  return (
    <radialGradient id={id}>
      <stop offset="0%" stopColor={from} />
      <stop offset="100%" stopColor={to} />
    </radialGradient>
  );
}

export function PieSlice({
  index,
  fill,
}: {
  index: number;
  fill: string;
}) {
  return <g data-pie-slice-index={index} data-pie-slice-fill={fill} />;
}

export interface PieChartProps {
  data: PieChartDatum[];
  size?: number;
  children: ReactNode;
  className?: string;
}

/** Bklit-style pie chart with declarative gradient and slice children. */
export function PieChart({
  data,
  size = 200,
  children,
  className,
}: PieChartProps) {
  const slices = Children.toArray(children).filter(
    (child): child is React.ReactElement<{ index: number; fill: string }> =>
      isValidElement(child) &&
      typeof child.type === "function" &&
      (child.type as { name?: string }).name === "PieSlice"
  );
  const gradients = Children.toArray(children).filter(
    (child): child is React.ReactElement<{ id: string; from: string; to: string }> =>
      isValidElement(child) &&
      typeof child.type === "function" &&
      (child.type as { name?: string }).name === "RadialGradient"
  );
  const sliceByIndex = new Map(
    slices.map((slice) => [slice.props.index, slice.props.fill])
  );
  const center = size / 2;

  return (
    <div className={className} style={{ width: size, height: size }}>
      <svg
        aria-label="Pie chart"
        className="size-full overflow-visible"
        role="img"
        viewBox={`0 0 ${size} ${size}`}
      >
        <defs>{gradients}</defs>
        <Pie
          data={data.filter((item) => Number.isFinite(item.value) && item.value > 0)}
          pieValue={(item) => item.value}
          outerRadius={center - 5}
          padAngle={0.025}
          cornerRadius={3}
        >
          {({ arcs, path }) =>
            arcs.map((arc) => {
              const fill = sliceByIndex.get(data.indexOf(arc.data));
              if (!fill) return null;
              return (
                <path
                  key={String(arc.data.label ?? arc.data.name ?? arc.index)}
                  d={path(arc) ?? ""}
                  fill={fill}
                  stroke="var(--card)"
                  strokeWidth={2}
                  transform={`translate(${center} ${center})`}
                />
              );
            })
          }
        </Pie>
      </svg>
    </div>
  );
}
