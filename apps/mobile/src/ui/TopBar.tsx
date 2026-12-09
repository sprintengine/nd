import { router } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { color, radius } from "../theme/tokens.ts";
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
  /** Hide the back arrow (homes). */
  readonly noBack?: boolean;
}

export function back(fallback = "/") {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

/** The bar on pushed screens: back arrow, centred title, optional action. */
export function TopBar({ title, fallback = "/", right, noBack = false }: TopBarProps) {
  return (
    <View style={styles.bar}>
      <View style={styles.side}>
        {noBack ? null : (
          <IconButton
            icon="back"
            label="Back"
            onPress={() => {
              back(fallback);
            }}
          />
        )}
      </View>
      <T v="m" style={styles.title} numberOfLines={1} accessibilityRole="header">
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
  readonly testID?: string;
}

/** A 44 pt square icon button. */
export function IconButton({ icon, label, onPress, color: tint, testID }: IconButtonProps) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      testID={testID ?? label}
      style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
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
  title: {
    flex: 1,
    textAlign: "center",
    fontFamily: "Inter-SemiBold",
    fontSize: 18,
    letterSpacing: -0.2,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.s,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { backgroundColor: color.card },
});
