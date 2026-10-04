"use client";

import { useChartStable, useYScale } from "./chart-context";

export interface ReferenceAreaProps {
  y1: number;
  y2: number;
  yAxisId?: string | number;
  fill?: string;
  fillOpacity?: number;
  stroke?: string;
  strokeStyle?: "solid" | "dashed";
  showMarkers?: boolean;
}

/** A horizontal value band rendered behind chart series. */
export function ReferenceArea({
  y1,
  y2,
  yAxisId,
  fill = "var(--chart-line-primary)",
  fillOpacity = 0.08,
  stroke = "var(--chart-line-primary)",
  strokeStyle = "solid",
  showMarkers = false,
}: ReferenceAreaProps) {
  const { innerWidth, innerHeight } = useChartStable();
  const yScale = useYScale(yAxisId);
  const firstY = yScale(y1);
  const secondY = yScale(y2);
  const top = Math.max(0, Math.min(firstY, secondY));
  const bottom = Math.min(innerHeight, Math.max(firstY, secondY));

  if (bottom <= top || innerWidth <= 0) {
    return null;
  }

  const dashArray = strokeStyle === "dashed" ? "5 4" : undefined;

  return (
    <g aria-hidden="true">
      <rect
        fill={fill}
        fillOpacity={fillOpacity}
        height={bottom - top}
        width={innerWidth}
        x={0}
        y={top}
      />
      {[top, bottom].map((y) => (
        <g key={y}>
          <line
            stroke={stroke}
            strokeDasharray={dashArray}
            strokeOpacity={0.75}
            strokeWidth={1}
            x1={0}
            x2={innerWidth}
            y1={y}
            y2={y}
          />
          {showMarkers ? (
            <>
              <circle cx={0} cy={y} fill={stroke} r={3} />
              <circle cx={innerWidth} cy={y} fill={stroke} r={3} />
            </>
          ) : null}
        </g>
      ))}
    </g>
  );
}

ReferenceArea.displayName = "ReferenceArea";
