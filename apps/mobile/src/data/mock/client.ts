/**
 * The phase 1 client: an in-memory back end with the mock-ups' people and
 * numbers, so every journey can be tapped through end to end. It follows the
 * API's rules where the screens depend on them (prices from `quote`, card fees
 * from `chargeSplit`, request deadlines, the arrival window, holds released or
 * charged) and answers with the API's own contract shapes.
 *
 * Time runs on a demo clock: each scenario starts at the time of day its
 * mock-up shows (18:02, 19:12 or 23:48 today in Dublin) and then ticks in real
 * time, so countdowns move and night-time states make sense at any hour.
 */
import {
  type Arrival,
  ARRIVAL_LEAD_MINUTES,
  type Booking,
  type BookingStatus,
  type ChargerListing,
  type ChargerSearchResult,
  type ChargerSettingsPatch,
  chargeSplit,
  createBookingBodySchema,
  DEFAULT_CARD_FEE_BPS,
  DEFAULT_CARD_FEE_FIXED_CENTS,
  type HostCharger,
  type HostDashboard,
  type LiveSessionStatus,
  type Me,
  type PaymentStatus,
  quote,
  type Receipt,
  REVIEW_WINDOW_DAYS,
  type ReviewPage,
  type ServerMessage,
  SESSION_FAILURE_MESSAGES,
  type SessionFailureReason,
  type SessionState,
  START_TIMEOUT_SECONDS,
  summarizeRating,
} from "@nd/domain";

import { addDays, DEFAULT_TIME_ZONE, wallClock, zonedTime } from "../../lib/format.ts";
import { ApiError } from "../api/errors.ts";
import type {
  DemoControls,
  DemoSessionState,
  NdClient,
  Scenario,
  StartOutcome,
} from "../client.ts";
import { nightFrom } from "../select.ts";
import {
  AOIFE_REVIEWS,
  CHARGERS,
  type DemoCharger,
  demoId,
  DRIVER_HISTORY,
  DRIVERS,
  GENERIC_REVIEWS,
  HOST_CHARGER,
  HOST_HISTORY,
  ID,
  ME,
} from "./fixtures.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const TZ = DEFAULT_TIME_ZONE;
const FEES = {
  platformFeeBps: 0,
  cardFeeBps: DEFAULT_CARD_FEE_BPS,
  cardFeeFixedCents: DEFAULT_CARD_FEE_FIXED_CENTS,
};

/** Charging power on a 7.4 kW single-phase charger, as the mock-ups show it. */
const KW = 7.2;
/** Where the demo car is full: the mock-ups' 31.4 kWh night. */
const CAR_FULL_KWH = 31.4;

/** The time of day each scenario's home shows in the mock-ups. */
const SCENARIO_TIME: Record<Scenario, readonly [number, number]> = {
  new: [18, 2],
  booked: [19, 12],
  host: [23, 48],
};

interface Rec {
  id: string;
  chargerId: string;
  role: "driver" | "host";
  status: BookingStatus;
  start: Date;
  end: Date;
  pricePerHourCents: number;
  driverFirstName: string | null;
  hostFirstName: string;
  createdAt: Date;
  cancelledAt: Date | null;
  cancelledBy: "driver" | "host" | "system" | null;
  payment: PaymentStatus | null;
  kwh: number | null;
  arrivedAt: Date | null;
  plate: string;
  /** The host's free-cancellation cutoff when the booking was made. */
  cutoffMinutes: number;
  /** The charger never charged the car: the hold was released. */
  failed: boolean;
  reviewed: boolean;
}

interface Sim {
  status: LiveSessionStatus;
  startedAt: Date | null;
  startAt: Date | null;
  stoppedAt: Date | null;
  failure: SessionFailureReason | null;
  stale: boolean;
}

export interface MockOptions {
  readonly scenario?: Scenario;
  /** The real clock; tests pass a fixed one. */
  readonly clock?: () => Date;
  /** How long a remote start takes to answer, in milliseconds. */
  readonly startDelayMs?: number;
}

/** A refusal in the API's own form, so screens handle the mock's failures as they will the API's. */
function refuse(status: number, code: string, title: string, detail?: string): ApiError {
  return ApiError.fromProblem({
    type: `urn:nd:problem:${code}`,
    code,
    title,
    status,
    ...(detail === undefined ? {} : { detail }),
    instance: "",
    requestId: "mock",
  });
}

function charger(id: string): DemoCharger {
  const found = CHARGERS.find((c) => c.id === id || c.slug === id);
  if (found === undefined) throw new Error(`No such charger: ${id}`);
  return found;
}

function isHostCharger(id: string): boolean {
  return id === HOST_CHARGER.id;
}

function iso(date: Date): string {
  return date.toISOString();
}

function cardFee(amountCents: number): number {
  return amountCents === 0 ? 0 : chargeSplit(amountCents, FEES).cardFeeCents;
}

/** A stable, invented plate for a demo driver. */
function plateFor(name: string): string {
  let n = 7;
  for (const ch of name) n = (n * 31 + (ch.codePointAt(0) ?? 0)) % 90_000;
  return `25-D-${String(10_000 + n)}`;
}

function overlaps(a: { start: Date; end: Date }, b: { start: Date; end: Date }): boolean {
  return a.start < b.end && b.start < a.end;
}

