import { type ChargerPill, requestExpiresAt } from "@nd/domain";
import { router } from "expo-router";
import { useEffect, useId, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";

import { useData } from "../../data/DataProvider.tsx";
import { nightFrom } from "../../data/select.ts";
import { money, rangeLabel, timeLabel, weekdayLong } from "../../lib/format.ts";
import { color, font, pad } from "../../theme/tokens.ts";
import { Avatar, Prompt, SectionHeading } from "../../ui/Bits.tsx";
import { CountUp } from "../../ui/CountUp.tsx";
import { Icon } from "../../ui/Icon.tsx";
import type { IconName } from "../../ui/icons.ts";
import { lightOf, useBreath, Wash } from "../../ui/Lamp.tsx";
import { Group, Row } from "../../ui/List.tsx";
import { LoadFailed } from "../../ui/LoadFailed.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Sheet } from "../../ui/Sheet.tsx";
import { T } from "../../ui/T.tsx";
import { Tap } from "../../ui/Tap.tsx";
import { IconButton } from "../../ui/TopBar.tsx";
import { Zappi } from "../../ui/Zappi.tsx";
import { streetOf } from "../journey2/booking-view.ts";
import { ScaledZappi } from "../journey2/ScaledZappi.tsx";
import { lightFor } from "../journey3/host.tsx";
import { MapCard, NearbyGroup, SeeAll } from "../nearby.tsx";
import { useSearchCentre } from "../useSearchCentre.ts";
import { HomeSwitch } from "./HomeSwitch.tsx";

const DAY = 86_400_000;

/** The host's home: their charger, tonight's session, requests, earnings and chargers nearby. */
export function HostHome() {
  const centre = useSearchCentre();
  const [chooser, setChooser] = useState(false);
  const { data, error, reload } = useData(
    async (client) => {
      const now = client.now();
      const night = nightFrom(now);
      const [dash, { pending }, bookings, nearby] = await Promise.all([
        client.hostDashboard(),
        client.pendingReviews(),
        client.hostBookings(),
        client.searchChargers({
          lat: centre.lat,
          lng: centre.lng,
          from: night.start.toISOString(),
          to: night.end.toISOString(),
        }),
      ]);
      const card = dash.chargers[0];
      const charger = card === undefined ? undefined : await client.hostCharger(card.id);
      const live = dash.tonight.find((b) => b.status === "active" || b.status === "arrived");
      const session = live === undefined ? undefined : await client.session(live.id);
      return { now, dash, pending, bookings, nearby, card, charger, live, session };
    },
    [centre],
  );

  const glow = useBreath(data === undefined ? undefined : lightOf(lightFor(data.card?.pill)));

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
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  const { now, dash, pending, bookings, nearby, card, charger, live, session } = data;
  const tz = dash.timezone;
  const pill: ChargerPill | undefined = card?.pill;
  const request = dash.pendingRequests[0];
  const requestBooking =
    request === undefined ? undefined : bookings.find((b) => b.id === request.id);
  const answerBy =
    request === undefined || requestBooking === undefined
      ? undefined
      : requestExpiresAt(new Date(requestBooking.createdAt), new Date(request.start));
  const toRate = pending.find((p) => p.side === "host");
  const upcoming = bookings.filter(
    (b) => b.status === "confirmed" && Date.parse(b.start) > now.getTime(),
  ).length;
  const requests = dash.pendingRequests.length;
  const name = streetOf(charger?.address ?? null) ?? "Your charger";
  const light = lightFor(pill);
  const lit = lightOf(light);

  return (
    <Screen black testID="screen-host-home">
      {lit === undefined ? null : <Wash light={lit} strength={glow} />}
      <View style={styles.topbar}>
        <Tap
          accessibilityRole="button"
          accessibilityLabel={`${name}. Switch charger`}
          testID="Switch charger"
          onPress={() => {
            setChooser(true);
          }}
          style={styles.cName}
        >
          <T v="xl" size={30} numberOfLines={1}>
            {name}
          </T>
          <Icon name="chevronDown" size={22} color={color.fg2} />
        </Tap>
        <IconButton
          icon="user"
          label="Account"
          onPress={() => {
            router.push("/account");
          }}
        />
      </View>
      <StateLine
        pill={pill}
        driver={live?.driverFirstName}
        until={live === undefined ? undefined : timeLabel(new Date(live.end), tz)}
      />

      <View style={styles.hero}>
        {lit === undefined ? <Pool /> : null}
        <ScaledZappi
          model="v2"
          finish={charger?.finish ?? "white"}
          state={light}
          width={260}
          lamp={glow}
        />
      </View>

      <View style={styles.actions}>
        <Action
          icon="moon"
          label="Tonight"
          onPress={() => {
            router.push("/host/tonight");
          }}
        />
        <Action
          icon="inbox"
          label="Requests"
          badge={requests}
          disabled={request === undefined}
          onPress={() => {
            if (request !== undefined) router.push(`/host/request/${request.id}`);
          }}
        />
        <Action
          icon="euro"
          label="Price"
          onPress={() => {
            router.push("/host/settings");
          }}
        />
        <Action
          icon="sliders"
          label="Settings"
          onPress={() => {
            router.push("/host/settings");
          }}
        />
      </View>

      {live === undefined && request === undefined ? null : (
        <Group>
          {live === undefined ? null : (
            <Row
              testID={`live-${live.driverFirstName}`}
              accessibilityLabel={`${live.driverFirstName}, charging until ${timeLabel(new Date(live.end), tz)}`}
              onPress={() => {
                router.push("/host/tonight");
              }}
              lead={<Avatar name={live.driverFirstName} />}
              label={live.driverFirstName}
              sub={
                session?.status === "charging" || session?.status === "suspended_ev"
                  ? `Charging until ${timeLabel(new Date(live.end), tz)}`
                  : `Booked until ${timeLabel(new Date(live.end), tz)}`
              }
              end={
                <View style={styles.end}>
                  <T num style={styles.endB}>
                    {(session?.kwh ?? 0).toFixed(1)} kWh
                  </T>
                  <T style={styles.endS}>{(session?.kw ?? 0).toFixed(1)} kW now</T>
                </View>
              }
            />
          )}
          {request === undefined ? null : (
            <Row
              testID={`request-${request.driverFirstName}`}
              onPress={() => {
                router.push(`/host/request/${request.id}`);
              }}
              lead={<Avatar name={request.driverFirstName} />}
              label={`${request.driverFirstName} wants ${weekdayLong(new Date(request.start), tz).slice(0, 3)} night`}
              sub={`${rangeLabel(new Date(request.start), new Date(request.end), tz)} · ${money(request.quotedAmountCents, request.currency)}`}
              sub2={
                answerBy === undefined
                  ? undefined
                  : `Answer by ${weekdayLong(answerBy, tz).slice(0, 3)} ${timeLabel(answerBy, tz)}`
              }
              chevron
            />
          )}
        </Group>
      )}

      {toRate === undefined ? null : (
        <Prompt
          icon="star"
          title={`Rate ${toRate.otherFirstName}'s stay on ${weekdayLong(new Date(toRate.start), tz)}`}
          sub={`${String(Math.max(0, Math.ceil((Date.parse(toRate.reviewWindowClosesAt) - now.getTime()) / DAY)))} days left to rate`}
          action="Rate"
          onPress={() => {
            router.push(`/host/rate/${toRate.bookingId}`);
          }}
        />
      )}

      <View style={styles.plain}>
        <Row
          plain
          icon="calendar"
          label="Bookings"
          sub={`${String(requests)} request${requests === 1 ? "" : "s"} · ${String(upcoming)} upcoming`}
          chevron
          onPress={() => {
            router.push("/bookings");
          }}
        />
        <Row
          plain
          icon="chart"
          label="Earnings"
          accessibilityLabel={`Earnings, ${money(dash.month.earningsCents, dash.month.currency)} this month`}
          sub={
            <T style={styles.earningsSub}>
              <CountUp
                to={dash.month.earningsCents}
                format={(c) => money(c, dash.month.currency)}
                style={[styles.earningsSub, styles.earned]}
              />
              {" this month"}
            </T>
          }
          chevron
          onPress={() => {
            router.push("/host/earnings");
          }}
        />
      </View>

      <SectionHeading title="Chargers nearby" note="Free tonight" lit />
      <MapCard chargers={nearby} />
      <NearbyGroup chargers={nearby.slice(0, 3)} />
      <SeeAll />

      <View style={[styles.plain, { marginTop: 24 }]}>
        <Row
          plain
          icon="help"
          label="Help"
          chevron
          onPress={() => {
            router.push("/help");
          }}
        />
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
        <View style={styles.opts}>
          <Tap
            spring={false}
            accessibilityRole="radio"
            accessibilityState={{ checked: true }}
            testID={`charger-option-${name}`}
            onPress={() => {
              setChooser(false);
            }}
            style={styles.opt}
          >
            <Zappi model="v2" finish={charger?.finish ?? "white"} state={light} size="sm" />
            <View style={styles.flex}>
              <T style={styles.optT}>{name}</T>
              <T style={styles.optS}>
                {charger?.model ?? "Zappi"} · <PillText pill={pill} />
              </T>
            </View>
            <Icon name="check" color={color.fg} />
          </Tap>
          <Tap
            spring={false}
            accessibilityRole="button"
            testID="Add a charger"
            onPress={() => {
              setChooser(false);
              router.push("/host/connect");
            }}
            style={styles.opt}
          >
            <Icon name="plus" color={color.fg2} />
            <T style={styles.optT}>Add a charger</T>
          </Tap>
        </View>
      </Sheet>
    </Screen>
  );
}

function PillText({ pill }: { readonly pill: ChargerPill | undefined }) {
  switch (pill) {
    case "charging":
      return <T style={{ color: color.busy }}>Charging</T>;
    case "faulted":
      return <T style={{ color: color.bad }}>Fault</T>;
    case "offline":
      return <T style={{ color: color.fg2 }}>Offline</T>;
    case "onboarding":
      return <T style={{ color: color.fg2 }}>Connecting</T>;
    case "locked":
    case "online":
    case undefined:
      return <T style={{ color: color.accent }}>Available</T>;
  }
}

function StateLine({
  pill,
  driver,
  until,
}: {
  readonly pill: ChargerPill | undefined;
  readonly driver: string | undefined;
  readonly until: string | undefined;
}) {
  const tail =
    pill === "charging" && driver !== undefined && until !== undefined
      ? ` · ${driver} until ${until}`
      : pill === "locked" || pill === "online" || pill === undefined
        ? " · locked until the next booking"
        : "";
  return (
    <T style={styles.state} testID="host-state">
      <PillText pill={pill} />
      {tail}
    </T>
  );
}

/** The charger stands on a faint pool of its own light. */
/** A faint pool of grey light under a charger whose own light is off. */
function Pool() {
  // Gradient ids are global on the web, so each drawing needs its own.
  const gradient = useId().replace(/\W/g, "");
  return (
    <Svg width={220} height={36} style={styles.pool}>
      <Defs>
        <RadialGradient id={gradient} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="rgba(255,255,255,0.07)" stopOpacity={1} />
          <Stop offset="1" stopColor="rgba(255,255,255,0.07)" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={110} cy={18} rx={110} ry={18} fill={`url(#${gradient})`} />
    </Svg>
  );
}

function Action({
  icon,
  label,
  onPress,
  badge = 0,
  disabled = false,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly badge?: number;
  readonly disabled?: boolean;
}) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={badge > 0 ? `${label}, ${String(badge)} waiting` : label}
      accessibilityState={{ disabled }}
      testID={`action-${label}`}
      onPress={onPress}
      style={styles.action}
    >
      <View style={styles.ring}>
        <Icon name={icon} color={disabled ? color.fg3 : color.fg} />
        {badge > 0 ? (
          <View style={styles.badge}>
            <T style={styles.badgeT}>{badge}</T>
          </View>
        ) : null}
      </View>
      <T style={[styles.actionT, disabled && { color: color.fg3 }]}>{label}</T>
    </Tap>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  earningsSub: {
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 20,
    color: color.fg2,
    marginTop: 2,
  },
  earned: { color: color.accent, marginTop: 0 },
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
    paddingLeft: pad,
    paddingRight: 16,
    minHeight: 56,
  },
  cName: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, flexShrink: 1 },
  state: {
    paddingHorizontal: pad,
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 21,
    color: color.fg2,
  },
  // Below the name and the state line, so that its light falls behind them.
  hero: { height: 350, alignItems: "center", justifyContent: "center", zIndex: -1 },
  pool: { position: "absolute", bottom: 6 },
  actions: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingTop: 8,
    paddingHorizontal: 12,
    paddingBottom: 20,
  },
  action: { alignItems: "center", gap: 8, minWidth: 72, minHeight: 44 },
  ring: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: color.bg2,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 2,
    right: 2,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: color.fg,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeT: { fontFamily: font.bold, fontSize: 12, color: "#000000" },
  actionT: { fontFamily: font.regular, fontSize: 12, color: color.fg2 },
  end: { alignItems: "flex-end" },
  endB: { fontFamily: font.semibold, fontSize: 19, letterSpacing: -0.2, color: color.fg },
  endS: { fontFamily: font.regular, fontSize: 13, color: color.fg2 },
  plain: { marginTop: 12 },
  opts: { marginHorizontal: -pad, marginBottom: 16, borderTopWidth: 1, borderTopColor: color.line },
  opt: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    minHeight: 60,
    paddingVertical: 10,
    paddingHorizontal: pad,
    borderBottomWidth: 1,
    borderBottomColor: color.line,
  },
  optT: { fontFamily: font.regular, fontSize: 17, color: color.fg },
  optS: { fontFamily: font.regular, fontSize: 14, color: color.fg2 },
});
