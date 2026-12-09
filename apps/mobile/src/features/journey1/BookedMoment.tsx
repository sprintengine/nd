import { type ReactNode, useId } from "react";
import { StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";

import { breathe } from "../../lib/motion.ts";
import {
  bookedRise,
  burst,
  flash,
  flight,
  SETTLED,
  spark,
  sparkIsWhite,
  tickDrawn,
  tickGlow,
} from "../../lib/motion-booked.ts";
import { booked, breath, glow, glowStop, type Light } from "../../theme/motion.ts";
import { color } from "../../theme/tokens.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useClock, useLoops, useReducedMotion } from "../../ui/motion/clock.ts";

/**
 * The booking moment on the booked screen. A booking that the server has just
 * confirmed lands as a large green tick in the middle of the screen. A ring of
 * light bursts out once with 14 sparks, then the tick settles into the badge
 * at the top of the page and the page rises in under it. Each glow is a still
 * gradient whose opacity moves, so nothing is blurred on the fly.
 */

const TICK = "M5.5 12.5l4.2 4.2L18.5 8";
const TICK_LENGTH = Math.hypot(4.2, 4.2) + Math.hypot(8.8, 8.7);

/** The badge's size at the top of the page, and the flying tick's in the middle of the screen. */
const BADGE = 72;
const BIG = 104;
/** The badge's breathing halo, the flash behind the burst, the ring's resting size and the flying tick's glow. */
const HALO = BADGE + 52;
const FLASH = 340;
const RING = 100;
const TICK_GLOW = BIG * 2.4;

/** Hidden from screen readers: the words on the page say what the drawing shows. */
const HIDDEN = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** A soft round glow of one light, fading out from the middle. */
function Glow({ light, size, strength }: { light: Light; size: number; strength: number }) {
  const id = `bk${useId().replace(/\W/g, "")}`;
  return (
    <Svg width={size} height={size} pointerEvents="none">
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0" {...glowStop(light, strength)} />
          <Stop offset="0.5" {...glowStop(light, strength * 0.4)} />
          <Stop offset="1" {...glowStop(light, 0)} />
        </RadialGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
    </Svg>
  );
}

/**
 * The badge at the top of the booked screen: a green tick for a booking, or an
 * amber clock for a request that waits for the host. Its light breathes slowly
 * while the screen is in front, and holds still under reduced motion.
 */
export function BookedBadge({ requested }: { readonly requested: boolean }) {
  const loops = useLoops();
  const reduced = useReducedMotion();
  const clock = useClock(loops);
  const light: Light = requested ? "amber" : "green";
  const halo = useAnimatedStyle(() => ({
    opacity: breathe(clock.value, breath.deep, reduced),
  }));
  return (
    <View style={styles.badgeWrap} {...HIDDEN}>
      <Animated.View style={[styles.halo, halo]}>
        <Glow light={light} size={HALO} strength={requested ? 0.3 : 0.4} />
      </Animated.View>
      <View style={[styles.ring, { backgroundColor: glow(light, requested ? 0.1 : 0.12) }]} />
      <View style={[styles.badge, requested && styles.badgeWait]}>
        {requested ? (
          <Icon name="clock" size={36} strokeWidth={2.4} color={color.busy} />
        ) : (
          <Svg width={36} height={36} viewBox="0 0 24 24">
            <Path
              d={TICK}
              fill="none"
              stroke={color.accentInk}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        )}
      </View>
    </View>
  );
}

/**
 * The tick, ring, flash and sparks of the booking moment, drawn over the page.
 * It sits at the top of the scrolling content, which starts at the top of the
 * screen. The tick lands at `middle` and settles at `slot`, both measured down
 * from there, in the middle of the screen's width.
 */
export function BookedBurst({
  clock,
  middle,
  slot,
}: {
  readonly clock: SharedValue<number>;
  readonly middle: number;
  readonly slot: number;
}) {
  const { width, height } = useWindowDimensions();
  const cx = width / 2;
  const flying = useAnimatedStyle(() => {
    const f = flight(clock.value, { y: middle, size: BIG }, { y: slot, size: BADGE });
    return {
      opacity: f.opacity,
      transform: [{ translateY: f.y - BIG / 2 }, { scale: f.scale }],
    };
  });
  const lit = useAnimatedStyle(() => ({ opacity: tickGlow(clock.value) }));
  const drawn = useAnimatedProps(() => ({
    strokeDashoffset: TICK_LENGTH * (1 - tickDrawn(clock.value)),
  }));
  const ring = useAnimatedStyle(() => {
    const b = burst(clock.value);
    return { opacity: b.opacity, borderWidth: b.width, transform: [{ scale: b.scale }] };
  });
  const flashed = useAnimatedStyle(() => {
    const f = flash(clock.value);
    return { opacity: f.opacity, transform: [{ scale: f.scale }] };
  });
  return (
    <View style={[styles.fx, { height }]} pointerEvents="none" {...HIDDEN}>
      <Animated.View
        style={[styles.flash, { left: cx - FLASH / 2, top: middle - FLASH / 2 }, flashed]}
      >
        <Glow light="green" size={FLASH} strength={0.5} />
      </Animated.View>
      <Animated.View style={[styles.flying, { left: cx - BIG / 2 }, flying]}>
        <Animated.View style={[styles.tickGlow, lit]}>
          <Glow light="green" size={TICK_GLOW} strength={0.6} />
        </Animated.View>
        <View style={styles.big}>
          <Svg width={BIG / 2} height={BIG / 2} viewBox="0 0 24 24">
            <AnimatedPath
              d={TICK}
              fill="none"
              stroke={color.accentInk}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={[TICK_LENGTH, TICK_LENGTH]}
              animatedProps={drawn}
            />
          </Svg>
        </View>
      </Animated.View>
      <Animated.View
        style={[styles.ringFx, { left: cx - RING / 2, top: middle - RING / 2 }, ring]}
      />
      {Array.from({ length: booked.sparkCount }, (_, i) => (
        <Spark key={i} i={i} clock={clock} x={cx} y={middle} />
      ))}
    </View>
  );
}

function Spark({
  i,
  clock,
  x,
  y,
}: {
  readonly i: number;
  readonly clock: SharedValue<number>;
  readonly x: number;
  readonly y: number;
}) {
  const white = sparkIsWhite(i);
  const w = 5;
  const h = white ? 5 : 11;
  const look = useAnimatedStyle(() => {
    const s = spark(i, clock.value);
    return {
      opacity: s.opacity,
      transform: [
        { translateX: s.x },
        { translateY: s.y },
        { rotate: `${String(s.rotate)}deg` },
        { scale: s.scale },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        styles.spark,
        {
          left: x - w / 2,
          top: y - h / 2,
          width: w,
          height: h,
          borderRadius: white ? 2.5 : 2,
          backgroundColor: white ? color.fg : color.accent,
        },
        look,
      ]}
    />
  );
}

/**
 * One piece of the booked screen, rising into place under the tick during the
 * booking moment, or fading in quickly under reduced motion. Outside the
 * moment it simply shows.
 */
export function Rise({
  clock,
  piece,
  on,
  style,
  children,
}: {
  readonly clock: SharedValue<number>;
  readonly piece: number;
  readonly on: boolean;
  readonly style?: ViewStyle;
  readonly children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const look = useAnimatedStyle(() => {
    if (!on) return { opacity: 1, transform: [{ translateY: 0 }] };
    const r = bookedRise(clock.value, piece, reduced);
    return { opacity: r.opacity, transform: [{ translateY: r.y }] };
  });
  return <Animated.View style={[style, look]}>{children}</Animated.View>;
}

/** Whether the page's own badge shows yet: only once the flying tick has settled into it. */
export function useBadgeShown(clock: SharedValue<number>, flying: boolean) {
  return useAnimatedStyle(() => ({ opacity: !flying || clock.value >= SETTLED ? 1 : 0 }));
}

const styles = StyleSheet.create({
  badgeWrap: {
    width: BADGE,
    height: BADGE,
    alignItems: "center",
    justifyContent: "center",
  },
  halo: { position: "absolute", left: -26, top: -26, width: HALO, height: HALO },
  ring: {
    position: "absolute",
    left: -8,
    top: -8,
    width: BADGE + 16,
    height: BADGE + 16,
    borderRadius: (BADGE + 16) / 2,
  },
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    backgroundColor: color.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeWait: { backgroundColor: "#2a2217" },
  fx: { position: "absolute", top: 0, left: 0, right: 0 },
  flash: { position: "absolute", width: FLASH, height: FLASH },
  flying: { position: "absolute", top: 0, width: BIG, height: BIG },
  tickGlow: {
    position: "absolute",
    left: (BIG - TICK_GLOW) / 2,
    top: (BIG - TICK_GLOW) / 2,
    width: TICK_GLOW,
    height: TICK_GLOW,
  },
  big: {
    width: BIG,
    height: BIG,
    borderRadius: BIG / 2,
    backgroundColor: color.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  ringFx: {
    position: "absolute",
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    borderColor: color.accent,
  },
  spark: { position: "absolute" },
});