/** The night slot that starts on `day` at `fromHour` and ends the next morning at `toHour`. */
function night(
  day: { year: number; month: number; day: number },
  fromHour: number,
  toHour: number,
) {
  const start = zonedTime(day, fromHour, 0, TZ);
  const endDay = toHour <= fromHour ? { ...day, day: day.day + 1 } : day;
  return { start, end: zonedTime(endDay, toHour, 0, TZ) };
}

export function createMockClient(
  options: MockOptions = {},
): NdClient & { readonly demo: DemoControls } {
  const realClock = options.clock ?? (() => new Date());
  const startDelayMs = options.startDelayMs ?? 4000;
  const changeListeners = new Set<() => void>();
  const messageListeners = new Set<(message: ServerMessage) => void>();

  let scenario: Scenario = options.scenario ?? "new";
  let base = new Date();
  let realStart = new Date();
  let bookings: Rec[] = [];
  let sims = new Map<string, Sim>();
  let instantOverride: boolean | null = null;
  let startOutcome: StartOutcome = "charging";
  let onboardingOutcome: "connects" | "taken" = "connects";
  let hostSettings = {
    pricePerHourCents: HOST_CHARGER.pricePerHourCents as number,
    instantBook: HOST_CHARGER.instantBook as boolean,
    nights: [...HOST_CHARGER.nights],
    from: HOST_CHARGER.from as string,
    to: HOST_CHARGER.to as string,
    acceptingBookings: true,
    cancellationCutoffMinutes: HOST_CHARGER.cancellationCutoffMinutes as number,
  };
  let nextId = 1;

  const now = () => new Date(base.getTime() + (realClock().getTime() - realStart.getTime()));
  const today = () => addDays(now(), 0, TZ);
  const changed = () => {
    for (const listener of changeListeners) listener();
  };
  const emit = (message: ServerMessage) => {
    for (const listener of messageListeners) listener(message);
  };

  function rec(
    partial: Partial<Rec> & Pick<Rec, "chargerId" | "role" | "status" | "start" | "end">,
  ): Rec {
    const isHost = isHostCharger(partial.chargerId);
    const price = isHost
      ? hostSettings.pricePerHourCents
      : charger(partial.chargerId).pricePerHourCents;
    return {
      id: demoId(3, nextId++),
      pricePerHourCents: price,
      driverFirstName: null,
      hostFirstName: isHost
        ? (ME.name.split(" ")[0] ?? "")
        : charger(partial.chargerId).hostFirstName,
      createdAt: new Date(partial.start.getTime() - 2 * DAY),
      cancelledAt: null,
      cancelledBy: null,
      payment: "authorised",
      kwh: null,
      arrivedAt: null,
      plate: ME.plate,
      cutoffMinutes: isHost ? hostSettings.cancellationCutoffMinutes : 120,
      failed: false,
      reviewed: true,
      ...partial,
    };
  }

  /** Days ago → that night's slot of `hours`, starting at 23:00 (or 22:00 for 8 h ending 06:00). */
  function pastNight(daysAgo: number, hours: number) {
    const day = addDays(now(), -daysAgo, TZ);
    const start = zonedTime(day, 23, 0, TZ);
    return { start, end: new Date(start.getTime() + hours * HOUR) };
  }

  function seed(next: Scenario) {
    scenario = next;
    realStart = realClock();
    const [h, m] = SCENARIO_TIME[next];
    base = zonedTime(addDays(realStart, 0, TZ), h, m, TZ);
    bookings = [];
    sims = new Map();
    nextId = 1;
    instantOverride = null;
    const aoife = charger("aoife");

    if (next !== "new") {
      // The driver's own bookings.
      if (next === "booked") {
        const tonight = night(today(), aoife.fromHour, aoife.toHour);
        bookings.push(
          rec({ chargerId: aoife.id, role: "driver", status: "confirmed", ...tonight }),
        );
      }
      bookings.push(
        rec({
          chargerId: aoife.id,
          role: "driver",
          status: "confirmed",
          ...night(addDays(now(), 3, TZ), aoife.fromHour, aoife.toHour),
        }),
      );
      for (const [daysAgo, slug, hours, kwh, outcome] of DRIVER_HISTORY) {
        const c = charger(slug);
        const failed = outcome === "failed";
        bookings.push(
          rec({
            chargerId: c.id,
            role: "driver",
            status: failed ? "cancelled" : "completed",
            ...pastNight(daysAgo, hours),
            payment: failed ? "cancelled" : "paid",
            cancelledBy: failed ? "system" : null,
            kwh: failed ? 0 : kwh,
            failed,
          }),
        );
      }
    }

    if (next === "host") {
      // One night a week is off. The bookings are counted from today, so the night
      // off is too: two nights from now, a weekday on which none of them falls.
      const off = wallClock(zonedTime(addDays(now(), 2, TZ), 12, 0, TZ), TZ).weekday || 7;
      hostSettings.nights = [1, 2, 3, 4, 5, 6, 7].filter((weekday) => weekday !== off);
      const hc = HOST_CHARGER.id;
      const tonight = night(today(), 23, 7);
      const conor = rec({
        chargerId: hc,
        role: "host",
        status: "active",
        ...tonight,
        driverFirstName: "Conor",
        arrivedAt: new Date(tonight.start.getTime() - 25 * MINUTE),
      });
      bookings.push(conor);
      sims.set(conor.id, {
        status: "charging",
        startedAt: new Date(tonight.start.getTime() + 2 * MINUTE),
        startAt: null,
        stoppedAt: null,
        failure: null,
        stale: false,
      });
      const tomorrow = night(addDays(now(), 1, TZ), 23, 7);
      bookings.push(
        rec({
          chargerId: hc,
          role: "host",
          status: "requested",
          ...tomorrow,
          driverFirstName: "Siobhán",
          createdAt: zonedTime(today(), 21, 14, TZ),
        }),
        rec({
          chargerId: hc,
          role: "host",
          status: "confirmed",
          ...night(addDays(now(), 4, TZ), 23, 7),
          driverFirstName: "Niamh",
        }),
        rec({
          chargerId: hc,
          role: "host",
          status: "confirmed",
          ...night(addDays(now(), 6, TZ), 23, 7),
          driverFirstName: "Conor",
        }),
      );
      for (const [daysAgo, who, hours, kwh, outcome] of HOST_HISTORY) {
        bookings.push(
          rec({
            chargerId: hc,
            role: "host",
            status:
              outcome === "noshow" ? "no_show" : outcome === "failed" ? "cancelled" : "completed",
            ...pastNight(daysAgo, hours),
            driverFirstName: who,
            payment: outcome === "failed" ? "cancelled" : "paid",
            cancelledBy: outcome === "failed" ? "system" : null,
            kwh: outcome === "ok" ? kwh : 0,
            failed: outcome === "failed",
            reviewed: daysAgo > 2,
          }),
        );
      }
    }
  }

  seed(scenario);

  function find(id: string): Rec {
    const found = bookings.find((b) => b.id === id);
    if (found === undefined) throw new Error(`No such booking: ${id}`);
    return found;
  }

  function addressVisible(r: Rec): boolean {
    return (
      r.role === "host" ||
      r.status === "confirmed" ||
      r.status === "arrived" ||
      r.status === "active"
    );
  }

  function chargerPlace(r: Rec) {
    if (isHostCharger(r.chargerId))
      return { address: HOST_CHARGER.address, location: HOST_CHARGER.location };
    const c = charger(r.chargerId);
    return { address: c.address, location: c.location };
  }

  function toBooking(r: Rec): Booking {
    const place = chargerPlace(r);
    const visible = addressVisible(r);
    const standing = r.driverFirstName === null ? undefined : DRIVERS[r.driverFirstName];
    const amount = quote(r, r.pricePerHourCents);
    return {
      id: r.id,
      chargerId: r.chargerId,
      role: r.role,
      status: r.status,
      start: iso(r.start),
      end: iso(r.end),
      quotedAmountCents: amount,
      pricePerHourCents: r.pricePerHourCents,
      currency: "EUR",
      kwhCap: null,
      vehiclePlate: r.role === "host" ? plateFor(r.driverFirstName ?? "") : r.plate,
      driverFirstName: r.role === "host" ? r.driverFirstName : null,
      createdAt: iso(r.createdAt),
      cancelledAt: r.cancelledAt === null ? null : iso(r.cancelledAt),
      cancelledBy: r.cancelledBy,
      cancellationReason: null,
      cancellationCutoffMinutes: r.cutoffMinutes,
      payment: r.payment === null ? null : { status: r.payment, amountCents: amount },
      addressVisible: visible,
      address: visible ? place.address : null,
      location: visible ? place.location : null,
      timezone: TZ,
      driver:
        r.role === "host" && standing !== undefined
          ? {
              ...summarizeRating(standing.rating, standing.reviews),
              completedBookings: standing.completed,
            }
          : null,
      kwh: r.kwh,
      hostFirstName: r.hostFirstName,
      arrivedAt: r.arrivedAt === null ? null : iso(r.arrivedAt),
    };
  }

  function takenSlots(chargerId: string) {
    return bookings.filter(
      (b) =>
        b.chargerId === chargerId &&
        (b.status === "confirmed" || b.status === "arrived" || b.status === "active"),
    );
  }

  function freeNights(c: DemoCharger) {
    const out = [];
    for (let i = 0; i < 7; i++) {
      const slot = night(addDays(now(), i, TZ), c.fromHour, c.toHour);
      if (slot.end <= now()) continue;
      if (takenSlots(c.id).some((b) => overlaps(b, slot))) continue;
      out.push(slot);
    }
    return out;
  }

  function nearby(c: DemoCharger): ChargerSearchResult {
    return {
      id: c.id,
      brand: "myenergi",
      model: c.model === "glo" ? "Zappi GLO" : "Zappi v2.1",
      connectorType: c.connectorType,
      maxKw: c.maxKw,
      approximateLocation: c.approximate,
      approximateDistanceM: c.distanceM,
      pricePerHourCents: c.pricePerHourCents,
      currency: "EUR",
      kwhCap: null,
      instantBook: c.instantBook,
      ...summarizeRating(c.rating, c.reviewCount),
      area: c.area,
      finish: c.finish,
      hostFirstName: c.hostFirstName,
    };
  }

  function sessionOf(r: Rec): SessionState {
    const sim = sims.get(r.id);
    const t = now();
    if (sim === undefined) {
      return {
        bookingId: r.id,
        sessionId: null,
        status: "not_started",
        kwh: null,
        kw: null,
        elapsed: 0,
        lastSeenAt: null,
        startAt: null,
        stoppedAt: null,
        stopReason: null,
        failure: null,
      };
    }
    const until = sim.stoppedAt ?? t;
    const elapsed =
      sim.startedAt === null
        ? 0
        : Math.max(0, Math.floor((until.getTime() - sim.startedAt.getTime()) / 1000));
    const kwh =
      sim.startedAt === null
        ? null
        : Math.min(CAR_FULL_KWH, Math.round(KW * (elapsed / 3600) * 10) / 10);
    const full = kwh !== null && kwh >= CAR_FULL_KWH;
    let status = sim.status;
    if (status === "charging" && full) status = "suspended_ev";
    const charging = status === "charging";
    return {
      bookingId: r.id,
      sessionId: sim.status === "scheduled" ? null : demoId(4, Number(r.id.slice(-4))),
      status,
      kwh: sim.status === "starting" || sim.status === "failed" ? null : kwh,
      kw: charging ? KW : status === "suspended_ev" || status === "suspended_evse" ? 0 : null,
      elapsed,
      lastSeenAt: iso(new Date(t.getTime() - (sim.stale ? 14 : 1) * MINUTE)),
      startAt: iso(sim.startAt ?? sim.startedAt ?? t),
      stoppedAt: sim.stoppedAt === null ? null : iso(sim.stoppedAt),
      stopReason: sim.stoppedAt === null ? null : "Remote",
      failure:
        sim.failure === null
          ? null
          : { code: sim.failure, message: SESSION_FAILURE_MESSAGES[sim.failure] },
    };
  }

  function publishSession(r: Rec) {
    emit({ type: "session:update", ...sessionOf(r) });
    changed();
  }

  /** The mock-ups' night of power readings: up to 7.2 kW, full at 03:43, unplugged at 06:41. */
  function samples(r: Rec) {
    const totalKwh = r.kwh ?? CAR_FULL_KWH;
    const plateauMin = Math.max(10, Math.round((totalKwh / KW) * 60) - 15);
    const out: { at: string; registerKwh: number | null; kw: number | null }[] = [];
    let register = 1204.6;
    const step = 5;
    const endMin = Math.min(461, Math.round((r.end.getTime() - r.start.getTime()) / MINUTE) - 19);
    for (let t = 2; t <= endMin; t += step) {
      let kw = 0;
      if (t < 5) kw = (KW * (t - 2)) / 3;
      else if (t <= plateauMin) kw = KW + 0.08 * Math.sin(t / 11);
      else if (t <= plateauMin + 30) kw = KW * Math.pow((plateauMin + 30 - t) / 30, 1.6);
      register += (kw * step) / 60;
      out.push({
        at: iso(new Date(r.start.getTime() + t * MINUTE)),
        registerKwh: Math.round(register * 10) / 10,
        kw: Math.round(kw * 10) / 10,
      });
    }
    return out;
  }

  function receiptOf(r: Rec): Receipt {
    const held = quote(r, r.pricePerHourCents);
    const released = r.failed || r.payment === "cancelled";
    const charged = released ? 0 : held;
    const fee = cardFee(charged);
    const minutes = Math.round((r.end.getTime() - r.start.getTime()) / MINUTE);
    const pts = released ? [] : samples(r);
    const first = pts[0];
    const lastCharging = [...pts].reverse().find((p) => (p.kw ?? 0) > 0);
    const kwh = released ? 0 : (r.kwh ?? CAR_FULL_KWH);
    return {
      bookingId: r.id,
      role: r.role,
      bookingStatus: r.status,
      currency: "EUR",
      start: iso(r.start),
      end: iso(r.end),
      bookedMinutes: minutes,
      pricePerHourCents: r.pricePerHourCents,
      heldCents: held,
      chargedCents: charged,
      paymentOutcome: released ? "released" : "charged",
      paymentSummary: released
        ? "Held at booking · Released, nothing charged"
        : "Held at booking · Charged after your session",
      refunds: [],
      refundedCents: 0,
      totalCents: charged,
      session: {
        sessionId: demoId(4, Number(r.id.slice(-4))),
        status: released ? "failed" : "stopped",
        startedAt: iso(new Date(r.start.getTime() + 2 * MINUTE)),
        stoppedAt: released ? null : iso(new Date(r.end.getTime() - 19 * MINUTE)),
        stopReason: released ? "rejected" : "EVDisconnected",
        kwh,
        meter: {
          startKwh: first?.registerKwh ?? null,
          stopKwh: lastCharging?.registerKwh ?? null,
        },
        samples: pts,
      },
      effectiveCentsPerKwh: kwh > 0 ? Math.round(charged / kwh) : null,
      card: r.role === "driver" ? { brand: ME.card.brand, last4: ME.card.last4 } : null,
      hostEarnings:
        r.role === "host"
          ? { grossCents: charged, cardFeeCents: fee, platformFeeCents: 0, netCents: charged - fee }
          : null,
      review: null,
      canReview:
        !r.reviewed && (r.status === "completed" || (r.role === "host" && r.status === "no_show")),
    };
  }

  function hostChargerDetail(): HostCharger {
    const price = hostSettings.pricePerHourCents;
    const eightHours = price * 8;
    const live = bookings.some((b) => b.chargerId === HOST_CHARGER.id && b.status === "active");
    return {
      id: HOST_CHARGER.id,
      chargeboxId: HOST_CHARGER.chargeboxId,
      serial: HOST_CHARGER.serial,
      model: HOST_CHARGER.model,
      status: "online",
      firmware: HOST_CHARGER.firmware,
      maxKw: HOST_CHARGER.maxKw,
      connectorType: "tethered",
      address: HOST_CHARGER.address,
      location: HOST_CHARGER.location,
      timezone: TZ,
      acceptingBookings: hostSettings.acceptingBookings,
      pricePerHourCents: price,
      netPerHourCents: Math.round((eightHours - cardFee(eightHours)) / 8),
      currency: "EUR",
      kwhCap: null,
      instantBook: hostSettings.instantBook,
      availability: hostSettings.nights.map((weekday) => ({
        weekday,
        start: hostSettings.from,
        end: hostSettings.to,
      })),
      maxSessionsPerDay: 1,
      nightRateWindow: { start: hostSettings.from, end: hostSettings.to },
      publishBlockers: [],
      area: HOST_CHARGER.area,
      finish: HOST_CHARGER.finish,
      lastHeartbeatAt: iso(new Date(now().getTime() - (live ? 1 : 3) * MINUTE)),
      cancellationCutoffMinutes: hostSettings.cancellationCutoffMinutes,
    };
  }

  function dashboard(): HostDashboard {
    const t = now();
    const mine = bookings.filter((b) => b.role === "host");
    const earned = mine.filter(
      (b) => (b.status === "completed" || b.status === "no_show") && b.payment === "paid",
    );
    const period = (from: Date, to: Date) => {
      const inside = earned.filter((b) => b.start >= from && b.start < to);
      const gross = inside.reduce((sum, b) => sum + quote(b, b.pricePerHourCents), 0);
      const fees = inside.reduce((sum, b) => sum + cardFee(quote(b, b.pricePerHourCents)), 0);
      const w = wallClock(from, TZ);
      return {
        start: `${String(w.year)}-${String(w.month).padStart(2, "0")}-${String(w.day).padStart(2, "0")}`,
        grossCents: gross,
        cardFeeCents: fees,
        earningsCents: gross - fees,
        sessions: inside.length,
        kwh: Math.round(inside.reduce((sum, b) => sum + (b.kwh ?? 0), 0) * 10) / 10,
      };
    };
    const w = wallClock(t, TZ);
    const monthStart = zonedTime({ year: w.year, month: w.month, day: 1 }, 0, 0, TZ);
    const monthEnd = zonedTime({ year: w.year, month: w.month + 1, day: 1 }, 0, 0, TZ);
    const mondayOffset = (w.weekday + 6) % 7;
    const thisMonday = zonedTime(addDays(t, -mondayOffset, TZ), 0, 0, TZ);
    const weeks = Array.from({ length: 8 }, (_, i) => {
      const from = new Date(thisMonday.getTime() - (7 - i) * 7 * DAY);
      return period(from, new Date(from.getTime() + 7 * DAY));
    });
    const noon = zonedTime(today(), 12, 0, TZ);
    const item = (b: Rec) => {
      const booking = toBooking(b);
      return {
        id: b.id,
        chargerId: b.chargerId,
        status: b.status,
        start: iso(b.start),
        end: iso(b.end),
        quotedAmountCents: booking.quotedAmountCents,
        currency: "EUR" as const,
        driverFirstName: b.driverFirstName ?? "",
        vehiclePlate: booking.vehiclePlate,
        driver: booking.driver ?? {
          rating: null,
          reviewCount: 0,
          isNew: true,
          completedBookings: 0,
        },
      };
    };
    const charging = mine.find((b) => b.status === "active");
    const next = mine
      .filter(
        (b) =>
          b.end > t &&
          (b.status === "confirmed" || b.status === "arrived" || b.status === "active"),
      )
      .sort((a, b) => a.start.getTime() - b.start.getTime())[0];
    return {
      timezone: TZ,
      month: { ...period(monthStart, monthEnd), currency: "EUR" },
      weeks,
      chargers: [
        {
          id: HOST_CHARGER.id,
          model: HOST_CHARGER.model,
          status: "online",
          pill: charging === undefined ? "locked" : "charging",
          acceptingBookings: hostSettings.acceptingBookings,
          lastHeartbeatAt: hostChargerDetail().lastHeartbeatAt,
          nextBooking:
            next === undefined
              ? null
              : { id: next.id, status: next.status, start: iso(next.start), end: iso(next.end) },
        },
      ],
      tonight: mine
        .filter(
          (b) =>
            b.start >= noon && b.start < new Date(noon.getTime() + DAY) && b.status !== "requested",
        )
        .map(item),
      pendingRequests: mine.filter((b) => b.status === "requested").map(item),
    };
  }

  const demo: DemoControls = {
    get scenario() {
      return scenario;
    },
    setScenario(next) {
      seed(next);
      changed();
    },
    get instantBook() {
      return instantOverride ?? charger("aoife").instantBook;
    },
    setInstantBook(instant) {
      instantOverride = instant;
      changed();
    },
    get startOutcome() {
      return startOutcome;
    },
    setStartOutcome(outcome) {
      startOutcome = outcome;
      changed();
    },
    setSession(bookingId, state: DemoSessionState) {
      const r = find(bookingId);
      // A running session started two minutes into the slot. Shown for
      // tonight's booking before its slot begins, the demo clock first jumps
      // into the charge, so the start, the time elapsed and the time left agree
      // with the booking. It jumps 2 h 35 m in, or halfway through a shorter
      // slot. Inside the slot the clock stays put, and it never jumps for
      // another night, so the home and its bookings keep to tonight.
      const began = new Date(r.start.getTime() + 2 * MINUTE);
      const running = state !== "scheduled" && state !== "starting" && state !== "failed";
      const tonight = nightFrom(now());
      if (running && now() < began && r.start < tonight.end) {
        const into = Math.min(2 * HOUR + 35 * MINUTE, (r.end.getTime() - began.getTime()) / 2);
        base = new Date(base.getTime() + (began.getTime() + into - now().getTime()));
      }
      const t = now();
      const startedAt = began;
      const sim: Sim = {
        status: "charging",
        startedAt,
        startAt: null,
        stoppedAt: null,
        failure: null,
        stale: false,
      };
      switch (state) {
        case "scheduled":
          Object.assign(sim, { status: "scheduled", startedAt: null, startAt: r.start });
          break;
        case "starting":
          Object.assign(sim, { status: "starting", startedAt: null });
          break;
        case "failed":
          Object.assign(sim, { status: "failed", startedAt: null, failure: "no_response" });
          break;
        case "stale":
          sim.stale = true;
          break;
        case "stopped":
          Object.assign(sim, { status: "stopped", stoppedAt: t });
          break;
        case "charging":
        case "suspended_ev":
        case "suspended_evse":
          sim.status = state;
          break;
      }
      if (r.status === "confirmed") {
        r.status = "arrived";
        r.arrivedAt ??= t;
      }
      if (sim.startedAt !== null && r.status === "arrived") r.status = "active";
      sims.set(r.id, sim);
      publishSession(r);
    },
    setReceiptOutcome(bookingId, outcome) {
      const r = find(bookingId);
      r.failed = outcome === "released";
      r.payment = r.failed ? "cancelled" : "paid";
      r.kwh = r.failed ? 0 : (r.kwh ?? CAR_FULL_KWH);
      changed();
    },
    get onboardingOutcome() {
      return onboardingOutcome;
    },
    setOnboardingOutcome(outcome) {
      onboardingOutcome = outcome;
      changed();
    },
  };

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });

  const client: NdClient & { readonly demo: DemoControls } = {
    kind: "mock",
    demo,
    now,

    me(): Promise<Me> {
      const host = scenario === "host";
      return Promise.resolve({
        id: ME.id,
        name: ME.name,
        email: ME.email,
        emailVerified: true,
        image: null,
        phoneNumber: ME.phone,
        phoneVerified: true,
        isHost: host,
        host: host ? { id: demoId(5, 1), payoutStatus: "enabled", payoutsEnabled: true } : null,
        memberSince: iso(new Date(now().getTime() - ME.memberSinceDaysAgo * DAY)),
        driverRating: summarizeRating(scenario === "new" ? null : 4.9, scenario === "new" ? 0 : 6),
        hostRating: host ? summarizeRating(4.8, 31) : null,
      });
    },

    savedCards() {
      return Promise.resolve({
        cards: [{ id: ID.card, ...ME.card, isDefault: true }],
        defaultPaymentMethodId: ID.card,
      });
    },

    pendingReviews() {
      const t = now();
      const pending = bookings
        .filter((b) => !b.reviewed && (b.status === "completed" || b.status === "no_show"))
        .filter((b) => t.getTime() < b.end.getTime() + REVIEW_WINDOW_DAYS * DAY)
        .map((b) => ({
          bookingId: b.id,
          chargerId: b.chargerId,
          side: b.role,
          start: iso(b.start),
          end: iso(b.end),
          otherFirstName: b.role === "host" ? (b.driverFirstName ?? "") : b.hostFirstName,
          otherReviewed: false,
          reviewWindowClosesAt: iso(new Date(b.end.getTime() + REVIEW_WINDOW_DAYS * DAY)),
        }));
      return Promise.resolve({ pending });
    },

    searchChargers(query) {
      const window = { start: new Date(query.from), end: new Date(query.to) };
      const results = CHARGERS.filter((c) => !takenSlots(c.id).some((b) => overlaps(b, window)))
        .map(nearby)
        .sort((a, b) => a.approximateDistanceM - b.approximateDistanceM);
      return Promise.resolve(results);
    },

    charger(id): Promise<ChargerListing> {
      const c = charger(id);
      const mine = bookings.find(
        (b) => b.chargerId === c.id && b.role === "driver" && addressVisible(b) && b.end > now(),
      );
      const slots = freeNights(c).map((slot) => ({
        start: iso(slot.start),
        end: iso(slot.end),
        pricePerHourCents: c.pricePerHourCents,
        currency: "EUR" as const,
        kwhCap: null,
        instantBook: instantOverride ?? c.instantBook,
      }));
      return Promise.resolve({
        id: c.id,
        brand: "myenergi",
        model: c.model === "glo" ? "Zappi GLO" : "Zappi v2.1",
        connectorType: c.connectorType,
        maxKw: c.maxKw,
        timezone: TZ,
        approximateLocation: c.approximate,
        pricePerHourCents: c.pricePerHourCents,
        currency: "EUR",
        instantBook: instantOverride ?? c.instantBook,
        ...summarizeRating(c.rating, c.reviewCount),
        host: {
          firstName: c.hostFirstName,
          memberSince: iso(new Date(now().getTime() - c.hostSinceDaysAgo * DAY)),
          ...summarizeRating(c.rating, c.reviewCount),
          ratingCounts: c.ratingCounts,
        },
        slots,
        addressVisible: mine !== undefined,
        address: mine === undefined ? null : c.address,
        location: mine === undefined ? null : c.location,
        area: c.area,
        finish: c.finish,
        cancellationCutoffMinutes: 120,
      });
    },

    chargerReviews(id): Promise<ReviewPage> {
      const c = charger(id);
      const list =
        c.slug === "aoife" ? AOIFE_REVIEWS : GENERIC_REVIEWS.slice(0, Math.min(2, c.reviewCount));
      return Promise.resolve({
        reviews: list.map(([name, daysAgo, rating, comment], i) => ({
          id: demoId(6, i + 1),
          rating,
          comment: comment === "" ? null : comment,
          createdAt: iso(new Date(now().getTime() - daysAgo * DAY)),
          reviewerFirstName: name,
        })),
        nextCursor: null,
      });
    },

    reportReview() {
      return Promise.resolve();
    },

    createBooking(body) {
      const parsed = createBookingBodySchema.parse(body);
      const c = charger(parsed.chargerId);
      const slot = { start: new Date(parsed.from), end: new Date(parsed.to) };
      // Every demo listing shows a cutoff of 120 minutes.
      if (
        parsed.cancellationCutoffMinutes !== undefined &&
        parsed.cancellationCutoffMinutes !== 120
      ) {
        return Promise.reject(
          refuse(
            409,
            "cutoff-changed",
            "The host changed their cancellation terms",
            "Free cancellation for this charger has just changed. Check the new time, then book again.",
          ),
        );
      }
      if (takenSlots(c.id).some((b) => overlaps(b, slot))) {
        return Promise.reject(
          refuse(
            409,
            "slot-taken",
            "This slot is already booked",
            "Another booking holds part of this time. Pick another slot.",
          ),
        );
      }
      const instant = instantOverride ?? c.instantBook;
      const r = rec({
        chargerId: c.id,
        role: "driver",
        status: instant ? "confirmed" : "requested",
        ...slot,
        createdAt: now(),
        plate: parsed.vehiclePlate,
      });
      bookings.push(r);
      changed();
      return Promise.resolve({ ...toBooking(r), paymentAction: null });
    },

    myBookings() {
      return Promise.resolve(
        bookings
          .filter((b) => b.role === "driver")
          .sort((a, b) => a.start.getTime() - b.start.getTime())
          .map(toBooking),
      );
    },

    booking(id) {
      return Promise.resolve(toBooking(find(id)));
    },

    cancelBooking(id): Promise<Booking> {
      const r = find(id);
      const cutoff = new Date(r.start.getTime() - r.cutoffMinutes * MINUTE);
      r.status = "cancelled";
      r.cancelledAt = now();
      r.cancelledBy = r.role;
      r.payment = r.role === "host" || now() < cutoff ? "cancelled" : "paid";
      changed();
      return Promise.resolve(toBooking(r));
    },

    arrive(id): Promise<Arrival> {
      const r = find(id);
      const opens = new Date(r.start.getTime() - ARRIVAL_LEAD_MINUTES * MINUTE);
      if (now() < opens) {
        return Promise.reject(
          refuse(
            409,
            "too-early",
            "It is too early to arrive",
            `You can check in from ${String(ARRIVAL_LEAD_MINUTES)} minutes before your slot starts.`,
          ),
        );
      }
      if (r.status === "confirmed") {
        r.status = "arrived";
        r.arrivedAt = now();
      }
      changed();
      return Promise.resolve({
        booking: toBooking(r),
        arrival: {
          arrivedAt: r.arrivedAt === null ? null : iso(r.arrivedAt),
          distanceM: 12,
          nearCharger: true,
        },
      });
    },

    startCharging(id) {
      const r = find(id);
      const t = now();
      if (t < r.start) {
        sims.set(r.id, {
          status: "scheduled",
          startedAt: null,
          startAt: r.start,
          stoppedAt: null,
          failure: null,
          stale: false,
        });
        publishSession(r);
        return Promise.resolve(sessionOf(r));
      }
      sims.set(r.id, {
        status: "starting",
        startedAt: null,
        startAt: null,
        stoppedAt: null,
        failure: null,
        stale: false,
      });
      publishSession(r);
      setTimeout(
        () => {
          const sim = sims.get(r.id);
          if (sim?.status !== "starting") return;
          if (startOutcome === "charging") {
            sims.set(r.id, { ...sim, status: "charging", startedAt: now() });
            r.status = "active";
          } else {
            sims.set(r.id, { ...sim, status: "failed", failure: "no_response" });
          }
          publishSession(r);
        },
        Math.min(startDelayMs, START_TIMEOUT_SECONDS * 1000),
      );
      return Promise.resolve(sessionOf(r));
    },

    stopCharging(id) {
      const r = find(id);
      const sim = sims.get(r.id);
      // A session that never charged (a failed or pending start) releases the hold.
      const neverCharged = sim?.startedAt === null || sim?.startedAt === undefined;
      if (sim !== undefined)
        sims.set(r.id, { ...sim, status: neverCharged ? "failed" : "stopped", stoppedAt: now() });
      const s = sessionOf(r);
      r.kwh = neverCharged ? 0 : (s.kwh ?? 0);
      r.failed = neverCharged;
      r.status = "completed";
      r.payment = neverCharged ? "cancelled" : "paid";
      r.reviewed = neverCharged;
      publishSession(r);
      return Promise.resolve(sessionOf(r));
    },

    session(id) {
      return Promise.resolve(sessionOf(find(id)));
    },

    receipt(id) {
      return Promise.resolve(receiptOf(find(id)));
    },

    review(bookingId, input) {
      const r = find(bookingId);
      r.reviewed = true;
      changed();
      const t = now();
      return Promise.resolve({
        id: demoId(7, nextId++),
        side: r.role,
        rating: input.rating,
        comment: input.comment ?? null,
        createdAt: iso(t),
        visibleAt: iso(new Date(r.end.getTime() + REVIEW_WINDOW_DAYS * DAY)),
      });
    },

    dispute() {
      return Promise.resolve();
    },

    hostDashboard() {
      return Promise.resolve(dashboard());
    },

    hostBookings() {
      return Promise.resolve(
        bookings
          .filter((b) => b.role === "host")
          .sort((a, b) => a.start.getTime() - b.start.getTime())
          .map(toBooking),
      );
    },

    approve(bookingId) {
      const r = find(bookingId);
      r.status = "confirmed";
      changed();
      return Promise.resolve(toBooking(r));
    },

    decline(bookingId) {
      const r = find(bookingId);
      r.status = "cancelled";
      r.cancelledBy = "host";
      r.cancelledAt = now();
      r.payment = "cancelled";
      changed();
      return Promise.resolve(toBooking(r));
    },

    hostCharger() {
      return Promise.resolve(hostChargerDetail());
    },

    updateCharger(_id, patch: ChargerSettingsPatch) {
      if (patch.pricePerHourCents !== undefined)
        hostSettings.pricePerHourCents = patch.pricePerHourCents;
      if (patch.instantBook !== undefined) hostSettings.instantBook = patch.instantBook;
      if (patch.acceptingBookings !== undefined)
        hostSettings.acceptingBookings = patch.acceptingBookings;
      if (patch.cancellationCutoffMinutes !== undefined)
        hostSettings.cancellationCutoffMinutes = patch.cancellationCutoffMinutes;
      if (patch.availability !== undefined) {
        hostSettings.nights = [...new Set(patch.availability.map((w) => w.weekday))].sort();
        const first = patch.availability[0];
        if (first !== undefined)
          hostSettings = { ...hostSettings, from: first.start, to: first.end };
      }
      changed();
      return Promise.resolve(hostChargerDetail());
    },

    emergencyStop(chargerId) {
      const r = bookings.find((b) => b.chargerId === chargerId && b.status === "active");
      if (r === undefined) {
        return Promise.reject(
          refuse(409, "nothing-charging", "No booking is charging on this charger"),
        );
      }
      const sim = sims.get(r.id);
      if (sim !== undefined) sims.set(r.id, { ...sim, status: "stopped", stoppedAt: now() });
      r.status = "cancelled";
      r.cancelledBy = "host";
      r.cancelledAt = now();
      r.payment = "cancelled";
      publishSession(r);
      return Promise.resolve({ chargerId, bookingId: r.id });
    },

    createCharger() {
      return Promise.resolve({
        chargerId: HOST_CHARGER.id,
        chargeboxId: HOST_CHARGER.chargeboxId,
        ...HOST_CHARGER.credentials,
      });
    },

    async chargerOnboarding(id, waitSeconds) {
      if (waitSeconds > 0) await wait(Math.min(waitSeconds * 1000, 3500));
      const taken = onboardingOutcome === "taken";
      return {
        chargerId: id,
        status: taken ? "onboarding" : "online",
        connected: !taken,
        firmware: taken ? null : HOST_CHARGER.firmware,
        firmwareSupported: taken ? null : true,
        maxKw: HOST_CHARGER.maxKw,
        notice: taken ? "This charger is connected to another OCPP service." : null,
      };
    },

    deleteAccount() {
      return Promise.resolve();
    },

    signOut() {
      return Promise.resolve();
    },

    onMessage(listener) {
      messageListeners.add(listener);
      return () => messageListeners.delete(listener);
    },

    onChange(listener) {
      changeListeners.add(listener);
      return () => changeListeners.delete(listener);
    },
  };
  return client;
}
