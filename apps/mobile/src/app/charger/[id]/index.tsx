import { BOOKING_HORIZON_DAYS, distanceMeters, quote } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useData } from "../../../data/DataProvider.tsx";
import { freeCancellationUntil } from "../../../data/select.ts";
import { FloatButton, PolicyItem } from "../../../features/journey1/parts.tsx";
import { ScaledZappi } from "../../../features/journey2/ScaledZappi.tsx";
import { zappiModel } from "../../../features/nearby.tsx";
import { useSearchCentre } from "../../../features/useSearchCentre.ts";
import {
  dateLabel,
  hoursLabel,
  money,
  nearLabel,
  perHour,
  rangeLabel,
  sameDay,
  timeLabel,
  walkMinutes,
} from "../../../lib/format.ts";
import { color, font, pad, radius } from "../../../theme/tokens.ts";
import { Stars } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { Fade } from "../../../ui/Fade.tsx";
import { Icon } from "../../../ui/Icon.tsx";
import { useBreath, Wash } from "../../../ui/Lamp.tsx";
import { LoadFailed } from "../../../ui/LoadFailed.tsx";
// No extension: Metro picks Maps.web.tsx for the web build.
import { MapCredit } from "../../../ui/map/Marks.tsx";
import { PriceMap } from "../../../ui/Maps";
import { Screen } from "../../../ui/Screen.tsx";
import { T } from "../../../ui/T.tsx";
import { Tap } from "../../../ui/Tap.tsx";
import { back } from "../../../ui/TopBar.tsx";

