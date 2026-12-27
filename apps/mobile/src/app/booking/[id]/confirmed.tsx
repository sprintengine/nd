import { ARRIVAL_LEAD_MINUTES, distanceMeters, requestExpiresAt } from "@nd/domain";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";

import { failureText } from "../../../data/api/errors.ts";
import { useClient, useData, useNow } from "../../../data/DataProvider.tsx";
import { freeCancellationUntil } from "../../../data/select.ts";
import {
  BookedBadge,
  BookedBurst,
  Rise,
  useBadgeShown,
} from "../../../features/journey1/BookedMoment.tsx";
import { useSearchCentre } from "../../../features/useSearchCentre.ts";
import {
  dayLabel,
  dayShort,
  hoursLabel,
  money,
  nearLabel,
  rangeLabel,
  sameDay,
  timeLabel,
  walkMinutes,
  weekdayLong,
} from "../../../lib/format.ts";
import { bookedEnd } from "../../../lib/motion-booked.ts";
import { pad } from "../../../theme/tokens.ts";
import { Gap, SectionHeading } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { Card, Group, KV, Row } from "../../../ui/List.tsx";
import { LoadState } from "../../../ui/LoadState.tsx";
// No extension: Metro picks Maps.web.tsx for the web build.
import { ExactMap } from "../../../ui/Maps";
import { useClock, useForeground, useReducedMotion } from "../../../ui/motion/clock.ts";
import { Screen } from "../../../ui/Screen.tsx";
import { Sheet } from "../../../ui/Sheet.tsx";
import { Steps } from "../../../ui/Steps.tsx";
import { T } from "../../../ui/T.tsx";
import { useToast } from "../../../ui/Toast.tsx";
import { TopBar } from "../../../ui/TopBar.tsx";

const MINUTE_MS = 60_000;

/** The booked screen rises in five pieces: heading, text, place, details and cancelling. */
const PIECES = 5;

/**
 * After booking: booked (with the address) or a request waiting for the host,
 * and what happens next.
 *
 * The book screen opens this screen with `just=booked` only when the server
 * has just confirmed the booking and the price is held on the card. Only then
 * does the booking moment play, and the screen drops the parameter at once,
 * so that the moment never plays again on a later visit or a reload.
 */
