import {
  type Booking,
  type ChargerListing,
  holdsSlot,
  type HostCharger,
  requestExpiresAt,
} from "@nd/domain";
import { router } from "expo-router";
import { type ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../data/api/errors.ts";
import { useClient, useData } from "../data/DataProvider.tsx";
import { freeCancellationUntil } from "../data/select.ts";
import { DriverLine, toHostCents } from "../features/journey3/host.tsx";
import { zappiModel } from "../features/nearby.tsx";
import {
  dayLabel,
  hoursLabel,
  money,
  monthLong,
  rangeLabel,
  sameDay,
  timeLabel,
  weekdayLong,
} from "../lib/format.ts";
import { color, font, pad, radius } from "../theme/tokens.ts";
import { Avatar, SectionLabel } from "../ui/Bits.tsx";
import { Button } from "../ui/Button.tsx";
import { Tabs } from "../ui/Controls.tsx";
import { Group, KV, Row } from "../ui/List.tsx";
import { LoadFailed } from "../ui/LoadFailed.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { T } from "../ui/T.tsx";
import { Tap } from "../ui/Tap.tsx";
import { useToast } from "../ui/Toast.tsx";
import { TopBar } from "../ui/TopBar.tsx";
import { Zappi } from "../ui/Zappi.tsx";

type Tab = "mine" | "booked";

const minutesOf = (b: Booking) => Math.round((Date.parse(b.end) - Date.parse(b.start)) / 60_000);
const past = (b: Booking, now: Date) =>
  b.status === "completed" ||
  b.status === "no_show" ||
  b.status === "cancelled" ||
  Date.parse(b.end) <= now.getTime();

/** Bookings on the host's charger, and the person's own bookings on other chargers. */
export default function Bookings() {
  const [tab, setTab] = useState<Tab>("mine");
  const { data, error, reload } = useData(async (c) => {
    const now = c.now();
    const me = await c.me();
    const [mine, hostList, { pending }] = await Promise.all([
      c.myBookings(),
      me.isHost ? c.hostBookings() : Promise.resolve([]),
      c.pendingReviews(),
    ]);
    const live = hostList.find((b) => b.status === "active" || b.status === "arrived");
    const [session, hostCharger, listings] = await Promise.all([
      live === undefined ? Promise.resolve(undefined) : c.session(live.id),
      hostList[0] === undefined ? Promise.resolve(undefined) : c.hostCharger(hostList[0].chargerId),
      Promise.all([...new Set(mine.map((b) => b.chargerId))].map((id) => c.charger(id))),
    ]);
    return { now, me, mine, hostList, pending, session, hostCharger, listings };
  }, []);

  if (data === undefined)
    return (
      <Screen testID="screen-bookings">
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  const isHost = data.me.isHost;
  const show: Tab = isHost ? tab : "booked";

  return (
    <Screen testID="screen-bookings">
      <TopBar title="Bookings" />
      {isHost ? (
        <View style={styles.tabs}>
          <Tabs
            tabs={[
              { key: "mine", label: "On my charger" },
              { key: "booked", label: "I've booked" },
            ]}
            value={tab}
            onChange={setTab}
          />
        </View>
      ) : null}
      {show === "mine" ? (
        <HostList
          now={data.now}
          bookings={data.hostList}
          pending={new Set(data.pending.filter((p) => p.side === "host").map((p) => p.bookingId))}
          liveKwh={data.session?.kwh ?? null}
          charger={data.hostCharger}
        />
      ) : (
        <DriverList
          now={data.now}
          bookings={data.mine}
          listings={data.listings}
          hostView={isHost}
        />
      )}
    </Screen>
  );
}

function End({
  amount,
  small,
  muted = false,
}: {
  readonly amount: string;
  readonly small: string;
  readonly muted?: boolean;
}) {
  return (
    <View style={styles.end}>
      <T num style={[styles.endB, muted && { color: color.fg2 }]}>
        {amount}
      </T>
      <T style={styles.endS}>{small}</T>
    </View>
  );
}

function Sub({ children }: { readonly children: ReactNode }) {
  return <T style={styles.sub}>{children}</T>;
}

function HostList({
  now,
  bookings,
  pending,
  liveKwh,
  charger,
}: {
  readonly now: Date;
  readonly bookings: readonly Booking[];
  readonly pending: ReadonlySet<string>;
  readonly liveKwh: number | null;
  readonly charger: HostCharger | undefined;
}) {
  const client = useClient();
  const toast = useToast();
  const [open, setOpen] = useState<Booking | undefined>();
  const live = bookings.filter((b) => b.status === "active" || b.status === "arrived");
  const requests = bookings.filter(
    (b) => b.status === "requested" && Date.parse(b.end) > now.getTime(),
  );
  const upcoming = bookings.filter(
    (b) => b.status === "confirmed" && Date.parse(b.start) > now.getTime(),
  );
  const done = bookings
    .filter(
      (b) => !live.includes(b) && !requests.includes(b) && !upcoming.includes(b) && past(b, now),
    )
    .reverse();

  return (
    <View>
      {live.length === 0 ? null : (
        <>
          <SectionLabel title="Now" />
          <Group>
            {live.map((b) => (
              <Row
                key={b.id}
                testID={`booking-now-${b.driverFirstName ?? ""}`}
                onPress={() => {
                  router.push("/host/tonight");
                }}
                lead={
                  <View style={styles.glyph}>
                    <Zappi model="v2" finish={charger?.finish ?? "white"} state="busy" size="sm" />
                  </View>
                }
                label={b.driverFirstName ?? ""}
                end={<End amount={`${(liveKwh ?? 0).toFixed(1)} kWh`} small="so far" />}
              >
                <Sub>
                  <T style={{ color: color.busy }}>Charging</T> until{" "}
                  {timeLabel(new Date(b.end), b.timezone)}
                </Sub>
                <DriverLine driver={b.driver} />
              </Row>
            ))}
          </Group>
        </>
      )}

      {requests.length === 0 ? null : (
        <>
          <SectionLabel title="Requests" />
          <Group>
            {requests.map((b) => {
              const by = requestExpiresAt(new Date(b.createdAt), new Date(b.start));
              return (
                <Row
                  key={b.id}
                  testID={`booking-request-${b.driverFirstName ?? ""}`}
                  onPress={() => {
                    router.push(`/host/request/${b.id}`);
                  }}
                  lead={<Avatar name={b.driverFirstName ?? "?"} />}
                  label={b.driverFirstName ?? ""}
                  chevron
                >
                  <Sub>{`${dayLabel(new Date(b.start), b.timezone)}, ${rangeLabel(new Date(b.start), new Date(b.end), b.timezone)}`}</Sub>
                  <DriverLine driver={b.driver} />
                  <Sub>
                    {money(b.quotedAmountCents, b.currency)} · answer by{" "}
                    {weekdayLong(by, b.timezone).slice(0, 3)} {timeLabel(by, b.timezone)}
                  </Sub>
                </Row>
              );
            })}
          </Group>
        </>
      )}

      {upcoming.length === 0 ? null : (
        <>
          <SectionLabel title="Upcoming" />
          <Group>
            {upcoming.map((b) => (
              <Row
                key={b.id}
                testID={`booking-upcoming-${b.driverFirstName ?? ""}`}
                onPress={() => {
                  setOpen(b);
                }}
                lead={<Avatar name={b.driverFirstName ?? "?"} />}
                label={b.driverFirstName ?? ""}
                chevron
              >
                <Sub>{`${dayLabel(new Date(b.start), b.timezone)}, ${rangeLabel(new Date(b.start), new Date(b.end), b.timezone)}`}</Sub>
                <DriverLine driver={b.driver} />
              </Row>
            ))}
          </Group>
        </>
      )}

      {done.length === 0 ? null : (
        <>
          <SectionLabel title="Past" />
          <Group>
            {done.map((b) => {
              const day = dayLabel(new Date(b.start), b.timezone);
              const net = toHostCents(b.payment?.status === "paid" ? b.quotedAmountCents : 0);
              const toRate = pending.has(b.id);
              let sub: string;
              let end: ReactNode;
              if (b.status === "no_show") {
                sub = `${day} · no-show`;
                end = <End amount={money(net, b.currency)} small="charged in full" />;
              } else if (b.status === "cancelled") {
                sub = `${day} · ${b.cancelledBy === "system" ? "didn't start" : b.cancelledBy === "host" ? "stopped by you" : "cancelled"}`;
                end =
                  b.payment?.status === "paid" ? (
                    <End amount={money(net, b.currency)} small="charged in full" />
                  ) : (
                    <End amount={money(0, b.currency)} small="released" muted />
                  );
              } else if (toRate) {
                sub = `${day} · ${hoursLabel(minutesOf(b))} · ${money(net, b.currency)}`;
                end = (
                  <Tap
                    accessibilityRole="button"
                    accessibilityLabel={`Rate ${b.driverFirstName ?? ""}`}
                    testID={`Rate ${b.driverFirstName ?? ""}`}
                    onPress={() => {
                      router.push(`/host/rate/${b.id}`);
                    }}
                    style={styles.tag}
                  >
                    <T style={styles.tagT}>Rate</T>
                  </Tap>
                );
              } else {
                sub = `${day} · ${hoursLabel(minutesOf(b))}`;
                end = (
                  <End amount={money(net, b.currency)} small={`${(b.kwh ?? 0).toFixed(1)} kWh`} />
                );
              }
              return (
                <Row
                  key={b.id}
                  testID={`booking-past-${b.driverFirstName ?? ""}-${day}`}
                  lead={<Avatar name={b.driverFirstName ?? "?"} />}
                  label={b.driverFirstName ?? ""}
                  end={end}
                >
                  <Sub>{sub}</Sub>
                  <DriverLine driver={b.driver} />
                </Row>
              );
            })}
          </Group>
          <T style={styles.foot}>
            Amounts are what reached you, after Stripe&apos;s card fee. kWh is for your information.
          </T>
          <View style={styles.gap}>
            <Row
              plain
              icon="chart"
              label={`All of ${monthLong(now)}`}
              labelSize={18}
              sub="In Earnings"
              chevron
              onPress={() => {
                router.push("/host/earnings");
              }}
            />
          </View>
        </>
      )}

      {bookings.length === 0 ? (
        <T style={styles.foot}>No one has booked your charger yet.</T>
      ) : null}

      <Sheet
        open={open !== undefined}
        onClose={() => {
          setOpen(undefined);
        }}
        testID="sheet-booking"
      >
        {open === undefined ? null : (
          <>
            <View style={styles.bkWho}>
              <Avatar name={open.driverFirstName ?? "?"} />
              <View>
                <T style={styles.bkName}>{open.driverFirstName}</T>
                <DriverLine driver={open.driver} size={15} />
              </View>
            </View>
            <View style={styles.sheetKv}>
              <KV
                k="When"
                v={`${dayLabel(new Date(open.start), open.timezone)}, ${rangeLabel(new Date(open.start), new Date(open.end), open.timezone)}`}
              />
              <KV k="Driver pays" v={money(open.quotedAmountCents, open.currency)} />
              <KV
                k="To you, after Stripe's card fee"
                v={money(toHostCents(open.quotedAmountCents), open.currency)}
              />
            </View>
            <T style={styles.sheetText}>
              Held on the driver&apos;s card now and charged after the session. Your Zappi stays
              locked until the booking starts.
            </T>
            <View style={styles.stack}>
              <Button
                label="Close"
                kind="outline"
                onPress={() => {
                  setOpen(undefined);
                }}
              />
              <Button
                label="Cancel this booking"
                kind="danger"
                onPress={() => {
                  const id = open.id;
                  setOpen(undefined);
                  client.cancelBooking(id).then(
                    () => {
                      toast(
                        "Booking cancelled. The driver's hold is released and we've told them.",
                      );
                    },
                    (error: unknown) => {
                      toast(failureText(error, "Couldn't cancel. Try again in a moment."));
                    },
                  );
                }}
              />
            </View>
          </>
        )}
      </Sheet>
    </View>
  );
}

function DriverList({
  now,
  bookings,
  listings,
  hostView,
}: {
  readonly now: Date;
  readonly bookings: readonly Booking[];
  readonly listings: readonly ChargerListing[];
  readonly hostView: boolean;
}) {
  const glyph = (b: Booking) => {
    const l = listings.find((x) => x.id === b.chargerId);
    return (
      <View style={styles.glyph}>
        <Zappi
          model={zappiModel(l?.model ?? "")}
          finish={l?.finish ?? "black"}
          tethered={l?.connectorType !== "untethered"}
          size="sm"
        />
      </View>
    );
  };
  const ahead = bookings.filter(
    (b) => !past(b, now) && (holdsSlot(b.status) || b.status === "requested"),
  );
  const tomorrow = new Date(now.getTime() + 86_400_000);
  const isTonight = (b: Booking) =>
    Date.parse(b.start) <= now.getTime() ||
    sameDay(new Date(b.start), now, b.timezone) ||
    (sameDay(new Date(b.start), tomorrow, b.timezone) && wallHour(b) < 7);
  // The host's own tab shows tonight with the rest, as in the mock-ups; a driver sees it first.
  const tonight = hostView ? [] : ahead.filter(isTonight);
  const upcoming = ahead.filter((b) => !tonight.includes(b));
  const done = bookings.filter((b) => past(b, now)).reverse();

  return (
    <View>
      {tonight.length === 0 ? null : (
        <>
          <SectionLabel title="Tonight" />
          <Group>
            {tonight.map((b) => (
              <Row
                key={b.id}
                testID={`my-tonight-${b.hostFirstName}`}
                onPress={() => {
                  router.push(`/booking/${b.id}/confirmed`);
                }}
                lead={glyph(b)}
                label={`${b.hostFirstName}'s charger`}
                chevron
              >
                <Sub>
                  {rangeLabel(new Date(b.start), new Date(b.end), b.timezone)}
                  {b.address === null ? "" : ` · ${b.address.split(",")[0] ?? ""}`}
                </Sub>
                <Sub>{money(b.payment?.amountCents ?? b.quotedAmountCents, b.currency)} held</Sub>
              </Row>
            ))}
          </Group>
        </>
      )}

      {upcoming.length === 0 ? null : (
        <>
          <SectionLabel title="Upcoming" />
          <Group>
            {upcoming.map((b) => {
              const until = freeCancellationUntil(new Date(b.start), b.cancellationCutoffMinutes);
              return (
                <Row
                  key={b.id}
                  testID={`my-upcoming-${b.hostFirstName}`}
                  onPress={() => {
                    router.push(`/booking/${b.id}/confirmed`);
                  }}
                  lead={glyph(b)}
                  label={`${b.hostFirstName}'s charger`}
                  chevron
                >
                  <Sub>{`${dayLabel(new Date(b.start), b.timezone)}, ${rangeLabel(new Date(b.start), new Date(b.end), b.timezone)}`}</Sub>
                  <Sub>
                    {money(b.quotedAmountCents, b.currency)} held ·{" "}
                    {b.status === "requested"
                      ? `waiting for ${b.hostFirstName}`
                      : `free to cancel until ${weekdayLong(until, b.timezone).slice(0, 3)} ${timeLabel(until, b.timezone)}`}
                  </Sub>
                </Row>
              );
            })}
          </Group>
        </>
      )}

      {done.length === 0 ? null : (
        <>
          <SectionLabel title="Past" />
          <Group>
            {done.map((b) => {
              const day = dayLabel(new Date(b.start), b.timezone);
              const paid = b.payment?.status === "paid";
              const failed = b.status === "cancelled" && b.cancelledBy === "system";
              const sub = failed
                ? `${day} · didn't charge`
                : b.status === "cancelled"
                  ? `${day} · cancelled`
                  : `${day} · ${hoursLabel(minutesOf(b))}`;
              return (
                <Row
                  key={b.id}
                  testID={`my-past-${b.hostFirstName}-${day}`}
                  onPress={() => {
                    router.push(`/booking/${b.id}/receipt`);
                  }}
                  lead={glyph(b)}
                  label={`${b.hostFirstName}'s charger`}
                  sub={sub}
                  end={
                    paid ? (
                      <End
                        amount={money(b.quotedAmountCents, b.currency)}
                        small={`${(b.kwh ?? 0).toFixed(1)} kWh`}
                      />
                    ) : (
                      <End amount={money(0, b.currency)} small="released" muted />
                    )
                  }
                />
              );
            })}
          </Group>
          <T style={styles.foot}>Amounts are what you paid.</T>
        </>
      )}

      {bookings.length === 0 ? (
        <View style={styles.empty}>
          <T v="b">No bookings yet</T>
          <T v="s" style={styles.emptyS}>
            Find a charger near where you&apos;re parking and book the hours you need.
          </T>
          <Button
            label="Find a charger"
            kind="fill"
            onPress={() => {
              router.push("/nearby");
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

function wallHour(b: Booking): number {
  return Number(timeLabel(new Date(b.start), b.timezone).slice(0, 2));
}

const styles = StyleSheet.create({
  tabs: { marginTop: 4 },
  glyph: { marginVertical: -6 },
  sub: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: color.fg2, marginTop: 2 },
  end: { alignItems: "flex-end" },
  endB: { fontFamily: font.semibold, fontSize: 17, color: color.fg },
  endS: { fontFamily: font.regular, fontSize: 13, color: color.fg2 },
  tag: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radius.s,
    backgroundColor: color.fg,
    justifyContent: "center",
  },
  tagT: { fontFamily: font.semibold, fontSize: 14, color: "#000000" },
  foot: {
    paddingTop: 14,
    paddingHorizontal: pad,
    fontFamily: font.regular,
    fontSize: 13,
    lineHeight: 19.5,
    color: color.fg3,
  },
  gap: { marginTop: 8 },
  bkWho: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 16 },
  bkName: { fontFamily: font.semibold, fontSize: 22, letterSpacing: -0.2, color: color.fg },
  sheetKv: { marginBottom: 4 },
  sheetText: {
    marginTop: 12,
    marginBottom: 20,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 24,
    color: color.fg2,
  },
  stack: { gap: 12 },
  empty: { paddingTop: 40, paddingHorizontal: pad, gap: 8 },
  emptyS: { marginBottom: 16 },
});
