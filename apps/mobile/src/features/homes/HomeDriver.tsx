import { arrivalOpensAt, distanceMeters } from "@nd/domain";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { useData, useNow } from "../../data/DataProvider.tsx";
import { freeCancellationUntil, nextDriverBooking, nightFrom } from "../../data/select.ts";
import {
  dayLabel,
  money,
  nearLabel,
  rangeLabel,
  sameDay,
  timeLabel,
  walkMinutes,
} from "../../lib/format.ts";
import { pad } from "../../theme/tokens.ts";
import { SectionHeading } from "../../ui/Bits.tsx";
import { ActionCircle, Actions } from "../../ui/Figures.tsx";
import { lightOf, useBreath, Wash } from "../../ui/Lamp.tsx";
import { Group, Row } from "../../ui/List.tsx";
import { LoadState } from "../../ui/LoadState.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Span, T } from "../../ui/T.tsx";
import { useToast } from "../../ui/Toast.tsx";
import { TabTitle } from "../../ui/TopBar.tsx";
import { streetOf } from "../journey2/booking-view.ts";
import { ScaledZappi } from "../journey2/ScaledZappi.tsx";
import { MapCard, NearbyGroup, SeeAll, zappiModel } from "../nearby.tsx";
import { useSearchCentre } from "../useSearchCentre.ts";
import { HomeSwitch } from "./HomeSwitch.tsx";

/** Home for a driver with a booking in the next day: the booked charger is the hero. */
export function HomeDriver() {
  const centre = useSearchCentre();
  const toast = useToast();
  const now = useNow(30_000);
  const { data, error, reload } = useData(
    async (client) => {
      const at = client.now();
      const bookings = await client.myBookings();
      const next = nextDriverBooking(bookings, at);
      const night = nightFrom(at);
      const [listing, nearby] = await Promise.all([
        next === undefined ? Promise.resolve(undefined) : client.charger(next.chargerId),
        client.searchChargers({
          lat: centre.lat,
          lng: centre.lng,
          from: night.start.toISOString(),
          to: night.end.toISOString(),
        }),
      ]);
      return { next, listing, nearby: nearby.slice(0, 3) };
    },
    [centre],
  );

  const booking = data?.next;
  const listing = data?.listing;
  const heroState = booking?.status === "active" ? "busy" : "available";
  const glow = useBreath(booking === undefined ? undefined : lightOf(heroState));
  if (data === undefined || booking === undefined || listing === undefined) {
    return (
      <Screen black testID="screen-home-driver">
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  }

  const tz = booking.timezone;
  const host = booking.hostFirstName;
  const start = new Date(booking.start);
  const end = new Date(booking.end);
  const tonight = sameDay(start, now, tz) || start.getTime() - now.getTime() < 12 * 3_600_000;
  const when = `${tonight ? "tonight" : dayLabel(start, tz)} ${rangeLabel(start, end, tz)}`;
  const requested = booking.status === "requested";
  const arrived = booking.status === "arrived";
  const active = booking.status === "active";
  const opensAt = arrivalOpensAt(start);
  const canArrive = booking.status === "confirmed" && now >= opensAt;
  const street = streetOf(booking.address);
  const walk =
    booking.location === null ? undefined : walkMinutes(distanceMeters(centre, booking.location));
  const place = [
    // Without a street, the area is the row's label already.
    street === undefined ? undefined : (listing.area ?? undefined),
    walk === undefined ? undefined : `${String(walk)} min walk`,
    listing.connectorType === "tethered" ? undefined : "Bring a cable",
  ].filter((part) => part !== undefined);
  const cutoff = freeCancellationUntil(start, booking.cancellationCutoffMinutes);
  const openBooking = () => {
    router.push(`/booking/${booking.id}/confirmed`);
  };

  return (
    <Screen black testID="screen-home-driver">
      <Wash light={lightOf(heroState) ?? "green"} strength={glow} />
      <TabTitle title={`${host}'s charger`} />
      <T tone="fg2" style={styles.state}>
        <Span w="medium" tone={requested || active ? "busy" : "accent"}>
          {requested ? "Requested" : active ? "Under way" : arrived ? "You're here" : "Booked"}
        </Span>
        {` · ${when}`}
      </T>

      <View style={styles.hero}>
        <ScaledZappi
          model={zappiModel(listing.model)}
          finish={listing.finish}
          state={heroState}
          width={260}
          tethered={listing.connectorType === "tethered"}
          lamp={glow}
        />
      </View>

      {/* Only what can be done now, the next step in white. */}
      {requested ? (
        <Notice icon="hourglass" title={`Waiting for ${host}`} style={styles.notice}>
          You get the address once approved
        </Notice>
      ) : (
        <View style={styles.actions}>
          <Actions>
            {canArrive ? (
              <ActionCircle
                main
                icon="pin"
                label="I'm here"
                onPress={() => {
                  router.push(`/booking/${booking.id}/arrive`);
                }}
              />
            ) : null}
            {arrived ? (
              <ActionCircle
                main
                icon="bolt"
                label="Start"
                onPress={() => {
                  router.push(`/booking/${booking.id}/arrive`);
                }}
              />
            ) : null}
            {active ? (
              <ActionCircle
                main
                icon="bolt"
                label="Session"
                onPress={() => {
                  router.push(`/booking/${booking.id}/session`);
                }}
              />
            ) : null}
            {street === undefined ? null : (
              <ActionCircle
                icon="directions"
                label="Directions"
                onPress={() => {
                  toast(`Opens directions to ${street} in your maps app`, "directions");
                }}
              />
            )}
          </Actions>
        </View>
      )}
      {booking.status === "confirmed" && !canArrive ? (
        <Notice
          icon="clock"
          title={`Check in from ${sameDay(opensAt, now, tz) ? "" : `${dayLabel(opensAt, tz)}, `}${timeLabel(opensAt, tz)}`}
          style={styles.notice}
        />
      ) : null}

      <Group>
        <Row
          icon="home"
          label={street ?? nearLabel(listing.area)}
          sub={place.length === 0 ? undefined : place.join(" · ")}
          chevron
          onPress={openBooking}
          testID="booking-address"
        />
      </Group>
      <Group style={styles.next}>
        <Row
          icon="card"
          label={`${money(booking.quotedAmountCents, booking.currency)} held on your card`}
          sub={
            arrived || active
              ? "Charged after the session"
              : now < cutoff
                ? `Free to cancel until ${sameDay(cutoff, now, tz) ? "" : `${dayLabel(cutoff, tz)}, `}${timeLabel(cutoff, tz)}`
                : "Cancelling now is charged in full"
          }
          chevron
          onPress={openBooking}
          testID="booking-hold"
        />
      </Group>

      {data.nearby.length > 0 ? (
        <>
          <SectionHeading title="Chargers nearby" />
          <MapCard chargers={data.nearby} />
          <NearbyGroup chargers={data.nearby} />
          <SeeAll />
        </>
      ) : null}

      <HomeSwitch current="booked" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  state: { paddingHorizontal: pad },
  // Below the name and the state line, so that its light falls behind them.
  hero: { height: 350, alignItems: "center", justifyContent: "center", zIndex: -1 },
  // Two circles sit closer together than the four of a host's home.
  actions: { paddingTop: 8, paddingHorizontal: 44 },
  notice: { marginBottom: 12 },
  next: { marginTop: 12 },
});
