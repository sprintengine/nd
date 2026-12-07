import type { ReactNode } from "react";
import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";

import { color } from "../../theme/tokens.ts";

/** How the ring reads: filling while charging, dimmed while paused, dashed while waiting or failed. */
export type RingLook = "live" | "dim" | "wait" | "bad";

const SIZE = 280;
const R = 124;
const C = 2 * Math.PI * R;

/** The session's signature ring: progress through the booked hours, with the kWh inside. */
export function StatusRing({
  progress,
  look,
  children,
}: {
  readonly progress: number;
  readonly look: RingLook;
  readonly children: ReactNode;
}) {
  // Gradient ids are global on the web, so each drawing needs its own.
  const gradient = useId().replace(/\W/g, "");
  const f = look === "wait" || look === "bad" ? 1 : Math.max(0, Math.min(1, progress));
  const dash = look === "wait" ? "4 14" : look === "bad" ? "2 13" : `${String(C)} ${String(C)}`;
  const offset = look === "wait" || look === "bad" ? 0 : C * (1 - f);
  const stroke =
    look === "live"
      ? color.fg
      : look === "dim"
        ? "#d9dbe0"
        : look === "bad"
          ? color.bad
          : "#5a5c61";
  return (
    <View style={styles.wrap}>
      <Svg
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${String(SIZE)} ${String(SIZE)}`}
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <RadialGradient id={gradient} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={0.06} />
            <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        {look === "live" ? (
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={100} fill={`url(#${gradient})`} />
        ) : null}
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="#2a2b2f" strokeWidth={10} />
        {look === "live" ? (
          <Circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            fill="none"
            stroke="#ffffff"
            strokeOpacity={0.1}
            strokeWidth={18}
            strokeDasharray={dash}
            strokeDashoffset={offset}
            strokeLinecap="round"
            transform={`rotate(-90 ${String(SIZE / 2)} ${String(SIZE / 2)})`}
          />
        ) : null}
        <Circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={R}
          fill="none"
          stroke={stroke}
          strokeOpacity={look === "dim" || look === "bad" ? 0.55 : 1}
          strokeWidth={look === "bad" ? 6 : 10}
          strokeDasharray={dash}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform={`rotate(-90 ${String(SIZE / 2)} ${String(SIZE / 2)})`}
        />
      </Svg>
      <View style={styles.inner}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: SIZE, height: SIZE, alignSelf: "center", marginTop: 8 },
  inner: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
});
