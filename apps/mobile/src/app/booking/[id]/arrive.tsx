import type { LiveSessionStatus } from "@nd/domain";
import { arrivalOpensAt, START_TIMEOUT_SECONDS } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { ApiError, failureText } from "../../../data/api/errors.ts";
import { useClient, useData, useNow } from "../../../data/DataProvider.tsx";
import { loadBookingView, streetOf } from "../../../features/journey2/booking-view.ts";
import { ScaledZappi } from "../../../features/journey2/ScaledZappi.tsx";
import { zappiModel } from "../../../features/nearby.tsx";
import { clockLabel, money, rangeLabel, timeLabel } from "../../../lib/format.ts";
import { color, font, pad, radius } from "../../../theme/tokens.ts";
import { Button } from "../../../ui/Button.tsx";
import { DemoStrip } from "../../../ui/DemoStrip.tsx";
import { useHapticWhen } from "../../../ui/haptics.ts";
import { Icon } from "../../../ui/Icon.tsx";
import type { IconName } from "../../../ui/icons.ts";
import { LoadFailed } from "../../../ui/LoadFailed.tsx";
import { Screen } from "../../../ui/Screen.tsx";
import { T } from "../../../ui/T.tsx";
import { useToast } from "../../../ui/Toast.tsx";
import { TopBar } from "../../../ui/TopBar.tsx";
import type { ZappiState } from "../../../ui/zappi-art.ts";

type View_ = "before" | "scheduled" | "starting" | "failed" | "charging";

/** The charger's own light for each state, and what the label under it says. */
const LIGHT: Record<View_, readonly [ZappiState, string, string]> = {
  before: ["available", "Ready for you", color.accent],
  scheduled: ["busy", "Booked for you from {start}", color.busy],
  starting: ["busy", "Starting", color.busy],
  failed: ["fault", "Not started", color.bad],
  charging: ["busy", "Charging", color.busy],
};

function viewOf(status: LiveSessionStatus): View_ {
  switch (status) {
    case "scheduled":
      return "scheduled";
    case "starting":
      return "starting";
    case "failed":
      return "failed";
    case "charging":
    case "suspended_ev":
    case "suspended_evse":
    case "stopped":
    case "needs_review":
    case "reconciled":
      return "charging";
    case "not_started":
      return "before";
  }
}

