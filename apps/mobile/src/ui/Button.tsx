import { ActivityIndicator, StyleSheet, View, type ViewStyle } from "react-native";

import { color, font, radius } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { T } from "./T.tsx";
import { RIPPLE_DARK, RIPPLE_LIGHT, Tap } from "./Tap.tsx";

export type ButtonKind = "primary" | "accent" | "fill" | "outline" | "danger";

export interface ButtonProps {
  readonly label: string;
  readonly onPress?: () => void;
  readonly kind?: ButtonKind;
  readonly icon?: IconName;
  readonly disabled?: boolean;
  readonly busy?: boolean;
  /** Text after the label, lighter (e.g. the price on "Book tonight · €19.20"). */
  readonly trailing?: string;
  readonly style?: ViewStyle;
  readonly testID?: string;
}

const kinds: Record<ButtonKind, { bg: string; fg: string; border?: string }> = {
  primary: { bg: color.fg, fg: "#000000" },
  accent: { bg: color.accent, fg: color.accentInk },
  fill: { bg: color.card, fg: color.fg },
  outline: { bg: "transparent", fg: color.fg, border: color.outlineStrong },
  danger: { bg: "transparent", fg: color.bad, border: "rgba(255,107,94,0.5)" },
};

/** A full-width 56 pt button. */
export function Button({
  label,
  onPress,
  kind = "primary",
  icon,
  disabled = false,
  busy = false,
  trailing,
  style,
  testID,
}: ButtonProps) {
  const k = kinds[kind];
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={trailing === undefined ? label : `${label} ${trailing}`}
      accessibilityState={{ disabled, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      android_ripple={kind === "primary" || kind === "accent" ? RIPPLE_DARK : RIPPLE_LIGHT}
      testID={testID ?? label}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: k.bg },
        k.border === undefined ? null : { borderWidth: 2, borderColor: k.border },
        disabled && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={k.fg} />
      ) : (
        <View style={styles.inner}>
          {icon === undefined ? null : <Icon name={icon} color={k.fg} size={22} />}
          <T style={[styles.label, { color: k.fg }]} numberOfLines={1}>
            {label}
            {trailing === undefined ? null : (
              <T style={[styles.label, { color: k.fg }]}> · {trailing}</T>
            )}
          </T>
        </View>
      )}
    </Tap>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: 56,
    borderRadius: radius.s,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
  },
  inner: { flexDirection: "row", alignItems: "center", gap: 10 },
  label: { fontFamily: font.semibold, fontSize: 17, lineHeight: 22 },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
});
