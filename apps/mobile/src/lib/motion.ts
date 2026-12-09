import { breath, type Curve, curve, ms } from "../theme/motion.ts";

/**
 * The arithmetic of the app's motion, as plain functions of time. Each effect
 * reads one clock (milliseconds since it started) and asks these functions
 * where it should be, so any moment can be drawn exactly, tested, or frozen
 * for a screenshot. Each function is also a worklet, so the animations call
 * the same code on the UI thread.
 */

export function clamp01(x: number): number {
  "worklet";
  return Math.min(1, Math.max(0, x));
}

export function lerp(from: number, to: number, p: number): number {
  "worklet";
  return from + (to - from) * p;
}

/** Progress from 0 to 1 through a stretch of time that starts at `from` and lasts `span`. */
export function progress(t: number, from: number, span: number): number {
  "worklet";
  return span <= 0 ? (t >= from ? 1 : 0) : clamp01((t - from) / span);
}

/** A cubic ease-out, the mock-ups' default for numbers. */
export function easeOutCubic(x: number): number {
  "worklet";
  const p = clamp01(x);
  return 1 - (1 - p) ** 3;
}

/**
 * A CSS cubic-bezier() curve at `x`: finds the curve's parameter for that x by
 * Newton's method, with bisection when the slope is too flat, then returns its y.
 * Curves whose y overshoots 1 (the springs) are allowed.
 */
export function ease(c: Curve, x: number): number {
  "worklet";
  const [x1, y1, x2, y2] = c;
  const p = clamp01(x);
  if (p === 0 || p === 1) return p;
  const bx = (s: number) => 3 * x1 * s * (1 - s) ** 2 + 3 * x2 * s * s * (1 - s) + s ** 3;
  const dx = (s: number) =>
    3 * x1 * (1 - s) ** 2 + 6 * (x2 - x1) * s * (1 - s) + 3 * (1 - x2) * s * s;
  let s = p;
  for (let i = 0; i < 8; i++) {
    const err = bx(s) - p;
    if (Math.abs(err) < 1e-6) break;
    const slope = dx(s);
    if (Math.abs(slope) < 1e-6) break;
    s -= err / slope;
  }
  if (s < 0 || s > 1 || Math.abs(bx(s) - p) > 1e-4) {
    let lo = 0;
    let hi = 1;
    s = p;
    for (let i = 0; i < 30; i++) {
      if (bx(s) < p) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
  }
  return 3 * y1 * s * (1 - s) ** 2 + 3 * y2 * s * s * (1 - s) + s ** 3;
}

/**
 * The strength of a breathing light at time `t`: full at the start of each
 * breath, `low` halfway through, easing in and out. Under reduced motion it
 * holds still a little below full.
 */
export function breathe(t: number, low: number, reduced: boolean, every?: number): number {
  "worklet";
  if (reduced) return breath.still;
  // Read `ms` here, in the body. A default parameter is not copied to the UI
  // thread with the worklet, so `period = ms.breathe` throws there.
  const period = every ?? ms.breathe;
  const phase = (((t % period) + period) % period) / period;
  return low + (1 - low) * (0.5 + 0.5 * Math.cos(2 * Math.PI * phase));
}

/**
 * A figure counting up from `from` to `to`, starting `delay` after the clock
 * and taking `span`. Under reduced motion it is the final figure at once.
 */
export function countUp(
  t: number,
  to: number,
  options: { readonly from?: number; readonly delay?: number; readonly span?: number },
  reduced: boolean,
): number {
  "worklet";
  if (reduced) return to;
  const from = options.from ?? 0;
  return lerp(from, to, easeOutCubic(progress(t, options.delay ?? 0, options.span ?? ms.countUp)));
}

/**
 * Something rising 14 points into place and fading in, `delay` after the clock.
 * Under reduced motion it only fades, quickly and without waiting.
 */
export function rise(
  t: number,
  delay: number,
  reduced: boolean,
): { readonly opacity: number; readonly y: number } {
  "worklet";
  if (reduced) return { opacity: progress(t, 0, ms.fade), y: 0 };
  const p = ease(curve.out, progress(t, delay, ms.rise));
  return { opacity: Math.min(1, p), y: 14 * (1 - p) };
}

/** Where a skeleton's band of light is, from 0 (off the right edge) to 1 (off the left). */
export function shimmer(t: number, reduced: boolean): number {
  "worklet";
  if (reduced) return -1;
  return (((t % ms.shimmer) + ms.shimmer) % ms.shimmer) / ms.shimmer;
}

/** How far below its resting place a sheet is, as it springs up over `ms.sheet`. */
export function sheetRise(t: number, reduced: boolean): number {
  "worklet";
  if (reduced) return 0;
  return 420 * (1 - ease(curve.sheet, progress(t, 0, ms.sheet)));
}

/** How long the live session ring's highlight is along the arc, in points. */
export const RING_HIGHLIGHT = 70;

/**
 * Where the live session ring's highlight is at time `t`, as the distance of
 * its leading edge along the arc. Once every `ms.ringEvery` it runs from just
 * before the start of the arc to just past its end, over `ms.ringRun`, then
 * waits out of sight past the end. Under reduced motion, and on an empty arc,
 * it stays out of sight.
 */
export function ringRun(t: number, arc: number, reduced: boolean): number {
  "worklet";
  const away = arc + RING_HIGHLIGHT;
  if (reduced || arc <= 0) return away + RING_HIGHLIGHT;
  const phase = ((t % ms.ringEvery) + ms.ringEvery) % ms.ringEvery;
  if (phase >= ms.ringRun) return away + RING_HIGHLIGHT;
  return easeOutCubic(phase / ms.ringRun) * away;
}

/** One of the two figures in a roll: its opacity and how far it is moved down, as a share of its line. */
export interface Rolled {
  readonly opacity: number;
  readonly y: number;
}

/**
 * A new kW figure rolling in over `ms.kwRoll`, `t` after the reading changed:
 * the old figure rolls up and fades out while the new one rolls up into its
 * place. Under reduced motion the new figure is simply there.
 */
export function kwRoll(t: number, reduced: boolean): { readonly out: Rolled; readonly in: Rolled } {
  "worklet";
  const p = reduced ? 1 : easeOutCubic(progress(t, 0, ms.kwRoll));
  return { out: { opacity: 1 - p, y: -0.55 * p }, in: { opacity: p, y: 0.55 * (1 - p) } };
}
