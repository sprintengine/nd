import {
  type Booking,
  type ChargerPill,
  type HostDashboard,
  requestExpiresAt,
  type SessionState,
} from "@nd/domain";
import { router } from "expo-router";
import { useEffect, useId, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";

import { useData } from "../../data/DataProvider.tsx";
import { dayLabel, money, perHour, rangeLabel, timeLabel } from "../../lib/format.ts";
import { color, pad } from "../../theme/tokens.ts";
import { Avatar, Gap } from "../../ui/Bits.tsx";
import { Button } from "../../ui/Button.tsx";
import { RadioList } from "../../ui/Controls.tsx";
import { CountUp } from "../../ui/CountUp.tsx";
import { ActionCircle, Actions } from "../../ui/Figures.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { lightOf, useBreath, Wash } from "../../ui/Lamp.tsx";
import { Card, Group, Row } from "../../ui/List.tsx";
import { LoadState } from "../../ui/LoadState.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Sheet } from "../../ui/Sheet.tsx";
import { Span, T, type Tone } from "../../ui/T.tsx";
import { Tap } from "../../ui/Tap.tsx";
import { Zappi } from "../../ui/Zappi.tsx";
import { streetOf } from "../journey2/booking-view.ts";
import { ScaledZappi } from "../journey2/ScaledZappi.tsx";
import {
  answerBy,
  BookingProgress,
  lightFor,
  RoundIcon,
  silentMinutes,
  toHostCents,
} from "../journey3/host.tsx";
import { SilentNotice } from "../journey3/SilentNotice.tsx";
import { HomeSwitch } from "./HomeSwitch.tsx";

const DAY = 86_400_000;

type Item = HostDashboard["tonight"][number];

/** The host's home: their charger, what needs an answer, who is charging, and this month's earnings. */
export function HostHome() {
  const [chooser, setChooser] = useState(false);
  const { data, error, reload } = useData(async (client) => {
    const [dash, { pending }, bookings] = await Promise.all([
      client.hostDashboard(),
      client.pendingReviews(),
      client.hostBookings(),
    ]);
    const card = dash.chargers[0];
    const live = dash.tonight.find((b) => b.status === "active" || b.status === "arrived");
    const [charger, session] = await Promise.all([
      card === undefined ? undefined : client.hostCharger(card.id),
      live === undefined ? undefined : client.session(live.id),
    ]);
    return { now: client.now(), dash, pending, bookings, card, charger, live, session };
  }, []);

  const silent =
    data?.session === undefined ? undefined : silentMinutes(data.session.lastSeenAt, data.now);
  const light = silent === undefined ? lightFor(data?.card?.pill) : "offline";
  const lit = lightOf(light);
  const glow = useBreath(data === undefined ? undefined : lit);

  // Readings arrive every minute or so: refresh the live figures.
  useEffect(() => {
    const timer = setInterval(reload, 30_000);
    return () => {
      clearInterval(timer);
    };
  }, [reload]);

  if (data === undefined)
    return (
      <Screen black testID="screen-host-home">
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  const { now, dash, pending, bookings, card, charger, live, session } = data;
  const tz = dash.timezone;
  const toRate = pending.find((p) => p.side === "host");
  const name = streetOf(charger?.address ?? null) ?? "Your charger";
  const offline = card?.pill === "offline";
  const finish = charger?.finish ?? "white";

  return (
    <Screen black testID="screen-host-home">
      {lit === undefined ? null : <Wash light={lit} strength={glow} />}
      <View style={styles.top}>
        <Tap
          accessibilityRole="button"
          accessibilityLabel={`${name}. Switch charger`}
          testID="Switch charger"
          onPress={() => {
            setChooser(true);
          }}
          style={styles.name}
        >
          <T v="xl" numberOfLines={1} style={styles.shrink}>
            {name}
          </T>
          <Icon name="chevronDown" size={22} color={color.fg2} />
        </Tap>
        <StateLine pill={card?.pill} kw={session?.kw ?? null} silent={silent !== undefined} />
      </View>

      <View style={[styles.hero, (silent !== undefined || offline) && styles.dimmed]}>
        {lit === undefined ? <Pool /> : null}
        <ScaledZappi model="v2" finish={finish} state={light} width={212} lamp={glow} />
      </View>

      {silent !== undefined || offline ? (
        <View style={styles.fault}>
          <SilentNotice
            minutes={silent ?? silentMinutes(card?.lastHeartbeatAt ?? null, now)}
            onCheck={reload}
          />
        </View>
      ) : card?.pill === "faulted" ? (
        <View style={styles.fault}>
          <Notice tone="bad" title="Your Zappi reports a fault">
            Its display says what is wrong.
          </Notice>
        </View>
      ) : null}

      <Actions>
        <ActionCircle
          icon="moon"
          label="Tonight"
          onPress={() => {
            router.push("/host/tonight");
          }}
        />
        <ActionCircle
          icon="sliders"
          label="Settings"
          onPress={() => {
            router.push("/host/settings");
          }}
        />
        <ActionCircle
          icon="search"
          label="Find a charger"
          onPress={() => {
            router.push("/nearby");
          }}
        />
      </Actions>

      <View style={styles.cards}>
        {dash.pendingRequests.map((request) => (
          <RequestCard
            key={request.id}
            request={request}
            booking={bookings.find((b) => b.id === request.id)}
            now={now}
            tz={tz}
          />
        ))}
        {live === undefined || session === undefined ? null : (
          <LiveCard live={live} session={session} silent={silent !== undefined} now={now} tz={tz} />
        )}
        <Group>
          {toRate === undefined ? null : (
            <Row
              lead={<RoundIcon name="star" />}
              label={`Rate ${toRate.otherFirstName}`}
              sub={`${String(Math.max(0, Math.ceil((Date.parse(toRate.reviewWindowClosesAt) - now.getTime()) / DAY)))} days left`}
              end={
                <Button
                  label="Rate"
                  kind="fill"
                  size="m"
                  accessibilityLabel={`Rate ${toRate.otherFirstName}`}
                  onPress={() => {
                    router.push(`/host/rate/${toRate.bookingId}`);
                  }}
                />
              }
            />
          )}
          <Row
            lead={<RoundIcon name="chart" />}
            label="This month"
            accessibilityLabel={`Earned this month, ${money(dash.month.earningsCents, dash.month.currency)}`}
            testID="month-earnings"
            end={
              <CountUp
                v="b"
                w="semibold"
                tone="accent"
                to={dash.month.earningsCents}
                format={(c) => money(c, dash.month.currency)}
              />
            }
            chevron
            onPress={() => {
              router.navigate("/host/earnings");
            }}
          />
        </Group>
      </View>

      <HomeSwitch current="host" />

      <Sheet
        open={chooser}
        onClose={() => {
          setChooser(false);
        }}
        title="Your chargers"
        testID="sheet-chargers"
      >
        <Card style={styles.chargers}>
          <RadioList
            options={[
              {
                key: "current",
                label: name,
                sub:
                  charger === undefined || charger.pricePerHourCents === null
                    ? (charger?.model ?? "Zappi")
                    : `${charger.model} · ${perHour(charger.pricePerHourCents, charger.currency)}`,
                lead: <Zappi model="v2" finish={finish} state={light} size="sm" />,
              },
            ]}
            value="current"
            onChange={() => {
              setChooser(false);
            }}
          />
        </Card>
        <Gap size={8} />
        <Button
          label="Add a charger"
          kind="fill"
          icon="plus"
          onPress={() => {
            setChooser(false);
            router.push("/host/connect");
          }}
        />
      </Sheet>
    </Screen>
  );
}

/** What the charger is doing now, under its name. */
function StateLine({
  pill,
  kw,
  silent,
}: {
  readonly pill: ChargerPill | undefined;
  readonly kw: number | null;
  readonly silent: boolean;
}) {
  const [word, tone, tail] = stateOf(pill, kw, silent);
  return (
    <T v="s" testID="host-state">
      <Span tone={tone} w="medium">
        {word}
      </Span>
      {tail === "" ? "" : ` · ${tail}`}
    </T>
  );
}

function stateOf(
  pill: ChargerPill | undefined,
  kw: number | null,
  silent: boolean,
): readonly [word: string, tone: Tone, tail: string] {
  if (silent) return [pill === "charging" ? "Last known: charging" : "Not heard from", "fg2", ""];
  switch (pill) {
    case "charging":
      return ["Charging", "busy", kw === null ? "" : `${kw.toFixed(1)} kW`];
    case "faulted":
      return ["Fault", "bad", ""];
    case "offline":
      return ["Offline", "fg2", ""];
    case "onboarding":
      return ["Connecting", "fg2", ""];
    case "locked":
    case "online":
    case undefined:
      return ["Available", "accent", "locked until the next booking"];
  }
}

/** A driver waits for an answer: who, when, what it brings in, and the way to answer. */
function RequestCard({
  request,
  booking,
  now,
  tz,
}: {
  readonly request: Item;
  /** The same request with the time it was made, which sets when it lapses. */
  readonly booking: Booking | undefined;
  readonly now: Date;
  readonly tz: string;
}) {
  const start = new Date(request.start);
  const by =
    booking === undefined ? undefined : requestExpiresAt(new Date(booking.createdAt), start);
  const name = request.driverFirstName;
  return (
    <Card padded style={styles.request}>
      <View style={styles.line}>
        <Avatar name={name} />
        <View style={styles.flex}>
          <T v="b" w="semibold">
            {name} wants to book
          </T>
          <T v="s">{`${dayLabel(start, tz)} · ${rangeLabel(start, new Date(request.end), tz)}`}</T>
        </View>
      </View>
      <View style={styles.line}>
        <View style={styles.flex}>
          <T v="h" num>
            {money(toHostCents(request.quotedAmountCents), request.currency)} to you
          </T>
          {by === undefined ? null : <T v="xs">{answerBy(by, now, tz)}</T>}
        </View>
        <Button
          label="Review"
          size="m"
          accessibilityLabel={`Review ${name}'s request`}
          testID={`request-${name}`}
          onPress={() => {
            router.push(`/host/request/${request.id}`);
          }}
        />
      </View>
    </Card>
  );
}

/** Tonight's session: who, how much so far, and how far along the booking is. */
function LiveCard({
  live,
  session,
  silent,
  now,
  tz,
}: {
  readonly live: Item;
  readonly session: SessionState;
  readonly silent: boolean;
  readonly now: Date;
  readonly tz: string;
}) {
  const start = new Date(live.start);
  const end = new Date(live.end);
  const kwh = `${(session.kwh ?? 0).toFixed(1)} kWh`;
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={`${live.driverFirstName}, booked until ${timeLabel(end, tz)}, ${kwh}`}
      testID={`live-${live.driverFirstName}`}
      onPress={() => {
        router.push("/host/tonight");
      }}
    >
      <Card padded style={styles.live}>
        <View style={styles.line}>
          <Avatar name={live.driverFirstName} />
          <View style={styles.flex}>
            <T v="b" w="semibold">
              {live.driverFirstName}
            </T>
            <T v="s" num>
              {silent ? `Last known: ${kwh}` : `${kwh} so far`}
            </T>
          </View>
          <Icon name="chevron" size={18} color={color.fg3} />
        </View>
        <BookingProgress
          start={start}
          end={end}
          now={now}
          tz={tz}
          live={!silent && live.status === "active"}
        />
      </Card>
    </Tap>
  );
}

/** A faint pool of grey light under a charger whose own light is off. */
function Pool() {
  // Gradient ids are global on the web, so each drawing needs its own.
  const gradient = useId().replace(/\W/g, "");
  return (
    <Svg width={220} height={36} style={styles.pool}>
      <Defs>
        <RadialGradient id={gradient} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={color.fg} stopOpacity={0.07} />
          <Stop offset="1" stopColor={color.fg} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={110} cy={18} rx={110} ry={18} fill={`url(#${gradient})`} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  top: { paddingTop: 12, paddingHorizontal: pad },
  name: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  // Below the name and the state line, so that its light falls behind them.
  hero: { height: 296, alignItems: "center", justifyContent: "center", zIndex: -1 },
  pool: { position: "absolute", bottom: 0 },
  dimmed: { opacity: 0.5 },
  fault: { paddingTop: 4, paddingBottom: 24 },
  // On a sheet, which has the page margin already.
  chargers: { marginHorizontal: 0, paddingHorizontal: 20 },
  cards: { gap: 12 },
  line: { flexDirection: "row", alignItems: "center", gap: 16 },
  request: { gap: 18, borderColor: color.outline },
  live: { gap: 18 },
});
