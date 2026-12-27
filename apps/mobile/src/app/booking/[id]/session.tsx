import type { LiveSessionStatus } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useDerivedValue } from "react-native-reanimated";

import { failureText } from "../../../data/api/errors.ts";
import { useClient, useData, useNow } from "../../../data/DataProvider.tsx";
import {
  bookedMinutes,
  loadBookingView,
  streetOf,
} from "../../../features/journey2/booking-view.ts";
import { ScaledZappi } from "../../../features/journey2/ScaledZappi.tsx";
import { StartFailed } from "../../../features/journey2/StartFailed.tsx";
import { Rolling, StatusRing } from "../../../features/journey2/StatusRing.tsx";
import { zappiModel } from "../../../features/nearby.tsx";
import { agoLabel, durationLabel, hoursLabel, money, timeLabel } from "../../../lib/format.ts";
import { color, pad } from "../../../theme/tokens.ts";
import { Button } from "../../../ui/Button.tsx";
import { DemoStrip } from "../../../ui/DemoStrip.tsx";
import { Stats } from "../../../ui/Figures.tsx";
import { haptic, useHapticWhen } from "../../../ui/haptics.ts";
import { Icon } from "../../../ui/Icon.tsx";
import type { IconName } from "../../../ui/icons.ts";
import { useBreath, Wash } from "../../../ui/Lamp.tsx";
import { Card, Group, Row } from "../../../ui/List.tsx";
import { LoadState } from "../../../ui/LoadState.tsx";
import { Notice } from "../../../ui/Notice.tsx";
import { Screen } from "../../../ui/Screen.tsx";
import { Sheet } from "../../../ui/Sheet.tsx";
import { T } from "../../../ui/T.tsx";
import { useToast } from "../../../ui/Toast.tsx";
import { IconButton, TopBar } from "../../../ui/TopBar.tsx";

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

/** What tells the states apart at a glance, over the energy in the ring. */
const GLYPH = {
  charging: { icon: "bolt", tint: color.busy },
  ev: { icon: "car", tint: color.fg },
  evse: { icon: "pause", tint: color.warn },
  ended: { icon: "check", tint: color.accent },
} as const satisfies Partial<Record<Phase, { icon: IconName; tint: string }>>;