/** A charger's listing: the product, where it roughly is, the price per hour and the terms. */
export default function Charger() {
  const centre = useSearchCentre();
  const { id } = useLocalSearchParams<{ id: string }>();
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
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  const { listing, reviews, now } = data;
  const tz = listing.timezone;
  const slot = listing.slots[0];
  const start = slot === undefined ? undefined : new Date(slot.start);
  const end = slot === undefined ? undefined : new Date(slot.end);
  const tonight =
    start !== undefined && end !== undefined && (sameDay(start, now, tz) || start <= now);
  const minutes =
    start === undefined || end === undefined ? 480 : (end.getTime() - start.getTime()) / 60_000;
  const price = listing.pricePerHourCents ?? 0;
  const total = start === undefined || end === undefined ? 0 : quote({ start, end }, price);
  const cutoff =
    start === undefined
      ? undefined
      : freeCancellationUntil(start, listing.cancellationCutoffMinutes);
  // Rounded to 100 m, like search results: the position is approximate anyway.
  const distanceM = Math.round(distanceMeters(centre, listing.approximateLocation) / 100) * 100;
  const freeNights = listing.slots.length;
  const nightName = tonight ? "tonight" : start === undefined ? "" : dateLabel(start, tz);
  const name = `${listing.host.firstName}'s charger`;

  const book = () => {
    if (slot === undefined) return;
    router.push(
      `/book/${listing.id}?start=${encodeURIComponent(slot.start)}&end=${encodeURIComponent(slot.end)}`,
    );
  };

  return (
    <Screen
      testID="screen-charger"
      dock={
        slot === undefined ? undefined : (
          <View>
            <Button
              label={`Book ${nightName} for ${money(total, listing.currency ?? "EUR")}`}
              onPress={book}
              testID="Book"
            />
            <T v="xs" center style={styles.dockNote}>
              Held on your card when you book, charged after the session.
            </T>
          </View>
        )
      }
    >
      <View style={[styles.hero, { marginTop: -insets.top, paddingTop: insets.top + 8 }]}>
        <Fade
          stops={[
            [0, "#000000"],
            [0.72, "#000000"],
            [1, color.bg2],
          ]}
        />
        {free ? <Wash light="green" strength={glow} /> : null}
        <ScaledZappi
          model={zappiModel(listing.model)}
          finish={listing.finish}
          state="available"
          tethered={listing.connectorType === "tethered"}
          width={height < 760 ? 140 : 168}
          {...(free ? { lamp: glow } : {})}
        />
      </View>
      <FloatButton
        icon="back"
        label="Back"
        onPress={() => {
          back("/nearby");
        }}
        style={{ ...styles.backBtn, top: insets.top + 12 }}
      />

      <View style={styles.body}>
        <T v="xl" accessibilityRole="header">
          {name}
        </T>
        <T style={styles.light}>
          {start === undefined || end === undefined
            ? "No free nights in the next week"
            : `Available ${nightName}, ${rangeLabel(start, end, tz)}`}
        </T>
        <View style={styles.meta}>
          <Tap
            accessibilityRole="link"
            testID="Reviews"
            onPress={() => {
              router.push(`/charger/${listing.id}/reviews`);
            }}
            style={styles.metaLink}
          >
            <T style={styles.metaLinkText}>
              {listing.isNew || listing.rating === null ? "New" : `★ ${listing.rating.toFixed(1)}`}{" "}
              · {listing.reviewCount} reviews
            </T>
          </Tap>
          <T v="s">·</T>
          <T v="s">{listing.model}</T>
        </View>

        <View style={styles.price}>
          <T num style={styles.priceB}>
            {money(price, listing.currency ?? "EUR")}
          </T>
          <T style={styles.priceS}>per hour</T>
        </View>
        {slot === undefined ? null : (
          <T style={styles.tonight}>
            <T num style={styles.tonightB}>
              {money(total, listing.currency ?? "EUR")}
            </T>{" "}
            for all {hoursLabel(minutes)} {tonight ? "tonight" : `on ${nightName}`}, with no service
            fee
          </T>
        )}

        <View style={styles.approx}>
          <View style={styles.approxMap}>
            <PriceMap
              still
              credit={false}
              pins={[
                {
                  id: listing.id,
                  name: listing.host.firstName,
                  lat: listing.approximateLocation.lat,
                  lng: listing.approximateLocation.lng,
                  label: perHour(price, listing.currency ?? "EUR"),
                  model: zappiModel(listing.model),
                  light: listing.instantBook ? "free" : "request",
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
          <View style={styles.flex}>
            <T style={styles.approxT}>{nearLabel(listing.area)}</T>
            <T style={styles.approxS}>
              About a {walkMinutes(distanceM)} min walk. Exact address after booking.
            </T>
            <MapCredit inline />
          </View>
        </View>

        <View style={styles.policy}>
          <PolicyItem
            icon="plug"
            title={`${listing.connectorType === "tethered" ? "Type 2 cable fitted" : "Type 2 socket, bring your cable"}, ${String(listing.maxKw)} kW`}
            sub={`About ${String(Math.round(listing.maxKw))} kWh each hour. Your car takes what it needs, and you pay for the time.`}
          />
          <PolicyItem
            icon={listing.instantBook ? "bolt" : "hourglass"}
            title={
              listing.instantBook
                ? "Instant book, confirmed at once"
                : `${listing.host.firstName} approves each booking`
            }
          />
          <PolicyItem
            icon="calendar"
            title={
              freeNights >= 7
                ? "Free every night"
                : `Free ${String(freeNights)} of the next 7 nights`
            }
            sub={`Book up to ${String(BOOKING_HORIZON_DAYS)} days ahead`}
          />
          {cutoff === undefined ? null : (
            <PolicyItem
              icon="clock"
              title={`Free cancellation until ${timeLabel(cutoff, tz)}`}
              sub="Cancel later, or don't turn up, and the full price is charged."
            />
          )}
          <PolicyItem icon="shield" title="Nothing to pay if it doesn't charge your car" />
        </View>

        <View style={styles.reviews} />
        {reviews.reviews.slice(0, 2).map((r, i) => (
          <View key={r.id} style={[styles.rv, i > 0 && styles.rvDivided]}>
            <View style={styles.rvHead}>
              <T style={styles.rvName}>{r.reviewerFirstName ?? "A driver"}</T>
              <Stars value={r.rating} />
              <T style={styles.rvDate}>{dateLabel(new Date(r.createdAt), tz)}</T>
            </View>
            {r.comment === null ? null : <T style={styles.rvText}>{r.comment}</T>}
          </View>
        ))}
        <Tap
          accessibilityRole="link"
          testID="See all reviews"
          onPress={() => {
            router.push(`/charger/${listing.id}/reviews`);
          }}
          style={styles.more}
        >
          <T style={styles.moreText}>See all {listing.reviewCount} reviews</T>
          <Icon name="chevron" size={20} color={color.fg3} />
        </Tap>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  hero: { alignItems: "center", paddingBottom: 4 },
  backBtn: { position: "absolute", left: 16 },
  body: { paddingHorizontal: pad, paddingTop: 8 },
  light: { marginTop: 8, fontFamily: font.medium, fontSize: 17, color: color.accent },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 6,
    minHeight: 44,
  },
  metaLink: { minHeight: 44, justifyContent: "center" },
  metaLinkText: {
    fontFamily: font.regular,
    fontSize: 15,
    color: color.fg,
    textDecorationLine: "underline",
    textDecorationColor: color.outlineStrong,
  },
  approx: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginTop: 20,
    padding: 12,
    borderRadius: radius.m,
    backgroundColor: color.card,
  },
  approxMap: { width: 112, height: 84, borderRadius: radius.s, overflow: "hidden" },
  approxT: { fontFamily: font.medium, fontSize: 17, lineHeight: 22, color: color.fg },
  approxS: {
    fontFamily: font.regular,
    fontSize: 14,
    lineHeight: 19,
    color: color.fg2,
    marginTop: 2,
  },
  price: { flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: 12 },
  priceB: { fontFamily: font.semibold, fontSize: 34, letterSpacing: -0.7, color: color.fg },
  priceS: { fontFamily: font.regular, fontSize: 17, color: color.fg2 },
  tonight: { marginTop: 4, fontFamily: font.regular, fontSize: 16, color: color.fg },
  tonightB: { fontFamily: font.semibold, fontSize: 16, color: color.fg },
  policy: { marginTop: 20 },
  reviews: { height: 16, borderBottomWidth: 1, borderBottomColor: color.line },
  rv: { paddingVertical: 16 },
  rvDivided: { borderTopWidth: 1, borderTopColor: color.line },
  rvHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  rvName: { fontFamily: font.semibold, fontSize: 15, color: color.fg },
  rvDate: { marginLeft: "auto", fontFamily: font.regular, fontSize: 14, color: color.fg2 },
  rvText: {
    marginTop: 6,
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 22,
    color: color.fg2,
  },
  more: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 52,
  },
  moreText: { fontFamily: font.semibold, fontSize: 16, color: color.fg },
  dockNote: { marginTop: 10 },
});
