import type { HostCharger } from "@nd/domain";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { failureText } from "../../data/api/errors.ts";
import { useClient, useData, useNow } from "../../data/DataProvider.tsx";
import { streetOf } from "../../features/journey2/booking-view.ts";
import { toHostCents } from "../../features/journey3/host.tsx";
import { agoLabel, money, timeLabel } from "../../lib/format.ts";
import { color, font, pad, radius } from "../../theme/tokens.ts";
import { SectionLabel } from "../../ui/Bits.tsx";
import { Button } from "../../ui/Button.tsx";
import { Stepper, Toggle } from "../../ui/Controls.tsx";
import { DemoStrip } from "../../ui/DemoStrip.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Group, KV, Row } from "../../ui/List.tsx";
import { LoadFailed } from "../../ui/LoadFailed.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Sheet } from "../../ui/Sheet.tsx";
import { T } from "../../ui/T.tsx";
import { Tap } from "../../ui/Tap.tsx";
import { useToast } from "../../ui/Toast.tsx";
import { TopBar } from "../../ui/TopBar.tsx";
import { Zappi } from "../../ui/Zappi.tsx";

const DAYS = [
  { weekday: 1, letter: "M", name: "Monday" },
  { weekday: 2, letter: "T", name: "Tuesday" },
  { weekday: 3, letter: "W", name: "Wednesday" },
  { weekday: 4, letter: "T", name: "Thursday" },
  { weekday: 5, letter: "F", name: "Friday" },
  { weekday: 6, letter: "S", name: "Saturday" },
  { weekday: 7, letter: "S", name: "Sunday" },
] as const;

const STALE_MINUTES = 10;
const PRICE_STEP = 10;

function nightsLabel(nights: readonly number[]): string {
  if (nights.length === 7) return "Every night";
  if (nights.length === 0) return "No nights: not taking bookings";
  if (nights.length === 6) {
    const missing = DAYS.find((d) => !nights.includes(d.weekday));
    return `Every night except ${missing?.name ?? ""}`;
  }
  return DAYS.filter((d) => nights.includes(d.weekday))
    .map((d) => d.name.slice(0, 3))
    .join(", ");
}

/**
 * A stepper's number while a change to it saves. The number sent shows at
 * once, until the reloaded charger replaces it, and the stepper is disabled
 * until the save is answered, so the next tap starts from the number sent and
 * not from the one loaded before. A save that fails puts the loaded number back.
 */
function usePendingStep(loaded: number | undefined) {
  const [sent, setSent] = useState<{ readonly value: number; readonly from: number | undefined }>();
  const [busy, setBusy] = useState(false);
  const value = sent !== undefined && loaded === sent.from ? sent.value : loaded;
  const step = (next: number, save: (value: number) => Promise<boolean>) => {
    setSent({ value: next, from: loaded });
    setBusy(true);
    void save(next).then((saved) => {
      if (!saved) setSent(undefined);
      setBusy(false);
    });
  };
  return { value, busy, step };
}

const hourOf = (hhmm: string) => Number(hhmm.slice(0, 2));
const hhmm = (h: number) => `${String(((h % 24) + 24) % 24).padStart(2, "0")}:00`;

