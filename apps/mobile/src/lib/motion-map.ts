import { curve, mapPulse, ms } from "../theme/motion.ts";
import { ease, progress } from "./motion.ts";

/**
 * The living map's motion, as plain functions. A charger that is free tonight
 * and books at once glows green on the map, and its halo swells and settles
 * now and then. A charger that needs the host's approval glows amber, dimmer,
 * and holds still. Only the selected charger gets a ring.
 */

/** West, south, east and north, as the maps give their visible area. */
export type View = readonly [west: number, south: number, east: number, north: number];

export interface PulsePin {
  readonly id: string;
  readonly lat: number;
  readonly lng: number;
  /** "free" books at once and pulses; "request" waits for the host and holds still. */
  readonly light: "free" | "request";
}

/**
 * Which chargers pulse: those that book at once, are in view and are not
 * selected (the selected one has its ring), nearest the middle of the view
 * first, and no more than `most`. Without a view yet, every charger counts as
 * in view, nearest the middle of them all first.
 */
export function choosePulsing(
  pins: readonly PulsePin[],
  view: View | undefined,
  selectedId: string | undefined,
  most: number = mapPulse.most,
): string[] {
  const inView = (p: PulsePin) =>
    view === undefined ||
    (p.lng >= view[0] && p.lng <= view[2] && p.lat >= view[1] && p.lat <= view[3]);
  const candidates = pins.filter((p) => p.light === "free" && p.id !== selectedId && inView(p));
  const centre =
    view === undefined
      ? {
          lng: candidates.reduce((sum, p) => sum + p.lng, 0) / Math.max(candidates.length, 1),
          lat: candidates.reduce((sum, p) => sum + p.lat, 0) / Math.max(candidates.length, 1),
        }
      : { lng: (view[0] + view[2]) / 2, lat: (view[1] + view[3]) / 2 };
  const away = (p: PulsePin) => (p.lng - centre.lng) ** 2 + (p.lat - centre.lat) ** 2;
  return candidates
    .sort((a, b) => away(a) - away(b) || a.id.localeCompare(b.id))
    .slice(0, most)
    .map((p) => p.id);
}

/** The golden ratio's fractional part: steps by it never line up for long. */
const GOLDEN = 0.618_033_988_75;

/**
 * When each charger's pulse starts within the cycle, in milliseconds. The
 * delays step around the cycle by the golden ratio in the order of the
 * chargers' ids, so a charger keeps its beat while the map moves, and no two
 * chargers beat together.
 */
export function pulseDelays(
  ids: readonly string[],
  period: number = ms.pinPulse,
): ReadonlyMap<string, number> {
  const sorted = [...ids].sort((a, b) => a.localeCompare(b));
  return new Map(sorted.map((id, i) => [id, ((i * GOLDEN) % 1) * period]));
}

/**
 * A free charger's halo at time `t`: 0 at rest, swelling quickly to 1 and
 * settling back over most of the cycle, then resting until its next beat.
 */
export function pinPulse(t: number, delay: number, period: number = ms.pinPulse): number {
  const phase = (((t - delay) % period) + period) % period;
  const up = period * 0.15;
  const down = period * 0.75;
  if (phase < up) return ease(curve.out, phase / up);
  if (phase < down) return 1 - ease(curve.inOut, (phase - up) / (down - up));
  return 0;
}

/** The selected charger's ring, or the booked spot's: its radius as a multiple of its resting size, and its opacity. */
export interface Ring {
  readonly scale: number;
  readonly opacity: number;
}

/**
 * A ring at time `t`: it widens from its resting size to 2.6 times it and
 * fades out over three quarters of the cycle, then waits. Under reduced
 * motion it holds still, half way out and half seen.
 */
export function ringAt(t: number, reduced: boolean, period: number = ms.ringPulse): Ring {
  if (reduced) return { scale: 1.6, opacity: 0.5 };
  const phase = (((t % period) + period) % period) / period;
  const p = ease(curve.out, progress(phase, 0, 0.75));
  return { scale: 1 + 1.6 * p, opacity: phase >= 0.75 ? 0 : 0.9 * (1 - p) };
}

/** The searcher's dot breathing: the size and the strength of its soft halo. Still under reduced motion. */
export function youBreath(t: number, reduced: boolean): Ring {
  if (reduced) return { scale: 1, opacity: 0.7 };
  const period = 3000;
  const phase = (((t % period) + period) % period) / period;
  const p = 0.5 - 0.5 * Math.cos(2 * Math.PI * phase);
  return { scale: 0.8 + 0.55 * p, opacity: 0.9 - 0.55 * p };
}

/** How often the map's pulses are drawn, in milliseconds between frames. */
export const PULSE_FRAME_MS = 1000 / mapPulse.fps;