export default function Confirmed() {
  const centre = useSearchCentre();
  const { id, just } = useLocalSearchParams<{ id: string; just?: string }>();
  const [fresh] = useState(just === "booked");
  useEffect(() => {
    if (just !== undefined) router.setParams({ just: undefined });
  }, [just]);
  const client = useClient();
  const toast = useToast();
  const now = useNow(15_000);
  const [cancelling, setCancelling] = useState(false);
  /** The cancellation is on its way, so a second tap does nothing. */
  const [sending, setSending] = useState(false);
  const { data, error, reload } = useData(
    async (c) => {
      const booking = await c.booking(id);
      const listing = await c.charger(booking.chargerId);
      return { booking, listing };
    },
    [id],
  );

  // The moment plays only on a confirmed booking, and only while the screen is in front.
  const moment = fresh && data?.booking.status === "confirmed";
  const reduced = useReducedMotion();
  const focused = useIsFocused();
  const awake = useForeground();
  const { height } = useWindowDimensions();
  const [heroY, setHeroY] = useState<number | undefined>();
  const [slotY, setSlotY] = useState<number | undefined>();
  const measured = heroY !== undefined && slotY !== undefined;
  const flying = moment && !reduced;
  const clock = useClock(moment && focused && awake && (reduced || measured), bookedEnd(PIECES));
  const badgeShown = useBadgeShown(clock, flying);

  const done = () => {
    router.dismissTo("/");
  };

  if (data === undefined) {
    return (
      <Screen testID="screen-confirmed">
        <TopBar leave="close" onLeave={done} />
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  }
  const { booking, listing } = data;
  const tz = booking.timezone;
  const start = new Date(booking.start);
  const end = new Date(booking.end);
  const requested = booking.status === "requested";
  const host = booking.hostFirstName;
  const range = rangeLabel(start, end, tz);
  const tonight = sameDay(start, now, tz) || start <= now;
  const amount = money(booking.quotedAmountCents, booking.currency);
  const minutes = (end.getTime() - start.getTime()) / MINUTE_MS;
  const cutoff = freeCancellationUntil(start, booking.cancellationCutoffMinutes);
  const freeToCancel = now < cutoff;
  const answerBy = requestExpiresAt(new Date(booking.createdAt), start);
  const answerLabel = sameDay(answerBy, now, tz)
    ? timeLabel(answerBy, tz)
    : `${dayShort(answerBy, tz)} at ${timeLabel(answerBy, tz)}`;
  const arriveFrom = new Date(start.getTime() - ARRIVAL_LEAD_MINUTES * MINUTE_MS);
  const canArrive = now >= arriveFrom && now < end;
  const address = booking.address ?? "";
  const street = address.split(",")[0] ?? address;
  const walk = walkMinutes(distanceMeters(centre, booking.location ?? listing.approximateLocation));
  const tethered = listing.connectorType === "tethered";

  const cancel = () => {
    if (sending) return;
    setSending(true);
    client.cancelBooking(booking.id).then(
      () => {
        setCancelling(false);
        router.dismissTo("/");
      },
      (error: unknown) => {
        setSending(false);
        toast(failureText(error, "Couldn't cancel. Try again in a moment."), "warn");
      },
    );
  };

  return (
    <Screen
      testID="screen-confirmed"
      dock={
        <Rise clock={clock} piece={4} on={moment}>
          {canArrive && !requested ? (
            <Button
              label="I'm here"
              icon="pin"
              onPress={() => {
                router.push(`/booking/${booking.id}/arrive`);
              }}
            />
          ) : (
            <Button label="Done" onPress={done} />
          )}
        </Rise>
      }
    >
      {canArrive && !requested ? <TopBar leave="close" onLeave={done} /> : <Gap size={32} />}
      <View
        style={styles.hero}
        onLayout={(e) => {
          setHeroY(e.nativeEvent.layout.y);
        }}
      >
        <Animated.View
          style={badgeShown}
          onLayout={(e) => {
            setSlotY(e.nativeEvent.layout.y + e.nativeEvent.layout.height / 2);
          }}
        >
          <BookedBadge requested={requested} />
        </Animated.View>
        <Rise clock={clock} piece={0} on={moment} style={styles.title}>
          <T v="xl" center accessibilityRole="header">
            {requested ? "Request sent" : "You're booked"}
          </T>
        </Rise>
        <Rise clock={clock} piece={1} on={moment}>
          <T center tone="fg2">
            {requested
              ? `${host} can answer until ${answerLabel}`
              : `${host}'s charger is yours ${tonight ? "tonight" : `on ${weekdayLong(start, tz)}`}`}
          </T>
        </Rise>
      </View>

      <Rise clock={clock} piece={2} on={moment}>
        {requested || !booking.addressVisible || booking.location === null ? (
          <Group>
            <Row
              icon="pin"
              label={nearLabel(listing.area)}
              sub={`About ${String(walk)}\u00a0min walk`}
            />
          </Group>
        ) : (
          <Card>
            <ExactMap location={booking.location} label={street} from={centre} />
            <View style={styles.place}>
              <T v="h">{street}</T>
              <T v="s">
                {listing.area === null ? "" : `${listing.area} · `}
                {walk} min walk
              </T>
              <View style={styles.actions}>
                <Button
                  label="Directions"
                  icon="directions"
                  kind="fill"
                  size="m"
                  style={styles.action}
                  onPress={() => {
                    toast(`Directions to ${street} come in the next version`);
                  }}
                />
                <Button
                  label="Calendar"
                  icon="calendar"
                  kind="fill"
                  size="m"
                  accessibilityLabel="Add to calendar"
                  testID="Add to calendar"
                  style={styles.action}
                  onPress={() => {
                    toast("Adding the booking to your calendar comes in the next version");
                  }}
                />
              </View>
            </View>
          </Card>
        )}
      </Rise>

      <Rise clock={clock} piece={3} on={moment}>
        <Gap size={12} />
        <Card padded style={styles.details}>
          <KV k="Date" v={dayLabel(start, tz)} />
          <KV k="Time" v={`${range} (${hoursLabel(minutes)})`} />
          <KV k="Held on your card" v={amount} />
        </Card>

        <SectionHeading title="What happens next" />
        <Steps
          items={
            requested
              ? [
                  {
                    title: `${host} looks at your request`,
                    sub: "If it's a no, the hold is released",
                    state: "now",
                  },
                  {
                    title: "You get the exact address",
                    sub: freeToCancel
                      ? `Before ${timeLabel(cutoff, tz)} you can still cancel free`
                      : "Free cancellation is over",
                    state: "todo",
                  },
                  {
                    title: "Park, plug in, charge",
                    sub: `From ${timeLabel(start, tz)}`,
                    state: "todo",
                  },
                ]
              : [
                  {
                    title: "Tap “I'm here” when you arrive",
                    sub: `From ${timeLabel(arriveFrom, tz)}, ${hoursLabel(ARRIVAL_LEAD_MINUTES)} before your slot`,
                  },
                  {
                    title: "Plug in and tap Start",
                    sub: tethered
                      ? `Early? It starts by itself at ${timeLabel(start, tz)}`
                      : "Bring your own Type 2 cable",
                  },
                  {
                    title: `Unplug by ${timeLabel(end, tz)}`,
                    sub: "Your card is charged after the session",
                  },
                ]
          }
        />
      </Rise>

      <Rise clock={clock} piece={4} on={moment}>
        <Gap size={32} />
        <Group>
          <Row
            icon="close"
            label={requested ? "Withdraw request" : "Cancel booking"}
            sub={
              requested
                ? `Free until ${host} answers`
                : freeToCancel
                  ? `Free until ${timeLabel(cutoff, tz)}`
                  : "You would pay in full now"
            }
            onPress={() => {
              setCancelling(true);
            }}
          />
          {requested ? (
            <Row
              icon="map"
              label="See other chargers"
              sub="In case it's a no"
              chevron
              onPress={() => {
                router.push("/nearby");
              }}
            />
          ) : null}
        </Group>
      </Rise>

      {flying && heroY !== undefined && slotY !== undefined ? (
        <BookedBurst clock={clock} middle={height * 0.42} slot={heroY + slotY} />
      ) : null}

      <Sheet
        open={cancelling}
        onClose={() => {
          setCancelling(false);
        }}
        title={requested ? "Withdraw your request?" : "Cancel this booking?"}
        text={
          requested || freeToCancel
            ? `It's free. The ${amount} hold on your card is released straight away.`
            : `Free cancellation ended at ${timeLabel(cutoff, tz)}, so you pay the full ${amount}.`
        }
        testID="sheet-cancel"
      >
        <Button
          label={requested ? "Withdraw request" : "Cancel booking"}
          kind="danger"
          busy={sending}
          onPress={cancel}
          testID="Confirm cancel"
        />
        <Button
          label={requested ? "Keep request" : "Keep booking"}
          kind="ghost"
          onPress={() => {
            setCancelling(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { paddingBottom: 28, paddingHorizontal: pad, alignItems: "center" },
  title: { marginTop: 24, marginBottom: 6 },
  place: { padding: 20, gap: 2 },
  actions: { flexDirection: "row", gap: 10, marginTop: 16 },
  // The padding inside gives way, so that both labels fit on a small phone.
  action: { flex: 1, paddingHorizontal: 8 },
  details: { paddingVertical: 12 },
});