/** The host's charger: price, nights and hours, approval, and the charger itself. */
export default function ChargerSettings() {
  const client = useClient();
  const toast = useToast();
  const now = useNow(15_000);
  const [hoursOpen, setHoursOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { data, error, reload } = useData(async (c) => {
    const dash = await c.hostDashboard();
    const card = dash.chargers[0];
    if (card === undefined) return undefined;
    const charger = await c.hostCharger(card.id);
    const live = dash.tonight.find((b) => b.status === "active" || b.status === "arrived");
    const session = live === undefined ? undefined : await c.session(live.id);
    return { tz: dash.timezone, card, charger, live, session };
  }, []);
  const priceStep = usePendingStep(data?.charger.pricePerHourCents ?? undefined);
  const cutoffStep = usePendingStep(data?.charger.cancellationCutoffMinutes);

  if (data === undefined)
    return (
      <Screen testID="screen-settings">
        <LoadFailed error={error} onRetry={reload} />
      </Screen>
    );
  const { tz, card, charger: ch, live, session } = data;
  const nights = [...new Set(ch.availability.map((w) => w.weekday))].sort();
  const from = ch.availability[0]?.start ?? "23:00";
  const to = ch.availability[0]?.end ?? "07:00";
  const price = priceStep.value ?? 0;
  const cutoff = (cutoffStep.value ?? ch.cancellationCutoffMinutes) / 60;
  const seenAt = session?.lastSeenAt ?? ch.lastHeartbeatAt;
  const seen = seenAt === null ? undefined : new Date(seenAt);
  const stale = seen !== undefined && now.getTime() - seen.getTime() > STALE_MINUTES * 60_000;
  const charging = card.pill === "charging";

  /** Saves a change; says why in a toast when it fails. Resolves to whether it saved. */
  const save = (patch: Parameters<typeof client.updateCharger>[1]) =>
    client.updateCharger(ch.id, patch).then(
      () => true,
      (error: unknown) => {
        toast(failureText(error, "Couldn't save that. Try again in a moment."));
        return false;
      },
    );
  const savePrice = (cents: number) => save({ pricePerHourCents: cents });
  const saveCutoff = (minutes: number) => save({ cancellationCutoffMinutes: minutes });
  const setNights = (next: readonly number[], start = from, end = to) => {
    void save({ availability: next.map((weekday) => ({ weekday, start, end })) });
  };

  return (
    <Screen testID="screen-settings">
      <TopBar title="Charger settings" />
      <View style={styles.hero}>
        <View style={styles.flex}>
          <T v="l">{streetOf(ch.address) ?? "Your charger"}</T>
          <T
            style={[
              styles.light,
              { color: stale ? color.fg2 : charging ? color.busy : color.accent },
            ]}
          >
            {charging && live !== undefined
              ? `Charging · ${live.driverFirstName} until ${timeLabel(new Date(live.end), tz)}`
              : statusLine(ch)}
          </T>
          {stale ? <T style={styles.where}>Last heard from {agoLabel(seen, now)}</T> : null}
          <T style={styles.where}>{ch.model}</T>
        </View>
        <Zappi
          model="v2"
          finish={ch.finish}
          state={stale ? "offline" : charging ? "busy" : "available"}
          size="md"
        />
      </View>

      <SectionLabel title="Price" />
      <Group>
        <Row
          label="Price per hour"
          labelSize={17}
          sub="For each hour booked"
          end={
            <Stepper
              label="price"
              value={money(price, ch.currency)}
              minusDisabled={priceStep.busy || price <= 50}
              plusDisabled={priceStep.busy || price >= 1000}
              onMinus={() => {
                priceStep.step(price - PRICE_STEP, savePrice);
              }}
              onPlus={() => {
                priceStep.step(price + PRICE_STEP, savePrice);
              }}
            />
          }
        />
        <View style={styles.hint}>
          <KV k="An 8 h night" v={money(price * 8, ch.currency)} />
          <KV k="To you, after Stripe’s card fee" v={money(toHostCents(price * 8), ch.currency)} />
          <T style={styles.hintP}>
            Your Zappi gives about {Math.round(ch.maxKw)} kWh each hour at {ch.maxKw} kW. Drivers
            see that as an estimate; they pay for the hours they book, however much their car takes.
          </T>
        </View>
      </Group>
      <T style={styles.note}>
        Stripe’s card fee is 1.5% + €0.25 a booking. NightDock takes no fee.
      </T>

      <SectionLabel title="When" />
      <Group>
        <Row
          label="Hours"
          labelSize={17}
          sub="Often your night rate"
          end={
            <T num style={styles.endV}>
              {from}–{to}
            </T>
          }
          chevron
          onPress={() => {
            setHoursOpen(true);
          }}
        />
        <View style={styles.wrap}>
          <View style={styles.wrapBody}>
            <T style={styles.label}>Nights</T>
            <T style={styles.sub} testID="nights-sub">
              {nightsLabel(nights)}
            </T>
          </View>
          <View
            style={styles.days}
            accessibilityRole="radiogroup"
            accessibilityLabel="Nights offered"
          >
            {DAYS.map((d, i) => {
              const on = nights.includes(d.weekday);
              return (
                <Tap
                  key={d.weekday}
                  accessibilityRole="button"
                  accessibilityLabel={d.name}
                  accessibilityState={{ selected: on }}
                  testID={d.name}
                  onPress={() => {
                    setNights(
                      on ? nights.filter((n) => n !== d.weekday) : [...nights, d.weekday].sort(),
                    );
                  }}
                  style={[styles.day, i > 0 && styles.dayLine, on && styles.dayOn]}
                >
                  <T style={[styles.dayT, on && styles.dayTOn]}>{d.letter}</T>
                </Tap>
              );
            })}
          </View>
        </View>
      </Group>

      <SectionLabel title="Bookings" />
      <Group>
        <Row
          label="Approve each booking"
          labelSize={17}
          sub={
            ch.instantBook
              ? "Off: drivers book straight away"
              : "On: you approve each request within 24 h"
          }
          end={
            <Toggle
              label="Approve each booking"
              value={!ch.instantBook}
              onChange={(approve) => {
                void save({ instantBook: !approve });
              }}
            />
          }
        />
        <Row
          label="Free cancellation"
          labelSize={17}
          sub="Before the start. Later is charged in full"
          end={
            <Stepper
              label="cancellation time"
              value={`${String(cutoff)} h`}
              minusDisabled={cutoffStep.busy || cutoff <= 1}
              plusDisabled={cutoffStep.busy || cutoff >= 24}
              onMinus={() => {
                cutoffStep.step((cutoff - 1) * 60, saveCutoff);
              }}
              onPlus={() => {
                cutoffStep.step((cutoff + 1) * 60, saveCutoff);
              }}
            />
          }
        />
      </Group>

      <SectionLabel title="Charger" />
      <Group>
        <View style={styles.details}>
          <Detail k="Model" v={`myenergi ${ch.model}`} />
          <Detail k="Serial" v={ch.serial} />
          <Detail k="Firmware" v={ch.firmware ?? "Unknown"} />
          <Detail k="Cable" v={ch.connectorType === "tethered" ? "Tethered" : "Untethered"} />
          <Detail
            k="Connection"
            v={ch.status === "online" ? "OCPP, connected" : `OCPP, ${ch.status}`}
            last
          />
        </View>
        <Row
          label="Connection details"
          labelSize={17}
          sub="OCPP server, ChargeboxID and password"
          chevron
          onPress={() => {
            setDetailsOpen(true);
          }}
        />
      </Group>

      {live === undefined ? null : (
        <DemoStrip
          caption="preview"
          options={[
            {
              label: "Not heard from for 14 min",
              active: stale,
              onPress: (demo) => {
                demo.setSession(live.id, stale ? "charging" : "stale");
              },
            },
          ]}
        />
      )}

      <Sheet
        open={hoursOpen}
        onClose={() => {
          setHoursOpen(false);
        }}
        title="Hours"
        text="Drivers can book any hours inside this window. Many hosts offer their cheap night rate."
        testID="sheet-hours"
      >
        <View style={styles.sheetRows}>
          <HourRow
            label="From"
            value={from}
            onChange={(h) => {
              setNights(nights, hhmm(h), to);
            }}
            disabledAt={hourOf(to)}
          />
          <HourRow
            label="To"
            value={to}
            onChange={(h) => {
              setNights(nights, from, hhmm(h));
            }}
            disabledAt={hourOf(from)}
          />
        </View>
        <Button
          label="Done"
          onPress={() => {
            setHoursOpen(false);
          }}
        />
      </Sheet>

      <Sheet
        open={detailsOpen}
        onClose={() => {
          setDetailsOpen(false);
        }}
        title="Connection details"
        text="These are in your Zappi’s OCPP settings in the myenergi app. The password was shown once, when you connected; to set a new one, connect the charger again."
        testID="sheet-connection"
      >
        <View style={styles.sheetRows}>
          <KV k="ChargeboxID" v={ch.chargeboxId} />
          <KV k="Status" v={ch.status === "online" ? "Connected" : ch.status} />
        </View>
        <View style={styles.stack}>
          <Button
            label="Connect again"
            kind="outline"
            onPress={() => {
              setDetailsOpen(false);
              router.push("/host/connect");
            }}
          />
          <Button
            label="Close"
            onPress={() => {
              setDetailsOpen(false);
            }}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function statusLine(ch: HostCharger): string {
  switch (ch.status) {
    case "online":
      return ch.acceptingBookings
        ? "Available · locked until a booking starts"
        : "Not taking bookings";
    case "offline":
      return "Offline";
    case "faulted":
      return "Fault reported";
    case "onboarding":
      return "Connecting";
  }
}

function Detail({
  k,
  v,
  last = false,
}: {
  readonly k: string;
  readonly v: string;
  readonly last?: boolean;
}) {
  return (
    <View style={[styles.detail, !last && styles.detailLine]}>
      <T style={styles.detailK}>{k}</T>
      <T num style={styles.detailV}>
        {v}
      </T>
    </View>
  );
}

function HourRow({
  label,
  value,
  onChange,
  disabledAt,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (hour: number) => void;
  readonly disabledAt: number;
}) {
  const h = hourOf(value);
  return (
    <View style={styles.hourRow}>
      <View style={styles.hourL}>
        <Icon name="clock" color={color.fg2} />
        <T style={styles.label}>{label}</T>
      </View>
      <Stepper
        label={`${label.toLowerCase()} time`}
        value={value}
        minusDisabled={(h + 23) % 24 === disabledAt}
        plusDisabled={(h + 1) % 24 === disabledAt}
        onMinus={() => {
          onChange(h - 1);
        }}
        onPlus={() => {
          onChange(h + 1);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  hero: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingLeft: pad,
    paddingRight: 16,
    paddingBottom: 4,
  },
  light: { marginTop: 6, fontFamily: font.medium, fontSize: 15 },
  where: { marginTop: 2, fontFamily: font.regular, fontSize: 14, color: color.fg2 },
  hint: { paddingTop: 4, paddingBottom: 14, paddingHorizontal: 20 },
  hintP: { marginTop: 6, fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: color.fg2 },
  note: {
    paddingTop: 10,
    paddingHorizontal: pad,
    fontFamily: font.regular,
    fontSize: 13,
    color: color.fg3,
  },
  endV: { fontFamily: font.regular, fontSize: 15, color: color.fg },
  wrap: { paddingVertical: 18, paddingHorizontal: 8, gap: 14 },
  wrapBody: { paddingHorizontal: 12 },
  label: { fontFamily: font.medium, fontSize: 17, lineHeight: 22, color: color.fg },
  sub: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: color.fg2, marginTop: 2 },
  days: {
    flexDirection: "row",
    borderWidth: 2,
    borderColor: color.outline,
    borderRadius: radius.s,
    overflow: "hidden",
  },
  day: { flex: 1, minWidth: 40, height: 44, alignItems: "center", justifyContent: "center" },
  dayLine: { borderLeftWidth: 1, borderLeftColor: color.outline },
  dayOn: { backgroundColor: color.fg, borderLeftColor: color.fg },
  dayT: { fontFamily: font.semibold, fontSize: 15, color: color.fg2 },
  dayTOn: { color: "#000000" },
  details: { paddingVertical: 6, paddingHorizontal: 20 },
  detail: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 12 },
  detailLine: { borderBottomWidth: 1, borderBottomColor: color.line },
  detailK: { fontFamily: font.regular, fontSize: 15, color: color.fg2 },
  detailV: {
    fontFamily: font.regular,
    fontSize: 15,
    color: color.fg,
    textAlign: "right",
    flexShrink: 1,
  },
  sheetRows: { marginBottom: 20, gap: 4 },
  hourRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  hourL: { flexDirection: "row", alignItems: "center", gap: 12 },
  stack: { gap: 12 },
});
