import type { ChargerSearchResult } from "@nd/domain";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { money, perHour, walkMinutes } from "../lib/format.ts";
import { color, font, radius } from "../theme/tokens.ts";
import { Rating } from "../ui/Bits.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Group, Row } from "../ui/List.tsx";
import { type MapPin, regionFor } from "../ui/map/pins.ts";
import { MAP_LAND } from "../ui/map/style.ts";
// No extension: Metro picks Maps.web.tsx for the web build.
import { PriceMap } from "../ui/Maps";
import { T } from "../ui/T.tsx";
import { Tap } from "../ui/Tap.tsx";
import { Zappi } from "../ui/Zappi.tsx";
import { useSearchCentre } from "./useSearchCentre.ts";

/** "Tethered", or "Bring a cable" for a socket. */
export function cableLabel(connector: "tethered" | "untethered"): string {
  return connector === "tethered" ? "Tethered" : "Bring a cable";
}

/** "Zappi GLO" → "glo" for the drawing. */
export function zappiModel(model: string): "glo" | "v2" {
  return model.toLowerCase().includes("glo") ? "glo" : "v2";
}

export function pinsFor(chargers: readonly ChargerSearchResult[]): MapPin[] {
  return chargers.map((c) => ({
    id: c.id,
    name: c.hostFirstName,
    lat: c.approximateLocation.lat,
    lng: c.approximateLocation.lng,
    label: perHour(c.pricePerHourCents, c.currency),
    model: zappiModel(c.model),
    light: c.instantBook ? "free" : "request",
    accessibilityLabel: `${c.hostFirstName}'s charger, ${money(c.pricePerHourCents, c.currency)} an hour, ${c.instantBook ? "books at once" : "the host approves each booking"}, approximate location`,
  }));
}

/** One charger in a list: the drawing, the host, rating and walk, the price per hour. */
export function NearbyRow({ charger }: { readonly charger: ChargerSearchResult }) {
  return (
    <Row
      testID={`charger-${charger.hostFirstName}`}
      accessibilityLabel={`${charger.hostFirstName}, ${money(charger.pricePerHourCents)} per hour`}
      onPress={() => {
        router.push(`/charger/${charger.id}`);
      }}
      lead={
        <View style={styles.glyph}>
          <Zappi
            model={zappiModel(charger.model)}
            finish={charger.finish}
            size="sm"
            tethered={charger.connectorType === "tethered"}
          />
        </View>
      }
      end={
        <View style={styles.price}>
          <T num style={styles.priceB}>
            {money(charger.pricePerHourCents, charger.currency)}
          </T>
          <T style={styles.priceS}>per hour</T>
        </View>
      }
    >
      <T style={styles.label}>{charger.hostFirstName}</T>
      <View style={styles.subRow}>
        <Rating rating={charger.rating} size={14} />
        <T style={styles.sub}> · {walkMinutes(charger.approximateDistanceM)} min walk</T>
      </View>
      <T style={styles.sub}>{cableLabel(charger.connectorType)}</T>
    </Row>
  );
}

export function NearbyGroup({ chargers }: { readonly chargers: readonly ChargerSearchResult[] }) {
  return (
    <Group style={styles.group}>
      {chargers.map((c) => (
        <NearbyRow key={c.id} charger={c} />
      ))}
    </Group>
  );
}

/**
 * A still map of the nearest three chargers, the ones listed under it; tapping
 * it opens the full map with all of them. Three labels fit the small card
 * without covering each other.
 */
export function MapCard({ chargers }: { readonly chargers: readonly ChargerSearchResult[] }) {
  const centre = useSearchCentre();
  const pins = pinsFor(chargers.slice(0, 3));
  const region = regionFor(pins, centre);
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel="Map of chargers nearby"
      testID="Map of chargers nearby"
      onPress={() => {
        router.push("/nearby");
      }}
      style={styles.mapcard}
    >
      <PriceMap pins={pins} still you={centre} region={region} />
    </Tap>
  );
}

export function SeeAll() {
  return (
    <Tap
      accessibilityRole="button"
      testID="See all on the map"
      onPress={() => {
        router.push("/nearby");
      }}
      style={({ pressed }) => [styles.seeAll, pressed && { backgroundColor: color.card }]}
    >
      <Icon name="map" size={20} />
      <T style={styles.seeAllText}>See all on the map</T>
    </Tap>
  );
}

const styles = StyleSheet.create({
  group: { marginTop: 12 },
  glyph: { marginVertical: -6 },
  label: { fontFamily: font.medium, fontSize: 18, lineHeight: 23, color: color.fg },
  subRow: { flexDirection: "row", alignItems: "center", marginTop: 2 },
  sub: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: color.fg2 },
  price: { alignItems: "flex-end" },
  priceB: { fontFamily: font.semibold, fontSize: 19, letterSpacing: -0.2, color: color.fg },
  priceS: { fontFamily: font.regular, fontSize: 13, color: color.fg2 },
  mapcard: {
    marginHorizontal: 16,
    height: 164,
    borderRadius: radius.m,
    overflow: "hidden",
    backgroundColor: MAP_LAND,
  },
  seeAll: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 52,
    marginTop: 12,
    marginHorizontal: 16,
    borderRadius: radius.s,
    borderWidth: 2,
    borderColor: color.outline,
  },
  seeAllText: { fontFamily: font.semibold, fontSize: 16, color: color.fg },
});
