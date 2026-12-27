import type { Booking, SessionState } from "@nd/domain";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../../data/api/errors.ts";
import { useClient, useData, useNow } from "../../data/DataProvider.tsx";
import { bookedMinutes } from "../../features/journey2/booking-view.ts";
import { ScaledZappi } from "../../features/journey2/ScaledZappi.tsx";
import {
  BookingProgress,
  DriverLine,
  RoundIcon,
  silentMinutes,
  toHostCents,
} from "../../features/journey3/host.tsx";
import { SilentNotice } from "../../features/journey3/SilentNotice.tsx";
import { durationLabel, hoursLabel, money, timeLabel } from "../../lib/format.ts";
import { pad } from "../../theme/tokens.ts";
import { Avatar } from "../../ui/Bits.tsx";
import { Button } from "../../ui/Button.tsx";
import { DemoStrip } from "../../ui/DemoStrip.tsx";
import { Stats } from "../../ui/Figures.tsx";
import { haptic } from "../../ui/haptics.ts";
import { lightOf, useBreath, Wash } from "../../ui/Lamp.tsx";
import { Card, Group, Row, RowValue } from "../../ui/List.tsx";
import { LoadState } from "../../ui/LoadState.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Sheet } from "../../ui/Sheet.tsx";
import { Span, T } from "../../ui/T.tsx";
import { useToast } from "../../ui/Toast.tsx";
import { TopBar } from "../../ui/TopBar.tsx";
import type { ZappiState } from "../../ui/zappi-art.ts";

const CHARGING = ["charging", "suspended_ev", "suspended_evse"];

const stoppedByHost = (b: Booking) => b.status === "cancelled" && b.cancelledBy === "host";

/** Minutes without a word from the charger, while a booking is on. */
const silentFor = (b: Booking, s: SessionState, now: Date) =>
  stoppedByHost(b) || isOver(b) ? undefined : silentMinutes(s.lastSeenAt, now);

const isOver = (b: Booking) => b.status === "completed" || b.status === "no_show";

