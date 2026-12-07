import { requestExpiresAt } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../../../data/api/errors.ts";
import { useClient, useData, useNow } from "../../../data/DataProvider.tsx";
import { freeCancellationUntil } from "../../../data/select.ts";
import { cardFeeCents, toHostCents } from "../../../features/journey3/host.tsx";
import {
  dayLabel,
  dayShort,
  durationLabel,
  hoursLabel,
  money,
  rangeLabel,
  sameDay,
  timeLabel,
  weekdayLong,
} from "../../../lib/format.ts";
import { color, font, pad, radius } from "../../../theme/tokens.ts";
import { Avatar, Rating } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { Icon } from "../../../ui/Icon.tsx";
import { Group, Row } from "../../../ui/List.tsx";
import { LoadFailed } from "../../../ui/LoadFailed.tsx";
import { Screen } from "../../../ui/Screen.tsx";
import { Sheet } from "../../../ui/Sheet.tsx";
import { T } from "../../../ui/T.tsx";
import { useToast } from "../../../ui/Toast.tsx";
import { TopBar } from "../../../ui/TopBar.tsx";

type Outcome = "approved" | "declined";

/** A driver asks to book the host's charger: approve, or decline and release the hold. */
export default function Request() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useClient();
  const toast = useToast();
  const now = useNow(1000);
  const [confirmDecline, setConfirmDecline] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | undefined>();
  const [busy, setBusy] = useState(false);
  const { data: b, error, reload } = useData((c) => c.booking(id), [id]);

  if (b === undefined)
    return (
      <Screen testID="screen-request">
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  const tz = b.timezone;
  const start = new Date(b.start);
  const end = new Date(b.end);
  const name = b.driverFirstName ?? "The driver";
  const minutes = Math.round((end.getTime() - start.getTime()) / 60_000);
  const hours = minutes / 60;
  const fee = cardFeeCents(b.quotedAmountCents);
  const deadline = requestExpiresAt(new Date(b.createdAt), start);
  const left = Math.max(0, Math.floor((deadline.getTime() - now.getTime()) / 1000));
  const tomorrow = new Date(now.getTime() + 86_400_000);
  const byDay = sameDay(deadline, now, tz)
    ? "today"
    : sameDay(deadline, tomorrow, tz)
      ? "tomorrow"
      : weekdayLong(deadline, tz);
  const open = b.status === "requested" && outcome === undefined;
  const cutoff = freeCancellationUntil(start, b.cancellationCutoffMinutes);

  const answer = async (next: Outcome) => {
    setBusy(true);
    try {
      if (next === "approved") await client.approve(b.id);
      else await client.decline(b.id);
      setOutcome(next);
    } catch (error) {
      toast(failureText(error, "That didn't go through. Try again in a moment."));
    } finally {
      setBusy(false);
    }
  };

  const done = (
    <View style={styles.dock}>
      <Button
        label="Approve"
        busy={busy}
        disabled={!open}
        onPress={() => {
          void answer("approved");
        }}
      />
      <Button
        label="Decline"
        kind="outline"
        disabled={!open || busy}
        onPress={() => {
          setConfirmDecline(true);
        }}
      />
    </View>
  );

  return (
    <Screen testID="screen-request" dock={done}>
      <TopBar title="Booking request" />
      <View style={styles.who}>
        <Avatar name={name} large />
        <View style={styles.flex}>
          <T v="xl">{name}</T>
          <View style={styles.meta}>
            <Icon name="star" size={16} color={color.fg2} />
            {b.driver?.isNew === false ? (
              <T style={styles.metaT}>
                {b.driver.rating?.toFixed(1)} · {b.driver.completedBookings} completed bookings
              </T>
            ) : (
              <View style={styles.meta2}>
                <Rating rating={null} />
                <T style={styles.metaT}> · {b.driver?.completedBookings ?? 0} completed bookings</T>
              </View>
            )}
          </View>
        </View>
      </View>

      {open ? (
        <View style={styles.deadline} accessibilityRole="timer" testID="answer-deadline">
          <View style={styles.hg}>
            <Icon name="hourglass" />
          </View>
          <View>
            <T num style={styles.clock}>
              {durationLabel(left)} left
            </T>
            <T style={styles.dlSub}>
              Answer by {timeLabel(deadline, tz)} {byDay}
            </T>
          </View>
        </View>
      ) : (
        <View style={styles.deadline}>
          <T style={styles.dlSub}>
            {b.status === "confirmed"
              ? "You approved this booking."
              : b.status === "cancelled"
                ? "This request was declined or withdrawn."
                : "This request has been answered."}
          </T>
        </View>
      )}

      <Group>
        <Row
          icon="calendar"
          label={`${dayLabel(start, tz)}, ${rangeLabel(start, end, tz)}`}
          sub={
            Number.isInteger(hours)
              ? `${String(hours)} hour${hours === 1 ? "" : "s"}`
              : hoursLabel(minutes)
          }
        />
      </Group>

      <View style={styles.money}>
        <View style={styles.kv}>
          <T style={styles.k}>
            {hoursLabel(minutes)} × {money(b.pricePerHourCents, b.currency)}
          </T>
          <T num style={styles.v}>
            {money(b.quotedAmountCents, b.currency)}
          </T>
        </View>
        <View style={[styles.kv, styles.kvLine]}>
          <T style={styles.k}>Held on {name}&apos;s card</T>
          <View style={styles.held}>
            <Icon name="lock" size={16} color={color.fg2} />
            <T num style={styles.v}>
              {money(b.payment?.amountCents ?? b.quotedAmountCents, b.currency)}
            </T>
          </View>
        </View>
        <View style={[styles.kv, styles.kvLine]}>
          <T style={styles.k}>Stripe card fee, 1.5% + €0.25</T>
          <T num style={styles.v}>
            {money(-fee, b.currency)}
          </T>
        </View>
        <View style={styles.total}>
          <T v="b">To you</T>
          <T num style={styles.totalB}>
            {money(toHostCents(b.quotedAmountCents), b.currency)}
          </T>
        </View>
      </View>

      {open ? (
        <T v="s" style={styles.terms}>
          {name} is charged after the session. If {name} cancels after{" "}
          {dayShort(cutoff, tz).split(" ")[0]} {timeLabel(cutoff, tz)} or doesn’t turn up, the full
          price is charged. Declining releases the hold, so nothing is charged.
        </T>
      ) : null}

      <Sheet
        open={confirmDecline}
        onClose={() => {
          setConfirmDecline(false);
        }}
        title={`Decline ${name}’s request?`}
        text="The hold on their card is released straight away and they aren’t charged. We let them know so they can book another charger."
        testID="sheet-decline"
      >
        <View style={styles.stack}>
          <Button
            label="Decline request"
            kind="fill"
            onPress={() => {
              setConfirmDecline(false);
              void answer("declined");
            }}
          />
          <Button
            label="Keep it"
            kind="outline"
            onPress={() => {
              setConfirmDecline(false);
            }}
          />
        </View>
      </Sheet>

      <Sheet
        open={outcome !== undefined}
        onClose={() => {
          router.back();
        }}
        testID="sheet-answered"
      >
        <View style={[styles.doneIco, outcome === "declined" && styles.doneIcoPlain]}>
          <Icon
            name={outcome === "declined" ? "close" : "check"}
            size={28}
            strokeWidth={2}
            color={outcome === "declined" ? color.fg : color.accent}
          />
        </View>
        <T v="l" style={styles.sheetTitle}>
          {outcome === "declined" ? "Request declined" : "Approved"}
        </T>
        <T style={styles.sheetText}>
          {outcome === "declined"
            ? `The hold on ${name}’s card has been released. ${weekdayLong(start, tz)} night is open for bookings again.`
            : `${name} is booked for ${weekdayLong(start, tz)} ${rangeLabel(start, end, tz)} and now has the address. Your Zappi stays locked until the booking starts.`}
        </T>
        <Button
          label="Done"
          onPress={() => {
            setOutcome(undefined);
            router.dismissTo("/");
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  who: {
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
    paddingTop: 12,
    paddingBottom: 24,
    paddingHorizontal: pad,
  },
  meta: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  meta2: { flexDirection: "row", alignItems: "center" },
  metaT: { fontFamily: font.regular, fontSize: 15, color: color.fg2 },
  deadline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: radius.m,
    backgroundColor: color.card,
  },
  hg: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: color.card2,
    alignItems: "center",
    justifyContent: "center",
  },
  clock: { fontFamily: font.semibold, fontSize: 22, letterSpacing: -0.2, color: color.fg },
  dlSub: { fontFamily: font.regular, fontSize: 14, color: color.fg2, marginTop: 2 },
  money: {
    marginTop: 12,
    marginHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 16,
    paddingHorizontal: 20,
    borderRadius: radius.m,
    backgroundColor: color.card,
  },
  kv: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    gap: 12,
  },
  kvLine: { borderTopWidth: 1, borderTopColor: color.line },
  k: { fontFamily: font.regular, fontSize: 16, color: color.fg2, flexShrink: 1 },
  v: { fontFamily: font.regular, fontSize: 16, color: color.fg },
  held: { flexDirection: "row", alignItems: "center", gap: 6 },
  total: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    paddingTop: 14,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: color.line,
  },
  terms: { paddingTop: 24, paddingHorizontal: pad },
  totalB: { fontFamily: font.semibold, fontSize: 28, letterSpacing: -0.5, color: color.fg },
  dock: { gap: 12 },
  stack: { gap: 12 },
  doneIco: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.accentSoft,
    marginBottom: 18,
  },
  doneIcoPlain: { backgroundColor: color.card },
  sheetTitle: { fontSize: 24, lineHeight: 29, marginBottom: 10 },
  sheetText: {
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 24,
    color: color.fg2,
    marginBottom: 24,
  },
});
