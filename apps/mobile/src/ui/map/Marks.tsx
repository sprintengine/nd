import { memo } from "react";
import { Linking, Platform, StyleSheet, View, type ViewStyle } from "react-native";

import { color, font, radius } from "../../theme/tokens.ts";
import { Icon } from "../Icon.tsx";
import { T } from "../T.tsx";
import { Tap } from "../Tap.tsx";
import type { MapPin } from "./pins.ts";
import { attribution, ATTRIBUTION_URL, TILE_HOST } from "./style.ts";

/**
 * What the maps draw over the tiles, the same on every platform: the price
 * labels, the searcher's dot, the booked charger's pin and the credit.
 */

/**
 * A charger on the map: its price on a black pill, white once it is chosen. The
 * mark is the one in the list, a bolt for a charger that books at once and a
 * clock for one whose host answers, so the light's colour is not the only sign.
 */
export const PricePill = memo(function PricePill({
  label,
  light,
  selected,
}: {
  readonly label: string;
  readonly light: MapPin["light"];
  readonly selected: boolean;
}) {
  return (
    <View style={[styles.pill, selected && styles.pillSel]}>
      <Icon
        name={light === "request" ? "clock" : "bolt"}
        size={13}
        strokeWidth={2.2}
        color={selected ? color.ink : light === "request" ? color.busy : color.accent}
      />
      <T v="xs" w="semibold" num tone={selected ? "ink" : "fg"}>
        {label}
      </T>
    </View>
  );
});

/**
 * Room around a pill for its shadow. Android places a marker in a container of
 * the marker's own size, which may cut off a shadow drawn outside the pill.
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

/**
 * The credit that the map data's licences require, small and grey in a corner
 * of the map. Tapping it opens OpenStreetMap's copyright page, except on a map
 * that is itself a button, such as the home card, where the full map one tap
 * away carries the link.
 */
export function MapCredit({
  style,
  link = true,
}: {
  readonly style?: ViewStyle;
  /** False inside something that is tappable itself, which would lose taps to the credit. */
  readonly link?: boolean;
}) {
  const text = attribution(TILE_HOST);
  const look = [styles.credit, style];
  if (!link)
    return (
      <View style={look} pointerEvents="none">
        <T style={styles.creditText}>{text}</T>
      </View>
    );
  return (
    <Tap
      accessibilityRole="link"
      accessibilityLabel={`Map data ${text}`}
      hitSlop={8}
      onPress={() => {
        void Linking.openURL(ATTRIBUTION_URL);
      }}
      style={look}
    >
      <T style={styles.creditText}>{text}</T>
    </Tap>
  );
}

const styles = StyleSheet.create({
  credit: { position: "absolute", right: 6, bottom: 4, maxWidth: "88%" },
  creditText: {
    fontFamily: font.regular,
    fontSize: 9,
    lineHeight: 11,
    textAlign: "right",
    color: "rgba(244,245,246,0.42)",
  },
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
    backgroundColor: color.fg,
    borderWidth: 2,
    borderColor: color.bg,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 30,
    paddingHorizontal: 9,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: color.outline,
    backgroundColor: color.bg,
    boxShadow: "0 3px 8px rgba(0,0,0,0.45)",
  },
  pillSel: { backgroundColor: color.fg, borderColor: color.fg },
});
