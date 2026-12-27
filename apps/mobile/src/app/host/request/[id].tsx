import { requestExpiresAt } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../../../data/api/errors.ts";
import { useClient, useData, useNow } from "../../../data/DataProvider.tsx";
import { bookedMinutes } from "../../../features/journey2/booking-view.ts";
import {
  answerBy,
  cardFeeCents,
  DriverLine,
  toHostCents,
} from "../../../features/journey3/host.tsx";
import { dayLabel, hoursLabel, money, rangeLabel, weekdayLong } from "../../../lib/format.ts";
import { pad } from "../../../theme/tokens.ts";
import { Avatar, Gap } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { Card, Hairline, KV } from "../../../ui/List.tsx";
import { LoadState } from "../../../ui/LoadState.tsx";
import { Notice } from "../../../ui/Notice.tsx";
import { Outcome } from "../../../ui/Outcome.tsx";
import { Screen } from "../../../ui/Screen.tsx";
import { Sheet } from "../../../ui/Sheet.tsx";
import { T } from "../../../ui/T.tsx";
import { useToast } from "../../../ui/Toast.tsx";
import { TopBar } from "../../../ui/TopBar.tsx";

const HOUR = 3_600_000;

type Answer = "approved" | "declined";

/** A driver asks to book the host's charger: approve, or decline and release the hold. */
export default function Request() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useClient();
  const toast = useToast();
  const now = useNow(30_000);
  const [confirmDecline, setConfirmDecline] = useState(false);
  const [outcome, setOutcome] = useState<Answer | undefined>();
  const [busy, setBusy] = useState(false);
  const { data: b, error, reload } = useData((c) => c.booking(id), [id]);

  if (b === undefined)
    return (
      <Screen testID="screen-request">
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  const tz = b.timezone;
  const start = new Date(b.start);
  const end = new Date(b.end);
  const name = b.driverFirstName ?? "The driver";
  const deadline = requestExpiresAt(new Date(b.createdAt), start);
  const urgent = deadline.getTime() - now.getTime() < HOUR;
  // Under the sheet that says how it went, the page stays as it was asked.
  const open = b.status === "requested" || busy || outcome !== undefined;

  const answer = async (next: Answer) => {
    setBusy(true);
    try {
      if (next === "approved") await client.approve(b.id);
      else await client.decline(b.id);
      setOutcome(next);
    } catch (error) {
      toast(failureText(error, "That didn't go through. Try again in a moment."), "warn");
    } finally {
      setBusy(false);
    }
  };

  const dock = open ? (
    <>
      <Button
        label="Approve"
        busy={busy}
        onPress={() => {
          void answer("approved");
        }}
      />
      <Button
        label="Decline"
        kind="ghost"
        disabled={busy}
        onPress={() => {
          setConfirmDecline(true);
        }}
      />
    </>
  ) : undefined;

  return (
    <Screen testID="screen-request" {...(dock === undefined ? {} : { dock })}>
      <TopBar title="Booking request" />
      <View style={styles.who}>
        <Avatar name={name} large />
        <View style={styles.flex}>
          <T v="xl" accessibilityRole="header">
            {name}
          </T>
          <DriverLine driver={b.driver} />
        </View>
      </View>

      <Card padded>
        <T v="l">{dayLabel(start, tz)}</T>
        <T tone="fg2" num style={styles.time}>
          {rangeLabel(start, end, tz)}
        </T>
        <Hairline />
        <Gap size={10} />
        <KV
          k={`${hoursLabel(bookedMinutes(b))} at ${money(b.pricePerHourCents, b.currency)}`}
          v={money(b.payment?.amountCents ?? b.quotedAmountCents, b.currency)}
        />
        <KV k="Card fee" v={money(-cardFeeCents(b.quotedAmountCents), b.currency)} />
        <KV total k="To you" v={money(toHostCents(b.quotedAmountCents), b.currency)} />
      </Card>

      <Gap size={12} />
      {open ? (
        <Notice
          icon="hourglass"
          tone={urgent ? "warn" : "plain"}
          title={answerBy(deadline, now, tz)}
          testID="answer-deadline"
        >
          Their card is held now and charged after the session, even for a no-show.
        </Notice>
      ) : (
        <Notice
          {...(b.status === "confirmed" ? { tone: "good" as const } : {})}
          title={
            b.status === "confirmed"
              ? "You approved this booking"
              : b.status === "cancelled"
                ? "This request was declined or withdrawn"
                : "This request has been answered"
          }
        />
      )}

      <Sheet
        open={confirmDecline}
        onClose={() => {
          setConfirmDecline(false);
        }}
        title="Decline this request?"
        text="Their hold is released, and we tell them so they can book another charger."
        testID="sheet-decline"
      >
        <Button
          label="Decline request"
          kind="danger"
          onPress={() => {
            setConfirmDecline(false);
            void answer("declined");
          }}
        />
        <Button
          label="Keep request"
          kind="ghost"
          onPress={() => {
            setConfirmDecline(false);
          }}
        />
      </Sheet>

      <Sheet
        open={outcome !== undefined}
        onClose={() => {
          router.back();
        }}
        testID="sheet-answered"
      >
        <View style={styles.answered}>
          {outcome === "declined" ? (
            <Outcome
              icon="close"
              title="Request declined"
              text={`Their hold is released, and ${weekdayLong(start, tz)} night is open again.`}
            />
          ) : (
            <Outcome
              icon="check"
              tone="good"
              title={`${name} is booked in`}
              text={`They now have your address.`}
            />
          )}
        </View>
        <Button
          label="Done"
          onPress={() => {
            setOutcome(undefined);
            router.dismissTo("/");
          }}
        />
        {outcome === "declined" ? null : (
          <Button
            label="See bookings"
            kind="ghost"
            onPress={() => {
              setOutcome(undefined);
              router.dismissTo("/bookings");
            }}
          />
        )}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  who: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingTop: 12,
    paddingBottom: 24,
    paddingHorizontal: pad,
  },
  time: { marginTop: 2, marginBottom: 18 },
  // The sheet has room above it already.
  answered: { marginTop: -28 },
});
