import { arrivalOpensAt, distanceMeters } from "@nd/domain";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { useData, useNow } from "../../data/DataProvider.tsx";
import { freeCancellationUntil, nextDriverBooking, nightFrom } from "../../data/select.ts";
import {
  dayLabel,
  hoursLabel,
  money,
  nearLabel,
  rangeLabel,
  sameDay,
  timeLabel,
  walkMinutes,
} from "../../lib/format.ts";
import { color, font, pad } from "../../theme/tokens.ts";
import { SectionHeading } from "../../ui/Bits.tsx";
import { Icon } from "../../ui/Icon.tsx";
import type { IconName } from "../../ui/icons.ts";
import { lightOf, useBreath, Wash } from "../../ui/Lamp.tsx";
import { Group, Row } from "../../ui/List.tsx";
import { LoadFailed } from "../../ui/LoadFailed.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { T } from "../../ui/T.tsx";
import { Tap } from "../../ui/Tap.tsx";
import { useToast } from "../../ui/Toast.tsx";
import { IconButton } from "../../ui/TopBar.tsx";
import { bookedMinutes, streetOf } from "../journey2/booking-view.ts";
import { ScaledZappi } from "../journey2/ScaledZappi.tsx";
import { cableLabel, MapCard, NearbyGroup, SeeAll, zappiModel } from "../nearby.tsx";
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
      const upcoming = bookings.filter(
        (b) =>
          (b.status === "confirmed" ||
            b.status === "requested" ||
            b.status === "arrived" ||
            b.status === "active") &&
          Date.parse(b.end) > at.getTime(),
      );
      return { next, listing, nearby: nearby.slice(0, 3), upcoming };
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
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  }

  const tz = booking.timezone;
  const start = new Date(booking.start);
  const end = new Date(booking.end);
  const tonight = sameDay(start, now, tz) || start.getTime() - now.getTime() < 12 * 3_600_000;
  const when = `${tonight ? "tonight" : dayLabel(start, tz)} ${rangeLabel(start, end, tz)}`;
  const requested = booking.status === "requested";
  const arrived = booking.status === "arrived" || booking.status === "active";
  const canArrive = !requested && now >= arrivalOpensAt(start);
  const street = streetOf(booking.address);
  const walk =
    booking.location === null ? undefined : walkMinutes(distanceMeters(centre, booking.location));
  const cutoff = freeCancellationUntil(start, booking.cancellationCutoffMinutes);
  const name = `${booking.hostFirstName}'s charger`;
  const openBooking = () => {
    router.push(`/booking/${booking.id}/confirmed`);
  };
  const bookingsSub = data.upcoming
    .slice(0, 2)
    .map((b, i) => {
      const s = new Date(b.start);
      const label =
        sameDay(s, now, tz) || (i === 0 && s.getTime() - now.getTime() < 12 * 3_600_000)
          ? "Tonight"
          : dayLabel(s, tz);
      return i === 0 ? label : `then ${label}`;
    })
    .join(", ");

  return (
    <Screen black testID="screen-home-driver">
      <Wash light={lightOf(heroState) ?? "green"} strength={glow} />
      <View style={styles.topbar}>
        <T style={styles.cName} numberOfLines={1} accessibilityRole="header">
          {name}
        </T>
        <IconButton
          icon="user"
          label="Account"
          onPress={() => {
            router.push("/account");
          }}
        />
      </View>
      <T style={styles.cState}>
        <T style={requested ? styles.busy : styles.free}>
          {requested ? "Requested" : arrived ? "You're here" : "Booked"}
        </T>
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

      <View style={styles.actions} accessibilityLabel="Booking actions">
        <Action
          icon="directions"
          label="Directions"
          disabled={street === undefined}
          onPress={() => {
            toast(
              street === undefined
                ? `You get the address once ${booking.hostFirstName} approves`
                : `Opens directions to ${street} in your maps app`,
            );
          }}
        />
        <Action
          icon="pin"
          label="I'm here"
          disabled={!canArrive}
          onPress={() => {
            if (canArrive) router.push(`/booking/${booking.id}/arrive`);
            else
              toast(
                requested
                  ? `Once ${booking.hostFirstName} approves, you can check in from ${timeLabel(arrivalOpensAt(start), tz)}`
                  : `You can check in from ${timeLabel(arrivalOpensAt(start), tz)}`,
              );
          }}
        />
        <Action
          icon="bolt"
          label="Start"
          disabled={!arrived}
          onPress={() => {
            if (booking.status === "active") router.push(`/booking/${booking.id}/session`);
            else if (arrived) router.push(`/booking/${booking.id}/arrive`);
            else toast("Tap I'm here first, once you've arrived");
          }}
        />
      </View>

      <Group>
        <Row
          icon="pin"
          label={street ?? nearLabel(listing.area)}
          sub={
            street === undefined
              ? `Exact address once ${booking.hostFirstName} approves`
              : [
                  listing.area ?? undefined,
                  walk === undefined ? undefined : `${String(walk)} min walk`,
                  cableLabel(listing.connectorType),
                ]
                  .filter((part) => part !== undefined)
                  .join(" · ")
          }
          chevron
          onPress={openBooking}
          testID="booking-address"
        />
        <Row
          icon="card"
          label={`${money(booking.quotedAmountCents, booking.currency)} held on your card`}
          sub={`${hoursLabel(bookedMinutes(booking))} × ${money(booking.pricePerHourCents, booking.currency)}, charged after the session`}
          sub2={
            now < cutoff
              ? `Free cancellation until ${timeLabel(cutoff, tz)}`
              : "Cancelling now is charged in full"
          }
          chevron
          onPress={openBooking}
          testID="booking-hold"
        />
      </Group>

      <SectionHeading title="Chargers nearby" note="Free tonight" lit />
      {data.nearby.length > 0 ? <MapCard chargers={data.nearby} /> : null}
      <NearbyGroup chargers={data.nearby} />
      <SeeAll />

      <View style={styles.plain}>
        <Row
          plain
          icon="calendar"
          label="Bookings"
          sub={bookingsSub === "" ? undefined : bookingsSub}
          chevron
          onPress={() => {
            router.push("/bookings");
          }}
        />
        <Row
          plain
          icon="help"
          label="Help"
          chevron
          onPress={() => {
            router.push("/help");
          }}
        />
        <Row
          plain
          quiet
          icon="plug"
          label="Share your charger"
          sub="Have a Zappi? Earn from it while it sits idle"
          chevron
          onPress={() => {
            router.push("/host/connect");
          }}
        />
      </View>

      <HomeSwitch current="booked" />
    </Screen>
  );
}

