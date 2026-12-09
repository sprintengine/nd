import { quote, requestExpiresAt, vehiclePlateSchema } from "@nd/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { ApiError, failureText } from "../../data/api/errors.ts";
import { useClient, useData } from "../../data/DataProvider.tsx";
import { freeCancellationUntil, justConfirmed } from "../../data/select.ts";
import { EnergyNote, PolicyItem } from "../../features/journey1/parts.tsx";
import { zappiModel } from "../../features/nearby.tsx";
import { dayLabel, dayShort, hoursLabel, money, sameDay, timeLabel } from "../../lib/format.ts";
import { color, font, pad, radius } from "../../theme/tokens.ts";
import { SectionLabel } from "../../ui/Bits.tsx";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Controls.tsx";
import { DemoStrip } from "../../ui/DemoStrip.tsx";
import { haptic } from "../../ui/haptics.ts";
import { Icon } from "../../ui/Icon.tsx";
import { Group, Hr, KV, Row } from "../../ui/List.tsx";
import { LoadFailed } from "../../ui/LoadFailed.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { T } from "../../ui/T.tsx";
import { Tap } from "../../ui/Tap.tsx";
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
  // What the driver typed. Until they type, the plate is the one on their last booking.
  const [typedPlate, setTypedPlate] = useState<string | undefined>();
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
        <LoadFailed error={error} onRetry={reload} />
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

  const book = () => {
    if (dock === undefined) return;
    const vehiclePlate = vehiclePlateSchema.safeParse(plate);
    if (!vehiclePlate.success) {
      toast(
        plate.trim() === ""
          ? "Add your car's number plate first."
          : "That number plate doesn't look right. Use letters, digits, spaces and hyphens.",
      );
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
          toast(failureText(error, "That didn't work. Try again."));
        },
      );
  };

  const title = instant ? "Confirm booking" : "Request to book";
  if (slot === undefined || dock === undefined) {
    return (
      <Screen testID="screen-book">
        <TopBar title={title} fallback={`/charger/${chargerId}`} />
        <T v="s" style={styles.hint}>
          {host} has no free nights in the next week.
        </T>
      </Screen>
    );
  }

  const { slotStart, slotEnd, start, end, price } = dock;
  const minutes = (end.getTime() - start.getTime()) / MINUTE_MS;
  const slotMinutes = (slotEnd.getTime() - slotStart.getTime()) / MINUTE_MS;
  const cutoff = freeCancellationUntil(start, listing.cancellationCutoffMinutes);
  const cutLabel = sameDay(cutoff, now, tz)
    ? timeLabel(cutoff, tz)
    : `${dayShort(cutoff, tz)} ${timeLabel(cutoff, tz)}`;
  const answerBy = requestExpiresAt(now, start);
  const answerLabel = sameDay(answerBy, now, tz)
    ? timeLabel(answerBy, tz)
    : `${dayShort(answerBy, tz)} ${timeLabel(answerBy, tz)}`;
  const amount = money(price, slot.currency);

  return (
    <Screen
      testID="screen-book"
      dock={
        <View>
          <Button
            label={`${instant ? "Book" : "Request"} · hold ${amount}`}
            busy={busy}
            onPress={book}
            testID={instant ? "Book and hold" : "Request and hold"}
          />
          <T v="xs" center style={styles.dockNote}>
            {instant
              ? "Confirmed straight away. Charged after the session."
              : `Nothing is charged unless ${host} approves`}
          </T>
        </View>
      }
    >
      <TopBar title={title} fallback={`/charger/${chargerId}`} />
      <View style={styles.sum}>
        <Zappi
          model={zappiModel(listing.model)}
          finish={listing.finish}
          size="sm"
          tethered={listing.connectorType === "tethered"}
        />
        <View style={styles.flex}>
          <T v="m">{host}'s charger</T>
          <T v="s" style={styles.sumS}>
            {listing.area === null ? "" : `Near ${listing.area} · `}
            {instant ? (
              <T v="s" tone="accent">
                Instant book
              </T>
            ) : (
              `${host} approves each booking`
            )}
          </T>
        </View>
      </View>

      <SectionLabel title="Night" />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.nights}
        accessibilityLabel="Night, up to 6 days ahead"
      >
        {listing.slots.map((s, i) => {
          const on = s.start === slot.start;
          const d = new Date(s.start);
          const first = i === 0 && (sameDay(d, now, tz) || d <= now);
          return (
            <Tap
              key={s.start}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              testID={`night-${dayShort(d, tz)}`}
              onPress={() => {
                setPickedStart(s.start);
                setTrim({ s: 0, e: 0 });
              }}
              style={[styles.night, on && styles.nightOn]}
            >
              <T style={[styles.nightT, on && styles.nightTOn]}>
                {first ? "Tonight" : dayShort(d, tz).split(" ")[0]}
              </T>
              <T style={[styles.nightS, on && styles.nightSOn]}>
                {first ? dayShort(d, tz) : dayLabel(d, tz).split(" ").slice(1).join(" ")}
              </T>
            </Tap>
          );
        })}
      </ScrollView>

      <Group style={styles.slot}>
        <TimeRow
          label="Start"
          day={dayLabel(start, tz)}
          time={timeLabel(start, tz)}
          earlier={trim.s > 0}
          later={minutes - STEP >= MIN_MINUTES}
          onEarlier={() => {
            setTrim((t) => ({ ...t, s: t.s - STEP }));
          }}
          onLater={() => {
            setTrim((t) => ({ ...t, s: t.s + STEP }));
          }}
        />
        <TimeRow
          label="End"
          day={dayLabel(end, tz)}
          time={timeLabel(end, tz)}
          earlier={minutes - STEP >= MIN_MINUTES}
          later={trim.e > 0}
          onEarlier={() => {
            setTrim((t) => ({ ...t, e: t.e + STEP }));
          }}
          onLater={() => {
            setTrim((t) => ({ ...t, e: t.e - STEP }));
          }}
        />
      </Group>
      <T v="s" style={styles.hint}>
        {host} offers {timeLabel(slotStart, tz)}–{timeLabel(slotEnd, tz)}
        {minutes < slotMinutes ? "." : ". Need less? Book fewer hours and pay less."}
      </T>
      <EnergyNote maxKw={listing.maxKw} minutes={minutes} estimate style={styles.energy} />

      <SectionLabel title="Price" />
      <View style={styles.price}>
        <KV
          large
          k={`${hoursLabel(minutes)} × ${money(slot.pricePerHourCents, slot.currency)}`}
          v={amount}
        />
        <KV large k="Service fee" v="None" />
        <Hr m={12} />
        <View style={styles.total}>
          <T style={styles.totalK}>Held on your card</T>
          <T num style={styles.totalV}>
            {amount}
          </T>
        </View>
        <T v="s" style={styles.how}>
          A hold, not a charge. You're charged after the session. The hold is released if the
          charger doesn't charge your car, if {host} {instant ? "" : "declines or "}cancels, or if
          you cancel by {cutLabel}. Cancel after that, or don't turn up, and the full price is
          charged.
        </T>
      </View>

      <SectionLabel title="Your car" />
      <View style={styles.plate}>
        <Field
          value={plate}
          onChange={setTypedPlate}
          placeholder="Number plate"
          maxLength={12}
          capitals="characters"
        />
        <T v="s" style={styles.plateNote}>
          {host} sees it on your booking, so they know which car is yours.
        </T>
      </View>

      <SectionLabel title="Card" />
      {card === undefined ? (
        <Row
          plain
          icon="card"
          label="Add a card"
          chevron
          onPress={() => {
            router.push("/account");
          }}
        />
      ) : (
        <Row
          plain
          icon="card"
          label={`Card •••• ${card.last4}`}
          sub={`Expires ${String(card.expMonth).padStart(2, "0")}/${String(card.expYear % 100).padStart(2, "0")}`}
          end={<T style={styles.change}>Change</T>}
          onPress={() => {
            router.push("/account");
          }}
          testID="Change card"
        />
      )}

      <View style={styles.policy}>
        {instant ? null : (
          <PolicyItem
            small
            icon="hourglass"
            title={`${host} has until ${answerLabel} to answer`}
            sub="If the host declines or doesn't answer in time, the hold is released."
          />
        )}
        <PolicyItem
          small
          icon="clock"
          title={`Free cancellation until ${cutLabel}`}
          sub={`${hoursLabel(listing.cancellationCutoffMinutes)} before the start`}
        />
      </View>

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

