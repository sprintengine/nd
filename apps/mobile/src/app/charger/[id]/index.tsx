import { distanceMeters, quote } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useData } from "../../../data/DataProvider.tsx";
import { freeCancellationUntil } from "../../../data/select.ts";
import { ReviewItem } from "../../../features/journey1/ReviewItem.tsx";
import { ScaledZappi } from "../../../features/journey2/ScaledZappi.tsx";
import { zappiModel } from "../../../features/nearby.tsx";
import { useSearchCentre } from "../../../features/useSearchCentre.ts";
import {
  dayLabel,
  money,
  nearLabel,
  rangeLabel,
  sameDay,
  timeLabel,
  walkMinutes,
} from "../../../lib/format.ts";
import { color, pad } from "../../../theme/tokens.ts";
import { Gap, Rating, SectionHeading } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { Fade } from "../../../ui/Fade.tsx";
import { Stats } from "../../../ui/Figures.tsx";
import { useBreath, Wash } from "../../../ui/Lamp.tsx";
import { Card, Group, Row } from "../../../ui/List.tsx";
import { LoadState } from "../../../ui/LoadState.tsx";
// No extension: Metro picks Maps.web.tsx for the web build.
import { PriceMap } from "../../../ui/Maps";
import { Screen } from "../../../ui/Screen.tsx";
import { T } from "../../../ui/T.tsx";
import { back, IconButton, TopBar } from "../../../ui/TopBar.tsx";

