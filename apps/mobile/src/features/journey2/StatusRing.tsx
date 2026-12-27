import { type, type TypeVariant } from "@nd/design";
import type { ReactNode } from "react";
import { useId, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, G, Mask, RadialGradient, Stop } from "react-native-svg";

import { breathe, kwRoll, RING_HIGHLIGHT, ringRun } from "../../lib/motion.ts";
import { breath, glowStop, ms } from "../../theme/motion.ts";
import { color } from "../../theme/tokens.ts";
import { useClock, useLoops, useReducedMotion } from "../../ui/motion/clock.ts";
import { T } from "../../ui/T.tsx";

/**
 * How the ring reads: filling while charging, dimmed while the charger pauses
 * or is silent, grey once the car is full or gone, going round while the
 * charger is asked to start, and empty before that.
 */
export type RingLook = "live" | "dim" | "still" | "sweep" | "empty";

const SIZE = 280;
const R = 124;
const C = 2 * Math.PI * R;
const MID = SIZE / 2;
/** The amber glow behind the ring reaches 30 points past it. */
const GLOW = SIZE + 60;
/** Once round while the charger is asked to start. */
const SWEEP_MS = 1600;
/** The highlight's bright head, at the front of its softer tail. */
const HEAD = RING_HIGHLIGHT * 0.45;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * The session's signature ring: progress through the booked hours, with the
 * kWh inside. It is amber, the charger's light while a car charges. While
 * power flows its glow breathes and a highlight runs along the arc now and
 * then; both stop while the screen is behind another, and under reduced
 * motion the glow holds still and the highlight stays away.
 */
export function StatusRing({
  progress,
  look,
  children,
}: {
  readonly progress: number;
  readonly look: RingLook;
  readonly children: ReactNode;
}) {
  // Gradient and mask ids are global on the web, so each drawing needs its own.
  const id = useId().replace(/\W/g, "");
  const live = look === "live";
  const loops = useLoops();
  const reduced = useReducedMotion();
  const clock = useClock(loops && (live || look === "sweep"));
  const f = look === "sweep" ? 0.22 : look === "empty" ? 0 : Math.max(0, Math.min(1, progress));
  const arc = f * C;
  const dash = `${String(C)} ${String(C)}`;
  const offset = C - arc;
  const stroke = look === "sweep" ? color.fg : look === "still" ? color.fg3 : color.busy;
  const opacity = look === "dim" ? 0.4 : 1;

  const lit = useAnimatedStyle(() => ({
    opacity: live ? breathe(clock.value, breath.deep, reduced) : look === "dim" ? 0.35 : 0,
  }));
  const head = useDerivedValue(() => ringRun(clock.value, arc, reduced || !live));
  const tail = useAnimatedProps(() => ({ strokeDashoffset: RING_HIGHLIGHT - head.value }));
  const front = useAnimatedProps(() => ({ strokeDashoffset: HEAD - head.value }));
  const round = useAnimatedStyle(() => ({
    transform: [{ rotate: `${String(look === "sweep" ? (clock.value / SWEEP_MS) * 360 : 0)}deg` }],
  }));
  const turn = `rotate(-90 ${String(MID)} ${String(MID)})`;

  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.glow, lit]} pointerEvents="none">
        <Svg width={GLOW} height={GLOW}>
          <Defs>
            <RadialGradient id={`${id}g`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" {...glowStop("amber", 0.3)} />
              <Stop offset="0.6" {...glowStop("amber", 0.08)} />
              <Stop offset="1" {...glowStop("amber", 0)} />
            </RadialGradient>
          </Defs>
          <Circle cx={GLOW / 2} cy={GLOW / 2} r={GLOW / 2} fill={`url(#${id}g)`} />
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, round]}>
        <Svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${String(SIZE)} ${String(SIZE)}`}
          style={StyleSheet.absoluteFill}
        >
          <Defs>
            {/* The highlight shows only on the filled part of the ring. */}
            <Mask id={`${id}m`}>
              <Circle
                cx={MID}
                cy={MID}
                r={R}
                fill="none"
                stroke={color.fg}
                strokeWidth={14}
                strokeDasharray={`${String(C)} ${String(C)}`}
                strokeDashoffset={offset}
                strokeLinecap="round"
                transform={turn}
              />
            </Mask>
          </Defs>
          <Circle cx={MID} cy={MID} r={R} fill="none" stroke={color.card2} strokeWidth={10} />
          {live ? (
            // A wide, faint stroke under the arc stands in for its glow.
            <Circle
              cx={MID}
              cy={MID}
              r={R}
              fill="none"
              stroke={color.busy}
              strokeOpacity={0.22}
              strokeWidth={20}
              strokeDasharray={dash}
              strokeDashoffset={offset}
              strokeLinecap="round"
              transform={turn}
            />
          ) : null}
          {f === 0 ? null : (
            <Circle
              cx={MID}
              cy={MID}
              r={R}
              fill="none"
              stroke={stroke}
              strokeOpacity={opacity}
              strokeWidth={10}
              strokeDasharray={dash}
              strokeDashoffset={offset}
              strokeLinecap="round"
              transform={turn}
            />
          )}
          {live && !reduced ? (
            <G mask={`url(#${id}m)`}>
              <AnimatedCircle
                cx={MID}
                cy={MID}
                r={R}
                fill="none"
                stroke={color.fg}
                strokeOpacity={0.45}
                strokeWidth={12}
                strokeDasharray={[RING_HIGHLIGHT, 2 * C]}
                strokeLinecap="round"
                transform={turn}
                animatedProps={tail}
              />
              <AnimatedCircle
                cx={MID}
                cy={MID}
                r={R}
                fill="none"
                stroke={color.fg}
                strokeOpacity={0.95}
                strokeWidth={12}
                strokeDasharray={[HEAD, 2 * C]}
                strokeLinecap="round"
                transform={turn}
                animatedProps={front}
              />
            </G>
          ) : null}
        </Svg>
      </Animated.View>
      <View style={styles.inner}>{children}</View>
    </View>
  );
}

