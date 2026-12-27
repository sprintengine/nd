import {
  type Booking,
  type ChargerPill,
  chargeSplit,
  DEFAULT_CARD_FEE_BPS,
  DEFAULT_CARD_FEE_FIXED_CENTS,
  type DriverStanding,
} from "@nd/domain";
import { StyleSheet, View } from "react-native";

import {
  dayLabel,
  hoursLabel,
  money,
  rangeLabel,
  sameDay,
  timeLabel,
  weekdayLong,
} from "../../lib/format.ts";
import { color, radius } from "../../theme/tokens.ts";
import { Avatar, Rating } from "../../ui/Bits.tsx";
import { Button } from "../../ui/Button.tsx";
import { ProgressBar } from "../../ui/Figures.tsx";
import { Icon } from "../../ui/Icon.tsx";
import type { IconName } from "../../ui/icons.ts";
import { KV, Row, RowValue } from "../../ui/List.tsx";
import { T } from "../../ui/T.tsx";
import type { ZappiState } from "../../ui/zappi-art.ts";
import { bookedMinutes } from "../journey2/booking-view.ts";

/** Stripe's card fee, passed on to the host; NightDock takes no fee. */
export const HOST_FEES = {
  platformFeeBps: 0,
  cardFeeBps: DEFAULT_CARD_FEE_BPS,
  cardFeeFixedCents: DEFAULT_CARD_FEE_FIXED_CENTS,
} as const;

/** The card fee on a payment of `grossCents`. */
export function cardFeeCents(grossCents: number): number {
  return grossCents === 0 ? 0 : chargeSplit(grossCents, HOST_FEES).cardFeeCents;
}

/** What reaches the host from a payment of `grossCents`. */
export function toHostCents(grossCents: number): number {
  return grossCents - cardFeeCents(grossCents);
}

/** The unit's own light for a dashboard pill. */
export function lightFor(pill: ChargerPill | undefined): ZappiState {
  switch (pill) {
    case "charging":
      return "busy";
    case "offline":
    case "onboarding":
      return "offline";
    case "faulted":
      return "fault";
    case "locked":
    case "online":
    case undefined:
      return "available";
  }
}

/** A charger that has not reported for this long reads as "not heard from". */
const SILENT_AFTER_MINUTES = 10;

/** Whole minutes since the charger last reported, once that is long enough to matter. */
export function silentMinutes(lastSeenAt: string | null, now: Date): number | undefined {
  if (lastSeenAt === null) return undefined;
  const minutes = (now.getTime() - Date.parse(lastSeenAt)) / 60_000;
  return minutes > SILENT_AFTER_MINUTES ? Math.floor(minutes) : undefined;
}

/** "Answer by 21:14 tomorrow": when a request lapses. */
export function answerBy(by: Date, now: Date, tz: string): string {
  const day = sameDay(by, now, tz)
    ? "today"
    : sameDay(by, new Date(now.getTime() + 86_400_000), tz)
      ? "tomorrow"
      : weekdayLong(by, tz);
  return `Answer by ${timeLabel(by, tz)} ${day}`;
}

/** What reached the host from a booking, or nothing when the hold was released. */
export function netCents(b: Booking): number {
  return b.payment?.status === "paid" ? toHostCents(b.quotedAmountCents) : 0;
}

/** "★ 4.9 · 22 bookings", or "New · 2 bookings". */
export function DriverLine({ driver }: { readonly driver: DriverStanding | null }) {
  const n = driver?.completedBookings ?? 0;
  return (
    <View style={styles.line}>
      <Rating rating={driver?.rating ?? null} />
      <T v="s">
        {n} booking{n === 1 ? "" : "s"}
      </T>
    </View>
  );
}

/** An icon in a circle as wide as an Avatar, so that rows with either start their text on one edge. */
export function RoundIcon({
  name,
  bad = false,
}: {
  readonly name: IconName;
  readonly bad?: boolean;
}) {
  return (
    <View style={[styles.round, bad && styles.roundBad]}>
      <Icon name={name} size={22} color={bad ? color.bad : color.fg} />
    </View>
  );
}

