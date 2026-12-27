import type { Booking } from "@nd/domain";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { useData } from "../../../data/DataProvider.tsx";
import { ScaledZappi } from "../../../features/journey2/ScaledZappi.tsx";
import { BookingDetails, PastBookingRow, toHostCents } from "../../../features/journey3/host.tsx";
import { dateLabel, money, monthLong, steadyFigure, wallClock } from "../../../lib/format.ts";
import { color, pad, radius } from "../../../theme/tokens.ts";
import { Avatar, Gap, SectionHeading } from "../../../ui/Bits.tsx";
import { Button } from "../../../ui/Button.tsx";
import { useCountUp } from "../../../ui/CountUp.tsx";
import { Card, Group, KV, Row, RowValue } from "../../../ui/List.tsx";
import { LoadState } from "../../../ui/LoadState.tsx";
import { Outcome } from "../../../ui/Outcome.tsx";
import { Screen } from "../../../ui/Screen.tsx";
import { Sheet } from "../../../ui/Sheet.tsx";
import { T } from "../../../ui/T.tsx";
import { Tap } from "../../../ui/Tap.tsx";
import { TabTitle } from "../../../ui/TopBar.tsx";

interface Week {
  readonly start: string;
  readonly earningsCents: number;
  readonly sessions: number;
}

type Currency = "EUR" | "GBP";

/** How many of the month's bookings show here; the Bookings tab has them all. */
const LATEST = 5;

/** A YYYY-MM-DD day as a date at midday UTC, safe to label in any European zone. */
const day = (iso: string) => new Date(`${iso}T12:00:00Z`);