/**
 * A figure that rolls when it changes: the old one rolls up and fades while
 * the new one rolls up into its place, over `ms.kwRoll`. It moves only when
 * `value` changes, as when a new reading arrives, and is still under reduced
 * motion.
 */
export function Rolling({
  value,
  v,
}: {
  readonly value: string;
  /** The step of the type scale; the figures roll by a share of its line height. */
  readonly v: TypeVariant;
}) {
  const [shown, setShown] = useState<{ now: string; was?: string }>({ now: value });
  if (shown.now !== value) {
    // Adjusting state while rendering, as React recommends for a value that follows a prop.
    setShown({ now: value, was: shown.now });
  }
  // Each figure gets a roll of its own, which mounts at the start of the roll.
  // One roll that started again would show the new figure in place for a frame first.
  return <Roll key={shown.now} now={shown.now} was={shown.was} v={v} />;
}

function Roll({
  now,
  was,
  v,
}: {
  readonly now: string;
  readonly was: string | undefined;
  readonly v: TypeVariant;
}) {
  const { line } = type[v];
  const reduced = useReducedMotion();
  const rolling = was !== undefined;
  const clock = useClock(rolling && !reduced, ms.kwRoll);
  const incoming = useAnimatedStyle(() => {
    const r = kwRoll(clock.value, reduced || !rolling);
    return { opacity: r.in.opacity, transform: [{ translateY: r.in.y * line }] };
  });
  const outgoing = useAnimatedStyle(() => {
    const r = kwRoll(clock.value, reduced || !rolling);
    return { opacity: r.out.opacity, transform: [{ translateY: r.out.y * line }] };
  });
  return (
    <View>
      <Animated.View style={incoming}>
        <T v={v} num>
          {now}
        </T>
      </Animated.View>
      {was === undefined ? null : (
        <Animated.View style={[styles.was, outgoing]}>
          <T v={v} num style={styles.right}>
            {was}
          </T>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: SIZE, height: SIZE, alignSelf: "center", marginTop: 16 },
  glow: { position: "absolute", left: -30, top: -30, width: GLOW, height: GLOW },
  inner: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  was: { position: "absolute", top: 0, right: 0 },
  right: { textAlign: "right" },
});
