"use client";

import { animate, type Transition, useMotionValue } from "motion/react";
import { useEffect } from "react";
import { DEFAULT_CHART_ENTER_TRANSITION } from "./animation";

/** Drives 0→1 enter progress using the studio motion transition (spring or tween). */
export function useMountProgress(
  enterTransition: Transition | undefined,
  delaySeconds: number,
  replayKey: number | string
) {
  const progress = useMotionValue(0);
  useEffect(() => {
    progress.set(0);
    const controls = animate(progress, 1, {
      ...(enterTransition ?? DEFAULT_CHART_ENTER_TRANSITION),
      delay: delaySeconds,
    });
    return () => controls.stop();
  }, [delaySeconds, enterTransition, replayKey, progress]);

  return progress;
}