function TimeRow({
  label,
  day,
  time,
  earlier,
  later,
  onEarlier,
  onLater,
}: {
  readonly label: string;
  readonly day: string;
  readonly time: string;
  readonly earlier: boolean;
  readonly later: boolean;
  readonly onEarlier: () => void;
  readonly onLater: () => void;
}) {
  return (
    <View style={styles.timeRow}>
      <View style={styles.flex}>
        <T style={styles.timeLabel}>{label}</T>
        <T v="s">{day}</T>
      </View>
      <View style={styles.stepper}>
        <StepButton
          icon="minus"
          label={`${label} 30 minutes earlier`}
          enabled={earlier}
          onPress={onEarlier}
        />
        <T num style={styles.when}>
          {time}
        </T>
        <StepButton
          icon="plus"
          label={`${label} 30 minutes later`}
          enabled={later}
          onPress={onLater}
        />
      </View>
    </View>
  );
}

function StepButton({
  icon,
  label,
  enabled,
  onPress,
}: {
  readonly icon: "minus" | "plus";
  readonly label: string;
  readonly enabled: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }}
      testID={label}
      disabled={!enabled}
      onPress={onPress}
      style={[styles.stepBtn, !enabled && styles.stepOff]}
    >
      <Icon name={icon} size={20} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  sum: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingTop: 8,
    paddingBottom: 4,
    paddingHorizontal: pad,
  },
  sumS: { marginTop: 2 },
  nights: { gap: 10, paddingHorizontal: pad, paddingBottom: 4 },
  night: {
    height: 58,
    minWidth: 64,
    paddingHorizontal: 16,
    borderRadius: radius.s,
    borderWidth: 2,
    borderColor: color.outline,
    alignItems: "center",
    justifyContent: "center",
  },
  nightOn: { backgroundColor: color.fg, borderColor: color.fg },
  nightT: { fontFamily: font.medium, fontSize: 15, lineHeight: 18, color: color.fg },
  nightTOn: { color: "#000000" },
  nightS: { fontFamily: font.medium, fontSize: 12, lineHeight: 15, color: color.fg2 },
  nightSOn: { color: color.outline },
  slot: { marginTop: 8 },
  timeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 18,
    paddingHorizontal: 20,
  },
  timeLabel: { fontFamily: font.medium, fontSize: 18, lineHeight: 23, color: color.fg },
  stepper: { flexDirection: "row", alignItems: "center", gap: 6 },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.s,
    backgroundColor: color.card2,
    alignItems: "center",
    justifyContent: "center",
  },
  stepOff: { opacity: 0.35 },
  when: {
    fontFamily: font.semibold,
    fontSize: 28,
    letterSpacing: -0.5,
    minWidth: 92,
    textAlign: "center",
    color: color.fg,
  },
  hint: { paddingTop: 10, paddingHorizontal: pad, fontSize: 14 },
  energy: { marginTop: 16, marginHorizontal: 16 },
  price: { marginHorizontal: pad },
  total: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 },
  totalK: { fontFamily: font.semibold, fontSize: 20, color: color.fg },
  totalV: { fontFamily: font.semibold, fontSize: 28, letterSpacing: -0.5, color: color.fg },
  how: { marginTop: 10, lineHeight: 22 },
  change: { fontFamily: font.semibold, fontSize: 15, color: color.fg },
  plate: { paddingHorizontal: pad },
  plateNote: { marginTop: 8 },
  policy: { paddingTop: 8, paddingHorizontal: pad },
  dockNote: { marginTop: 10 },
});