/** Plug in and start: check in, plug in, start charging (or schedule it for the slot). */
export default function Arrive() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useClient();
  const toast = useToast();
  const now = useNow(1000);
  const [busy, setBusy] = useState(false);
  const [tooEarly, setTooEarly] = useState<string | undefined>(undefined);
  const [preview, setPreview] = useState<"before" | undefined>(undefined);
  const [startingSince, setStartingSince] = useState<number | undefined>(undefined);
  const { data, error, reload } = useData(
    async (c) => {
      const view = await loadBookingView(c, id);
      return { ...view, session: await c.session(id), loadedAt: c.now().getTime() };
    },
    [id],
  );

  // Check in on arrival, once, while the booking is still only confirmed.
  const checkedIn = useRef(false);
  useEffect(() => {
    if (data === undefined || checkedIn.current) return;
    checkedIn.current = true;
    if (data.booking.status !== "confirmed") return;
    client.arrive(id).catch((error: unknown) => {
      if (error instanceof ApiError && error.code !== "too-early") toast(error.message);
      else
        setTooEarly(timeLabel(arrivalOpensAt(new Date(data.booking.start)), data.booking.timezone));
    });
  }, [client, data, id, toast]);

  const view: View_ | undefined =
    data === undefined ? undefined : (preview ?? viewOf(data.session.status));
  useHapticWhen(
    "chargeStarted",
    data === undefined ? undefined : data.session.status === "charging",
  );

  if (data === undefined || view === undefined)
    return (
      <Screen black testID="screen-arrive">
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  const { booking, listing, session } = data;
  const tz = booking.timezone;
  const start = new Date(booking.start);
  const end = new Date(booking.end);
  const host = booking.hostFirstName;
  const slotTime = timeLabel(start, tz);

  const since = startingSince ?? data.loadedAt;
  const waited = view === "starting" ? (now.getTime() - since) / 1000 : 0;
  const left = Math.max(0, START_TIMEOUT_SECONDS - waited);

  const [zState, zLabel, zColor] = LIGHT[view];
  const before = now < start;
  const arrivedAt = booking.arrivedAt === null ? undefined : new Date(booking.arrivedAt);
  const cable =
    listing.connectorType === "tethered"
      ? `Push ${host}'s cable fully into your car until it clicks`
      : "Plug your cable into the charger, then into your car";
  const step3: Record<View_, string> = {
    before: "Tap the button below",
    scheduled: `Scheduled for ${slotTime}`,
    starting: "Waiting for the charger",
    failed: "Not started yet",
    charging: "Charging",
  };

  const start_ = () => {
    setPreview(undefined);
    setStartingSince(client.now().getTime());
    setBusy(true);
    client
      .startCharging(id)
      .catch((error: unknown) => {
        toast(failureText(error, "We couldn't reach the charger just now. Try again in a moment."));
      })
      .finally(() => {
        setBusy(false);
      });
  };
  const seeSession = () => {
    router.push(`/booking/${id}/session`);
  };

  return (
    <Screen black testID="screen-arrive">
      <TopBar title={streetOf(booking.address) ?? "Plug in and start"} fallback="/" />
      <View style={styles.render}>
        <ScaledZappi
          model={zappiModel(listing.model)}
          finish={listing.finish}
          state={zState}
          tethered={listing.connectorType === "tethered"}
          width={184}
        />
        <T style={[styles.zLabel, { color: zColor }]}>{zLabel.replace("{start}", slotTime)}</T>
      </View>
      <View style={styles.head}>
        <T v="xl" accessibilityRole="header">
          Plug in and start
        </T>
        <T v="s" style={styles.headSub}>
          Tonight {rangeLabel(start, end, tz)} · {host}'s charger
        </T>
      </View>

      <View style={styles.steps}>
        <Step
          n={1}
          state={tooEarly === undefined ? "done" : "now"}
          title="You're here"
          sub={
            tooEarly !== undefined
              ? `You can check in from ${tooEarly}, 4 h before your slot`
              : arrivedAt === undefined
                ? "Checking you in…"
                : `Checked in at ${timeLabel(arrivedAt, tz)}`
          }
        />
        <Step n={2} state={view === "before" ? "now" : "done"} title="Plug in" sub={cable} />
        <Step
          n={3}
          state={view === "before" ? "todo" : view === "charging" ? "done" : "now"}
          title="Start charging"
          sub={step3[view]}
          last
        />
      </View>

      <View style={styles.act}>
        {view === "before" ? (
          <>
            <Button
              label="Start charging"
              icon="bolt"
              busy={busy}
              disabled={tooEarly !== undefined}
              onPress={start_}
            />
            {before ? (
              <Note icon="clock">
                Starts automatically at {slotTime}. It's before your slot, so leave the car plugged
                in.
              </Note>
            ) : null}
          </>
        ) : null}
        {view === "scheduled" ? (
          <>
            <StateCard
              icon="clock"
              title={`Scheduled for ${slotTime}`}
              sub="Charging starts automatically. We'll let you know."
            />
            <Button label="See the session" kind="fill" onPress={seeSession} />
          </>
        ) : null}
        {view === "starting" ? (
          <>
            <StateCard
              spinner
              title="Unlocking…"
              sub={
                <T style={styles.stateSub}>
                  Waiting for the charger, up to 2 minutes ·{" "}
                  <T num style={styles.count}>
                    {clockLabel(left)}
                  </T>
                </T>
              }
            />
            <Button label="See the session" kind="fill" onPress={seeSession} />
            <Note>
              The charger reports through its maker's cloud, so it can take a minute to answer.
            </Note>
          </>
        ) : null}
        {view === "failed" ? (
          <>
            <StateCard
              icon="warn"
              title="The charger hasn't started"
              sub={
                session.failure?.message ??
                "Check the cable is pushed fully into your car, then try again."
              }
            />
            <Button label="Try again" icon="retry" busy={busy} onPress={start_} />
            <Note icon="shield">
              If it can't charge your car, nothing is charged and the{" "}
              {money(booking.quotedAmountCents, booking.currency)} hold on your card is released.
            </Note>
          </>
        ) : null}
        {view === "charging" ? (
          <>
            <StateCard
              icon="bolt"
              title="Charging"
              sub="Your car is charging. You can leave it plugged in until the end of your slot."
            />
            <Button label="See the session" onPress={seeSession} />
          </>
        ) : null}
      </View>

      <DemoStrip
        caption="switch the start"
        options={[
          {
            label: `Before ${slotTime}`,
            active: view === "before",
            onPress: () => {
              setPreview("before");
            },
          },
          {
            label: "Scheduled",
            active: view === "scheduled",
            onPress: (demo) => {
              setPreview(undefined);
              demo.setSession(id, "scheduled");
            },
          },
          {
            label: "Starting",
            active: view === "starting",
            onPress: (demo) => {
              setPreview(undefined);
              setStartingSince(client.now().getTime());
              demo.setSession(id, "starting");
            },
          },
          {
            label: "No response",
            active: view === "failed",
            onPress: (demo) => {
              setPreview(undefined);
              demo.setSession(id, "failed");
            },
          },
        ]}
      />
    </Screen>
  );
}

