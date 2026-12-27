import {
  type Booking,
  type ChargerListing,
  holdsSlot,
  requestExpiresAt,
  type SessionState,
} from "@nd/domain";
import { router } from "expo-router";
import { type ReactNode, useState } from "react";
import { View } from "react-native";

import { failureText } from "../../data/api/errors.ts";
import { useClient, useData } from "../../data/DataProvider.tsx";
import { bookedMinutes } from "../../features/journey2/booking-view.ts";
import { ScaledZappi } from "../../features/journey2/ScaledZappi.tsx";
import {
  answerBy,
  BookingDetails,
  netCents,
  PastBookingRow,
  silentMinutes,
  toHostCents,
} from "../../features/journey3/host.tsx";
import { zappiModel } from "../../features/nearby.tsx";
import {
  dayLabel,
  hoursLabel,
  money,
  monthLong,
  monthYear,
  sameDay,
  timeLabel,
  wallClock,
} from "../../lib/format.ts";
import { pad } from "../../theme/tokens.ts";
import { Avatar, Gap, SectionHeading } from "../../ui/Bits.tsx";
import { Button } from "../../ui/Button.tsx";
import { Segmented } from "../../ui/Controls.tsx";
import { Group, Row, RowValue } from "../../ui/List.tsx";
import { LoadState } from "../../ui/LoadState.tsx";
import { Outcome } from "../../ui/Outcome.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Sheet } from "../../ui/Sheet.tsx";
import { T } from "../../ui/T.tsx";
import { useToast } from "../../ui/Toast.tsx";
import { TabTitle } from "../../ui/TopBar.tsx";
import { Zappi } from "../../ui/Zappi.tsx";
import type { ZappiState } from "../../ui/zappi-art.ts";

type Tab = "mine" | "booked";

const past = (b: Booking, now: Date) =>
  b.status === "completed" ||
  b.status === "no_show" ||
  b.status === "cancelled" ||
  Date.parse(b.end) <= now.getTime();

/** "Sun 29 Nov · 23:00": when a booking starts. How long it is stands beside it. */
const startLabel = (b: Booking) =>
  `${dayLabel(new Date(b.start), b.timezone)} · ${timeLabel(new Date(b.start), b.timezone)}`;

