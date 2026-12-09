import type { Booking, SessionState } from "@nd/domain";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../../data/api/errors.ts";
import { useClient, useData, useNow } from "../../data/DataProvider.tsx";
import { ScaledZappi } from "../../features/journey2/ScaledZappi.tsx";
import { DriverLine, toHostCents } from "../../features/journey3/host.tsx";
import {
  agoLabel,
  durationLabel,
  hoursLabel,
  money,
  rangeLabel,
  timeLabel,
} from "../../lib/format.ts";
import { color, font, pad } from "../../theme/tokens.ts";
import { Button } from "../../ui/Button.tsx";
import { DemoStrip } from "../../ui/DemoStrip.tsx";
import { haptic } from "../../ui/haptics.ts";
import { Icon } from "../../ui/Icon.tsx";
import type { IconName } from "../../ui/icons.ts";
import { lightOf, useBreath, Wash } from "../../ui/Lamp.tsx";
import { Group, Row } from "../../ui/List.tsx";
import { LoadFailed } from "../../ui/LoadFailed.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Sheet } from "../../ui/Sheet.tsx";
import { T } from "../../ui/T.tsx";
import { Tap } from "../../ui/Tap.tsx";
import { useToast } from "../../ui/Toast.tsx";
import { TopBar } from "../../ui/TopBar.tsx";
import type { ZappiState } from "../../ui/zappi-art.ts";

const STALE_MINUTES = 10;

/** The charger's light tonight: off once stopped or not heard from, amber while charging. */
function heroState(b: Booking, s: SessionState, now: Date): ZappiState {
  const stopped = b.status === "cancelled" && b.cancelledBy === "host";
  const lastSeen = s.lastSeenAt === null ? undefined : Date.parse(s.lastSeenAt);
  const stale =
    !stopped && lastSeen !== undefined && now.getTime() - lastSeen > STALE_MINUTES * 60_000;
  const charging =
    s.status === "charging" || s.status === "suspended_ev" || s.status === "suspended_evse";
  return stopped || stale ? "offline" : charging ? "busy" : "available";
}

