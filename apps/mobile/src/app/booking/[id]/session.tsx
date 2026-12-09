import type { LiveSessionStatus } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useDerivedValue } from "react-native-reanimated";

import { failureText } from "../../../data/api/errors.ts";
import { useClient, useData, useNow } from "../../../data/DataProvider.tsx";
import {
  bookedMinutes,
  loadBookingView,
  streetOf,
} from "../../../features/journey2/booking-view.ts";
import { type RingLook, Rolling, StatusRing } from "../../../features/journey2/StatusRing.tsx";
import { zappiModel } from "../../../features/nearby.tsx";
import { agoLabel, durationLabel, hoursLabel, money, timeLabel } from "../../../lib/format.ts";
import { color, font, pad, radius } from "../../../theme/tokens.ts";
import { Button } from "../../../ui/Button.tsx";
import { DemoStrip } from "../../../ui/DemoStrip.tsx";
import { haptic, useHapticWhen } from "../../../ui/haptics.ts";
import { useBreath, Wash } from "../../../ui/Lamp.tsx";
import { LoadFailed } from "../../../ui/LoadFailed.tsx";
import { Screen } from "../../../ui/Screen.tsx";
import { Sheet } from "../../../ui/Sheet.tsx";
import { T } from "../../../ui/T.tsx";
import { useToast } from "../../../ui/Toast.tsx";
import { TopBar } from "../../../ui/TopBar.tsx";
import { Zappi } from "../../../ui/Zappi.tsx";
import type { ZappiState } from "../../../ui/zappi-art.ts";

/** A charger report older than this reads as "not heard from". */
const STALE_MINUTES = 10;

/** Whether the charger's last report is too old to trust. */
function staleAt(lastSeenAt: string | null, now: Date): boolean {
  return lastSeenAt !== null && now.getTime() - Date.parse(lastSeenAt) > STALE_MINUTES * 60_000;
}

type Phase = "wait" | "starting" | "charging" | "ev" | "evse" | "failed" | "ended";

function phaseOf(status: LiveSessionStatus): Phase {
  switch (status) {
    case "not_started":
    case "scheduled":
      return "wait";
    case "starting":
      return "starting";
    case "charging":
      return "charging";
    case "suspended_ev":
      return "ev";
    case "suspended_evse":
      return "evse";
    case "failed":
      return "failed";
    case "stopped":
    case "needs_review":
    case "reconciled":
      return "ended";
  }
}

const RING: Record<Phase, RingLook> = {
  wait: "wait",
  starting: "wait",
  charging: "live",
  ev: "dim",
  evse: "dim",
  failed: "bad",
  ended: "dim",
};

const LIGHT: Record<Phase, ZappiState> = {
  wait: "busy",
  starting: "busy",
  charging: "busy",
  ev: "busy",
  evse: "busy",
  failed: "fault",
  ended: "available",
};