/** The charger's light tonight: off once stopped or not heard from, amber while charging. */
function heroState(b: Booking, s: SessionState, now: Date): ZappiState {
  if (stoppedByHost(b) || silentFor(b, s, now) !== undefined) return "offline";
  return CHARGING.includes(s.status) ? "busy" : "available";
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
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  const { tz, charger, booking: b, session: s } = data;

  const hero = (state: ZappiState, dimmed = false) => (
    <View style={[styles.hero, dimmed && styles.dimmed]}>
      <ScaledZappi
        width={dimmed ? 140 : 196}
        model="v2"
        finish={charger?.finish ?? "white"}
        state={state}
        lamp={glow}
      />
    </View>
  );

  if (b === undefined) {
    return (
      <Screen black testID="screen-tonight">
        <Wash light="green" strength={glow} />
        <TopBar title="Tonight" />
        {hero("available")}
        <View style={styles.head}>
          <T v="xl" accessibilityRole="header">
            Nothing booked tonight
          </T>
          <T tone="fg2">Your Zappi stays locked until a booking starts.</T>
        </View>
      </Screen>
    );
  }

  const name = b.driverFirstName ?? "Your driver";
  const start = new Date(b.start);
  const end = new Date(b.end);
  const stopped = stoppedByHost(b);
  const over = isOver(b);
  const silent = silentFor(b, s, now);
  const charging = CHARGING.includes(s.status);
  const waiting = !stopped && !over && !charging;
  const left = Math.max(0, Math.floor((end.getTime() - now.getTime()) / 1000));
  const stoppedAt = new Date(s.stoppedAt ?? b.cancelledAt ?? now);
  const kwh = (s.kwh ?? 0).toFixed(1);

  const stop = async () => {
    if (charger === undefined) return;
    setStopping(true);
    try {
      await client.emergencyStop(charger.id);
      haptic("emergencyStop");
      setConfirm(false);
    } catch (error) {
      toast(failureText(error, "Couldn't stop the charger. Try again in a moment."), "warn");
    } finally {
      setStopping(false);
    }
  };

  const title = stopped
    ? "Charging stopped"
    : over
      ? `${name}'s booking is over`
      : silent !== undefined
        ? `${name} ${charging ? "was charging" : "is booked in"}`
        : charging
          ? `${name} is charging`
          : now < start
            ? `${name} comes at ${timeLabel(start, tz)}`
            : `${name} hasn't started yet`;

  const stopRow = (
    <Group>
      <Row
        lead={<RoundIcon name="emergency" bad />}
        tone="bad"
        label="Emergency stop"
        sub={
          silent === undefined
            ? "Only if something is wrong"
            : "If it fails, switch off at the isolator"
        }
        chevron
        onPress={() => {
          setConfirm(true);
        }}
      />
    </Group>
  );

  return (
    <Screen black testID="screen-tonight">
      {lit === undefined ? null : <Wash light={lit} strength={glow} />}
      <TopBar title="Tonight" />
      {hero(heroState(b, s, now), silent !== undefined)}
      <View style={styles.head}>
        <T v="xl" accessibilityRole="header">
          {title}
        </T>
        {stopped ? (
          <T tone="fg2">
            You stopped it at {timeLabel(stoppedAt, tz)}. {name} knows and isn&apos;t charged.
          </T>
        ) : null}
      </View>

      <View style={styles.cards}>
        {silent === undefined ? null : <SilentNotice minutes={silent} onCheck={reload} />}
        {/* Close at hand while the charger is silent, when it matters most. */}
        {silent === undefined || stopped || over ? null : stopRow}

        <Card>
          {waiting ? null : (
            <View style={styles.stats}>
              <Stats
                items={[
                  silent === undefined
                    ? { value: kwh, label: over || stopped ? "kWh" : "kWh so far" }
                    : { value: <Span tone="fg3">{kwh}</Span>, label: "kWh, last known" },
                  ...(silent === undefined && !stopped && !over
                    ? [{ value: (s.kw ?? 0).toFixed(1), label: "kW now" }]
                    : []),
                  stopped || over
                    ? { value: hoursLabel(bookedMinutes(b)), label: "booked" }
                    : { value: durationLabel(left), label: "left" },
                ]}
              />
            </View>
          )}
          <View style={[styles.progress, waiting && styles.alone]}>
            <BookingProgress
              start={start}
              end={end}
              now={now}
              tz={tz}
              live={charging && silent === undefined && !stopped && !over}
            />
          </View>
        </Card>

        <Group>
          <Row
            lead={<Avatar name={name} />}
            label={name}
            sub={<DriverLine driver={b.driver} />}
            end={
              <RowValue
                value={money(stopped ? 0 : toHostCents(b.quotedAmountCents), b.currency)}
                caption="to you"
                {...(stopped ? { tone: "fg2" as const } : {})}
              />
            }
          />
          {b.vehiclePlate === null ? null : (
            <Row lead={<RoundIcon name="plug" />} label={b.vehiclePlate} sub={`${name}'s car`} />
          )}
        </Group>

        {over ? (
          <Group>
            <Row
              lead={<RoundIcon name="star" />}
              label={`Rate ${name}`}
              sub="Other hosts see it"
              end={
                <Button
                  label="Rate"
                  kind="fill"
                  size="m"
                  accessibilityLabel={`Rate ${name}`}
                  onPress={() => {
                    router.push(`/host/rate/${b.id}`);
                  }}
                />
              }
            />
          </Group>
        ) : stopped ? (
          <Group>
            <Row
              lead={<RoundIcon name="calendar" />}
              label="Your other bookings stand"
              sub="Cancel them if it isn't safe"
              chevron
              onPress={() => {
                router.dismissTo("/bookings");
              }}
            />
            <Row
              lead={<RoundIcon name="help" />}
              label="Get help"
              chevron
              onPress={() => {
                router.push("/help");
              }}
            />
          </Group>
        ) : silent === undefined ? (
          stopRow
        ) : null}
      </View>

      {stopped || over ? null : (
        <DemoStrip
          caption="preview"
          options={[
            {
              label: "Not heard from for 14 min",
              active: silent !== undefined,
              onPress: (demo) => {
                demo.setSession(b.id, silent === undefined ? "stale" : "charging");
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
        title="Emergency stop"
        text={
          silent === undefined
            ? `Charging stops at once and we tell ${name}. You aren't paid for tonight.`
            : "The stop may not get through, because we can't reach your Zappi. If it isn't safe, switch it off at the charger's isolator. You aren't paid for tonight."
        }
        testID="sheet-emergency-stop"
      >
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
          kind="ghost"
          onPress={() => {
            setConfirm(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Below the top bar, so that the charger's light falls behind it.
  hero: { alignItems: "center", zIndex: -1 },
  head: { paddingHorizontal: pad, paddingTop: 12, paddingBottom: 24, gap: 6 },
  cards: { gap: 12 },
  // The outer figures end where the bar under them does.
  stats: { paddingHorizontal: 14 },
  dimmed: { opacity: 0.5 },
  progress: { paddingHorizontal: 20, paddingBottom: 18 },
  alone: { paddingTop: 20 },
});