/** The live session: energy so far, the charger's state, time elapsed and left. */
export default function Session() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useClient();
  const toast = useToast();
  const now = useNow(1000);
  const tall = useWindowDimensions().height > 800;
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
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  const { booking, listing, session } = data;
  const tz = booking.timezone;
  const host = booking.hostFirstName;
  const phase = phaseOf(session.status);
  const scheduled = session.status === "scheduled";
  const bookedSec = bookedMinutes(booking) * 60;
  const ticking = phase === "charging" || phase === "ev" || phase === "evse";
  const elapsed =
    session.elapsed + (ticking ? Math.max(0, (now.getTime() - data.loadedAt) / 1000) : 0);
  const left = Math.max(0, bookedSec - elapsed);
  const stale = staleAt(session.lastSeenAt, now) && (ticking || phase === "starting");
  const heard = session.lastSeenAt === null ? "" : agoLabel(new Date(session.lastSeenAt), now);
  const price = money(booking.quotedAmountCents, booking.currency);
  const hours = hoursLabel(bookedMinutes(booking));
  const kw = (session.kw ?? 0).toFixed(1);
  const kwh = (session.kwh ?? 0).toFixed(1);
  const slotStart = timeLabel(new Date(booking.start), tz);
  const slotEnd = timeLabel(new Date(booking.end), tz);
  const startedAt =
    ticking && session.startAt !== null ? timeLabel(new Date(session.startAt), tz) : undefined;

  const title: Record<Exclude<Phase, "failed">, string> = {
    wait: scheduled ? `Starts at ${slotStart}` : "Not started",
    starting: "Unlocking the charger",
    charging: stale ? "Probably still charging" : `Charging at ${kw} kW`,
    ev: stale ? "Car paused when last heard" : "Car paused",
    evse: stale ? "Paused when last heard" : "Charger paused",
    ended: "Stopped",
  };
  const sub: Record<Exclude<Phase, "failed">, string> = {
    wait: scheduled ? "Leave the car plugged in" : "Plug in, then start charging",
    starting: "This can take 2 minutes",
    charging: stale ? `At ${kw} kW when we last heard` : "You can leave the car plugged in",
    ev: "Nothing to do: it may be full",
    evse: "It usually carries on by itself",
    ended: "Unplug, and the charger locks again",
  };

  const stop = () => {
    setBusy(true);
    client
      .stopCharging(id)
      .then(() => {
        if (ticking) haptic("chargeStopped");
        setStopOpen(false);
        seeReceipt();
      })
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
  const seeReceipt = () => {
    router.replace(`/booking/${id}/receipt`);
  };
  const retry = () => {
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

  const getHelp = () => {
    router.push("/help");
  };
  const askToStop = () => {
    setStopOpen(true);
  };

  const strip = (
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
  );
  if (phase === "failed")
    return (
      <StartFailed
        testID="screen-session"
        booking={booking}
        listing={listing}
        failure={session.failure}
        busy={busy}
        onRetry={retry}
      >
        {strip}
      </StartFailed>
    );

  return (
    <Screen
      black
      testID="screen-session"
      dock={
        phase === "ended" ? (
          <Button label="See the receipt" onPress={seeReceipt} />
        ) : phase === "starting" ? (
          <Button label="Cancel the start" kind="fill" onPress={askToStop} />
        ) : phase === "wait" ? (
          scheduled ? undefined : (
            <Button
              label="Start charging"
              icon="bolt"
              onPress={() => {
                router.push(`/booking/${id}/arrive`);
              }}
            />
          )
        ) : (
          <Button label="Stop charging" icon="stop" kind="fill" onPress={askToStop} />
        )
      }
    >
      {(flowing || paused) && !stale ? <Wash light="amber" strength={wash} /> : null}
      <TopBar
        title={streetOf(booking.address) ?? `${host}'s charger`}
        fallback="/"
        right={<IconButton icon="help" label="Get help" onPress={getHelp} />}
      />
      <View style={tall ? styles.ringTall : undefined}>
        {phase === "wait" || phase === "starting" ? (
          <StatusRing look={phase === "starting" ? "sweep" : "empty"} progress={0}>
            <ScaledZappi
              model={zappiModel(listing.model)}
              finish={listing.finish}
              state={stale ? "offline" : "available"}
              tethered={listing.connectorType === "tethered"}
              width={136}
            />
          </StatusRing>
        ) : (
          <StatusRing
            look={
              flowing ? "live" : !stale && (phase === "ev" || phase === "ended") ? "still" : "dim"
            }
            progress={elapsed / bookedSec}
          >
            <Icon
              name={GLYPH[phase].icon}
              size={28}
              strokeWidth={2}
              color={stale ? color.fg3 : GLYPH[phase].tint}
            />
            <T v="display" num tone={stale ? "fg2" : "fg"} testID="session-kwh">
              {kwh}
            </T>
            <T tone="fg2">{stale ? "kWh, last known" : "kWh"}</T>
            {phase === "ended" ? null : (
              <T v="s" num style={styles.left}>
                {durationLabel(left)} left
              </T>
            )}
          </StatusRing>
        )}
      </View>

      <View style={[styles.state, tall && styles.stateTall]} testID="session-status">
        {phase === "charging" && !stale ? (
          // Only the figure rolls, and only when a new reading changes it.
          <View style={styles.title} accessible accessibilityLabel={title.charging}>
            <T v="l">Charging at </T>
            <Rolling value={kw} v="l" />
            <T v="l"> kW</T>
          </View>
        ) : (
          <T v="l" center>
            {title[phase]}
          </T>
        )}
        <T tone="fg2" center>
          {sub[phase]}
        </T>
      </View>

      <Card>
        <Stats
          items={[
            startedAt === undefined
              ? { value: slotStart, label: "Booked from" }
              : { value: startedAt, label: "Started" },
            { value: slotEnd, label: "Ends" },
            { value: price, label: `For ${hours}` },
          ]}
        />
      </Card>
      {stale ? (
        <Notice
          tone="warn"
          title={`No word for ${heard.replace(" ago", "")}`}
          style={styles.notice}
        >
          Nothing to do for now
        </Notice>
      ) : phase === "evse" ? (
        <Group style={styles.notice}>
          <Row icon="help" label="Still paused? Get help" chevron onPress={getHelp} />
        </Group>
      ) : (
        <T v="xs" center style={styles.fine}>
          The same price however much your car takes
        </T>
      )}

      {strip}

      <Sheet
        open={stopOpen}
        onClose={() => {
          setStopOpen(false);
        }}
        title={phase === "starting" ? "Cancel the start?" : "Stop charging?"}
        text={
          phase === "starting"
            ? `The charger stays locked. You still pay ${price} for the ${hours} you booked, unless the charger can't charge your car.`
            : `You still pay ${price} for the ${hours} you booked, even if you stop now.`
        }
        testID="sheet-stop"
      >
        <Button
          label={phase === "starting" ? "Cancel the start" : "Stop charging"}
          kind="danger"
          busy={busy}
          onPress={stop}
          testID="Confirm stop"
        />
        <Button
          label={phase === "starting" ? "Keep waiting" : "Keep charging"}
          kind="ghost"
          onPress={() => {
            setStopOpen(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  left: { marginTop: 6 },
  // A tall phone shares its spare height between the ring and the words.
  ringTall: { paddingTop: 20 },
  state: { gap: 4, paddingTop: 24, paddingBottom: 24, paddingHorizontal: pad },
  stateTall: { paddingTop: 36, paddingBottom: 36 },
  title: { flexDirection: "row", justifyContent: "center" },
  notice: { marginTop: 12 },
  fine: { marginTop: 14, marginHorizontal: pad },
});
