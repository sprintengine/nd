import type { ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";

import { color, pad, radius } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { T } from "./T.tsx";
import { Tap } from "./Tap.tsx";

export interface Stat {
  readonly value: ReactNode;
  readonly label: string;
}

/** Two to four figures side by side in equal columns, each with its unit under it. */
export function Stats({ items }: { readonly items: readonly Stat[] }) {
  return (
    <View style={styles.stats}>
      {items.map(({ value, label }, i) => (
        <View key={label} style={[styles.stat, i > 0 && styles.divided]}>
          <T v="h" num numberOfLines={1}>
            {value}
          </T>
          <T v="xs" numberOfLines={1}>
            {label}
          </T>
        </View>
      ))}
    </View>
  );
}

/** How far along something is, from 0 to 1. */
export function ProgressBar({
  value,
  tone = "fg",
  style,
  accessibilityLabel,
}: {
  readonly value: number;
  /** `fg3` for a booking that is over, or whose charger is silent. */
  readonly tone?: "fg" | "fg3" | "busy" | "accent";
  readonly style?: ViewStyle;
  readonly accessibilityLabel?: string;
}) {
  const part = Math.min(1, Math.max(0, value));
  return (
    <View
      style={[styles.track, style]}
      accessible={accessibilityLabel !== undefined}
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(part * 100) }}
    >
      <View
        style={[styles.part, { width: `${String(part * 100)}%`, backgroundColor: color[tone] }]}
      />
    </View>
  );
}

/** A round button with its name under it, in a row of three or four under a charger. */
export function ActionCircle({
  icon,
  label,
  onPress,
  badge = 0,
  main = false,
  testID,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  /** How many things wait behind it. */
  readonly badge?: number;
  /** The one to press next, white. */
  readonly main?: boolean;
  readonly testID?: string;
}) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={badge > 0 ? `${label}, ${String(badge)} waiting` : label}
      testID={testID ?? label}
      onPress={onPress}
      style={styles.action}
    >
      <View style={[styles.circle, main && styles.circleMain]}>
        <Icon name={icon} color={main ? color.ink : color.fg} />
        {badge > 0 ? (
          <View style={styles.badge}>
            <T v="tag" w="bold" tone="ink" num>
              {badge}
            </T>
          </View>
        ) : null}
      </View>
      <T v="xs" tone="fg">
        {label}
      </T>
    </Tap>
  );
}

/** The row that holds ActionCircles. */
export function Actions({ children }: { readonly children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>;
}

const styles = StyleSheet.create({
  stats: { flexDirection: "row", paddingVertical: 16 },
  // Columns share the spare room equally, and a longer figure keeps the room it needs.
  stat: { flexGrow: 1, flexShrink: 1, alignItems: "center", gap: 2, paddingHorizontal: 10 },
  divided: { borderLeftWidth: 1, borderLeftColor: color.line },
  track: { height: 6, borderRadius: 3, backgroundColor: color.card2, overflow: "hidden" },
  part: { height: 6, borderRadius: 3 },
  actions: { flexDirection: "row", marginHorizontal: pad, marginBottom: 24 },
  action: { flex: 1, alignItems: "center", gap: 8 },
  circle: {
    width: 58,
    height: 58,
    borderRadius: radius.full,
    backgroundColor: color.card,
    borderWidth: 1,
    borderColor: color.edge,
    alignItems: "center",
    justifyContent: "center",
  },
  circleMain: { backgroundColor: color.fg },
  badge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: color.bg,
    backgroundColor: color.accent,
    alignItems: "center",
    justifyContent: "center",
  },
});
