import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../../../data/api/errors.ts";
import { useClient, useData } from "../../../data/DataProvider.tsx";
import { loadBookingView, streetOf } from "../../../features/journey2/booking-view.ts";
import { PowerChart } from "../../../features/journey2/PowerChart.tsx";
import { hoursLabel, money, nightLabel, rangeLabel, timeLabel } from "../../../lib/format.ts";
import { pad } from "../../../theme/tokens.ts";
import { Gap, Tag } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { TextArea } from "../../../ui/Controls.tsx";
import { CountUp } from "../../../ui/CountUp.tsx";
import { DemoStrip } from "../../../ui/DemoStrip.tsx";
import { Card, Group, KV, Row } from "../../../ui/List.tsx";
import { LoadState } from "../../../ui/LoadState.tsx";
import { Screen } from "../../../ui/Screen.tsx";
import { Sheet } from "../../../ui/Sheet.tsx";
import { Steps } from "../../../ui/Steps.tsx";
import { T } from "../../../ui/T.tsx";
import { useToast } from "../../../ui/Toast.tsx";
import { TopBar } from "../../../ui/TopBar.tsx";

/** The receipt: held at booking, then charged after the session (or released), with the session as evidence. */
export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useClient();
  const toast = useToast();
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const { data, error, reload } = useData(
    async (c) => {
      const view = await loadBookingView(c, id);
      return { ...view, receipt: await c.receipt(id) };
    },
    [id],
  );

  if (data === undefined)
    return (
      <Screen testID="screen-receipt">
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  const { booking, listing, receipt } = data;
  const tz = booking.timezone;
  const cur = receipt.currency;
  const start = new Date(receipt.start);
  const end = new Date(receipt.end);
  const outcome = receipt.paymentOutcome;
  const host = booking.hostFirstName;
  // Hard spaces, so that the number never breaks over two lines.
  const card = receipt.card === null ? undefined : `••••\u00a0${receipt.card.last4}`;
  const session = receipt.session;
  const samples = session?.samples ?? [];
  const firstCharging = samples.findIndex((s) => (s.kw ?? 0) > 0);
  const full = samples.find((s, i) => i > firstCharging && firstCharging >= 0 && (s.kw ?? 0) === 0);
  const kwh = session?.kwh ?? 0;
  const startedIso = session?.startedAt ?? null;
  const startedAt = startedIso === null ? undefined : new Date(startedIso);
  const stoppedIso = session?.stoppedAt ?? null;
  const stoppedAt = stoppedIso === null ? undefined : new Date(stoppedIso);
  const delivered = outcome !== "released" && samples.length > 0;
  // A start that the charger never answered; the hold went back by itself.
  const failed = outcome === "released" && session !== null;
  const charger = [listing.model, streetOf(booking.address)].filter((p) => p !== undefined);

  const sendDispute = () => {
    if (reason.trim() === "") return;
    setSending(true);
    client
      .dispute(id, reason.trim())
      .then(() => {
        setDisputeOpen(false);
        setReason("");
        toast("Sent. We'll look at the session record and get back to you by email.", "check");
      })
      .catch((error: unknown) => {
        toast(failureText(error, "That didn't send. Try again in a moment."), "warn");
      })
      .finally(() => {
        setSending(false);
      });
  };

  return (
    <Screen
      testID="screen-receipt"
      dock={
        receipt.canReview && outcome !== "released" ? (
          <Button
            label={`Rate ${host}'s charger`}
            testID="Rate charger"
            onPress={() => {
              router.push(`/booking/${id}/rate`);
            }}
          />
        ) : failed ? (
          <Button
            label="Find another charger"
            icon="map"
            onPress={() => {
              router.push("/nearby");
            }}
          />
        ) : undefined
      }
    >
      <TopBar
        title="Receipt"
        leave="close"
        onLeave={() => {
          router.dismissTo("/");
        }}
      />
      <View style={styles.hero}>
        <T tone="fg2">{host}'s charger</T>
        {/* It counts up but stays white: green is for money earned, not money paid. */}
        <CountUp
          v="display"
          testID="receipt-total"
          to={receipt.totalCents}
          format={(c) => money(c, cur)}
          delay={150}
        />
        {outcome === "charged" ? (
          <View style={styles.paid}>
            <Tag tone="good" icon="check">
              Paid
            </Tag>
          </View>
        ) : (
          <T tone="fg2">
            {outcome === "released"
              ? "You pay nothing for this booking."
              : outcome === "held"
                ? "You're charged after the session."
                : "Not charged yet. We'll be in touch."}
          </T>
        )}
      </View>

      {failed ? (
        <Card padded style={styles.story}>
          <Steps
            items={[
              {
                title: "You tried to start",
                ...(startedAt === undefined ? {} : { sub: `At ${timeLabel(startedAt, tz)}` }),
              },
              { title: "The charger didn't start", sub: "No energy went to your car" },
              {
                title: `${money(receipt.heldCents, cur)} hold released`,
                sub: card === undefined ? "It's back on your card" : `Card ${card}`,
              },
            ]}
          />
        </Card>
      ) : null}
      <Card padded style={styles.sums}>
        <KV k="Booked" v={nightLabel(start, end, tz)} />
        <KV k="Time" v={rangeLabel(start, end, tz)} />
        {outcome === "released" ? null : (
          <KV
            k="Price"
            v={`${hoursLabel(receipt.bookedMinutes)} at ${money(receipt.pricePerHourCents, cur)}`}
          />
        )}
        {outcome === "charged" || failed ? null : (
          <KV
            k={outcome === "released" ? "Hold released" : "Held on your card"}
            v={money(receipt.heldCents, cur)}
          />
        )}
        {receipt.refundedCents > 0 ? (
          <>
            <KV k="Charged" v={money(receipt.chargedCents, cur)} />
            <KV k="Refunded" v={money(-receipt.refundedCents, cur)} />
          </>
        ) : null}
        {card === undefined || failed ? null : <KV k="Card" v={card} />}
      </Card>

      {delivered ? (
        <>
          <Gap size={12} />
          <Card padded>
            <View style={styles.chartHead}>
              <T v="b">Energy</T>
              <CountUp
                v="h"
                to={kwh}
                format={(k) => `${k.toFixed(1)} kWh`}
                delay={350}
                step={0.1}
              />
            </View>
            <T v="xs">Power in kW, through the night</T>
            <PowerChart samples={samples} start={start} end={end} timeZone={tz} />
          </Card>
          <Gap size={12} />
          <Card padded style={styles.sums}>
            {startedAt === undefined ? null : <KV k="Started" v={timeLabel(startedAt, tz)} />}
            {full === undefined ? null : <KV k="Car full" v={timeLabel(new Date(full.at), tz)} />}
            {stoppedAt === undefined ? null : <KV k="Unplugged" v={timeLabel(stoppedAt, tz)} />}
            <KV k="Charger" v={charger.join(" · ")} />
          </Card>
        </>
      ) : null}

      <Gap size={12} />
      <Group>
        <Row
          icon="help"
          label="Something wrong?"
          chevron
          onPress={() => {
            setDisputeOpen(true);
          }}
        />
      </Group>

      <DemoStrip
        caption="switch the outcome"
        options={[
          {
            label: "Completed",
            active: outcome === "charged",
            onPress: (demo) => {
              demo.setReceiptOutcome(id, "charged");
            },
          },
          {
            label: "Charger failed",
            active: outcome === "released",
            onPress: (demo) => {
              demo.setReceiptOutcome(id, "released");
            },
          },
        ]}
      />

      <Sheet
        open={disputeOpen}
        onClose={() => {
          setDisputeOpen(false);
        }}
        title="What went wrong?"
        text="We'll look at the session record and get back to you by email."
        testID="sheet-dispute"
      >
        <TextArea label="What happened" value={reason} onChange={setReason} maxLength={1000} />
        <Button
          label="Send"
          busy={sending}
          disabled={reason.trim() === ""}
          onPress={sendDispute}
          testID="Send dispute"
          style={styles.send}
        />
        <Button
          label="Not now"
          kind="ghost"
          onPress={() => {
            setDisputeOpen(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { paddingTop: 12, paddingBottom: 24, paddingHorizontal: pad, gap: 6 },
  paid: { marginTop: 6 },
  // The steps line up with the text of the card, without a margin of their own.
  story: { paddingHorizontal: 0, marginBottom: 12 },
  // The rows inside bring their own room above and below.
  sums: { paddingVertical: 12 },
  chartHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  send: { marginTop: 10 },
});