/** Who is charging on the host's charger tonight, and the emergency stop. */
export default function Tonight() {
  const client = useClient();
  const toast = useToast();
  const now = useNow(1000);
  const [confirm, setConfirm] = useState(false);
  const [stopping, setStopping] = useState(false);
  const { data, error, reload } = useData(async (c) => {
    const dash = await c.hostDashboard();
    const order = [
      "active",
      "arrived",
      "confirmed",
      "cancelled",
      "completed",
      "no_show",
      "requested",
    ];
    const item = [...dash.tonight].sort(
      (a, b) => order.indexOf(a.status) - order.indexOf(b.status),
    )[0];
    const charger =
      dash.chargers[0] === undefined ? undefined : await c.hostCharger(dash.chargers[0].id);
    if (item === undefined)
      return { tz: dash.timezone, charger, booking: undefined, session: undefined };
    const [booking, session] = await Promise.all([c.booking(item.id), c.session(item.id)]);
    return { tz: dash.timezone, charger, booking, session };
  }, []);

  useEffect(() => {
    const timer = setInterval(reload, 30_000);
    return () => {
      clearInterval(timer);
    };
  }, [reload]);

  const lit =
    data === undefined
      ? undefined
      : lightOf(
          data.booking === undefined ? "available" : heroState(data.booking, data.session, now),
        );
  const glow = useBreath(lit);

  if (data === undefined)
    return (
      <Screen black testID="screen-tonight">
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  const { tz, charger, booking: b, session: s } = data;

  if (b === undefined) {
    return (
      <Screen black testID="screen-tonight">
        <Wash light="green" strength={glow} />
        <TopBar title="Tonight" />
        <View style={styles.render}>
          <ScaledZappi
            width={206}
            model="v2"
            finish={charger?.finish ?? "white"}
            state="available"
            lamp={glow}
          />
        </View>
        <View style={styles.head}>
          <T v="xl">Nothing booked tonight</T>
          <T style={styles.line}>Your Zappi stays locked until a driver’s booking starts.</T>
        </View>
      </Screen>
    );
  }

  const name = b.driverFirstName ?? "Your driver";
  const start = new Date(b.start);
  const end = new Date(b.end);
  const stopped = b.status === "cancelled" && b.cancelledBy === "host";
  const finished = b.status === "completed" || b.status === "no_show";
  const lastSeen = s.lastSeenAt === null ? undefined : new Date(s.lastSeenAt);
  const stale =
    !stopped &&
    lastSeen !== undefined &&
    now.getTime() - lastSeen.getTime() > STALE_MINUTES * 60_000;
  const charging =
    s.status === "charging" || s.status === "suspended_ev" || s.status === "suspended_evse";
  const minutes = Math.round((end.getTime() - start.getTime()) / 60_000);
  const progress = Math.min(
    1,
    Math.max(0, (now.getTime() - start.getTime()) / (end.getTime() - start.getTime())),
  );
  const leftSeconds = Math.max(0, Math.floor((end.getTime() - now.getTime()) / 1000));
  const stoppedAt =
    s.stoppedAt === null
      ? b.cancelledAt === null
        ? now
        : new Date(b.cancelledAt)
      : new Date(s.stoppedAt);
  const ends = timeLabel(end, tz);

  const stop = async () => {
    if (charger === undefined) return;
    setStopping(true);
    try {
      await client.emergencyStop(charger.id);
      haptic("emergencyStop");
      setConfirm(false);
    } catch (error) {
      toast(failureText(error, "Couldn't stop the charger. Try again in a moment."));
    } finally {
      setStopping(false);
    }
  };

  return (
    <Screen black testID="screen-tonight">
      {lit === undefined ? null : <Wash light={lit} strength={glow} />}
      <TopBar title="Tonight" />
      <View style={styles.render}>
        <ScaledZappi
          width={206}
          model="v2"
          finish={charger?.finish ?? "white"}
          state={heroState(b, s, now)}
          lamp={glow}
        />
      </View>
      <View style={styles.head}>
        <T v="xl">
          {stopped
            ? "Charging stopped"
            : charging && !stale
              ? `${name} is charging`
              : `${name} tonight`}
        </T>
        {stopped ? (
          <T style={styles.line}>
            Stopped at {timeLabel(stoppedAt, tz)} · {name} has been told and isn’t charged
          </T>
        ) : stale ? (
          <T style={styles.line} testID="stale-line">
            Last heard from your Zappi {agoLabel(lastSeen, now)}
          </T>
        ) : charging ? null : (
          // While charging, the heading says so and the figures below say until when.
          <T style={styles.line}>
            <T style={{ color: color.fg2 }}>{finished ? "Finished" : "Booked"}</T>
            {` · booked until ${ends}`}
          </T>
        )}
      </View>

      <View style={styles.stats}>
        <View style={styles.stat1}>
          <T num style={styles.v}>
            {(s.kwh ?? 0).toFixed(1)}
          </T>
          <T style={styles.u}>kWh so far</T>
        </View>
        <View style={styles.stat2}>
          <T num style={styles.v}>
            {stopped ? "0.0" : (s.kw ?? 0).toFixed(1)}
          </T>
          <T style={styles.u}>kW now</T>
        </View>
        <View style={styles.stat3}>
          <T num style={styles.v}>
            {ends}
          </T>
          <T style={styles.u}>
            {stopped || finished ? "booked until" : `ends · ${durationLabel(leftSeconds)} left`}
          </T>
        </View>
      </View>

      <View
        style={styles.tbar}
        accessibilityLabel={`${String(Math.round(progress * 100))}% of the booking has passed`}
      >
        <View style={styles.bar}>
          <View
            style={[
              styles.fill,
              { width: `${String(progress * 100)}%` },
              (stopped || finished) && { backgroundColor: color.fg3 },
            ]}
          />
        </View>
        <View style={styles.ticks}>
          <T style={styles.tick}>{timeLabel(start, tz)}</T>
          <T num style={styles.tick}>
            {ends}
          </T>
        </View>
      </View>

      <Group>
        <Row icon="calendar" label={`${name} · ${rangeLabel(start, end, tz)}`}>
          <T style={styles.sub}>
            {stopped
              ? `Stopped early · ${name} isn’t charged for tonight`
              : `${money(b.quotedAmountCents, b.currency)} for ${hoursLabel(minutes)} · ${money(toHostCents(b.quotedAmountCents), b.currency)} to you`}
          </T>
          <DriverLine driver={b.driver} />
        </Row>
        <Row icon="lock" label={`Locks at ${ends}`} sub="One-time unlock, for tonight only" />
      </Group>

      {stopped || finished ? null : (
        <Group style={styles.gap}>
          <DangerRow
            icon="emergency"
            label="Emergency stop"
            sub="Stop charging now"
            onPress={() => {
              setConfirm(true);
            }}
          />
        </Group>
      )}

      <View style={styles.gapSmall}>
        <Row
          plain
          icon="star"
          label={`Rate ${name}`}
          labelSize={18}
          sub={
            finished
              ? "The session has ended"
              : stopped
                ? "Opens once the booking ends"
                : `Opens when the session ends at ${ends}`
          }
          chevron
          {...(finished
            ? {
                onPress: () => {
                  router.push(`/host/rate/${b.id}`);
                },
              }
            : {})}
        />
      </View>

      {stopped || finished ? null : (
        <DemoStrip
          caption="preview"
          options={[
            {
              label: "Not heard from for 14 min",
              active: stale,
              onPress: (demo) => {
                demo.setSession(b.id, stale ? "charging" : "stale");
              },
            },
          ]}
        />
      )}

      <Sheet
        open={confirm}
        onClose={() => {
          setConfirm(false);
        }}
        title="Stop charging now?"
        text="Use this only if something is wrong, such as a damaged cable, a burning smell or trouble with your home’s power."
        testID="sheet-emergency-stop"
      >
        <View style={styles.steps}>
          <Step icon="emergency" text={`Your Zappi stops charging ${name}’s car straight away.`} />
          <Step icon="chat" text={`We tell ${name} at once that you stopped the session.`} />
          <Step
            icon="card"
            text={`It counts as cancelling: the ${money(b.quotedAmountCents, b.currency)} hold on ${name}’s card is released, so you aren’t paid for tonight.`}
          />
        </View>
        <View style={styles.stack}>
          <Button
            label="Stop charging"
            kind="danger"
            busy={stopping}
            onPress={() => {
              void stop();
            }}
          />
          <Button
            label="Keep charging"
            kind="outline"
            onPress={() => {
              setConfirm(false);
            }}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function Step({ icon, text }: { readonly icon: IconName; readonly text: string }) {
  return (
    <View style={styles.step}>
      <Icon name={icon} size={20} />
      <T style={styles.stepT}>{text}</T>
    </View>
  );
}

function DangerRow({
  icon,
  label,
  sub,
  onPress,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly sub: string;
  readonly onPress: () => void;
}) {
  return (
    <Tap
      spring={false}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={label}
      onPress={onPress}
      style={({ pressed }) => [styles.dRow, pressed && { backgroundColor: color.card2 }]}
    >
      <Icon name={icon} color={color.bad} />
      <View style={styles.flex}>
        <T style={styles.dLabel}>{label}</T>
        <T style={styles.sub}>{sub}</T>
      </View>
      <Icon name="chevron" size={20} color={color.bad} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  // Below the top bar, so that the charger's light falls behind it.
  render: { alignItems: "center", zIndex: -1 },
  head: { paddingHorizontal: pad },
  line: { marginTop: 8, fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: color.fg2 },
  stats: { flexDirection: "row", gap: 8, paddingTop: 28, paddingBottom: 8, paddingHorizontal: pad },
  stat1: { flex: 1 },
  stat2: { flex: 0.8 },
  stat3: { flex: 1.45 },
  v: {
    fontFamily: font.semibold,
    fontSize: 32,
    lineHeight: 34,
    letterSpacing: -0.6,
    color: color.fg,
  },
  u: { fontFamily: font.regular, fontSize: 13, color: color.fg2, marginTop: 8 },
  tbar: { paddingTop: 16, paddingBottom: 28, paddingHorizontal: pad },
  bar: { height: 4, borderRadius: 2, backgroundColor: "#2a2b2f", overflow: "hidden" },
  fill: { height: 4, borderRadius: 2, backgroundColor: color.fg },
  ticks: { flexDirection: "row", justifyContent: "space-between", marginTop: 10 },
  tick: { fontFamily: font.regular, fontSize: 13, color: color.fg2 },
  sub: { fontFamily: font.regular, fontSize: 15, lineHeight: 20, color: color.fg2, marginTop: 2 },
  gap: { marginTop: 12 },
  gapSmall: { marginTop: 8 },
  dRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    minHeight: 72,
    paddingVertical: 18,
    paddingHorizontal: 20,
  },
  dLabel: { fontFamily: font.medium, fontSize: 18, lineHeight: 23, color: color.bad },
  steps: { gap: 12, marginBottom: 24 },
  step: { flexDirection: "row", gap: 12 },
  stepT: { flex: 1, fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: color.fg2 },
  stack: { gap: 12 },
});
