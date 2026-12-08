import { REVIEW_WINDOW_DAYS } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../../../data/api/errors.ts";
import { useClient, useData } from "../../../data/DataProvider.tsx";
import { loadBookingView, streetOf } from "../../../features/journey2/booking-view.ts";
import { PowerChart } from "../../../features/journey2/PowerChart.tsx";
import { dateLabel, hoursLabel, money, nightLabel, timeLabel } from "../../../lib/format.ts";
import { color, font, pad, radius } from "../../../theme/tokens.ts";
import { Avatar, Pill, SectionLabel } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { TextArea } from "../../../ui/Controls.tsx";
import { CountUp } from "../../../ui/CountUp.tsx";
import { DemoStrip } from "../../../ui/DemoStrip.tsx";
import { Icon } from "../../../ui/Icon.tsx";
import { Row } from "../../../ui/List.tsx";
import { LoadFailed } from "../../../ui/LoadFailed.tsx";
import { Screen } from "../../../ui/Screen.tsx";
import { Sheet } from "../../../ui/Sheet.tsx";
import { T } from "../../../ui/T.tsx";
import { useToast } from "../../../ui/Toast.tsx";
import { IconButton, TopBar } from "../../../ui/TopBar.tsx";

const DAY = 86_400_000;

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
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  const { booking, listing, receipt } = data;
  const tz = booking.timezone;
  const cur = receipt.currency;
  const start = new Date(receipt.start);
  const end = new Date(receipt.end);
  const released = receipt.paymentOutcome === "released";
  const host = booking.hostFirstName;
  const card = receipt.card === null ? "your card" : `card •••• ${receipt.card.last4}`;
  const hours = hoursLabel(receipt.bookedMinutes);
  const session = receipt.session;
  const samples = session?.samples ?? [];
  const firstCharging = samples.findIndex((s) => (s.kw ?? 0) > 0);
  const full = samples.find((s, i) => i > firstCharging && firstCharging >= 0 && (s.kw ?? 0) === 0);
  const kwh = session?.kwh ?? 0;
  const startedIso = session?.startedAt ?? null;
  const startedAt = startedIso === null ? undefined : new Date(startedIso);
  const stoppedIso = session?.stoppedAt ?? null;
  const stoppedAt = stoppedIso === null ? undefined : new Date(stoppedIso);
  const reviewBy = new Date(end.getTime() + REVIEW_WINDOW_DAYS * DAY);
  const street = streetOf(booking.address);

  const sendDispute = () => {
    if (reason.trim() === "") return;
    setSending(true);
    client
      .dispute(id, reason.trim())
      .then(() => {
        setDisputeOpen(false);
        setReason("");
        toast("Sent. We'll look at the session record and get back to you by email.");
      })
      .catch((error: unknown) => {
        toast(failureText(error, "That didn't send. Try again in a moment."));
      })
      .finally(() => {
        setSending(false);
      });
  };

  return (
    <Screen testID="screen-receipt">
      <TopBar
        title="Receipt"
        noBack
        right={
          <IconButton
            icon="close"
            label="Close"
            onPress={() => {
              router.replace("/");
            }}
          />
        }
      />
      <View style={styles.hero}>
        <T v="s">
          {nightLabel(start, end, tz)} · {host}'s charger
        </T>
        {/* It counts up but stays white: green is for money earned, not money paid. */}
        <CountUp
          v="big"
          style={styles.big}
          testID="receipt-total"
          to={receipt.totalCents}
          format={(c) => money(c, cur)}
          delay={150}
        />
        <T v="s" style={styles.how}>
          {released
            ? `Nothing charged. The ${money(receipt.heldCents, cur)} hold on ${card} has been released.`
            : `Charged to ${card} for the ${hours} you booked.`}
        </T>
        <View style={styles.badge}>
          <Pill>
            <Icon name={released ? "retry" : "check"} size={16} />
            <T style={styles.pillText}>{released ? "Hold released" : "Completed"}</T>
          </Pill>
        </View>
      </View>

      <SectionLabel title="Payment" />
      <View style={styles.sec}>
        {released ? (
          <Line k="Charger didn't charge" v={money(0, cur)} />
        ) : (
          <Line
            k={`${hours} × ${money(receipt.pricePerHourCents, cur)}`}
            v={money(receipt.heldCents, cur)}
          />
        )}
        <Line k="Service fee" v="None" />
        <Line
          k={released ? "Held when you booked, released" : "Held when you booked"}
          v={money(receipt.heldCents, cur)}
        />
        {receipt.refundedCents > 0 ? (
          <Line k="Refunded" v={money(-receipt.refundedCents, cur)} />
        ) : null}
        <Line k="Total charged" v={money(receipt.totalCents, cur)} total />
      </View>

      <SectionLabel title="Session" />
      {released || session === null || samples.length === 0 ? (
        <View style={styles.noCharge}>
          <T style={styles.noChargeTitle}>No energy delivered</T>
          <T style={styles.noChargeText}>
            {startedAt === undefined ? "" : `Start tried at ${timeLabel(startedAt, tz)}. `}
            {host}'s charger didn't begin charging, so the booking ended with nothing charged.
          </T>
        </View>
      ) : (
        <>
          <View style={styles.chart}>
            <View style={styles.chartHd}>
              <T style={styles.chartLabel}>Power, kW</T>
              <CountUp
                style={styles.chartKwh}
                to={kwh}
                format={(k) => `${k.toFixed(1)} kWh`}
                delay={350}
                step={0.1}
              />
            </View>
            <PowerChart samples={samples} start={start} end={end} timeZone={tz} />
          </View>
          <View style={[styles.sec, styles.secGap]}>
            {startedAt === undefined ? null : <Line k="Started" v={timeLabel(startedAt, tz)} />}
            {full === undefined ? null : <Line k="Car full" v={timeLabel(new Date(full.at), tz)} />}
            {stoppedAt === undefined ? null : <Line k="Unplugged" v={timeLabel(stoppedAt, tz)} />}
            <Line k="Energy delivered" v={`${kwh.toFixed(1)} kWh`} />
            <Line
              k="Charger"
              v={[listing.model, street].filter((p) => p !== undefined).join(" · ")}
            />
          </View>
        </>
      )}
      <T style={styles.foot}>
        kWh is shown for your information. The price is for the time you booked.
      </T>

      {receipt.canReview && !released ? (
        <>
          <View style={styles.rateCard}>
            <Avatar name={host} />
            <View style={styles.flex}>
              <T style={styles.rateTitle}>How was {host}'s charger?</T>
              <T style={styles.rateSub}>You have until {dateLabel(reviewBy, tz)} to rate it</T>
            </View>
          </View>
          <View style={styles.rateBtn}>
            <Button
              label="Rate your stay"
              onPress={() => {
                router.push(`/booking/${id}/rate`);
              }}
            />
          </View>
        </>
      ) : null}

      <View style={styles.dispute}>
        <Row
          plain
          icon="warn"
          label="Something wrong?"
          sub="Open a dispute"
          chevron
          onPress={() => {
            setDisputeOpen(true);
          }}
        />
      </View>

      <DemoStrip
        caption="switch the outcome"
        options={[
          {
            label: "Completed",
            active: !released,
            onPress: (demo) => {
              demo.setReceiptOutcome(id, "charged");
            },
          },
          {
            label: "Charger failed",
            active: released,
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
        title="Open a dispute"
        text="Tell us what went wrong with this booking. We'll look at the session record and get back to you."
        testID="sheet-dispute"
      >
        <TextArea
          value={reason}
          onChange={setReason}
          placeholder="What happened?"
          maxLength={1000}
        />
        <View style={styles.sheetBtns}>
          <Button
            label="Send"
            busy={sending}
            disabled={reason.trim() === ""}
            onPress={sendDispute}
            testID="Send dispute"
          />
          <Button
            label="Cancel"
            kind="outline"
            onPress={() => {
              setDisputeOpen(false);
            }}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function Line({
  k,
  v,
  total = false,
}: {
  readonly k: string;
  readonly v: string;
  readonly total?: boolean;
}) {
  return (
    <View style={[styles.kv, total && styles.kvTotal]}>
      <T style={[styles.kvK, total && styles.kvTotalText]}>{k}</T>
      <T num style={[styles.kvV, total && styles.kvTotalText]}>
        {v}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  hero: { paddingTop: 4, paddingHorizontal: pad },
  big: { marginTop: 10 },
  how: { marginTop: 8 },
  badge: { flexDirection: "row", marginTop: 14 },
  pillText: { fontFamily: font.medium, fontSize: 13, color: color.fg },
  sec: { paddingHorizontal: pad },
  secGap: { marginTop: 12 },
  kv: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 7 },
  kvK: { flexShrink: 1, fontFamily: font.regular, fontSize: 16, lineHeight: 22, color: color.fg2 },
  kvV: {
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 22,
    color: color.fg,
    textAlign: "right",
  },
  kvTotal: { marginTop: 6, paddingTop: 12, borderTopWidth: 1, borderTopColor: color.line },
  kvTotalText: { fontFamily: font.semibold, fontSize: 18, color: color.fg },
  chart: {
    marginTop: 8,
    marginHorizontal: 16,
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderRadius: radius.m,
    backgroundColor: color.card,
  },
  chartHd: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  chartLabel: { fontFamily: font.regular, fontSize: 15, color: color.fg2 },
  chartKwh: { fontFamily: font.semibold, fontSize: 17, color: color.fg },
  noCharge: {
    marginTop: 8,
    marginHorizontal: 16,
    paddingVertical: 22,
    paddingHorizontal: 20,
    borderRadius: radius.m,
    backgroundColor: color.card,
  },
  noChargeTitle: { fontFamily: font.semibold, fontSize: 17, color: color.fg, marginBottom: 4 },
  noChargeText: { fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: color.fg2 },
  foot: {
    paddingTop: 14,
    paddingHorizontal: pad,
    fontFamily: font.regular,
    fontSize: 13,
    lineHeight: 19,
    color: color.fg3,
  },
  rateCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 28,
    marginHorizontal: 16,
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 4,
  },
  rateTitle: { fontFamily: font.semibold, fontSize: 18, lineHeight: 23, color: color.fg },
  rateSub: { fontFamily: font.regular, fontSize: 15, color: color.fg2, marginTop: 2 },
  rateBtn: { paddingTop: 12, paddingHorizontal: 16 },
  dispute: { marginTop: 8 },
  sheetBtns: { gap: 12, marginTop: 16 },
});
