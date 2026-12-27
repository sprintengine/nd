import { router } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { color, pad, radius } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { T } from "./T.tsx";
import { Tap } from "./Tap.tsx";

export interface TopBarProps {
  /** Centred title; screens with a big heading below leave it empty. */
  readonly title?: string;
  /** Where Back goes when there is no history (a deep link). */
  readonly fallback?: string;
  readonly right?: ReactNode;
  /** What is on the left: a back arrow, a × for a page that opened over another, or nothing on a tab. */
  readonly leave?: "back" | "close" | "none";
  /** Leave some other way than going back. */
  readonly onLeave?: () => void;
}

export function back(fallback = "/") {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

/** The bar on top of a screen: a way out, a centred title and an optional action. */
export function TopBar({ title, fallback = "/", right, leave = "back", onLeave }: TopBarProps) {
  return (
    <View style={styles.bar}>
      <View style={styles.side}>
        {leave === "none" ? null : (
          <IconButton
            icon={leave}
            label={leave === "back" ? "Back" : "Close"}
            onPress={
              onLeave ??
              (() => {
                back(fallback);
              })
            }
          />
        )}
      </View>
      <T
        v="b"
        w="semibold"
        center
        style={styles.title}
        numberOfLines={1}
        accessibilityRole="header"
      >
        {title ?? ""}
      </T>
      <View style={[styles.side, styles.right]}>{right}</View>
    </View>
  );
}

export interface IconButtonProps {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly color?: string;
  readonly solid?: boolean;
  readonly testID?: string;
}

/** A tab's own bar: its name, large, and an optional action. */
export function TabTitle({ title, right }: { readonly title: string; readonly right?: ReactNode }) {
  return (
    <View style={styles.tabTitle}>
      <T v="xl" accessibilityRole="header" style={styles.title}>
        {title}
      </T>
      {right}
    </View>
  );
}

/** A 44 pt round icon button. `solid` stands on a picture or a map. */
export function IconButton({
  icon,
  label,
  onPress,
  color: tint,
  solid = false,
  testID,
}: IconButtonProps) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      testID={testID ?? label}
      style={({ pressed }) => [styles.iconBtn, solid && styles.solid, pressed && styles.pressed]}
    >
      <Icon name={icon} color={tint ?? color.fg} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  // Each side holds one 44 pt button, so the title gets the rest of the width.
  side: { width: 52, flexDirection: "row" },
  right: { justifyContent: "flex-end" },
  title: { flex: 1 },
  tabTitle: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 60,
    paddingTop: 12,
    paddingBottom: 8,
    paddingLeft: pad,
    paddingRight: 12,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  solid: {
    width: 48,
    height: 48,
    backgroundColor: color.card,
    borderWidth: 1,
    borderColor: color.edge,
    boxShadow: "0 6px 20px rgba(0,0,0,0.4)",
  },
  pressed: { backgroundColor: color.card2 },
});
