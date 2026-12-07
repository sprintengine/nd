import { memo } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { SvgXml } from "react-native-svg";

import { color, font } from "../theme/tokens.ts";
import { glyphXml } from "./map-pins.ts";
import { T } from "./T.tsx";

/** A charger on the map: a black rounded label with a tiny charger and the price, white when selected. */
export const PricePill = memo(function PricePill({
  label,
  model,
  selected,
}: {
  readonly label: string;
  readonly model: "v2" | "glo";
  readonly selected: boolean;
}) {
  return (
    <View style={[styles.pill, selected && styles.pillSel]}>
      <SvgXml xml={glyphXml(model, selected ? "#000" : color.fg)} width={10} height={13} />
      <T num style={[styles.label, selected && styles.labelSel]}>
        {label}
      </T>
    </View>
  );
});

/**
 * Room around a pill for its shadow. Android draws a map marker's view into a
 * bitmap of the view's own size, so a shadow outside the pill would be cut off.
 */
export const PILL_SHADOW_ROOM = Platform.OS === "android" ? 8 : 0;

/** Where the driver is searching from: a white dot with a soft halo, 22 points across. */
export function YouDot() {
  return (
    <View style={styles.youHalo}>
      <View style={styles.you} />
    </View>
  );
}

/** A booked charger's exact spot: a white drop with a green dot, its tip at the bottom. */
export function ExactPin() {
  return (
    <View style={styles.drop}>
      <View style={styles.dropDot} />
    </View>
  );
}

const styles = StyleSheet.create({
  drop: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderBottomRightRadius: 2,
    transform: [{ rotate: "45deg" }],
    backgroundColor: color.fg,
    alignItems: "center",
    justifyContent: "center",
  },
  dropDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: color.accent },
  youHalo: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  you: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: "#ffffff",
    borderWidth: 2,
    borderColor: "#000000",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 28,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: "#000000",
    boxShadow: "0 3px 8px rgba(0,0,0,0.45)",
  },
  pillSel: { backgroundColor: "#ffffff" },
  label: { fontFamily: font.semibold, fontSize: 13, lineHeight: 17, color: color.fg },
  labelSel: { color: "#000000" },
});
