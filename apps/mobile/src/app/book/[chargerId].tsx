import { quote, requestExpiresAt, vehiclePlateSchema } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { type ComponentRef, useRef, useState } from "react";
import { StyleSheet, type TextInput, View } from "react-native";

import { ApiError, failureText } from "../../data/api/errors.ts";
import { useClient, useData } from "../../data/DataProvider.tsx";
import { freeCancellationUntil, justConfirmed } from "../../data/select.ts";
import { zappiModel } from "../../features/nearby.tsx";
import {
  dateLabel,
  dayLabel,
  dayShort,
  hoursLabel,
  money,
  nearLabel,
  rangeLabel,
  sameDay,
  timeLabel,
} from "../../lib/format.ts";
import { pad } from "../../theme/tokens.ts";
import { Gap, SectionHeading } from "../../ui/Bits.tsx";
import { Button } from "../../ui/Button.tsx";
import { Chip, Chips, Field, Stepper } from "../../ui/Controls.tsx";
import { DemoStrip } from "../../ui/DemoStrip.tsx";
import { haptic } from "../../ui/haptics.ts";
import { Card, Group, Hairline, KV, Row } from "../../ui/List.tsx";
import { LoadState } from "../../ui/LoadState.tsx";
import { Outcome } from "../../ui/Outcome.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Sheet } from "../../ui/Sheet.tsx";
import { T } from "../../ui/T.tsx";
import { useToast } from "../../ui/Toast.tsx";
import { TopBar } from "../../ui/TopBar.tsx";
import { Zappi } from "../../ui/Zappi.tsx";

const STEP = 30;
const MIN_MINUTES = 60;
const MINUTE_MS = 60_000;

