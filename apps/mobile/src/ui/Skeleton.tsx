import { useIsFocused } from "expo-router";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { makeMutable, useAnimatedStyle, useFrameCallback } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { shimmer } from "../lib/motion.ts";
import { color, pad } from "../theme/tokens.ts";
import { frozenMoment, useForeground, useReducedMotion } from "./motion/clock.ts";

/**
 * Grey shapes where content is about to appear. A soft band of light crosses
 * them, and every skeleton on screen shares one clock, so their bands move
 * together and the app runs one frame callback for all of them. Under reduced
 * motion they are a still grey.
 */

const clock = makeMutable(0);

/** How many skeletons are on a screen in front, which decides whether the shared clock runs. */
let shown = 0;
const listeners = new Set<() => void>();
const count = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  get: () => shown,
  change: (by: number) => {
    shown += by;
    for (const listener of listeners) listener();
  },
};

/** Runs the skeletons' shared clock while any skeleton is in front. Mounted once, at the root. */
export function ShimmerDriver() {
  const any = useSyncExternalStore(count.subscribe, count.get) > 0;
  const awake = useForeground();
  const reduced = useReducedMotion();
  const frame = useFrameCallback((info) => {
    "worklet";
    clock.set(clock.get() + Math.min(info.timeSincePreviousFrame ?? 0, 100));
  }, false);
  useEffect(() => {
    const at = frozenMoment();
    if (at !== undefined) clock.set(at);
    frame.setActive(any && awake && !reduced && at === undefined);
  }, [frame, any, awake, reduced]);
  return null;
}

export function Skeleton({ style }: { readonly style?: ViewStyle }) {
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const id = `sk${useId().replace(/\W/g, "")}`;
  useEffect(() => {
    if (!focused) return;
    count.change(1);
    return () => {
      count.change(-1);
    };
  }, [focused]);
  const band = useAnimatedStyle(() => {
    const p = shimmer(clock.value, reduced);
    return { opacity: p < 0 ? 0 : 1, transform: [{ translateX: (p * 2 - 1) * width }] };
  });
  return (
    <View
      style={[styles.bone, reduced && styles.still, style]}
      onLayout={(e) => {
        setWidth(e.nativeEvent.layout.width);
      }}
    >
      {width === 0 ? null : (
        <Animated.View style={[StyleSheet.absoluteFill, band]}>
          <Svg width={width} height="100%" preserveAspectRatio="none" viewBox="0 0 1 1">
            {/* The band is slanted, so it fades out well inside its box, corners included. */}
            <Defs>
              <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0.18">
                <Stop offset="0.2" stopColor="#2b2d32" stopOpacity={0} />
                <Stop offset="0.55" stopColor="#2b2d32" stopOpacity={1} />
                <Stop offset="0.9" stopColor="#2b2d32" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width="1" height="1" fill={`url(#${id})`} />
          </Svg>
        </Animated.View>
      )}
    </View>
  );
}

/** A row in a list of chargers, while the list loads: the charger, two lines and a price. */
export function SkeletonRow() {
  return (
    <View style={styles.row} accessibilityLabel="Loading">
      <Skeleton style={styles.thumb} />
      <View style={styles.lines}>
        <Skeleton style={styles.line1} />
        <Skeleton style={styles.line2} />
      </View>
      <Skeleton style={styles.price} />
    </View>
  );
}

const styles = StyleSheet.create({
  bone: { backgroundColor: color.card, overflow: "hidden", borderRadius: 6 },
  still: { backgroundColor: color.card2 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 84,
    paddingVertical: 12,
    paddingHorizontal: pad,
  },
  thumb: { width: 44, height: 56, borderRadius: 10 },
  lines: { flex: 1, gap: 8 },
  line1: { width: "46%", height: 14 },
  line2: { width: "72%", height: 12 },
  price: { width: 48, height: 18 },
});
