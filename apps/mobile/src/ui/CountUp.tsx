import { useIsFocused } from "expo-router";
import { useState } from "react";
import { useAnimatedReaction } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { steadyFigure } from "../lib/format.ts";
import { countUp } from "../lib/motion.ts";
import { ms } from "../theme/motion.ts";
import { frozenMoment, useClock, useForeground, useReducedMotion } from "./motion/clock.ts";
import { T, type TProps } from "./T.tsx";

/**
 * A figure that counts up from nothing to `to` once, over `ms.countUp`,
 * starting `delay` after it first shows. It is the figure at once under
 * reduced motion, and waits while its screen is not in front. It moves in
 * steps of `step` (one cent, say), so its text changes only when it must.
 */
export function useCountUp(to: number, delay = 0, step = 1): number {
  const reduced = useReducedMotion();
  const focused = useIsFocused();
  const awake = useForeground();
  const clock = useClock(focused && awake && !reduced, delay + ms.countUp);
  const [shown, setShown] = useState(() => countUp(frozenMoment() ?? 0, to, { delay }, reduced));
  useAnimatedReaction(
    () => {
      const value = countUp(clock.value, to, { delay }, reduced);
      return value === to ? to : Math.round(value / step) * step;
    },
    (now, before) => {
      if (now !== before) scheduleOnRN(setShown, now);
    },
  );
  return reduced ? to : shown;
}

export interface CountUpProps extends Omit<TProps, "children" | "num"> {
  /** The figure that it counts up to. */
  readonly to: number;
  /** How a figure reads, such as money in cents. */
  readonly format: (value: number) => string;
  readonly delay?: number;
  readonly step?: number;
}

/**
 * A figure that counts up, in tabular figures and padded to the width of the
 * figure that it ends on, so nothing around it moves. A screen reader reads
 * the final figure, never one in flight.
 */
export function CountUp({ to, format, delay, step, ...rest }: CountUpProps) {
  const now = useCountUp(to, delay, step);
  const final = format(to);
  return (
    <T num accessibilityLabel={final} {...rest}>
      {steadyFigure(format(now), final)}
    </T>
  );
}