/** Confirm a booking: the night, the hours, the price held on the card and the card. */
export default function Book() {
  const { chargerId, start: startParam } = useLocalSearchParams<{
    chargerId: string;
    start?: string;
    end?: string;
  }>();
  const client = useClient();
  const toast = useToast();
  const [pickedStart, setPickedStart] = useState<string | undefined>(startParam);
  const [trim, setTrim] = useState({ s: 0, e: 0 });
  const [busy, setBusy] = useState(false);
  const [holdOpen, setHoldOpen] = useState(false);
  // What the driver typed. Until they type, the plate is the one on their last booking.
  const [typedPlate, setTypedPlate] = useState<string | undefined>();
  // What is wrong with the plate, once the driver has tried to book with it.
  const [plateError, setPlateError] = useState<string | undefined>();
  const plateBox = useRef<ComponentRef<typeof TextInput>>(null);
  const { data, error, reload } = useData(
    async (c) => {
      const [listing, cards, mine] = await Promise.all([
        c.charger(chargerId),
        c.savedCards(),
        c.myBookings(),
      ]);
      // The plate is remembered on the driver's bookings: offer the one they booked with last.
      const last = mine
        .filter((b) => b.vehiclePlate !== null)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      return { listing, cards, lastPlate: last?.vehiclePlate ?? "", now: c.now() };
    },
    [chargerId],
  );

  if (data === undefined) {
    return (
      <Screen testID="screen-book">
        <TopBar title="Confirm booking" fallback={`/charger/${chargerId}`} />
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  }
  const { listing, cards, lastPlate, now } = data;
  const plate = typedPlate ?? lastPlate;
  const tz = listing.timezone;
  const slot = listing.slots.find((s) => s.start === pickedStart) ?? listing.slots[0];
  const instant = slot?.instantBook ?? listing.instantBook;
  const host = listing.host.firstName;
  const card = cards.cards.find((c) => c.isDefault) ?? cards.cards[0];

  const dock =
    slot === undefined
      ? undefined
      : (() => {
          const slotStart = new Date(slot.start);
          const slotEnd = new Date(slot.end);
          const start = new Date(slotStart.getTime() + trim.s * MINUTE_MS);
          const end = new Date(slotEnd.getTime() - trim.e * MINUTE_MS);
          const price = quote({ start, end }, slot.pricePerHourCents);
          return { slotStart, slotEnd, start, end, price };
        })();

  const missingPlate = plate.trim() === "";

  const book = () => {
    if (dock === undefined) return;
    const vehiclePlate = vehiclePlateSchema.safeParse(plate);
    if (!vehiclePlate.success) {
      if (!missingPlate) setPlateError("Use only letters, digits, spaces and hyphens");
      plateBox.current?.focus();
      return;
    }
    setBusy(true);
    client
      .createBooking({
        chargerId: listing.id,
        from: dock.start.toISOString(),
        to: dock.end.toISOString(),
        vehiclePlate: vehiclePlate.data,
        // The cutoff on this screen. The API refuses the booking when the host has changed it since.
        cancellationCutoffMinutes: listing.cancellationCutoffMinutes,
        ...(card === undefined ? {} : { paymentMethodId: card.id }),
      })
      .then(
        (booking) => {
          // The booking moment plays only for a booking that is the driver's for certain.
          const confirmed = justConfirmed(booking);
          if (confirmed) haptic("booked");
          router.replace(`/booking/${booking.id}/confirmed${confirmed ? "?just=booked" : ""}`);
        },
        (error: unknown) => {
          setBusy(false);
          // Only when the server refused it, as when the bank declined the card.
          if (error instanceof ApiError && error.kind === "problem") haptic("bookingFailed");
          // The host changed their terms: show the new ones before the driver books again.
          if (error instanceof ApiError && error.code === "cutoff-changed") reload();
          toast(failureText(error, "That didn't work. Try again."), "warn");
        },
      );
  };

  const title = instant ? "Confirm booking" : "Request to book";
  if (slot === undefined || dock === undefined) {
    return (
      <Screen testID="screen-book">
        <TopBar title={title} fallback={`/charger/${chargerId}`} />
        <Outcome
          icon="calendar"
          title="No free nights"
          text={`${host} has nothing free in the next week.`}
        />
      </Screen>
    );
  }

  const { slotStart, slotEnd, start, end, price } = dock;
  const minutes = (end.getTime() - start.getTime()) / MINUTE_MS;
  const slotMinutes = (slotEnd.getTime() - slotStart.getTime()) / MINUTE_MS;
  const cutoff = freeCancellationUntil(start, listing.cancellationCutoffMinutes);
  const cutLabel = sameDay(cutoff, now, tz)
    ? timeLabel(cutoff, tz)
    : `${weekday(cutoff, tz)}\u00a0${timeLabel(cutoff, tz)}`;
  const answerBy = requestExpiresAt(now, start);
  const answerLabel = sameDay(answerBy, now, tz)
    ? timeLabel(answerBy, tz)
    : `${weekday(answerBy, tz)}\u00a0${timeLabel(answerBy, tz)}`;
  const amount = money(price, slot.currency);

  const kwh = Math.round(listing.maxKw * (minutes / 60));
  const trimmed = minutes < slotMinutes;
  const offered = rangeLabel(slotStart, slotEnd, tz);

  return (
    <Screen
      testID="screen-book"
      dock={
        <>
          <Button
            label={missingPlate ? "Add number plate" : instant ? "Book" : "Send request"}
            {...(missingPlate ? {} : { trailing: amount })}
            busy={busy}
            onPress={book}
            testID={instant ? "Book and hold" : "Request and hold"}
          />
          <T v="xs" center>
            {missingPlate
              ? `Then ${instant ? "book" : "send your request"} for ${amount}`
              : "Held on your card now, charged after the session"}
          </T>
        </>
      }
    >
      <TopBar title={title} fallback={`/charger/${chargerId}`} />
      <Gap size={8} />
      <Group>
        <Row
          lead={
            <Zappi
              model={zappiModel(listing.model)}
              finish={listing.finish}
              size="sm"
              tethered={listing.connectorType === "tethered"}
            />
          }
          label={`${host}'s charger`}
          sub={nearLabel(listing.area)}
          sub2={instant ? "Confirmed straight away" : `${host} approves each booking`}
        />
      </Group>

      <SectionHeading title="When" />
      <Chips>
        {listing.slots.map((s, i) => {
          const d = new Date(s.start);
          const tonight = i === 0 && (sameDay(d, now, tz) || d <= now);
          return (
            <Chip
              key={s.start}
              label={tonight ? "Tonight" : weekday(d, tz)}
              sub={dateLabel(d, tz)}
              pressed={s.start === slot.start}
              testID={`night-${dayShort(d, tz)}`}
              onPress={() => {
                setPickedStart(s.start);
                setTrim({ s: 0, e: 0 });
              }}
            />
          );
        })}
      </Chips>
      <Gap size={12} />
      <Group>
        <TimeRow
          label="Start"
          day={dayLabel(start, tz)}
          time={timeLabel(start, tz)}
          earlier={trim.s > 0}
          later={minutes - STEP >= MIN_MINUTES}
          onMove={(by) => {
            setTrim((t) => ({ ...t, s: t.s + by }));
          }}
        />
        <TimeRow
          label="End"
          day={dayLabel(end, tz)}
          time={timeLabel(end, tz)}
          earlier={minutes - STEP >= MIN_MINUTES}
          later={trim.e > 0}
          onMove={(by) => {
            setTrim((t) => ({ ...t, e: t.e - by }));
          }}
        />
      </Group>
      {/* An estimate only: the car takes what it needs, and the price is for the time. */}
      <T v="xs" style={styles.note}>
        {trimmed ? `${host} offers ${offered}. ` : ""}Up to about {kwh} kWh in {hoursLabel(minutes)}
      </T>

      <SectionHeading title="Your car" />
      <View style={styles.field}>
        <Field
          label="Number plate"
          value={plate}
          onChange={(text) => {
            setTypedPlate(text);
            setPlateError(undefined);
          }}
          placeholder="e.g. 261-D-4821"
          error={plateError}
          inputRef={plateBox}
          maxLength={12}
          capitals="characters"
        />
      </View>

      <SectionHeading title="Payment" />
      <Card>
        <Row
          icon="card"
          label={card === undefined ? "Add a card" : `Card •••• ${card.last4}`}
          {...(card === undefined
            ? { chevron: true }
            : {
                sub: `Expires ${two(card.expMonth)}/${two(card.expYear % 100)}`,
                end: (
                  <T v="s" w="medium" tone="fg">
                    Change
                  </T>
                ),
              })}
          onPress={() => {
            // The same as on the account tab, without leaving the form.
            toast(
              `${card === undefined ? "Adding a card" : "Changing your card"} opens Stripe's secure card form in the next version`,
            );
          }}
          testID={card === undefined ? "Add a card" : "Change card"}
        />
        <Hairline />
        <View style={styles.sums}>
          <KV
            k={`${hoursLabel(minutes)} at ${money(slot.pricePerHourCents, slot.currency)}`}
            v={amount}
          />
          <KV k="Service fee" v="None" />
          <KV total k="Total" v={amount} />
        </View>
      </Card>

      <Gap size={12} />
      <Group>
        {instant ? null : (
          <Row
            icon="hourglass"
            label={`${host} can answer until ${answerLabel}`}
            sub="Withdraw free until they do"
          />
        )}
        <Row
          icon="clock"
          label={now >= cutoff ? "No free cancellation" : `Cancel free until ${cutLabel}`}
          sub={
            now >= cutoff
              ? `It ended at ${cutLabel}`
              : instant || answerBy <= cutoff
                ? "Later, or a no-show: full price"
                : `If accepted after ${cutLabel}, you pay in full`
          }
        />
        <Row
          icon="info"
          label="How the hold works"
          chevron
          onPress={() => {
            setHoldOpen(true);
          }}
        />
      </Group>

      <Sheet
        open={holdOpen}
        onClose={() => {
          setHoldOpen(false);
        }}
        title="How the hold works"
        testID="sheet-hold"
      >
        <Group style={styles.inSheet}>
          <Row icon="lock" label="When you book" sub={`${amount} is set aside, not charged`} />
          <Row icon="card" label="After the session" sub="You pay for the hours booked" />
          <Row
            icon="shield"
            label="The hold is released"
            sub={`If your car doesn't charge, ${host} ${instant ? "" : "says no or "}cancels, ${now < cutoff ? `or you cancel by ${cutLabel}` : ""}`}
          />
          <Row icon="euro" label="You pay in full" sub="If you cancel later or don't show" />
        </Group>
        <Gap size={8} />
        <Button
          label="Done"
          onPress={() => {
            setHoldOpen(false);
          }}
        />
      </Sheet>

      <DemoStrip
        caption="how this host takes bookings"
        options={[
          {
            label: "Instant book",
            active: instant,
            onPress: (demo) => {
              demo.setInstantBook(true);
            },
          },
          {
            label: "Host approves each booking",
            active: !instant,
            onPress: (demo) => {
              demo.setInstantBook(false);
            },
          },
        ]}
      />
    </Screen>
  );
}

/** "Wed": enough to name a day, as bookings are at most 6 days ahead. */
const weekday = (date: Date, timeZone: string) => dayShort(date, timeZone).split(" ")[0] ?? "";

const two = (n: number) => String(n).padStart(2, "0");

/** The start or the end of the booking, moved half an hour at a time inside the night on offer. */
function TimeRow({
  label,
  day,
  time,
  earlier,
  later,
  onMove,
}: {
  readonly label: string;
  readonly day: string;
  readonly time: string;
  readonly earlier: boolean;
  readonly later: boolean;
  /** Called with the minutes to move by: negative for earlier. */
  readonly onMove: (minutes: number) => void;
}) {
  return (
    <Row
      label={label}
      sub={day}
      end={
        <Stepper
          value={time}
          label={label}
          names={{
            minus: `${label} 30 minutes earlier`,
            plus: `${label} 30 minutes later`,
          }}
          minusDisabled={!earlier}
          plusDisabled={!later}
          onMinus={() => {
            onMove(-STEP);
          }}
          onPlus={() => {
            onMove(STEP);
          }}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  note: { paddingTop: 12, paddingHorizontal: pad },
  field: { marginHorizontal: pad },
  sums: { paddingTop: 12, paddingBottom: 18, paddingHorizontal: 20 },
  inSheet: { marginHorizontal: 0 },
});