/** The live session: energy so far, the charger's state, time elapsed and left. */
export default function Session() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useClient();
  const toast = useToast();
  const now = useNow(1000);
  const [stopOpen, setStopOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data, error, reload } = useData(
    async (c) => {
      const view = await loadBookingView(c, id);
      return { ...view, session: await c.session(id), loadedAt: c.now().getTime() };
    },
    [id],
  );

  // Live updates arrive over the realtime channel; the charger reports about once a minute.
  useEffect(
    () =>
      client.onMessage((message) => {
        if (message.type === "session:update" && message.bookingId === id) reload();
        if (message.type === "resync") reload();
      }),
    [client, id, reload],
  );
  useEffect(() => {
    const timer = setInterval(reload, 30_000);
    return () => {
      clearInterval(timer);
    };
  }, [reload]);

  // Power flows while the charger says it is charging and its word is recent.
  const status = data?.session.status;
  const flowing =
    data !== undefined && status === "charging" && !staleAt(data.session.lastSeenAt, now);
  const paused = status === "suspended_ev" || status === "suspended_evse";
  const breathing = useBreath(flowing ? "amber" : undefined);
  const wash = useDerivedValue(() => (flowing ? breathing.value : 0.4));
  // A paused charge that resumes has not started, so a pause leaves the last word standing.
  useHapticWhen(
    "chargeStarted",
    status === undefined || paused ? undefined : status === "charging",
  );

  if (data === undefined)
    return (
      <Screen black testID="screen-session">
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  const { booking, listing, session } = data;
  const tz = booking.timezone;
  const host = booking.hostFirstName;
  const phase = phaseOf(session.status);
  const pre = phase === "wait" || phase === "starting" || phase === "failed";
  const bookedSec = bookedMinutes(booking) * 60;
  const ticking = phase === "charging" || phase === "ev" || phase === "evse";
  const elapsed =
    session.elapsed + (ticking ? Math.max(0, (now.getTime() - data.loadedAt) / 1000) : 0);
  const left = Math.max(0, bookedSec - elapsed);
  const lastSeen = session.lastSeenAt === null ? undefined : new Date(session.lastSeenAt);
  const stale = staleAt(session.lastSeenAt, now);
  const price = money(booking.quotedAmountCents, booking.currency);
  const kw = (session.kw ?? 0).toFixed(1);
  const slotStart = timeLabel(new Date(booking.start), tz);

  const title: Record<Phase, string> = {
    wait: session.status === "scheduled" ? `Scheduled for ${slotStart}` : "Not started",
    starting: "Starting…",
    charging: `Charging · ${kw} kW`,
    ev: "Car paused · 0 kW",
    evse: "Charger paused · 0 kW",
    failed: "Not charging",
    ended: "Stopped",
  };
  const sub: Record<Phase, string> = {
    wait:
      session.status === "scheduled"
        ? "Charging starts automatically. Leave the car plugged in."
        : "Check in and plug in, then start charging.",
    starting: "Waiting for the charger to answer. This can take up to 2 minutes.",
    charging: "Your car is charging normally.",
    ev: "Your car is full or has paused. It carries on if it asks for more.",
    evse: `${host}'s charger has paused the session. It usually resumes by itself.`,
    failed:
      session.failure?.message ??
      "The charger didn't start. Check the cable is pushed fully into your car, then try again.",
    ended: "The session has ended. Unplug, and the charger locks again.",
  };
  const startedAt = session.startAt === null ? undefined : new Date(session.startAt);
  const fine =
    phase === "starting"
      ? "If the charger doesn't start within 2 minutes, we'll ask you to check the cable."
      : phase === "failed"
        ? `Nothing is charged if it can't charge your car, and the ${price} hold on your card is released.`
        : `${startedAt === undefined || pre ? "" : `Started ${timeLabel(startedAt, tz)} · `}ends ${timeLabel(new Date(booking.end), tz)}. The price is ${price} for the ${hoursLabel(bookedMinutes(booking))} you booked, however much your car takes. It's charged after the session.`;

  const stopLabel =
    phase === "starting" ? "Cancel" : phase === "failed" ? "End booking" : "Stop charging";
  const stop = () => {
    setBusy(true);
    client
      .stopCharging(id)
      .then(() => {
        if (ticking) haptic("chargeStopped");
        setStopOpen(false);
        router.replace(`/booking/${id}/receipt`);
      })
      .catch((error: unknown) => {
        toast(failureText(error, "We couldn't reach the charger just now. Try again in a moment."));
      })
      .finally(() => {
        setBusy(false);
      });
  };
  const retry = () => {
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

  return (
    <Screen black testID="screen-session">
      {flowing || paused ? <Wash light="amber" strength={wash} /> : null}
      <TopBar title={streetOf(booking.address) ?? `${host}'s charger`} fallback="/" />
      <StatusRing
        look={phase === "charging" && !flowing ? "dim" : RING[phase]}
        progress={elapsed / bookedSec}
      >
        <T num style={styles.kwh} testID="session-kwh">
          {pre ? "0.0" : (session.kwh ?? 0).toFixed(1)}
        </T>
        <T style={styles.of}>kWh so far</T>
      </StatusRing>

      <View style={styles.st}>
        <View style={styles.line}>
          <View style={styles.glyph}>
            <Zappi
              model={zappiModel(listing.model)}
              finish={listing.finish}
              state={stale ? "offline" : LIGHT[phase]}
              size="sm"
              tethered={listing.connectorType === "tethered"}
            />
          </View>
          {phase === "charging" ? (
            // Only the figure rolls, and only when a new reading changes it.
            <View
              style={styles.titleRow}
              accessible
              accessibilityLabel={title.charging}
              testID="session-status"
            >
              <T style={styles.title}>Charging · </T>
              <Rolling value={kw} style={styles.title} line={styles.title.lineHeight} />
              <T style={styles.title}> kW</T>
            </View>
          ) : (
            <T style={styles.title} testID="session-status">
              {title[phase]}
            </T>
          )}
        </View>
        <T style={styles.sub}>{sub[phase]}</T>
        {stale && lastSeen !== undefined ? (
          <T style={styles.stale}>Last heard from the charger {agoLabel(lastSeen, now)}</T>
        ) : null}
      </View>

      <View style={styles.stats}>
        <Stat value={price} label={`For ${hoursLabel(bookedMinutes(booking))}`} />
        <Stat value={pre ? "—" : durationLabel(elapsed)} label="Elapsed" divided />
        <Stat value={durationLabel(pre ? bookedSec - 120 : left)} label="Left" divided />
      </View>

      <View style={styles.btns}>
        {phase === "failed" ? (
          <Button label="Try again" icon="retry" busy={busy} onPress={retry} />
        ) : null}
        {phase === "ended" ? (
          <Button
            label="See the receipt"
            onPress={() => {
              router.replace(`/booking/${id}/receipt`);
            }}
          />
        ) : phase === "wait" ? (
          <Button
            label="Start charging"
            kind="outline"
            onPress={() => {
              router.push(`/booking/${id}/arrive`);
            }}
          />
        ) : (
          <Button
            label={stopLabel}
            kind="outline"
            // The stop square belongs to stopping a charge, not to cancelling a start.
            {...(stopLabel === "Stop charging" ? { icon: "stop" as const } : {})}
            style={styles.outlineFg}
            onPress={() => {
              if (phase === "failed") stop();
              else setStopOpen(true);
            }}
          />
        )}
      </View>
      <T style={styles.fine}>{fine}</T>

      <DemoStrip
        caption="switch the session's state"
        options={(
          [
            ["Starting", "starting", phase === "starting"],
            ["Charging", "charging", phase === "charging" && !stale],
            ["Car paused", "suspended_ev", phase === "ev"],
            ["Charger paused", "suspended_evse", phase === "evse"],
            ["Failed", "failed", phase === "failed"],
            ["Not heard from", "stale", stale],
          ] as const
        ).map(([label, state, active]) => ({
          label,
          active,
          onPress: (demo) => {
            demo.setSession(id, state);
          },
        }))}
      />

      <Sheet
        open={stopOpen}
        onClose={() => {
          setStopOpen(false);
        }}
        title={phase === "starting" ? "Cancel the start?" : "Stop charging and leave?"}
        text={
          phase === "starting"
            ? `The charger stays locked. You're charged ${price} for the booked ${hoursLabel(bookedMinutes(booking))} unless the charger can't charge your car.`
            : `The charger locks again once you unplug. You're charged ${price} for the booked ${hoursLabel(bookedMinutes(booking))}; stopping early doesn't lower the price.`
        }
        testID="sheet-stop"
      >
        <View style={styles.sheetBtns}>
          <Button
            label={phase === "starting" ? "Cancel the start" : "Stop charging"}
            busy={busy}
            onPress={stop}
            testID="Confirm stop"
          />
          <Button
            label="Keep charging"
            kind="outline"
            onPress={() => {
              setStopOpen(false);
            }}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function Stat({
  value,
  label,
  divided = false,
}: {
  readonly value: string;
  readonly label: string;
  readonly divided?: boolean;
}) {
  return (
    <View style={[styles.stat, divided && styles.statDivided]}>
      <T num style={styles.statValue} numberOfLines={1}>
        {value}
      </T>
      <T style={styles.statLabel}>{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  kwh: {
    fontFamily: font.semibold,
    fontSize: 68,
    lineHeight: 72,
    letterSpacing: -2.4,
    color: color.fg,
  },
  of: { fontFamily: font.regular, fontSize: 15, color: color.fg2, marginTop: 8 },
  st: { alignItems: "center", paddingTop: 20, paddingHorizontal: pad },
  line: { flexDirection: "row", alignItems: "center", gap: 10 },
  glyph: { marginVertical: -8, marginLeft: -4 },
  title: {
    fontFamily: font.semibold,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.4,
    color: color.fg,
  },
  titleRow: { flexDirection: "row" },
  sub: {
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 21,
    color: color.fg2,
    marginTop: 8,
    maxWidth: 310,
    minHeight: 42,
    textAlign: "center",
  },
  stale: {
    fontFamily: font.regular,
    fontSize: 14,
    color: color.fg2,
    marginTop: 4,
    textAlign: "center",
  },
  stats: {
    flexDirection: "row",
    marginTop: 22,
    marginHorizontal: 16,
    borderRadius: radius.m,
    backgroundColor: color.card,
  },
  stat: { flex: 1, paddingVertical: 16, paddingHorizontal: 8, alignItems: "center" },
  statDivided: { borderLeftWidth: 1, borderLeftColor: color.line },
  statValue: { fontFamily: font.semibold, fontSize: 19, letterSpacing: -0.2, color: color.fg },
  statLabel: { fontFamily: font.regular, fontSize: 13, color: color.fg2, marginTop: 3 },
  btns: { paddingTop: 20, paddingHorizontal: 16, gap: 10 },
  outlineFg: { borderColor: color.fg },
  fine: {
    paddingTop: 14,
    paddingHorizontal: pad,
    fontFamily: font.regular,
    fontSize: 13,
    lineHeight: 19,
    color: color.fg3,
    textAlign: "center",
  },
  sheetBtns: { gap: 12 },
});
