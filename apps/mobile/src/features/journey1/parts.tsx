import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import MapView, { Marker } from "react-native-maps";

import { color, font, radius } from "../../theme/tokens.ts";
import { Icon } from "../../ui/Icon.tsx";
import type { IconName } from "../../ui/icons.ts";
import { T } from "../../ui/T.tsx";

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
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={label}
      onPress={onPress}
      style={({ pressed }) => [styles.float, pressed && styles.pressed, style]}
    >
      <Icon name={icon} />
    </Pressable>
  );
}

/** The exact spot of a booked charger: allowed once the booking is confirmed. */
export function ExactMap({
  location,
  label,
  height = 170,
}: {
  readonly location: { readonly lat: number; readonly lng: number };
  readonly label: string;
  readonly height?: number;
}) {
  return (
    <View style={{ height }} accessibilityLabel={`Map of ${label}`}>
      <MapView
        style={StyleSheet.absoluteFill}
        initialRegion={{
          latitude: location.lat,
          longitude: location.lng,
          latitudeDelta: 0.004,
          longitudeDelta: 0.004,
        }}
        userInterfaceStyle="dark"
        mapType="mutedStandard"
        showsPointsOfInterests={false}
        scrollEnabled={false}
        zoomEnabled={false}
        pitchEnabled={false}
        rotateEnabled={false}
        pointerEvents="none"
      >
        <Marker
          coordinate={{ latitude: location.lat, longitude: location.lng }}
          anchor={{ x: 0.5, y: 1 }}
          tracksViewChanges={false}
        >
          <View style={styles.pin}>
            <View style={styles.pinDot} />
          </View>
        </Marker>
      </MapView>
    </View>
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
    shadowColor: "#000000",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
  },
  pressed: { opacity: 0.8 },
  pin: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderBottomRightRadius: 2,
    transform: [{ rotate: "45deg" }],
    backgroundColor: color.fg,
    alignItems: "center",
    justifyContent: "center",
  },
  pinDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: color.accent },
});