/** A charger's listing: the product, the price per hour, the terms and where it roughly is. */
export default function Charger() {
  const centre = useSearchCentre();
  // `night` is the night that the driver was looking at on the map, when it wasn't tonight.
  const { id, night } = useLocalSearchParams<{ id: string; night?: string }>();
  const insets = useSafeAreaInsets();
  // Short phones get a smaller drawing, so the name and price show without scrolling.
  const { height } = useWindowDimensions();
  const { data, error, reload } = useData(
    async (client) => {
      const [listing, reviews] = await Promise.all([client.charger(id), client.chargerReviews(id)]);
      return { listing, reviews, now: client.now() };
    },
    [id],
  );

  const free = data !== undefined && data.listing.slots.length > 0;
  const glow = useBreath(free ? "green" : undefined);

  if (data === undefined)
    return (
      <Screen testID="screen-charger">
        <TopBar fallback="/nearby" />
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  const { listing, reviews, now } = data;
  const tz = listing.timezone;
  const wanted = night === undefined ? Number.NaN : Date.parse(night);
  const slot =
    listing.slots.find((s) => Date.parse(s.start) <= wanted && wanted < Date.parse(s.end)) ??
    listing.slots[0];
  const start = slot === undefined ? undefined : new Date(slot.start);
  const end = slot === undefined ? undefined : new Date(slot.end);
  const tonight = start !== undefined && (sameDay(start, now, tz) || start <= now);
  const price = listing.pricePerHourCents ?? 0;
  const currency = listing.currency ?? "EUR";
  const total = start === undefined || end === undefined ? 0 : quote({ start, end }, price);
  const cutoff =
    start === undefined
      ? undefined
      : freeCancellationUntil(start, listing.cancellationCutoffMinutes);
  // Rounded to 100 m, like search results: the position is approximate anyway.
  const distanceM = Math.round(distanceMeters(centre, listing.approximateLocation) / 100) * 100;
  const nightName = tonight ? "tonight" : start === undefined ? "" : dayLabel(start, tz);
  const host = listing.host.firstName;
  const name = `${host}'s charger`;
  const tethered = listing.connectorType === "tethered";

  const seeReviews = () => {
    router.push(`/charger/${listing.id}/reviews`);
  };

  return (
    <Screen
      testID="screen-charger"
      dock={
        slot === undefined ? undefined : (
          <>
            <Button
              label={`Book ${nightName}`}
              trailing={money(total, currency)}
              onPress={() => {
                router.push(
                  `/book/${listing.id}?start=${encodeURIComponent(slot.start)}&end=${encodeURIComponent(slot.end)}`,
                );
              }}
              testID="Book"
            />
            <T v="xs" center>
              No service fee. You pay after the session.
            </T>
          </>
        )
      }
    >
      <View style={[styles.hero, { marginTop: -insets.top, paddingTop: insets.top + 12 }]}>
        <Fade
          stops={[
            [0, color.bg],
            [0.72, color.bg],
            [1, color.bg2],
          ]}
        />
        {free ? <Wash light="green" strength={glow} /> : null}
        <ScaledZappi
          model={zappiModel(listing.model)}
          finish={listing.finish}
          state="available"
          tethered={tethered}
          width={height < 760 ? 140 : 168}
          {...(free ? { lamp: glow } : {})}
        />
      </View>
      <View style={[styles.back, { top: insets.top + 12 }]}>
        <IconButton
          solid
          icon="back"
          label="Back"
          onPress={() => {
            back("/nearby");
          }}
        />
      </View>

      <View style={styles.head}>
        <T v="xl" accessibilityRole="header">
          {name}
        </T>
        {start === undefined || end === undefined ? (
          <T v="b" tone="fg2">
            No free nights in the next week
          </T>
        ) : (
          <T v="b" tone="accent" num>
            Free {nightName}, {rangeLabel(start, end, tz)}
          </T>
        )}
        <View style={styles.meta}>
          {listing.isNew ? null : <Rating rating={listing.rating} />}
          <T v="s">
            {listing.isNew ? "New" : ""} · {listing.model}
          </T>
        </View>
      </View>

      <Card>
        <Stats
          items={[
            { value: money(price, currency), label: "per hour" },
            { value: `${String(listing.maxKw)} kW`, label: "speed" },
            { value: `${String(walkMinutes(distanceM))} min`, label: "walk" },
          ]}
        />
      </Card>

      <Gap size={12} />
      <Group>
        <Row
          icon={listing.instantBook ? "bolt" : "hourglass"}
          label={listing.instantBook ? "Instant book" : `${host} approves each booking`}
          sub={
            listing.instantBook
              ? "Confirmed straight away"
              : "You only pay if the booking goes ahead"
          }
        />
        <Row
          icon="plug"
          label={tethered ? "Type 2 cable fitted" : "Bring a Type 2 cable"}
          sub={`Adds about ${String(Math.round(listing.maxKw))} kWh an hour`}
        />
        {cutoff === undefined ? null : (
          <Row
            icon="clock"
            label={
              now < cutoff
                ? `Free cancellation until ${timeLabel(cutoff, tz)}`
                : "No free cancellation"
            }
            sub={
              now < cutoff
                ? "Later, or a no-show: full price"
                : `It ended at ${timeLabel(cutoff, tz)}`
            }
          />
        )}
        <Row
          icon="shield"
          label="Pay only if it charges"
          sub="If it doesn't, the hold is released"
        />
      </Group>

      <SectionHeading title="Where it is" />
      <Card>
        <View style={styles.map}>
          <PriceMap
            still
            pins={[
              {
                id: listing.id,
                name: host,
                lat: listing.approximateLocation.lat,
                lng: listing.approximateLocation.lng,
                label: host,
                light: "free",
                accessibilityLabel: `${name}, approximate location`,
              },
            ]}
            region={{
              latitude: listing.approximateLocation.lat,
              longitude: listing.approximateLocation.lng,
              latitudeDelta: 0.006,
              longitudeDelta: 0.006,
            }}
          />
        </View>
        <Row label={nearLabel(listing.area)} sub="Exact address once you book" />
      </Card>

      {reviews.reviews.length === 0 ? null : (
        <>
          <SectionHeading
            title={`${String(listing.reviewCount)} ${listing.reviewCount === 1 ? "review" : "reviews"}`}
            action="See all"
            onAction={seeReviews}
          />
          <Group>
            {reviews.reviews.slice(0, 2).map((r) => (
              <ReviewItem key={r.id} review={r} timeZone={tz} />
            ))}
          </Group>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", paddingBottom: 4 },
  back: { position: "absolute", left: pad },
  head: { paddingTop: 12, paddingBottom: 24, paddingHorizontal: pad, gap: 6 },
  meta: { flexDirection: "row", alignItems: "center" },
  map: { height: 160 },
});
