/**
 * Light and motion, defined once. Green is the light that a free charger gives
 * off, and amber is the same light while a car charges or while a driver waits
 * for a host. Every effect in the app takes its timings, curves and glow
 * colours from here, and every looping effect stops under the phone's
 * reduced-motion setting while its light stays.
 */

/**
 * The two lights, as hex and as red, green and blue for gradients that fade
 * them out. The colour tokens take the accent and the busy colour from here.
 */
export const light = {
  green: { hex: "#3ddc97", rgb: [61, 220, 151] },
  amber: { hex: "#f2a33a", rgb: [242, 163, 58] },
} as const;

export type Light = keyof typeof light;

/** A light at an opacity, as CSS colour text that SVG and React Native both read. */
export function glow(which: Light, opacity: number): string {
  "worklet";
  const [r, g, b] = light[which].rgb;
  return `rgba(${String(r)},${String(g)},${String(b)},${String(opacity)})`;
}

/**
 * A light at an opacity, as a gradient stop in an SVG. The opacity is its own
 * attribute: on iOS a stop ignores the alpha inside an rgba() colour, and a
 * glow written that way is drawn as a solid disc.
 */
export function glowStop(
  which: Light,
  opacity: number,
): { readonly stopColor: string; readonly stopOpacity: number } {
  return { stopColor: light[which].hex, stopOpacity: opacity };
}

/** Cubic Bézier curves, as their two control points. */
export const curve = {
  /** A small overshoot, then rest: presses and things that land. */
  spring: [0.22, 1.28, 0.36, 1],
  /** Fast out of the gate, a long gentle stop: rings, rises and count-ups. */
  out: [0.16, 1, 0.3, 1],
  /** A sheet arriving: a slight overshoot, then rest. */
  sheet: [0.2, 1.12, 0.3, 1],
  /** In and out evenly. */
  inOut: [0.45, 0, 0.2, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;

/** A curve's two control points: x1, y1, x2, y2. */
export type Curve = readonly [number, number, number, number];

/** Durations and periods, in milliseconds. */
export const ms = {
  /** A press springing in and back. */
  press: 180,
  /** A sheet sliding up. */
  sheet: 500,
  /** Content rising into place. */
  rise: 600,
  /** The plain fade that replaces a rise under reduced motion. */
  fade: 200,
  /** One breath of a charger's light. */
  breathe: 4000,
  /** One beat of a free charger's halo on the map. */
  pinPulse: 3600,
  /** One pulse of the selected charger's ring, and of the booked spot. */
  ringPulse: 2400,
  /** The live session ring's highlight: one run along the arc, every `ringEvery`. */
  ringRun: 800,
  ringEvery: 2600,
  /** A new kW figure rolling in. */
  kwRoll: 400,
  /** A skeleton's band of light crossing it. */
  shimmer: 1600,
  /** A figure counting up on the receipt and earnings screens. */
  countUp: 1000,
} as const;

/** How far each breath dims the light: deeply while charging, gently while free. */
export const breath = {
  /** Amber, while a car charges: the light falls to half. */
  deep: 0.5,
  /** Green, while free: the light falls a little. */
  gentle: 0.78,
  /** Under reduced motion the light holds still at this strength. */
  still: 0.85,
} as const;

/** The map's pulses run at a low frame rate, on at most this many chargers at once. */
export const mapPulse = { fps: 15, most: 8 } as const;

/**
 * The booking moment, in milliseconds from when the booked screen first shows
 * a booking that the server has just confirmed. The tick lands large in the
 * middle of the screen and draws itself, a ring of light bursts out once with
 * a few sparks, the tick settles at the top of the page, and the page rises in
 * under it one piece after another.
 */
export const booked = {
  /** The tick's circle landing in the middle, growing with a small overshoot. */
  land: 300,
  /** The soft green glow around the tick swelling, then settling. */
  glowAt: 40,
  glow: 900,
  /** The tick drawing itself. */
  tickAt: 220,
  tick: 280,
  /** A green flash behind the tick, swelling and fading. */
  flashAt: 300,
  flash: 700,
  /** The ring of light bursting out once. */
  burstAt: 340,
  burst: 560,
  /** The sparks flying out and falling away, each a little after the one before. */
  sparksAt: 350,
  sparks: 640,
  sparkStep: 18,
  sparkCount: 14,
  /** The tick shrinking and settling at the top of the page. */
  settleAt: 500,
  settle: 460,
  /** The page rising in under the tick, a piece every `riseStep`. */
  riseAt: 690,
  riseStep: 75,
} as const;

/** The booking moment's own curves, as their two control points. */
export const bookedCurve = {
  /** The tick drawing itself: a slow start, then quickly to the end. */
  draw: [0.6, 0, 0.3, 1],
  /** The ring bursting out: very fast, then a long fade. */
  burst: [0.1, 0.7, 0.3, 1],
  /** A spark flung out, then slowing as it falls. */
  fling: [0.2, 0.8, 0.4, 1],
  /** The tick settling at the top of the page, with a slight overshoot. */
  settle: [0.5, 0, 0.2, 1.15],
} as const satisfies Record<string, Curve>;