const plural = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? "" : "s"}`;

/** What the host earned: this month's total, eight weeks, how it adds up, and the latest bookings. */
export default function Earnings() {
  const [shown, setShown] = useState<Booking | undefined>();
  const [open, setOpen] = useState(false);
  const { data, error, reload } = useData(async (c) => {
    if (!(await c.me()).isHost) return "guest" as const;
    const [dash, bookings] = await Promise.all([c.hostDashboard(), c.hostBookings()]);
    return { now: c.now(), dash, bookings };
  }, []);

  if (data === undefined)
    return (
      <Screen testID="screen-earnings">
        <TabTitle title="Earnings" />
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  if (data === "guest")
    return (
      <Screen testID="screen-earnings">
        <TabTitle title="Earnings" />
        <Gap size={48} />
        <Outcome
          art={<ScaledZappi model="v2" finish="white" state="available" width={150} />}
          title="Earn from your charger"
          text="Share your Zappi while it sits idle, and see what it brings in here."
        >
          <Button
            label="Share your charger"
            style={styles.way}
            onPress={() => {
              router.push("/host/connect");
            }}
          />
        </Outcome>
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

  if (live === undefined && rows.length === 0 && dash.weeks.every((w) => w.earningsCents === 0))
    return (
      <Screen testID="screen-earnings">
        <TabTitle title="Earnings" />
        <Gap size={64} />
        <Outcome
          icon="chart"
          title="Nothing earned yet"
          text="Your first booking shows here once it has been paid."
        />
      </Screen>
    );

  return (
    <Screen testID="screen-earnings">
      <TabTitle title="Earnings" />
      <View style={styles.headline}>
        <T v="s">{month}</T>
        <Headline cents={m.earningsCents} currency={m.currency} />
        <T v="s" num>
          {plural(m.sessions, "booking")} · {m.kwh.toFixed(1)} kWh
        </T>
      </View>

      <Gap />
      <WeekChart weeks={dash.weeks} currency={m.currency} />

      <Gap size={12} />
      <Card padded>
        <KV k="Paid by drivers" v={money(m.grossCents, m.currency)} />
        <KV k="Card fees" v={money(-m.cardFeeCents, m.currency)} />
        <KV total k="To you" v={money(m.earningsCents, m.currency)} />
      </Card>
      <T v="xs" style={styles.note}>
        Card fee is 1.5% + {money(25, m.currency)} each. No NightDock fee.
      </T>

      {live === undefined && rows.length === 0 ? null : (
        <>
          <SectionHeading
            title="Latest bookings"
            action="See all"
            onAction={() => {
              router.navigate("/bookings");
            }}
          />
          <Group>
            {live === undefined ? null : (
              <Row
                testID="earnings-tonight"
                lead={<Avatar name={live.driverFirstName ?? "?"} />}
                label={live.driverFirstName ?? ""}
                sub="Tonight"
                end={
                  <RowValue
                    tone="fg2"
                    value={money(toHostCents(live.quotedAmountCents), live.currency)}
                    caption="once it ends"
                  />
                }
                onPress={() => {
                  router.push("/host/tonight");
                }}
              />
            )}
            {rows.slice(0, LATEST).map((b) => (
              <PastBookingRow
                key={b.id}
                booking={b}
                onPress={() => {
                  setShown(b);
                  setOpen(true);
                }}
              />
            ))}
          </Group>
        </>
      )}

      <Sheet
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        testID="sheet-booking"
      >
        {shown === undefined ? null : <BookingDetails booking={shown} />}
        <Gap size={14} />
        <Button
          label="Done"
          kind="fill"
          onPress={() => {
            setOpen(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}

/**
 * What the host earned this month, large and green, counting up once from
 * nothing. Green is for money earned. The figure keeps the width of the final
 * one while it counts.
 */
function Headline({ cents, currency }: { readonly cents: number; readonly currency: Currency }) {
  const now = useCountUp(cents, 150);
  const final = money(cents, currency);
  return (
    <T v="display" num tone="accent" accessibilityLabel={final}>
      {steadyFigure(money(now, currency), final)}
    </T>
  );
}

/** The height of the tallest bar. */
const TALL = 112;

/**
 * Earnings per week, Monday to Sunday; the last bar is this week so far. The
 * bright bar is the one that the figure above belongs to. Tap another to see it.
 */
function WeekChart({
  weeks,
  currency,
}: {
  readonly weeks: readonly Week[];
  readonly currency: Currency;
}) {
  const last = weeks.length - 1;
  const [at, setAt] = useState(last);
  const most = Math.max(1, ...weeks.map((w) => w.earningsCents));
  const label = (i: number, w: Week) =>
    i === last ? "This week so far" : `Week of ${dateLabel(day(w.start))}`;
  const picked = weeks[at];
  if (picked === undefined) return null;

  return (
    <Card padded>
      <View style={styles.chartHead}>
        <View style={styles.flex}>
          <T v="s">{label(at, picked)}</T>
          <T v="l" num accessibilityLiveRegion="polite">
            {money(picked.earningsCents, currency)}
          </T>
        </View>
        <T v="s">{plural(picked.sessions, "booking")}</T>
      </View>
      <View style={styles.bars}>
        {weeks.map((w, i) => (
          <Tap
            key={w.start}
            spring={false}
            accessibilityRole="button"
            accessibilityState={{ selected: i === at }}
            accessibilityLabel={`${label(i, w)}: ${money(w.earningsCents, currency)}`}
            testID={`week-${String(i)}`}
            onPress={() => {
              setAt(i);
            }}
            style={styles.week}
          >
            <View
              style={[
                styles.bar,
                { height: Math.max(4, (w.earningsCents / most) * TALL) },
                i === at && styles.barOn,
              ]}
            />
          </Tap>
        ))}
      </View>
      <View style={styles.dates}>
        {weeks.map((w, i) => (
          <View key={w.start} style={[styles.date, i === last && styles.dateLast]}>
            {/* Every other week has its date, which leaves room to read them. */}
            {(last - i) % 2 === 0 ? (
              <T v="xs" center style={[styles.dateText, i === last && styles.dateTextLast]}>
                {dateLabel(day(w.start))}
              </T>
            ) : null}
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  headline: { paddingTop: 8, paddingHorizontal: pad, gap: 4 },
  way: { marginHorizontal: pad },
  note: { paddingTop: 12, paddingHorizontal: pad },
  chartHead: { flexDirection: "row", alignItems: "flex-start", gap: 16 },
  // The bars run to the card's own edge of text on both sides.
  bars: { flexDirection: "row", marginTop: 20, marginHorizontal: -4 },
  week: { flex: 1, height: TALL + 8, justifyContent: "flex-end", paddingHorizontal: 4 },
  bar: {
    borderTopLeftRadius: radius.s - 2,
    borderTopRightRadius: radius.s - 2,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    backgroundColor: color.accent,
    opacity: 0.28,
  },
  barOn: { opacity: 1 },
  dates: { flexDirection: "row", marginTop: 8, marginHorizontal: -4, height: 18 },
  date: { flex: 1, alignItems: "center" },
  // Wider than its bar, so that "29 Nov" stays on one line.
  dateText: { width: 60, marginHorizontal: -10 },
  // The last one ends with its bar, inside the card.
  dateLast: { alignItems: "flex-end", paddingRight: 4 },
  dateTextLast: { marginHorizontal: 0, textAlign: "right" },
});
