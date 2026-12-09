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
  hoursLabel,
  money,
  nearLabel,
  rangeLabel,
  sameDay,
  timeLabel,
  walkMinutes,
} from "../../../lib/format.ts";
import { bookedEnd } from "../../../lib/motion-booked.ts";
import { color, font, pad, radius } from "../../../theme/tokens.ts";
import { SectionLabel } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { Icon } from "../../../ui/Icon.tsx";
import { Group, Row } from "../../../ui/List.tsx";
import { LoadFailed } from "../../../ui/LoadFailed.tsx";
// No extension: Metro picks Maps.web.tsx for the web build.
import { ExactMap } from "../../../ui/Maps";
import { useClock, useForeground, useReducedMotion } from "../../../ui/motion/clock.ts";
import { Screen } from "../../../ui/Screen.tsx";
import { Sheet } from "../../../ui/Sheet.tsx";
import { T } from "../../../ui/T.tsx";
import { Tap } from "../../../ui/Tap.tsx";
import { useToast } from "../../../ui/Toast.tsx";
import { TopBar } from "../../../ui/TopBar.tsx";

const MINUTE_MS = 60_000;

/** The booked screen rises in five pieces: heading, text, address, next steps and the rest. */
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
    router.replace("/");
  };

  if (data === undefined) {
    return (
      <Screen testID="screen-confirmed">
        <TopBar noBack right={<DoneButton onPress={done} />} />
        <LoadFailed error={error} onRetry={reload} />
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
  const when =
    sameDay(start, now, tz) || start <= now ? `Tonight ${range}` : `${dayName(start, tz)} ${range}`;
  const amount = money(booking.quotedAmountCents, booking.currency);
  const minutes = (end.getTime() - start.getTime()) / MINUTE_MS;
  const cutoff = freeCancellationUntil(start, booking.cancellationCutoffMinutes);
  const freeToCancel = now < cutoff;
  const answerBy = requestExpiresAt(new Date(booking.createdAt), start);
  const arriveFrom = new Date(start.getTime() - ARRIVAL_LEAD_MINUTES * MINUTE_MS);
  const canArrive = now >= arriveFrom && now < end;
  const address = booking.address ?? "";
  const street = address.split(",")[0] ?? address;
  const walk =
    booking.location === null ? undefined : walkMinutes(distanceMeters(centre, booking.location));
  const tethered = listing.connectorType === "tethered";

  const cancel = () => {
    client.cancelBooking(booking.id).then(
      () => {
        setCancelling(false);
        router.replace("/");
      },
      (error: unknown) => {
        toast(failureText(error, "Couldn't cancel. Try again in a moment."));
      },
    );
  };

  return (
    <Screen testID="screen-confirmed">
      <TopBar noBack right={<DoneButton onPress={done} />} />
      <View
        style={styles.hero}
        onLayout={(e) => {
          setHeroY(e.nativeEvent.layout.y);
        }}
      >
        <Animated.View
          style={[styles.slot, badgeShown]}
          onLayout={(e) => {
            setSlotY(e.nativeEvent.layout.y + e.nativeEvent.layout.height / 2);
          }}
        >
          <BookedBadge requested={requested} />
        </Animated.View>
        <Rise clock={clock} piece={0} on={moment}>
          <T v="xl" center accessibilityRole="header">
            {requested ? "Request sent" : "You're booked"}
          </T>
        </Rise>
        <Rise clock={clock} piece={1} on={moment}>
          <T v="s" center style={styles.heroS}>
            {requested
              ? `${when} at ${host}'s. ${amount} is held on your card. ${host} has until ${timeLabel(answerBy, tz)} to answer.`
              : `${when} at ${host}'s. ${amount} is held on your card and charged after the session.`}
          </T>
        </Rise>
      </View>

      <Rise clock={clock} piece={2} on={moment}>
        {requested || !booking.addressVisible || booking.location === null ? (
          <Group style={styles.reqPlace}>
            <Row
              icon="pin"
              label={nearLabel(listing.area)}
              sub={`Exact address once ${host} approves`}
            />
          </Group>
        ) : (
          <View style={styles.place}>
            <ExactMap location={booking.location} label={street} from={centre} />
            <View style={styles.placeIn}>
              <T style={styles.addr}>{street}</T>
              <T v="s">
                {[listing.area, walk === undefined ? null : `about a ${String(walk)} min walk`]
                  .filter((part) => part !== null)
                  .join(" · ")}
              </T>
              <View style={styles.placeBtns}>
                <Button
                  label="Directions"
                  icon="directions"
                  kind="fill"
                  style={styles.placeBtn}
                  onPress={() => {
                    toast(`Directions to ${street} come in the next version`);
                  }}
                />
                <Button
                  label="Add to calendar"
                  icon="calendar"
                  kind="outline"
                  style={styles.placeBtnOutline}
                  onPress={() => {
                    toast("Adding the booking to your calendar comes in the next version");
                  }}
                />
              </View>
            </View>
          </View>
        )}
      </Rise>

      <Rise clock={clock} piece={3} on={moment}>
        <SectionLabel title="What happens next" />
        <View style={styles.steps}>
          {[
            ...(requested
              ? [
                  {
                    b: `${host} answers by ${timeLabel(answerBy, tz)}`,
                    s: "If the host approves, you get the address. If they decline or don't answer, the hold is released.",
                  },
                ]
              : []),
            {
              b: "Tap I'm here when you arrive",
              s: `From ${timeLabel(arriveFrom, tz)}, ${hoursLabel(ARRIVAL_LEAD_MINUTES)} before your slot`,
            },
            {
              b: "Plug in and tap Start charging",
              s: `${tethered ? `${host}'s cable is on the charger.` : "Bring your own Type 2 cable."} Early? It starts by itself at ${timeLabel(start, tz)}.`,
            },
            {
              b: `Unplug by ${timeLabel(end, tz)}`,
              s: `Then ${amount} is charged for the ${hoursLabel(minutes).replace(" h", " hours")}. If the charger can't charge your car, nothing is charged.`,
            },
          ].map((step, i) => (
            <View key={step.b} style={styles.step}>
              <View style={styles.stepN}>
                <T style={styles.stepNText}>{i + 1}</T>
              </View>
              <View style={styles.flex}>
                <T style={styles.stepB}>{step.b}</T>
                <T v="s" style={styles.stepS}>
                  {step.s}
                </T>
              </View>
            </View>
          ))}
        </View>
      </Rise>

      <Rise clock={clock} piece={4} on={moment}>
        {requested ? null : (
          <View style={styles.here}>
            <Button
              label="I'm here"
              icon="pin"
              kind="fill"
              disabled={!canArrive}
              onPress={() => {
                router.push(`/booking/${booking.id}/arrive`);
              }}
            />
            {canArrive ? null : (
              <T v="xs" center style={styles.hereNote}>
                Opens at {timeLabel(arriveFrom, tz)}, {hoursLabel(ARRIVAL_LEAD_MINUTES)} before your
                slot
              </T>
            )}
          </View>
        )}

        <Tap
          accessibilityRole="button"
          testID={requested ? "Withdraw request" : "Cancel booking"}
          onPress={() => {
            setCancelling(true);
          }}
          style={styles.cancel}
        >
          <T style={styles.cancelT}>{requested ? "Withdraw request" : "Cancel booking"}</T>
          <T v="s" style={styles.cancelS}>
            {requested
              ? "The hold is released straight away"
              : freeToCancel
                ? `Free until ${timeLabel(cutoff, tz)} · after that the full price is charged`
                : "It's after the free cancellation time, so the full price is charged"}
          </T>
        </Tap>
      </Rise>

      {flying && heroY !== undefined && slotY !== undefined ? (
        <BookedBurst clock={clock} middle={height * 0.42} slot={heroY + slotY} />
      ) : null}

      <Sheet
        open={cancelling}
        onClose={() => {
          setCancelling(false);
        }}
        title={
          requested
            ? "Withdraw your request?"
            : `Cancel ${sameDay(start, now, tz) ? "tonight's" : "this"} booking?`
        }
        text={
          requested
            ? `The ${amount} hold on your card is released straight away.`
            : freeToCancel
              ? `It's before ${timeLabel(cutoff, tz)}, so cancelling is free: the ${amount} hold on your card is released straight away.`
              : `It's after ${timeLabel(cutoff, tz)}, so the full ${amount} is charged if you cancel.`
        }
        testID="sheet-cancel"
      >
        <View style={styles.stack}>
          <Button
            label={requested ? "Withdraw request" : "Cancel booking"}
            kind="danger"
            onPress={cancel}
            testID="Confirm cancel"
          />
          <Button
            label="Keep it"
            kind="outline"
            onPress={() => {
              setCancelling(false);
            }}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function dayName(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IE", { weekday: "long", timeZone }).format(date);
}

function DoneButton({ onPress }: { readonly onPress: () => void }) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel="Done"
      testID="Done"
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.done, pressed && { backgroundColor: color.card }]}
    >
      <Icon name="close" />
    </Tap>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  done: {
    width: 44,
    height: 44,
    borderRadius: radius.s,
    alignItems: "center",
    justifyContent: "center",
  },
  hero: { paddingTop: 8, paddingHorizontal: pad, alignItems: "center" },
  slot: { marginTop: 6, marginBottom: 22 },
  heroS: { marginTop: 10, maxWidth: 320 },
  place: {
    marginTop: 28,
    marginHorizontal: 16,
    borderRadius: radius.m,
    backgroundColor: color.card,
    overflow: "hidden",
  },
  placeIn: { paddingTop: 18, paddingBottom: 20, paddingHorizontal: 20 },
  addr: { fontFamily: font.semibold, fontSize: 22, letterSpacing: -0.3, color: color.fg },
  placeBtns: { marginTop: 18, gap: 10 },
  placeBtn: { minHeight: 52, backgroundColor: color.card2 },
  placeBtnOutline: { minHeight: 52 },
  reqPlace: { marginTop: 28 },
  steps: { paddingTop: 4, paddingHorizontal: pad },
  step: { flexDirection: "row", gap: 16, paddingVertical: 12 },
  stepN: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: color.outline,
    alignItems: "center",
    justifyContent: "center",
  },
  stepNText: { fontFamily: font.semibold, fontSize: 14, color: color.fg2 },
  stepB: { fontFamily: font.medium, fontSize: 17, lineHeight: 23, color: color.fg },
  stepS: { marginTop: 2 },
  here: { paddingTop: 8, paddingHorizontal: 16 },
  hereNote: { marginTop: 8, color: color.fg3 },
  cancel: { marginTop: 20, marginHorizontal: pad, paddingVertical: 12 },
  cancelT: { fontFamily: font.semibold, fontSize: 17, color: color.bad },
  cancelS: { fontSize: 14, marginTop: 2 },
  stack: { gap: 12 },
});
