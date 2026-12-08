import { booked, bookedCurve, curve, ms } from "../theme/motion.ts";
import { ease, lerp, progress, rise } from "./motion.ts";

/**
 * The booking moment's motion, as plain functions of the time since the
 * booked screen opened on a booking that the server has just confirmed. The
 * tick lands large in the middle of the screen, a ring of light bursts out
 * with 14 sparks, the tick settles at the top of the page, and the page rises
 * in under it. Under reduced motion none of this plays: the screen shows the
 * settled tick and fades its content in.
 */

/** When the flying tick reaches its place at the top and the page's own badge takes over. */
export const SETTLED = booked.settleAt + booked.settle;

/** When a piece of the page starts to rise, counting from 0 for the heading. */
export function riseDelay(piece: number): number {
  "worklet";
  return booked.riseAt + piece * booked.riseStep;
}

/** When the whole moment is over, for a page that rises in `pieces` pieces. */
export function bookedEnd(pieces: number): number {
  return Math.max(
    SETTLED,
    booked.sparksAt + 3 * booked.sparkStep + booked.sparks,
    riseDelay(pieces - 1) + ms.rise,
  );
}

/** A piece of the page rising into place under the tick. */
export function bookedRise(
  t: number,
  piece: number,
  reduced: boolean,
): { readonly opacity: number; readonly y: number } {
  "worklet";
  return rise(t, riseDelay(piece), reduced);
}

/** The flying tick: how far down the screen its centre is, its scale and its opacity. */
export interface Flight {
  readonly y: number;
  readonly scale: number;
  readonly opacity: number;
}

/**
 * The flying tick at time `t`. It lands in the middle of the screen at `from`,
 * growing from 40% of its size with a small overshoot, holds there while the
 * ring bursts, then shrinks and settles at `to`, where it hands over to the
 * page's badge. Its scale is relative to its size in the middle.
 */
export function flight(
  t: number,
  from: { readonly y: number; readonly size: number },
  to: { readonly y: number; readonly size: number },
): Flight {
  "worklet";
  const landed = ease(curve.spring, progress(t, 0, booked.land));
  const settled = ease(bookedCurve.settle, progress(t, booked.settleAt, booked.settle));
  const middle = lerp(0.4, 1, landed);
  return {
    y: lerp(from.y, to.y, settled),
    scale: lerp(middle, to.size / from.size, settled),
    opacity: t >= SETTLED ? 0 : progress(t, 0, 120),
  };
}

/** The strength of the soft glow around the flying tick: it swells to full, then settles at three quarters. */
export function tickGlow(t: number): number {
  "worklet";
  const p = progress(t, booked.glowAt, booked.glow);
  return p < 0.5 ? p / 0.5 : lerp(1, 0.75, (p - 0.5) / 0.5);
}

/** How much of the tick has drawn itself, from 0 to 1. */
export function tickDrawn(t: number): number {
  "worklet";
  return ease(bookedCurve.draw, progress(t, booked.tickAt, booked.tick));
}

/** The ring of light: its scale against its resting size, its opacity and the width of its line. */
export interface Burst {
  readonly scale: number;
  readonly opacity: number;
  readonly width: number;
}

/** The ring of light at time `t`: hidden until it bursts, then widening and fading out once. */
export function burst(t: number): Burst {
  "worklet";
  if (t < booked.burstAt) return { scale: 0.9, opacity: 0, width: 6 };
  const p = ease(bookedCurve.burst, progress(t, booked.burstAt, booked.burst));
  return { scale: lerp(0.9, 3.4, p), opacity: lerp(0.95, 0, p), width: lerp(6, 1, p) };
}

/** The green flash behind the tick: it swells in over the first 30% of its time and fades out over the rest. */
export function flash(t: number): { readonly scale: number; readonly opacity: number } {
  "worklet";
  if (t < booked.flashAt) return { scale: 0.5, opacity: 0 };
  const k = progress(t, booked.flashAt, booked.flash);
  if (k < 0.3) return { scale: lerp(0.5, 1, k / 0.3), opacity: k / 0.3 };
  const p = (k - 0.3) / 0.7;
  return { scale: lerp(1, 1.3, p), opacity: 1 - p };
}

/** Every third spark is a small white dot; the rest are green slivers. */
export function sparkIsWhite(i: number): boolean {
  return i % 3 === 1;
}

/** A spark: where it is against the middle of the burst, its turn in degrees, its scale and its opacity. */
export interface Spark {
  readonly x: number;
  readonly y: number;
  readonly rotate: number;
  readonly scale: number;
  readonly opacity: number;
}

/**
 * Spark `i` of 14 at time `t`. Each flies out at its own angle and distance,
 * turning as it goes, comes fully into view a fifth of the way out, then
 * falls a little as it fades.
 */
export function spark(i: number, t: number): Spark {
  "worklet";
  const angle = (i / booked.sparkCount) * Math.PI * 2 + (i % 3) * 0.21;
  const distance = 96 + ((i * 37) % 60);
  const x = Math.cos(angle) * distance;
  const y = Math.sin(angle) * distance;
  const turn = (i % 2 === 1 ? 1 : -1) * (180 + i * 23);
  const start = booked.sparksAt + (i % 4) * booked.sparkStep;
  if (t < start) return { x: 0, y: 0, rotate: 0, scale: 0.4, opacity: 0 };
  const p = ease(bookedCurve.fling, progress(t, start, booked.sparks));
  if (p < 0.2) {
    const k = p / 0.2;
    return {
      x: lerp(0, x * 0.55, k),
      y: lerp(0, y * 0.55, k),
      rotate: lerp(0, turn * 0.4, k),
      scale: lerp(0.4, 1, k),
      opacity: k,
    };
  }
  const k = (p - 0.2) / 0.8;
  return {
    x: lerp(x * 0.55, x, k),
    y: lerp(y * 0.55, y + 34, k),
    rotate: lerp(turn * 0.4, turn, k),
    scale: lerp(1, 0.7, k),
    opacity: 1 - k,
  };
}
