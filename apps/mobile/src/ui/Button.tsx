import { ActivityIndicator, StyleSheet, View, type ViewStyle } from "react-native";

import { color, pad, radius, smooth } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { T } from "./T.tsx";
import { RIPPLE_DARK, RIPPLE_LIGHT, Tap } from "./Tap.tsx";

/**
 * - `primary`: the one thing to do on the screen, white.
 * - `fill`: anything else worth a button, grey.
 * - `danger`: confirms something that cannot be undone, red. Only in a sheet.
 * - `ghost`: a quiet way out, text alone.
 */
export type ButtonKind = "primary" | "fill" | "danger" | "ghost";

export interface ButtonProps {
  readonly label: string;
  readonly onPress?: () => void;
  readonly kind?: ButtonKind;
  /** `m` is a 44 pt button as wide as its label, for a row or a card. */
  readonly size?: "l" | "m";
  /** Red words on a ghost, for a way to something that takes away; its sheet confirms. */
  readonly tone?: "bad";
  readonly icon?: IconName;
  readonly disabled?: boolean;
  readonly busy?: boolean;
  /** Text after the label, such as the price on "Book tonight · €19.20". */
  readonly trailing?: string;
  /** What a screen reader says, when the label alone does not say enough. */
  readonly accessibilityLabel?: string;
  readonly style?: ViewStyle;
  readonly testID?: string;
}

const kinds: Record<ButtonKind, { bg: string; held: string; fg: string }> = {
  primary: { bg: color.fg, held: "#d9dbde", fg: color.ink },
  fill: { bg: color.card2, held: color.card3, fg: color.fg },
  danger: { bg: color.badFill, held: "#b32f2d", fg: color.fg },
  ghost: { bg: "transparent", held: color.card, fg: color.fg },
};

/** The app's button: 54 pt and full width, or 44 pt and as wide as its label. */
export function Button({
  label,
  onPress,
  kind = "primary",
  size = "l",
  tone,
  icon,
  disabled = false,
  busy = false,
  trailing,
  accessibilityLabel,
  style,
  testID,
}: ButtonProps) {
  const k = kinds[kind];
  const fg = disabled ? color.fg3 : tone === "bad" ? color.bad : k.fg;
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ?? (trailing === undefined ? label : `${label} ${trailing}`)
      }
      accessibilityState={{ disabled, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      android_ripple={kind === "primary" || kind === "danger" ? RIPPLE_DARK : RIPPLE_LIGHT}
      testID={testID ?? label}
      style={({ pressed }) => [
        styles.btn,
        smooth,
        size === "m" && styles.m,
        { backgroundColor: pressed ? k.held : k.bg },
        disabled && kind !== "ghost" && styles.disabled,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.inner}>
          {icon === undefined ? null : (
            <Icon name={icon} color={fg} size={size === "m" ? 18 : 20} />
          )}
          <T v={size === "m" ? "s" : "b"} w="semibold" style={{ color: fg }} numberOfLines={1}>
            {trailing === undefined ? label : `${label} · ${trailing}`}
          </T>
        </View>
      )}
    </Tap>
  );
}

/** Buttons under each other, the main one first. */
export const stack: ViewStyle = { gap: 10, marginHorizontal: pad };

const styles = StyleSheet.create({
  btn: {
    minHeight: 54,
    borderRadius: radius.m + 2,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
  },
  m: { minHeight: 44, borderRadius: radius.full, paddingHorizontal: 18, alignSelf: "auto" },
  inner: { flexDirection: "row", alignItems: "center", gap: 8 },
  // A wash of white, so that it stands out on a page and in a sheet alike.
  disabled: { backgroundColor: "rgba(255,255,255,0.06)" },
});
