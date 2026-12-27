import type { HostCharger } from "@nd/domain";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { failureText } from "../../data/api/errors.ts";
import { useClient, useData, useNow } from "../../data/DataProvider.tsx";
import { streetOf } from "../../features/journey2/booking-view.ts";
import { silentMinutes, toHostCents } from "../../features/journey3/host.tsx";
import { SilentNotice } from "../../features/journey3/SilentNotice.tsx";
import { money, timeLabel } from "../../lib/format.ts";
import { color, pad, radius } from "../../theme/tokens.ts";
import { Gap, SectionHeading } from "../../ui/Bits.tsx";
import { Button } from "../../ui/Button.tsx";
import { Stepper, Toggle } from "../../ui/Controls.tsx";
import { DemoStrip } from "../../ui/DemoStrip.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Card, Group, KV, Row, RowValue } from "../../ui/List.tsx";
import { LoadState } from "../../ui/LoadState.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Outcome } from "../../ui/Outcome.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Sheet } from "../../ui/Sheet.tsx";
import { T, type Tone } from "../../ui/T.tsx";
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

const PRICE_STEP = 10;

function nightsLabel(nights: readonly number[]): string {
  if (nights.length === 7) return "Every night";
  if (nights.length === 0) return "No nights, so nobody can book";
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

/** "8 h, ending the next morning": what a start and an end come to. */
function spanLabel(from: number, to: number): string {
  const length = (to - from + 24) % 24;
  const next = to <= from ? (to < 12 ? ", ending the next morning" : ", ending the next day") : "";
  return `${String(length)}\u00a0h${next}`;
}

/** The sheet that is open over the settings. */
type Open = "hours" | "cancellation" | "connection";

/** The host's charger: price, nights and hours, bookings, and its connection. */
export default function ChargerSettings() {
  const client = useClient();
  const toast = useToast();
  const now = useNow(15_000);
  const [open, setOpen] = useState<Open | undefined>();
  // The sheet that is open when a save is answered, which can be another than when it was sent.
  const sheet = useRef(open);
  // Why the last save from a sheet failed: a toast would show under the sheet.
  const [problem, setProblem] = useState<string | undefined>();
  const { data, error, reload } = useData(async (c) => {
    const dash = await c.hostDashboard();
    const card = dash.chargers[0];
    if (card === undefined) return null;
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
        <TopBar title="Charger settings" />
        <LoadState error={error} onRetry={reload} />
      </Screen>
    );
  if (data === null)
    return (
      <Screen
        testID="screen-settings"
        dock={
          <Button
            label="Share your charger"
            onPress={() => {
              router.replace("/host/connect");
            }}
          />
        }
      >
        <TopBar title="Charger settings" />
        <Gap size={96} />
        <Outcome
          icon="plug"
          title="No charger yet"
          text="Share yours, and set its price and nights here."
        />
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
  const stale = silentMinutes(seenAt, now) !== undefined;
  const charging = card.pill === "charging";
  // Nothing about a charger that has gone quiet is certain, so nothing here says it is.
  const silent = stale || ch.status === "offline";
  const status = statusOf(ch, silent, charging);

  const show = (next: Open | undefined) => {
    sheet.current = next;
    setProblem(undefined);
    setOpen(next);
  };

  /** Saves a change; says why when it fails, where it can be seen. Resolves to whether it saved. */
  const save = (patch: Parameters<typeof client.updateCharger>[1]) =>
    client.updateCharger(ch.id, patch).then(
      () => {
        setProblem(undefined);
        return true;
      },
      (error: unknown) => {
        const text = failureText(error, "Couldn't save that. Try again in a moment.");
        if (sheet.current === undefined) toast(text, "warn");
        else setProblem(text);
        return false;
      },
    );
  const savePrice = (cents: number) => save({ pricePerHourCents: cents });
  const saveCutoff = (minutes: number) => save({ cancellationCutoffMinutes: minutes });
  const setNights = (next: readonly number[], start = from, end = to) => {
    void save({ availability: next.map((weekday) => ({ weekday, start, end })) });
  };

  const close = () => {
    show(undefined);
  };
  const failed =
    problem === undefined ? null : (
      <Notice tone="bad" style={styles.inSheet} testID="save-problem">
        {problem}
      </Notice>
    );

  return (
    <Screen testID="screen-settings">
      <TopBar title="Charger settings" />
      <View style={styles.hero}>
        <View style={styles.flex}>
          <T v="l" accessibilityRole="header">
            {streetOf(ch.address) ?? "Your charger"}
          </T>
          <T v="b" tone={status.tone} style={styles.status}>
            {status.label}
          </T>
          {charging && live !== undefined ? (
            <T v="s">
              {live.driverFirstName}, until {timeLabel(new Date(live.end), tz)}
            </T>
          ) : status.sub === undefined ? null : (
            <T v="s">{status.sub}</T>
          )}
        </View>
        <View style={silent ? styles.dimmed : undefined}>
          <Zappi
            model={ch.model.toLowerCase().includes("glo") ? "glo" : "v2"}
            finish={ch.finish}
            state={
              silent
                ? "offline"
                : ch.status === "faulted"
                  ? "fault"
                  : charging
                    ? "busy"
                    : ch.status === "onboarding"
                      ? "offline"
                      : "available"
            }
            tethered={ch.connectorType === "tethered"}
          />
        </View>
      </View>

      {silent ? (
        <View style={styles.notice}>
          <SilentNotice
            minutes={
              seen === undefined ? undefined : Math.floor((now.getTime() - seen.getTime()) / 60_000)
            }
            onCheck={reload}
          />
        </View>
      ) : ch.status === "faulted" ? (
        <Notice tone="bad" title="Your Zappi reports a fault" style={styles.notice}>
          Its display says what is wrong.
        </Notice>
      ) : null}

      <SectionHeading title="Price" />
      <Group>
        <Row
          label="Per hour"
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
        <Row
          label="8 hours pays you"
          sub="After the card fee"
          end={<RowValue value={money(toHostCents(price * 8), ch.currency)} tone="accent" />}
        />
      </Group>

      <SectionHeading title="When it's shared" />
      <View style={styles.days} accessibilityLabel="Nights offered">
        {DAYS.map((d) => {
          const on = nights.includes(d.weekday);
          return (
            <Tap
              key={d.weekday}
              accessibilityRole="checkbox"
              accessibilityLabel={d.name}
              accessibilityState={{ checked: on }}
              testID={d.name}
              onPress={() => {
                setNights(
                  on ? nights.filter((n) => n !== d.weekday) : [...nights, d.weekday].sort(),
                );
              }}
              style={styles.day}
            >
              <View style={[styles.circle, on && styles.dayOn]}>
                <T v="s" w="semibold" tone={on ? "ink" : "fg2"}>
                  {d.letter}
                </T>
              </View>
            </Tap>
          );
        })}
      </View>
      <T v="s" style={styles.nights} testID="nights-sub">
        {nightsLabel(nights)}
      </T>
      <Group>
        <Row
          label="Hours"
          end={<RowValue value={`${from}–${to}`} />}
          chevron
          onPress={() => {
            show("hours");
          }}
        />
        <Row
          label="Taking bookings"
          sub={ch.acceptingBookings ? "Drivers can find it" : "Paused, hidden from drivers"}
          end={
            <Toggle
              label="Taking bookings"
              value={ch.acceptingBookings}
              onChange={(acceptingBookings) => {
                void save({ acceptingBookings });
              }}
            />
          }
        />
      </Group>

      <SectionHeading title="Bookings" />
      <Group>
        <Row
          label="Approve each one"
          sub={ch.instantBook ? "Drivers book straight away" : "You answer within 24 hours"}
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
          sub={`Until ${String(cutoff)} h before the start`}
          chevron
          onPress={() => {
            show("cancellation");
          }}
        />
      </Group>

      <SectionHeading title="Charger" />
      <Group>
        <Row
          icon="plug"
          label="Connection details"
          sub="Serial number and firmware"
          chevron
          onPress={() => {
            show("connection");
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
        open={open === "hours"}
        onClose={close}
        title="Hours"
        text="Drivers can book any time between these. Many hosts offer their cheap night rate."
        testID="sheet-hours"
      >
        <Group style={styles.inSheet}>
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
        </Group>
        <T v="s" style={styles.span}>
          {spanLabel(hourOf(from), hourOf(to))}
        </T>
        {failed}
        <Button label="Done" onPress={close} />
      </Sheet>

      <Sheet
        open={open === "cancellation"}
        onClose={close}
        title="Free cancellation"
        text="After this, a driver who cancels pays in full. Bookings already made keep the time they were made with."
        testID="sheet-cancellation"
      >
        <Group style={styles.inSheet}>
          <Row
            label="Until"
            end={
              <Stepper
                label="cancellation time"
                value={`${String(cutoff)} h before`}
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
        {failed}
        <Button label="Done" onPress={close} />
      </Sheet>

      <Sheet
        open={open === "connection"}
        onClose={close}
        title="Connection details"
        testID="sheet-connection"
      >
        <Card style={styles.inSheet}>
          <View style={styles.facts}>
            <KV
              k="Status"
              v={
                <View style={styles.connection}>
                  <View style={[styles.dot, { backgroundColor: color[status.light] }]} />
                  <T v="s" tone="fg">
                    {status.connection}
                  </T>
                </View>
              }
            />
            <KV k="Model" v={`myenergi ${ch.model}`} />
            <KV k="Cable" v={ch.connectorType === "tethered" ? "Tethered" : "Untethered"} />
            <KV k="Serial number" v={ch.serial} />
            <KV k="Firmware" v={ch.firmware ?? "Unknown"} />
            <CopyRow k="ChargeboxID" v={ch.chargeboxId} />
          </View>
        </Card>
        <T v="s" style={styles.password}>
          We showed the password once, when you connected. To get a new one, connect again.
        </T>
        <Button
          label="Connect again"
          kind="fill"
          onPress={() => {
            close();
            router.push("/host/connect");
          }}
        />
      </Sheet>
    </Screen>
  );
}

interface Status {
  readonly label: string;
  readonly tone: Tone;
  readonly sub?: string;
  /** The same on the connection sheet, about the connection alone. */
  readonly connection: string;
  /** The dot beside it. */
  readonly light: "accent" | "warn" | "bad" | "fg3";
}

function statusOf(ch: HostCharger, silent: boolean, charging: boolean): Status {
  if (silent)
    return {
      label: charging ? "Last known: charging" : "Offline",
      tone: "fg2",
      connection: "Not heard from",
      light: "warn",
    };
  switch (ch.status) {
    case "online":
    case "offline":
      if (charging)
        return { label: "Charging", tone: "busy", connection: "Connected", light: "accent" };
      return ch.acceptingBookings
        ? {
            label: "Available",
            tone: "accent",
            sub: "Locked until a booking starts",
            connection: "Connected",
            light: "accent",
          }
        : { label: "Not taking bookings", tone: "fg2", connection: "Connected", light: "accent" };
    case "faulted":
      return { label: "Fault", tone: "bad", connection: "Connected, with a fault", light: "bad" };
    case "onboarding":
      return {
        label: "Connecting",
        tone: "fg2",
        sub: "Waiting for its first message",
        connection: "Not connected yet",
        light: "fg3",
      };
  }
}

/** A value to copy, laid out as the facts above it. A tick says it was copied, as a toast would be under the sheet. */
function CopyRow({ k, v }: { readonly k: string; readonly v: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Tap
      spring={false}
      accessibilityRole="button"
      accessibilityLabel={`Copy ${k}, ${v}`}
      testID={`Copy ${k}`}
      onPress={() => {
        void Clipboard.setStringAsync(v).then(() => {
          setCopied(true);
          AccessibilityInfo.announceForAccessibility(`${k} copied`);
        });
      }}
      style={styles.copy}
    >
      <KV
        k={k}
        v={
          <View style={styles.connection}>
            <T v="xs" tone="fg" mono>
              {v}
            </T>
            <Icon
              name={copied ? "check" : "copy"}
              size={18}
              color={copied ? color.accent : color.fg2}
            />
          </View>
        }
      />
    </Tap>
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
    <Row
      label={label}
      end={
        <Stepper
          label={`${label.toLowerCase()} time`}
          names={{ minus: `Earlier ${label.toLowerCase()}`, plus: `Later ${label.toLowerCase()}` }}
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
      }
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  hero: { flexDirection: "row", alignItems: "center", gap: 12, marginLeft: pad, marginRight: 12 },
  status: { marginTop: 8 },
  dimmed: { opacity: 0.5 },
  notice: { marginTop: 16 },
  // The nights share the width, at least 44 pt each to tap, with the circles clear of each other.
  days: { flexDirection: "row", marginHorizontal: pad - 3 },
  day: { flex: 1, height: 44, alignItems: "center", justifyContent: "center" },
  circle: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: color.outline,
  },
  dayOn: { backgroundColor: color.fg, borderColor: color.fg },
  nights: { marginTop: 12, marginBottom: 20, marginHorizontal: pad },
  // The sheet has the margin already.
  inSheet: { marginHorizontal: 0, marginBottom: 10 },
  copy: { minHeight: 44, justifyContent: "center" },
  connection: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 8, height: 8, borderRadius: radius.full },
  facts: { paddingVertical: 10, paddingHorizontal: 20 },
  span: { marginTop: -4, marginBottom: 10 },
  password: { marginBottom: 10 },
});