function Step({
  n,
  state,
  title,
  sub,
  last = false,
}: {
  readonly n: number;
  readonly state: "done" | "now" | "todo";
  readonly title: string;
  readonly sub: string;
  readonly last?: boolean;
}) {
  return (
    <View style={styles.step} testID={`step-${String(n)}`}>
      {last ? null : <View style={styles.stepLine} />}
      <View style={[styles.n, state === "done" && styles.nDone, state === "now" && styles.nNow]}>
        {state === "done" ? (
          <Icon name="check" size={18} strokeWidth={2.2} color={color.accent} />
        ) : (
          <T style={[styles.nText, state === "now" && { color: color.fg }]}>{String(n)}</T>
        )}
      </View>
      <View style={styles.stepBody}>
        <T style={[styles.stepTitle, state === "todo" && { color: color.fg2 }]}>{title}</T>
        <T style={styles.stepSub}>{sub}</T>
      </View>
    </View>
  );
}

function StateCard({
  icon,
  spinner = false,
  title,
  sub,
}: {
  readonly icon?: IconName;
  readonly spinner?: boolean;
  readonly title: string;
  readonly sub: ReactNode;
}) {
  return (
    <View style={styles.state}>
      {spinner ? <Spinner /> : icon === undefined ? null : <Icon name={icon} />}
      <View style={styles.flex}>
        <T style={styles.stateTitle}>{title}</T>
        {typeof sub === "string" ? <T style={styles.stateSub}>{sub}</T> : sub}
      </View>
    </View>
  );
}

function Spinner() {
  const [angle, setAngle] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setAngle((a) => (a + 30) % 360);
    }, 90);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return (
    <Svg width={40} height={40} viewBox="0 0 40 40" accessibilityLabel="Waiting">
      <Circle cx={20} cy={20} r={16} fill="none" stroke="#3a3c41" strokeWidth={3} />
      <Circle
        cx={20}
        cy={20}
        r={16}
        fill="none"
        stroke={color.fg}
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray="30 100"
        transform={`rotate(${String(angle)} 20 20)`}
      />
    </Svg>
  );
}

function Note({ icon, children }: { readonly icon?: IconName; readonly children: ReactNode }) {
  return (
    <View style={styles.note}>
      {icon === undefined ? null : <Icon name={icon} size={20} color={color.fg2} />}
      <T style={styles.noteText}>{children}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  render: { alignItems: "center", paddingTop: 4 },
  zLabel: { fontFamily: font.medium, fontSize: 15, marginTop: 2 },
  head: { paddingTop: 4, paddingHorizontal: pad },
  headSub: { marginTop: 6 },
  steps: { marginTop: 20, marginHorizontal: pad },
  step: { flexDirection: "row", gap: 16, paddingBottom: 22 },
  stepLine: {
    position: "absolute",
    left: 15,
    top: 36,
    bottom: 4,
    width: 2,
    backgroundColor: color.line,
  },
  n: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "#3a3c41",
    alignItems: "center",
    justifyContent: "center",
  },
  nDone: { borderColor: "transparent", backgroundColor: color.accentSoft },
  nNow: { borderColor: color.fg },
  nText: { fontFamily: font.semibold, fontSize: 14, color: color.fg2 },
  stepBody: { flex: 1, minWidth: 0 },
  stepTitle: {
    fontFamily: font.medium,
    fontSize: 18,
    lineHeight: 23,
    paddingTop: 3,
    color: color.fg,
  },
  stepSub: {
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 20,
    color: color.fg2,
    marginTop: 2,
  },
  act: { paddingTop: 4, paddingHorizontal: 16, gap: 0 },
  state: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderRadius: radius.m,
    backgroundColor: color.card,
    marginBottom: 12,
  },
  stateTitle: { fontFamily: font.semibold, fontSize: 18, lineHeight: 23, color: color.fg },
  stateSub: {
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 20,
    color: color.fg2,
    marginTop: 2,
  },
  count: { fontFamily: font.regular, fontSize: 15, color: color.fg },
  note: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
    paddingTop: 14,
    paddingHorizontal: 8,
  },
  noteText: { flex: 1, fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: color.fg2 },
});
