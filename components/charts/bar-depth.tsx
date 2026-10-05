"use client";

import { useMemo } from "react";
import { barDepthAndRise, barDepthMaxDepth } from "./bar-depth-geometry";
import { useChartStable, useYScale } from "./chart-context";

interface BarDepthProps {
  dataKey: string;
  color?: string;
}

function useBarDepthGeometry(dataKey: string) {
  const { data, barScale, bandWidth, barXAccessor, innerWidth, orientation } =
    useChartStable();
  const yScale = useYScale();

  return useMemo(() => {
    if (!barScale || !bandWidth || !barXAccessor || orientation === "horizontal") {
      return [];
    }
    const centerX = innerWidth / 2;
    const step = barScale.step?.() ?? bandWidth;
    const maxDepth = barDepthMaxDepth(step, bandWidth);
    if (maxDepth <= 0 || centerX <= 0) return [];

    return data.flatMap((datum) => {
      const value = datum[dataKey];
      if (typeof value !== "number" || value <= 0) return [];
      const x = barScale(barXAccessor(datum));
      if (x == null) return [];
      const y = yScale(value) ?? 0;
      const baseline = yScale(0) ?? 0;
      const offset = Math.min(1, Math.abs((x + bandWidth / 2 - centerX) / centerX));
      const { depth, perspectiveRise } = barDepthAndRise(
        offset,
        Math.max(0, baseline - y),
        maxDepth
      );
      if (depth <= 0) return [];
      return [{ x, y, baseline, width: bandWidth, depth, rise: perspectiveRise, key: barXAccessor(datum) }];
    });
  }, [barScale, bandWidth, barXAccessor, data, dataKey, innerWidth, orientation, yScale]);
}

export function BarDepthBack({ dataKey, color = "var(--chart-1)" }: BarDepthProps) {
  const faces = useBarDepthGeometry(dataKey);
  return <g aria-hidden="true" pointerEvents="none">{faces.map((face) => <path
    key={face.key}
    d={`M ${face.x} ${face.y} L ${face.x + face.width} ${face.y + face.rise} L ${face.x + face.width + face.depth} ${face.y} L ${face.x + face.depth} ${face.y - face.rise} Z`}
    fill={`color-mix(in srgb, ${color} 70%, white)`}
  />)}</g>;
}

export function BarDepthFront({ dataKey, color = "var(--chart-1)" }: BarDepthProps) {
  const faces = useBarDepthGeometry(dataKey);
  return <g aria-hidden="true" pointerEvents="none">{faces.map((face) => <path
    key={face.key}
    d={`M ${face.x + face.width} ${face.y + face.rise} L ${face.x + face.width} ${face.baseline} L ${face.x + face.width + face.depth} ${face.baseline - face.rise} L ${face.x + face.width + face.depth} ${face.y} Z`}
    fill={`color-mix(in srgb, ${color} 68%, black)`}
  />)}</g>;
}

for (const component of [BarDepthBack, BarDepthFront]) {
  Object.assign(component, { __isBarDepthLayer: true, __isUnderlay: true });
}

BarDepthBack.displayName = "BarDepthBack";
BarDepthFront.displayName = "BarDepthFront";