function Action({
  icon,
  label,
  disabled,
  onPress,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly disabled: boolean;
  readonly onPress: () => void;
}) {
  const tint = disabled ? color.fg3 : color.fg;
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      testID={label}
      onPress={onPress}
      style={styles.action}
    >
      {({ pressed }) => (
        <>
          <View style={[styles.ring, pressed && styles.ringPressed]}>
            <Icon name={icon} color={tint} />
          </View>
          <T style={[styles.actionLabel, disabled && { color: color.fg3 }]}>{label}</T>
        </>
      )}
    </Tap>
  );
}

const styles = StyleSheet.create({
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 56,
    paddingTop: 8,
    paddingLeft: pad,
    paddingRight: 16,
  },
  cName: {
    flex: 1,
    fontFamily: font.semibold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.7,
    color: color.fg,
  },
  cState: {
    paddingHorizontal: pad,
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 21,
    color: color.fg2,
  },
  free: { fontFamily: font.medium, color: color.accent },
  busy: { fontFamily: font.medium, color: color.busy },
  // Below the name and the state line, so that its light falls behind them.
  hero: { height: 350, alignItems: "center", justifyContent: "center", zIndex: -1 },
  actions: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingTop: 8,
    paddingHorizontal: 12,
    paddingBottom: 20,
  },
  action: { alignItems: "center", gap: 8, minWidth: 72, minHeight: 44 },
  ring: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#141517",
    alignItems: "center",
    justifyContent: "center",
  },
  ringPressed: { backgroundColor: color.card },
  actionLabel: { fontFamily: font.regular, fontSize: 12, color: color.fg2 },
  plain: { marginTop: 24 },
});
