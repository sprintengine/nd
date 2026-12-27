import type { LiveSessionStatus } from "@nd/domain";
import { arrivalOpensAt, START_TIMEOUT_SECONDS } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { ApiError, failureText } from "../../../data/api/errors.ts";
import { useClient, useData, useNow } from "../../../data/DataProvider.tsx";
import { loadBookingView, streetOf } from "../../../features/journey2/booking-view.ts";
import { ScaledZappi } from "../../../features/journey2/ScaledZappi.tsx";
import { StartFailed } from "../../../features/journey2/StartFailed.tsx";
import { zappiModel } from "../../../features/nearby.tsx";
import { dayLabel, rangeLabel, sameDay, timeLabel } from "../../../lib/format.ts";
import { pad } from "../../../theme/tokens.ts";
import { Gap } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { DemoStrip } from "../../../ui/DemoStrip.tsx";
import { useHapticWhen } from "../../../ui/haptics.ts";
import { lightOf, useBreath, Wash } from "../../../ui/Lamp.tsx";
import { LoadState } from "../../../ui/LoadState.tsx";
import { Notice } from "../../../ui/Notice.tsx";
import { Screen } from "../../../ui/Screen.tsx";
import { type StepItem, Steps } from "../../../ui/Steps.tsx";
import { T } from "../../../ui/T.tsx";
import { useToast } from "../../../ui/Toast.tsx";
import { TopBar } from "../../../ui/TopBar.tsx";
import type { ZappiState } from "../../../ui/zappi-art.ts";

type View_ = "before" | "scheduled" | "starting" | "failed" | "charging";

/** The charger's light in each view. The heading says the same in words. */
const LIGHT: Record<View_, ZappiState> = {
  before: "available",
  // Amber is for a car that charges, so it stays green until then.
  scheduled: "available",
  starting: "available",
  failed: "fault",
  charging: "busy",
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
  // A tall phone has room for a larger charger.
  const tall = useWindowDimensions().height > 800;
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
  const light = view === undefined ? undefined : lightOf(LIGHT[view]);
  const glow = useBreath(light);
  useHapticWhen(
    "chargeStarted",
    data === undefined ? undefined : data.session.status === "charging",
  );

  if (data === undefined || view === undefined)
    return (
      <Screen black testID="screen-arrive">
        <LoadState error={error} onRetry={reload} />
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

  const day =
    sameDay(start, now, tz) || start.getTime() - now.getTime() < 12 * 3_600_000
      ? "Tonight"
      : dayLabel(start, tz);
  const arrivedAt = booking.arrivedAt === null ? undefined : new Date(booking.arrivedAt);
  const early = tooEarly !== undefined && view === "before";

  const heading: Record<Exclude<View_, "failed">, string> = {
    before: early ? `Check in from ${tooEarly}` : "Plug in and start",
    scheduled: `Starts at ${slotTime}`,
    starting: "Unlocking the charger",
    charging: "Your car is charging",
  };
  const todo = view === "before";
  // Every step keeps a line under it, so that the list holds its shape as it fills in.
  const steps: readonly StepItem[] = [
    {
      title: "You're here",
      state: early ? "now" : "done",
      sub: early
        ? "Then tap I'm here on your home screen"
        : arrivedAt === undefined
          ? "Checking you in"
          : `Checked in at ${timeLabel(arrivedAt, tz)}`,
    },
    {
      title: "Plug in",
      state: early ? "todo" : todo ? "now" : "done",
      sub: !todo
        ? "Leave the cable in"
        : listing.connectorType === "tethered"
          ? "Push the cable in until it clicks"
          : "Plug your cable into the charger, then your car",
    },
    {
      title: "Charge",
      ...(early
        ? { state: "todo" }
        : view === "starting"
          ? { state: "now" }
          : view === "charging"
            ? { state: "done" }
            : {}),
      sub:
        view === "charging"
          ? "Under way"
          : view === "starting"
            ? "Once it's unlocked"
            : now < start
              ? `By itself at ${slotTime}`
              : `Until ${timeLabel(end, tz)}`,
    },
  ];

  const start_ = () => {
    setPreview(undefined);
    setStartingSince(client.now().getTime());
    setBusy(true);
    client
      .startCharging(id)
      .catch((error: unknown) => {
        toast(
          failureText(error, "We couldn't reach the charger just now. Try again in a moment."),
          "warn",
        );
      })
      .finally(() => {
        setBusy(false);
      });
  };
  const seeSession = () => {
    router.push(`/booking/${id}/session`);
  };

  const strip = (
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
  );
  if (view === "failed")
    return (
      <StartFailed
        testID="screen-arrive"
        booking={booking}
        listing={listing}
        failure={session.failure}
        busy={busy}
        onRetry={start_}
      >
        {strip}
      </StartFailed>
    );

  return (
    <Screen
      black
      testID="screen-arrive"
      dock={
        view === "before" ? (
          early ? undefined : (
            <Button
              label={now < start ? `Start at ${slotTime}` : "Start charging"}
              icon={now < start ? "clock" : "bolt"}
              testID="Start charging"
              busy={busy}
              onPress={start_}
            />
          )
        ) : (
          <Button
            label="See the session"
            kind={view === "charging" ? "primary" : "fill"}
            onPress={seeSession}
          />
        )
      }
    >
      {light === undefined ? null : <Wash light={light} strength={glow} />}
      <TopBar title={streetOf(booking.address) ?? ""} fallback="/" />
      <View style={styles.render}>
        <ScaledZappi
          model={zappiModel(listing.model)}
          finish={listing.finish}
          state={LIGHT[view]}
          tethered={listing.connectorType === "tethered"}
          width={tall ? 214 : view === "before" ? 184 : 140}
          lamp={glow}
        />
      </View>
      <View style={styles.head}>
        <T v="l" accessibilityRole="header">
          {heading[view]}
        </T>
        <T tone="fg2">
          {day} {rangeLabel(start, end, tz)} · {host}'s charger
        </T>
      </View>

      {view === "scheduled" ? (
        <Notice icon="clock" title="You can leave the car">
          We'll tell you when it starts
        </Notice>
      ) : view === "starting" ? (
        <Notice busy title="Stay with the car">
          {left > 60 ? "Up to 2 minutes left" : "Less than a minute left"}
        </Notice>
      ) : view === "charging" ? (
        <Notice tone="good" title="You can leave the car">
          {`Your booking ends at ${timeLabel(end, tz)}`}
        </Notice>
      ) : null}
      {view === "before" ? null : <Gap />}

      <Steps items={steps} />

      {strip}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Behind the bar and the heading, so that its light falls behind them.
  render: { alignItems: "center", paddingTop: 4, zIndex: -1 },
  head: { paddingTop: 20, paddingBottom: 24, paddingHorizontal: pad, gap: 6 },
});