/** How far along a booking is, between the time it starts and the time it ends. */
export function BookingProgress({
  start,
  end,
  now,
  tz,
  live,
}: {
  readonly start: Date;
  readonly end: Date;
  readonly now: Date;
  readonly tz: string;
  /** A car is charging as far as we know: the bar is amber. */
  readonly live: boolean;
}) {
  const part = (now.getTime() - start.getTime()) / (end.getTime() - start.getTime());
  return (
    <View style={styles.progress}>
      <ProgressBar
        value={part}
        tone={live ? "busy" : "fg3"}
        accessibilityLabel="How much of the booking has passed"
      />
      <View style={styles.times}>
        <T v="xs" num>
          {timeLabel(start, tz)}
        </T>
        <T v="xs" num>
          {timeLabel(end, tz)}
        </T>
      </View>
    </View>
  );
}

/** How a past booking on the host's charger went: the energy it took, or why it took none. */
function outcomeOf(b: Booking): string {
  if (b.status === "no_show") return "no-show";
  if (b.status !== "cancelled") return `${(b.kwh ?? 0).toFixed(1)} kWh`;
  if (b.cancelledBy === "system") return "didn't start";
  return b.cancelledBy === "host" ? "you cancelled" : "cancelled";
}

/** A past booking on the host's charger: who, when, and what it brought in. */
export function PastBookingRow({
  booking: b,
  onPress,
  onRate,
}: {
  readonly booking: Booking;
  readonly onPress: () => void;
  /** The driver has not been rated yet: the button takes the figure's place. */
  readonly onRate?: (() => void) | undefined;
}) {
  const name = b.driverFirstName ?? "Driver";
  const day = dayLabel(new Date(b.start), b.timezone);
  const net = netCents(b);
  const lead = <Avatar name={name} />;
  const testID = `booking-past-${name}-${day}`;
  // The row itself is not a button here, so that a screen reader reaches the one inside it.
  if (onRate !== undefined)
    return (
      <Row
        testID={testID}
        lead={lead}
        label={name}
        sub={`${day} · ${money(net, b.currency)}`}
        end={
          <Button
            label="Rate"
            kind="fill"
            size="m"
            accessibilityLabel={`Rate ${name}`}
            testID={`Rate ${name}`}
            onPress={onRate}
          />
        }
      />
    );
  return (
    <Row
      testID={testID}
      accessibilityLabel={`${name}, ${day}, ${outcomeOf(b)}, ${money(net, b.currency)}`}
      onPress={onPress}
      lead={lead}
      label={name}
      sub={`${day} · ${hoursLabel(bookedMinutes(b))}`}
      end={
        <RowValue
          value={money(net, b.currency)}
          {...(net === 0 ? { tone: "fg2" as const } : {})}
          caption={outcomeOf(b)}
        />
      }
    />
  );
}

/** One booking on the host's charger in full, for a sheet: the driver, the time and the money. */
export function BookingDetails({ booking: b }: { readonly booking: Booking }) {
  const name = b.driverFirstName ?? "Driver";
  const start = new Date(b.start);
  const ended = b.status !== "confirmed";
  const gross = ended && b.payment?.status !== "paid" ? 0 : b.quotedAmountCents;
  return (
    <View>
      <View style={styles.who}>
        <Avatar name={name} />
        <View style={styles.flex}>
          <T v="l" accessibilityRole="header">
            {name}
          </T>
          <DriverLine driver={b.driver} />
        </View>
      </View>
      <KV k="Date" v={dayLabel(start, b.timezone)} />
      <KV k="Time" v={rangeLabel(start, new Date(b.end), b.timezone)} />
      {ended ? (
        <KV k="Energy" v={`${(b.kwh ?? 0).toFixed(1)} kWh`} />
      ) : b.vehiclePlate === null ? null : (
        <KV
          k="Car"
          v={
            // Not in tabular figures, which leave gaps in a plate.
            <T v="s" tone="fg">
              {b.vehiclePlate}
            </T>
          }
        />
      )}
      <KV
        k={ended ? (gross === 0 ? "Hold released" : "Driver paid") : "Driver pays"}
        v={money(gross, b.currency)}
      />
      {gross === 0 ? null : <KV k="Card fee" v={money(-cardFeeCents(gross), b.currency)} />}
      <KV total k="To you" v={money(toHostCents(gross), b.currency)} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  line: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 24 },
  round: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.card2,
  },
  roundBad: { backgroundColor: color.badSoft },
  progress: { gap: 8 },
  times: { flexDirection: "row", justifyContent: "space-between" },
  who: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: -10, marginBottom: 16 },
});