/** Bookings on the host's charger, and the person's own bookings on other chargers. */
export default function Bookings() {
  const [tab, setTab] = useState<Tab>("mine");
  const { data, error, reload } = useData(async (c) => {
    const me = await c.me();
    const [mine, hostList, { pending }] = await Promise.all([
      c.myBookings(),
      me.isHost ? c.hostBookings() : Promise.resolve([]),
      c.pendingReviews(),
    ]);
    const live = hostList.find((b) => b.status === "active" || b.status === "arrived");
    const [session, listings] = await Promise.all([
      live === undefined ? Promise.resolve(undefined) : c.session(live.id),
      Promise.all([...new Set(mine.map((b) => b.chargerId))].map((id) => c.charger(id))),
    ]);
    return { now: c.now(), me, mine, hostList, pending, session, listings };
  }, []);

  if (data === undefined)
    return (
      <Screen testID="screen-bookings">
        <TabTitle title="Bookings" />
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  const isHost = data.me.isHost;
  const show: Tab = isHost ? tab : "booked";
  const none = show === "booked" && data.mine.length === 0;

  return (
    <Screen testID="screen-bookings">
      <TabTitle title="Bookings" />
      {isHost ? (
        <Segmented
          tabs
          options={[
            { key: "mine", label: "On my charger" },
            { key: "booked", label: "I've booked" },
          ]}
          value={tab}
          onChange={setTab}
          style={{ marginHorizontal: pad, marginTop: 8 }}
        />
      ) : null}
      {none ? (
        <>
          <Gap size={48} />
          <Outcome
            art={<ScaledZappi model="glo" finish="black" state="available" width={150} />}
            title="No bookings yet"
            text="Book a home charger near where you're parking, by the hour."
          >
            <Button
              label="Find a charger"
              style={{ marginHorizontal: pad }}
              onPress={() => {
                router.push("/nearby");
              }}
            />
          </Outcome>
        </>
      ) : show === "mine" ? (
        <HostList
          now={data.now}
          bookings={data.hostList}
          pending={new Set(data.pending.filter((p) => p.side === "host").map((p) => p.bookingId))}
          session={data.session}
        />
      ) : (
        <DriverList now={data.now} bookings={data.mine} listings={data.listings} />
      )}
    </Screen>
  );
}

/** A heading and its rows, or nothing when there are no rows. */
function Section({
  title,
  note,
  children,
}: {
  readonly title: string;
  readonly note?: string;
  readonly children: readonly ReactNode[];
}) {
  if (children.length === 0) return null;
  return (
    <>
      <SectionHeading title={title} {...(note === undefined ? {} : { note })} />
      <Group>{children}</Group>
    </>
  );
}

/** Past bookings by the month they started in, latest first. A month of another year says so. */
function byMonth(bookings: readonly Booking[], now: Date) {
  const months = new Map<string, Booking[]>();
  for (const b of [...bookings].reverse()) {
    const start = new Date(b.start);
    const thisYear = wallClock(start, b.timezone).year === wallClock(now, b.timezone).year;
    const title = thisYear ? monthLong(start, b.timezone) : monthYear(start, b.timezone);
    months.set(title, [...(months.get(title) ?? []), b]);
  }
  return [...months];
}

function HostList({
  now,
  bookings,
  pending,
  session,
}: {
  readonly now: Date;
  readonly bookings: readonly Booking[];
  readonly pending: ReadonlySet<string>;
  readonly session: SessionState | undefined;
}) {
  const client = useClient();
  const toast = useToast();
  // The booking and the page stay set while the sheet fades out, so that what is on it stays.
  const [shown, setShown] = useState<Booking | undefined>();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<"details" | "cancel">("details");
  const live = bookings.filter((b) => b.status === "active" || b.status === "arrived");
  const requests = bookings.filter(
    (b) => b.status === "requested" && Date.parse(b.end) > now.getTime(),
  );
  const upcoming = bookings.filter(
    (b) => b.status === "confirmed" && Date.parse(b.start) > now.getTime(),
  );
  const done = bookings.filter((b) => !live.includes(b) && past(b, now));
  const details = (b: Booking) => () => {
    setShown(b);
    setPage("details");
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
  };
  const cancel = (b: Booking) => {
    close();
    client.cancelBooking(b.id).then(
      () => {
        toast(`Booking cancelled. We've told ${b.driverFirstName ?? "the driver"}.`, "check");
      },
      (error: unknown) => {
        toast(failureText(error, "Couldn't cancel. Try again in a moment."), "warn");
      },
    );
  };

  if (bookings.length === 0)
    return (
      <>
        <Gap size={40} />
        <Outcome
          art={<ScaledZappi model="v2" finish="white" state="available" width={150} />}
          title="No bookings yet"
          text="When a driver books your charger, you see it here."
        />
      </>
    );

  return (
    <View>
      <Section title="Now">
        {live.map((b) => (
          <LiveRow key={b.id} booking={b} session={session} now={now} />
        ))}
      </Section>

      <Section title="Requests">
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
              sub={startLabel(b)}
              sub2={
                <T v="s" tone="warn">
                  {answerBy(by, now, b.timezone)}
                </T>
              }
              end={<HostValue booking={b} />}
            />
          );
        })}
      </Section>

      <Section title="Upcoming">
        {upcoming.map((b) => (
          <Row
            key={b.id}
            testID={`booking-upcoming-${b.driverFirstName ?? ""}`}
            onPress={details(b)}
            lead={<Avatar name={b.driverFirstName ?? "?"} />}
            label={b.driverFirstName ?? ""}
            sub={startLabel(b)}
            end={<HostValue booking={b} />}
          />
        ))}
      </Section>

      {byMonth(done, now).map(([title, list]) => (
        <Section
          key={title}
          title={title}
          note={`${money(
            list.reduce((sum, b) => sum + netCents(b), 0),
            list[0]?.currency,
          )} to you`}
        >
          {list.map((b) => (
            <PastBookingRow
              key={b.id}
              booking={b}
              onPress={details(b)}
              onRate={
                pending.has(b.id)
                  ? () => {
                      router.push(`/host/rate/${b.id}`);
                    }
                  : undefined
              }
            />
          ))}
        </Section>
      ))}

      <Sheet
        open={open}
        onClose={close}
        testID="sheet-booking"
        {...(page === "cancel" && shown !== undefined
          ? {
              title: `Cancel ${shown.driverFirstName ?? "this"}'s booking?`,
              text: `${dayLabel(new Date(shown.start), shown.timezone)}. We release their hold and tell them. You aren't paid.`,
            }
          : {})}
      >
        {shown === undefined ? null : page === "cancel" ? (
          <>
            <Button
              label="Cancel booking"
              kind="danger"
              onPress={() => {
                cancel(shown);
              }}
            />
            <Button label="Keep booking" kind="ghost" onPress={close} />
          </>
        ) : (
          <>
            <BookingDetails booking={shown} />
            <Gap size={6} />
            <Button label="Done" kind="fill" onPress={close} />
            {shown.status === "confirmed" ? (
              <Button
                label="Cancel this booking"
                kind="ghost"
                tone="bad"
                onPress={() => {
                  setPage("cancel");
                }}
              />
            ) : null}
          </>
        )}
      </Sheet>
    </View>
  );
}

