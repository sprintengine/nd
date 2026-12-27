import type { ChargerSearchResult } from "@nd/domain";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { money, walkMinutes } from "../lib/format.ts";
import { color, pad } from "../theme/tokens.ts";
import { Rating } from "../ui/Bits.tsx";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Card, Group, Row, RowValue } from "../ui/List.tsx";
import { type MapPin, regionFor } from "../ui/map/pins.ts";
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
    label: money(c.pricePerHourCents, c.currency),
    light: c.instantBook ? "free" : "request",
    accessibilityLabel: `${c.hostFirstName}'s charger, ${money(c.pricePerHourCents, c.currency)} an hour, ${c.instantBook ? "books at once" : "the host approves each booking"}, approximate location`,
  }));
}

/** The listing of a charger, open on the night that the driver is looking at. */
export function chargerPath(id: string, night?: Date): string {
  return night === undefined
    ? `/charger/${id}`
    : `/charger/${id}?night=${encodeURIComponent(night.toISOString())}`;
}

/** The rating, or "New", and how far the charger is on foot. */
export function RatingWalk({ charger }: { readonly charger: ChargerSearchResult }) {
  return (
    <View style={styles.line}>
      {charger.rating === null ? (
        <T v="s" tone="fg">
          New
        </T>
      ) : (
        <Rating rating={charger.rating} />
      )}
      <T v="s"> · {walkMinutes(charger.approximateDistanceM)} min walk</T>
    </View>
  );
}

/**
 * How the charger books, and the cable. The icon has the colour of the
 * charger's light on the map: green when it books at once, amber when the host
 * answers first.
 */
export function CableAndBooking({ charger }: { readonly charger: ChargerSearchResult }) {
  return (
    <View style={styles.line}>
      <Icon
        name={charger.instantBook ? "bolt" : "clock"}
        size={14}
        strokeWidth={2.2}
        color={charger.instantBook ? color.accent : color.busy}
      />
      <T v="s" style={styles.booking}>
        {charger.instantBook ? "Instant" : "On request"} · {cableLabel(charger.connectorType)}
      </T>
    </View>
  );
}

/** One charger in a list: the drawing, the host, the rating and walk, and the price per hour. */
export function ChargerRow({
  charger,
  night,
}: {
  readonly charger: ChargerSearchResult;
  readonly night?: Date | undefined;
}) {
  const price = money(charger.pricePerHourCents, charger.currency);
  return (
    <Row
      testID={`charger-${charger.hostFirstName}`}
      accessibilityLabel={`${charger.hostFirstName}, ${price} per hour`}
      onPress={() => {
        router.push(chargerPath(charger.id, night));
      }}
      lead={
        <Zappi
          model={zappiModel(charger.model)}
          finish={charger.finish}
          size="sm"
          tethered={charger.connectorType === "tethered"}
        />
      }
    >
      {/* The last line runs under the price, so it fits the smallest phone. */}
      <View style={styles.top}>
        <View style={styles.host}>
          <T v="b">{charger.hostFirstName}</T>
          <RatingWalk charger={charger} />
        </View>
        <RowValue value={price} caption="per hour" />
      </View>
      <CableAndBooking charger={charger} />
    </Row>
  );
}

export function NearbyGroup({
  chargers,
  night,
}: {
  readonly chargers: readonly ChargerSearchResult[];
  readonly night?: Date | undefined;
}) {
  return (
    <Group style={styles.below}>
      {chargers.map((c) => (
        <ChargerRow key={c.id} charger={c} night={night} />
      ))}
    </Group>
  );
}

/**
 * A still map of the nearest three chargers, the ones listed under it; tapping
 * it opens the full map with all of them. Three labels fit the small card
 * without covering each other.
 */
export function MapCard({
  chargers,
  offset = 0,
}: {
  readonly chargers: readonly ChargerSearchResult[];
  /** The night that the full map opens on: 0 for tonight. */
  readonly offset?: number;
}) {
  const centre = useSearchCentre();
  const pins = pinsFor(chargers.slice(0, 3));
  return (
    <Card>
      <Tap
        accessibilityRole="button"
        accessibilityLabel="Map of chargers nearby"
        testID="Map of chargers nearby"
        onPress={() => {
          openMap(offset);
        }}
        style={styles.map}
      >
        <PriceMap pins={pins} still you={centre} region={regionFor(pins, centre)} />
      </Tap>
    </Card>
  );
}

/** Opens the full map on a night: 0 for tonight, up to 6 days ahead. */
export function openMap(offset = 0) {
  router.push(offset === 0 ? "/nearby" : `/nearby?night=${String(offset)}`);
}

/** Under a list of chargers, on both homes. */
export function SeeAll({ offset = 0 }: { readonly offset?: number }) {
  return (
    <Button
      kind="fill"
      icon="map"
      label="See all on the map"
      onPress={() => {
        openMap(offset);
      }}
      style={{ ...styles.below, marginHorizontal: pad }}
    />
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center" },
  booking: { flexShrink: 1, marginLeft: 6 },
  host: { flex: 1, minWidth: 0, gap: 2 },
  top: { flexDirection: "row", gap: 12, marginBottom: 2 },
  below: { marginTop: 12 },
  map: { height: 176 },
});
