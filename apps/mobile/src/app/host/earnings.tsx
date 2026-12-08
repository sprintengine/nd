import type { Booking } from "@nd/domain";
import { router } from "expo-router";
import { type ReactNode, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { G, Line, Path, Rect, Text as SvgText } from "react-native-svg";

import { useData } from "../../data/DataProvider.tsx";
import { cardFeeCents, toHostCents } from "../../features/journey3/host.tsx";
import {
  dateLabel,
  dayLabel,
  hoursLabel,
  money,
  monthLong,
  steadyFigure,
  wallClock,
} from "../../lib/format.ts";
import { glow } from "../../theme/motion.ts";
import { color, font, pad, radius } from "../../theme/tokens.ts";
import { SectionLabel } from "../../ui/Bits.tsx";
import { CountUp, useCountUp } from "../../ui/CountUp.tsx";
import { Group, Row } from "../../ui/List.tsx";
import { LoadFailed } from "../../ui/LoadFailed.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { T } from "../../ui/T.tsx";
import { TopBar } from "../../ui/TopBar.tsx";

interface Week {
  readonly start: string;
  readonly earningsCents: number;
  readonly sessions: number;
}

/** A YYYY-MM-DD day as a date at midday UTC, safe to label in any European zone. */
const day = (iso: string) => new Date(`${iso}T12:00:00Z`);

/** What the host earned: this month's totals, eight weeks, and the month's bookings. */
export default function Earnings() {
  const { data, error, reload } = useData(async (c) => {
    const [dash, bookings] = await Promise.all([c.hostDashboard(), c.hostBookings()]);
    return { now: c.now(), dash, bookings };
  }, []);

  if (data === undefined)
    return (
      <Screen testID="screen-earnings">
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  const { now, dash, bookings } = data;
  const tz = dash.timezone;
  const m = dash.month;
  const month = monthLong(now, tz);
  const here = wallClock(now, tz);
  const inMonth = (b: Booking) => {
    const w = wallClock(new Date(b.start), tz);
    return w.year === here.year && w.month === here.month;
  };
  const live = bookings.find((b) => b.status === "active" || b.status === "arrived");
  const rows = bookings
    .filter(
      (b) =>
        inMonth(b) &&
        (b.status === "completed" ||
          b.status === "no_show" ||
          (b.status === "cancelled" && b.cancelledBy === "system")),
    )
    .reverse();

  return (
    <Screen testID="screen-earnings">
      <TopBar title="Earnings" />
      <View style={styles.headline}>
        <T v="s">To you in {month}</T>
        <Headline cents={m.earningsCents} currency={m.currency} />
        <T v="s" style={styles.hSub}>
          {m.sessions} paid booking{m.sessions === 1 ? "" : "s"}
          {live === undefined ? "" : " · tonight’s added when it ends"}
        </T>
      </View>

      <View style={styles.totals}>
        <Total k="Paid by drivers" v={money(m.grossCents, m.currency)} />
        <Total k="Stripe card fees" v={money(-m.cardFeeCents, m.currency)} />
        <Total
          k="To you"
          v={
            <CountUp
              to={m.earningsCents}
              format={(c) => money(c, m.currency)}
              delay={300}
              style={[styles.v, styles.strong, styles.earned]}
            />
          }
          strong
        />
        <Total k="Paid bookings" v={String(m.sessions)} />
        <Total k="Energy delivered" v={`${m.kwh.toFixed(1)} kWh`} last />
      </View>

      <SectionLabel title="Last eight weeks" />
      <WeekChart weeks={dash.weeks} currency={m.currency} />

      <SectionLabel title={`${month}’s bookings`} />
      <Group>
        {live === undefined ? null : (
          <Row
            testID="earnings-tonight"
            label={`Tonight · ${live.driverFirstName ?? ""}`}
            labelSize={17}
            sub="Charging now · added when the session ends"
            end={<T style={styles.busy}>In progress</T>}
            chevron
            onPress={() => {
              router.push("/host/tonight");
            }}
          />
        )}
        {rows.map((b) => (
          <Row
            key={b.id}
            label={`${dayLabel(new Date(b.start), tz)} · ${b.driverFirstName ?? ""}`}
            labelSize={17}
            sub={
              <T num style={styles.sub}>
                {subFor(b)}
              </T>
            }
            end={
              <T num style={styles.endV}>
                {money(
                  b.payment?.status === "paid" ? toHostCents(b.quotedAmountCents) : 0,
                  b.currency,
                )}
              </T>
            }
          />
        ))}
      </Group>
      <T style={styles.note}>
        Drivers pay for the hours they book, charged after each session; a no-show is charged in
        full. Stripe’s card fee of 1.5% + €0.25 comes out of each payment, and NightDock takes no
        fee. kWh is for your information.
      </T>
    </Screen>
  );
}

/**
 * What the host earned this month, large and green, counting up once from
 * nothing. Green is for money earned. The whole euros keep the width of the
 * final figure while they count, so the cents beside them stay put.
 */
function Headline({
  cents,
  currency,
}: {
  readonly cents: number;
  readonly currency: "EUR" | "GBP";
}) {
  const now = useCountUp(cents, 150);
  const split = (c: number) => {
    const [whole = "", part = ""] = money(c, currency).split(".");
    return { whole, part };
  };
  const final = split(cents);
  const shown = split(now);
  return (
    <View style={styles.bigRow} accessible accessibilityLabel={money(cents, currency)}>
      <T num v="big" style={styles.earnedBig}>
        {steadyFigure(shown.whole, final.whole)}
      </T>
      <T num style={styles.cents}>
        .{shown.part}
      </T>
    </View>
  );
}

function subFor(b: Booking): string {
  const hours = hoursLabel(Math.round((Date.parse(b.end) - Date.parse(b.start)) / 60_000));
  if (b.status === "cancelled") return "Charger didn’t start · hold released";
  if (b.status === "no_show") return `${hours} · no-show, charged in full`;
  return `${hours} · paid ${money(b.quotedAmountCents, b.currency)} · fee ${money(cardFeeCents(b.quotedAmountCents), b.currency)}`;
}

function Total({
  k,
  v,
  strong = false,
  last = false,
}: {
  readonly k: string;
  readonly v: ReactNode;
  readonly strong?: boolean;
  readonly last?: boolean;
}) {
  return (
    <View style={[styles.kv, last && styles.kvLast]}>
      <T style={[styles.k, strong && styles.strong]}>{k}</T>
      {typeof v === "string" ? (
        <T num style={[styles.v, strong && styles.strong]}>
          {v}
        </T>
      ) : (
        v
      )}
    </View>
  );
}

const W = 326;
const H = 150;
const L = 34;
const R = 4;
const BASE = 120;
const TOP = 10;

/** Earnings per week, Monday to Sunday; the last bar is this week so far. Tap a bar for its total. */
function WeekChart({
  weeks,
  currency,
}: {
  readonly weeks: readonly Week[];
  readonly currency: "EUR" | "GBP";
}) {
  const [sel, setSel] = useState<number | undefined>();
  const { width } = useWindowDimensions();
  const chartWidth = width - 32 - 32;
  const top = Math.max(
    6000,
    Math.ceil(Math.max(...weeks.map((w) => w.earningsCents)) / 3000) * 3000,
  );
  const y = (v: number) => BASE - (v / top) * (BASE - TOP);
  const slot = (W - L - R) / weeks.length;
  const bw = Math.min(26, slot - 10);
  const picked = sel === undefined ? undefined : weeks[sel];
  const last = weeks.length - 1;
  const label = (i: number, w: Week) =>
    i === last ? "This week so far" : `Week of ${dateLabel(day(w.start))}`;

  return (
    <View style={styles.chart}>
      <View style={styles.chartHd}>
        {picked === undefined || sel === undefined ? (
          <>
            <T style={styles.hd}>To you each week</T>
            <T style={styles.hd}>Tap a week</T>
          </>
        ) : (
          <>
            <T style={styles.hd}>
              {label(sel, picked)} · {picked.sessions}{" "}
              {picked.sessions === 1 ? "session" : "sessions"}
            </T>
            <T num style={styles.hdB}>
              {money(picked.earningsCents, currency)}
            </T>
          </>
        )}
      </View>
      <Svg
        width={chartWidth}
        height={(chartWidth * H) / W}
        viewBox={`0 0 ${String(W)} ${String(H)}`}
        style={styles.svg}
      >
        {[0, top / 2, top].map((v) => (
          <Line
            key={`g${String(v)}`}
            x1={L}
            x2={W - R}
            y1={y(v) + 0.5}
            y2={y(v) + 0.5}
            stroke={v === 0 ? "#4a4c51" : "#34363b"}
            strokeWidth={1}
          />
        ))}
        {[0, top / 2, top].map((v) => (
          <G key={`t${String(v)}`} transform={`translate(${String(L - 8)} ${String(y(v) + 4)})`}>
            <SvgText textAnchor="end" fill={color.fg2} fontSize={11.5} fontFamily={font.regular}>
              {`${currency === "EUR" ? "€" : "£"}${String(v / 100)}`}
            </SvgText>
          </G>
        ))}
        {weeks.map((w, i) => {
          const x = L + i * slot + (slot - bw) / 2;
          const h = Math.max(2, BASE - y(w.earningsCents));
          const r = Math.min(4, h);
          const d = `M${String(x)} ${String(BASE)}V${String(BASE - h + r)}a${String(r)} ${String(r)} 0 0 1 ${String(r)} -${String(r)}h${String(bw - 2 * r)}a${String(r)} ${String(r)} 0 0 1 ${String(r)} ${String(r)}V${String(BASE)}z`;
          // Green, as money earned: this week full, the weeks before it softer.
          const opacity = sel === undefined ? (i === last ? 1 : 0.42) : i === sel ? 1 : 0.2;
          return <Path key={w.start} d={d} fill={color.accent} fillOpacity={opacity} />;
        })}
        {weeks.map((w, i) =>
          i % 2 === 1 || i === last ? (
            <G
              key={`l${w.start}`}
              transform={`translate(${String(L + i * slot + slot / 2)} ${String(H - 8)})`}
            >
              <SvgText
                textAnchor="middle"
                fill={color.fg2}
                fontSize={11.5}
                fontFamily={font.regular}
              >
                {i === last ? "This wk" : dateLabel(day(w.start))}
              </SvgText>
            </G>
          ) : null,
        )}
        {weeks.map((w, i) => (
          <G key={`h${w.start}`} transform={`translate(${String(L + i * slot)} 0)`}>
            <Rect
              width={slot}
              height={H}
              fill="transparent"
              onPress={() => {
                setSel(sel === i ? undefined : i);
              }}
              accessibilityLabel={`${label(i, w)}: ${money(w.earningsCents, currency)}`}
              testID={`week-${String(i)}`}
            />
          </G>
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  headline: { paddingTop: 12, paddingBottom: 4, paddingHorizontal: pad },
  bigRow: { flexDirection: "row", alignItems: "baseline", marginTop: 6 },
  earnedBig: {
    color: color.accent,
    textShadowColor: glow("green", 0.35),
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 14,
  },
  cents: {
    fontFamily: font.semibold,
    fontSize: 28,
    letterSpacing: -0.3,
    color: color.accent,
    opacity: 0.7,
    marginLeft: 2,
  },
  hSub: { marginTop: 8 },
  totals: {
    marginTop: 20,
    marginHorizontal: 16,
    paddingVertical: 4,
    paddingHorizontal: 20,
    borderRadius: radius.m,
    backgroundColor: color.card,
  },
  kv: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: color.line,
  },
  kvLast: { borderBottomWidth: 0 },
  k: { fontFamily: font.regular, fontSize: 16, color: color.fg2 },
  v: { fontFamily: font.regular, fontSize: 16, color: color.fg },
  strong: { fontFamily: font.semibold, color: color.fg },
  earned: { color: color.accent },
  chart: {
    marginTop: 12,
    marginHorizontal: 16,
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderRadius: radius.m,
    backgroundColor: color.card,
  },
  chartHd: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: 12,
    minHeight: 22,
  },
  hd: { fontFamily: font.regular, fontSize: 15, color: color.fg2, flexShrink: 1 },
  hdB: { fontFamily: font.semibold, fontSize: 15, color: color.fg },
  svg: { marginTop: 10 },
  sub: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: color.fg2, marginTop: 2 },
  endV: { fontFamily: font.medium, fontSize: 17, color: color.fg },
  busy: { fontFamily: font.regular, fontSize: 15, color: color.busy },
  note: {
    paddingTop: 12,
    paddingHorizontal: pad,
    fontFamily: font.regular,
    fontSize: 13,
    lineHeight: 19.5,
    color: color.fg3,
  },
});
