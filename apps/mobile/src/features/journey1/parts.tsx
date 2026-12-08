import type { ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";

import { color, font, radius } from "../../theme/tokens.ts";
import { Icon } from "../../ui/Icon.tsx";
import type { IconName } from "../../ui/icons.ts";
import { T } from "../../ui/T.tsx";
import { Tap } from "../../ui/Tap.tsx";

/** An icon, a bold line and a grey line: cancellation terms, what happens if it doesn't charge. */
export function PolicyItem({
  icon,
  title,
  sub,
  small = false,
}: {
  readonly icon: IconName;
  readonly title: ReactNode;
  readonly sub?: string;
  readonly small?: boolean;
}) {
  return (
    <View style={[styles.item, small && styles.itemSmall]}>
      <Icon name={icon} color={color.fg2} />
      <View style={styles.flex}>
        <T style={[styles.itemB, small && styles.itemBSmall]}>{title}</T>
        {sub === undefined ? null : <T style={[styles.itemS, small && styles.itemSSmall]}>{sub}</T>}
      </View>
    </View>
  );
}

/** About how much energy the booked hours give, as an estimate: the price is for the time. */
export function EnergyNote({
  maxKw,
  minutes,
  estimate = false,
  style,
}: {
  readonly maxKw: number;
  readonly minutes: number;
  readonly estimate?: boolean;
  readonly style?: ViewStyle;
}) {
  const hours = minutes / 60;
  const hoursText = Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
  return (
    <View style={[styles.energy, style]}>
      <Icon name="bolt" color={color.fg2} />
      <T style={styles.energyText}>
        {estimate ? "An estimate: " : ""}
        <T style={styles.energyB}>{maxKw} kW charger</T> · about {Math.round(maxKw)} kWh each hour ·
        up to about {Math.round(maxKw * hours)} kWh over {hoursText} h. Your car takes what it
        needs; you pay for the time.
      </T>
    </View>
  );
}

/** A black 52 pt button floating over a map or a hero. */
export function FloatButton({
  icon,
  label,
  onPress,
  style,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly style?: ViewStyle;
}) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={label}
      onPress={onPress}
      style={({ pressed }) => [styles.float, pressed && styles.pressed, style]}
    >
      <Icon name={icon} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  item: { flexDirection: "row", gap: 16, paddingVertical: 12 },
  itemSmall: { paddingVertical: 10 },
  itemB: { fontFamily: font.medium, fontSize: 17, lineHeight: 23, color: color.fg },
  itemBSmall: { fontSize: 16, lineHeight: 21 },
  itemS: { fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: color.fg2, marginTop: 2 },
  itemSSmall: { fontSize: 14, lineHeight: 19 },
  energy: {
    flexDirection: "row",
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: color.line,
  },
  energyText: { flex: 1, fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: color.fg2 },
  energyB: { fontFamily: font.medium, fontSize: 15, color: color.fg },
  float: {
    width: 52,
    height: 52,
    borderRadius: radius.s,
    backgroundColor: "#000000",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
  },
  pressed: { opacity: 0.8 },
});