/** What a booking brings the host, and how long it is. */
function HostValue({ booking: b }: { readonly booking: Booking }) {
  return (
    <RowValue
      value={money(toHostCents(b.quotedAmountCents), b.currency)}
      caption={hoursLabel(bookedMinutes(b))}
    />
  );
}

function LiveRow({
  booking: b,
  session,
  now,
}: {
  readonly booking: Booking;
  readonly session: SessionState | undefined;
  readonly now: Date;
}) {
  const silent = silentMinutes(session?.lastSeenAt ?? null, now);
  const until = timeLabel(new Date(b.end), b.timezone);
  return (
    <Row
      testID={`booking-now-${b.driverFirstName ?? ""}`}
      onPress={() => {
        router.push("/host/tonight");
      }}
      lead={<Avatar name={b.driverFirstName ?? "?"} />}
      label={b.driverFirstName ?? ""}
      sub={
        silent !== undefined ? (
          <T v="s" tone="warn">
            Not heard from
          </T>
        ) : b.status === "active" ? (
          <T v="s" tone="busy">
            Charging
          </T>
        ) : (
          "Arrived"
        )
      }
      end={
        <RowValue
          value={`${(session?.kwh ?? 0).toFixed(1)} kWh`}
          caption={silent === undefined ? `until ${until}` : "last known"}
          {...(silent === undefined ? {} : { tone: "fg3" as const })}
        />
      }
    />
  );
}

function DriverList({
  now,
  bookings,
  listings,
}: {
  readonly now: Date;
  readonly bookings: readonly Booking[];
  readonly listings: readonly ChargerListing[];
}) {
  const lead = (b: Booking, state: ZappiState = "available") => {
    const l = listings.find((x) => x.id === b.chargerId);
    return (
      <Zappi
        model={zappiModel(l?.model ?? "")}
        finish={l?.finish ?? "black"}
        state={state}
        tethered={l?.connectorType !== "untethered"}
        size="sm"
      />
    );
  };
  const ahead = bookings.filter(
    (b) => !past(b, now) && (holdsSlot(b.status) || b.status === "requested"),
  );
  const tomorrow = new Date(now.getTime() + 86_400_000);
  const isTonight = (b: Booking) =>
    Date.parse(b.start) <= now.getTime() ||
    sameDay(new Date(b.start), now, b.timezone) ||
    (sameDay(new Date(b.start), tomorrow, b.timezone) &&
      wallClock(new Date(b.start), b.timezone).hour < 7);
  const tonight = ahead.filter(isTonight);
  const upcoming = ahead.filter((b) => !tonight.includes(b));
  const done = bookings.filter((b) => past(b, now));

  const aheadRow = (b: Booking) => (
    <Row
      key={b.id}
      testID={`my-booking-${b.hostFirstName}`}
      onPress={() => {
        router.push(`/booking/${b.id}/confirmed`);
      }}
      lead={lead(b)}
      label={`${b.hostFirstName}'s charger`}
      sub={startLabel(b)}
      {...(b.status === "requested"
        ? {
            sub2: (
              <T v="s" tone="warn">
                Waiting for an answer
              </T>
            ),
          }
        : {})}
      end={
        <RowValue
          value={money(b.payment?.amountCents ?? b.quotedAmountCents, b.currency)}
          caption={hoursLabel(bookedMinutes(b))}
        />
      }
    />
  );

  return (
    <View>
      <Section title="Tonight">{tonight.map(aheadRow)}</Section>
      <Section title="Upcoming">{upcoming.map(aheadRow)}</Section>
      {byMonth(done, now).map(([title, list]) => (
        <Section key={title} title={title}>
          {list.map((b) => {
            const day = dayLabel(new Date(b.start), b.timezone);
            const paid = b.payment?.status === "paid";
            const outcome =
              b.status !== "cancelled"
                ? `${(b.kwh ?? 0).toFixed(1)} kWh`
                : b.cancelledBy === "system"
                  ? "didn't start"
                  : "cancelled";
            return (
              <Row
                key={b.id}
                testID={`my-past-${b.hostFirstName}-${day}`}
                onPress={() => {
                  router.push(`/booking/${b.id}/receipt`);
                }}
                lead={lead(b, "offline")}
                label={`${b.hostFirstName}'s charger`}
                sub={`${day} · ${hoursLabel(bookedMinutes(b))}`}
                end={
                  <RowValue
                    value={money(paid ? b.quotedAmountCents : 0, b.currency)}
                    caption={outcome}
                    {...(paid ? {} : { tone: "fg2" as const })}
                  />
                }
              />
            );
          })}
        </Section>
      ))}
    </View>
  );
}
