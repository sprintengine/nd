import {
  bookingSchema,
  chargerListingSchema,
  chargerSearchResultSchema,
  createdBookingSchema,
  hostChargerSchema,
  hostDashboardSchema,
  meSchema,
  pendingReviewsSchema,
  receiptSchema,
  reviewPageSchema,
  savedCardsSchema,
  serverMessageSchema,
  sessionStateSchema,
} from "@nd/domain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEMO_SESSION_STATES } from "../client.ts";
import { freeCancellationUntil, homeKind, nextDriverBooking, nightFrom } from "../select.ts";
import { createMockClient } from "./client.ts";
import { CHARGERS, HOST_CHARGER } from "./fixtures.ts";

// A Sunday afternoon in November; scenarios move the demo clock to their own time of day.
const REAL_NOW = new Date("2026-11-29T15:00:00Z");
const clock = () => new Date(Date.now());

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(REAL_NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

const aoife = CHARGERS[0]?.id ?? "";

describe("mock client: contracts", () => {
  it("answers in the API's own shapes", async () => {
    const client = createMockClient({ scenario: "host", clock });
    const now = client.now();
    expect(now.toISOString()).toBe("2026-11-29T23:48:00.000Z");
    meSchema.parse(await client.me());
    savedCardsSchema.parse(await client.savedCards());
    pendingReviewsSchema.parse(await client.pendingReviews());
    const night = nightFrom(now, 1);
    const found = await client.searchChargers({
      lat: 53.3,
      lng: -6.2,
      from: night.start.toISOString(),
      to: night.end.toISOString(),
    });
    for (const result of found) chargerSearchResultSchema.parse(result);
    chargerListingSchema.parse(await client.charger(aoife));
    reviewPageSchema.parse(await client.chargerReviews(aoife));
    hostDashboardSchema.parse(await client.hostDashboard());
    hostChargerSchema.parse(await client.hostCharger(HOST_CHARGER.id));
    for (const b of await client.hostBookings()) {
      bookingSchema.parse(b);
      receiptSchema.parse(await client.receipt(b.id));
      sessionStateSchema.parse(await client.session(b.id));
    }
    for (const b of await client.myBookings()) bookingSchema.parse(b);
  });
});

describe("mock client: the driver's first booking", () => {
  it("books tonight instantly, then the home shows the booking", async () => {
    const client = createMockClient({ scenario: "new", clock });
    const now = client.now();
    expect(homeKind(await client.me(), await client.myBookings(), now)).toBe("new");

    const night = nightFrom(now);
    const results = await client.searchChargers({
      lat: 53.3,
      lng: -6.2,
      from: night.start.toISOString(),
      to: night.end.toISOString(),
    });
    expect(results.map((r) => r.hostFirstName)).toEqual([
      "Aoife",
      "Declan",
      "Pádraig",
      "Sinéad",
      "Orla",
      "Ciarán",
    ]);

    const changes = vi.fn();
    client.onChange(changes);
    const created = createdBookingSchema.parse(
      await client.createBooking({
        chargerId: aoife,
        from: night.start.toISOString(),
        to: night.end.toISOString(),
        vehiclePlate: "26-d-10421",
      }),
    );
    expect(created.status).toBe("confirmed");
    expect(created.quotedAmountCents).toBe(1920);
    expect(created.vehiclePlate).toBe("26-D-10421");
    expect(created.address).toContain("Fern Court");
    expect(changes).toHaveBeenCalled();

    const bookings = await client.myBookings();
    expect(homeKind(await client.me(), bookings, now)).toBe("booked");
    expect(nextDriverBooking(bookings, now)?.id).toBe(created.id);
    await expect(
      client.createBooking({
        chargerId: aoife,
        from: night.start.toISOString(),
        to: night.end.toISOString(),
        vehiclePlate: "26D1",
      }),
    ).rejects.toMatchObject({ code: "slot-taken" });
  });

  it("refuses a booking made under a cutoff that is not the listing's", async () => {
    const client = createMockClient();
    const night = nightFrom(client.now(), 2);
    const [first] = await client.searchChargers({
      lat: 53.3256,
      lng: -6.2569,
      from: night.start.toISOString(),
      to: night.end.toISOString(),
    });
    const listing = await client.charger(first?.id ?? "");
    await expect(
      client.createBooking({
        chargerId: listing.id,
        from: night.start.toISOString(),
        to: night.end.toISOString(),
        vehiclePlate: "26D1",
        cancellationCutoffMinutes: listing.cancellationCutoffMinutes + 60,
      }),
    ).rejects.toMatchObject({ code: "cutoff-changed" });
  });

  it("sends a request when the host approves each booking, and withdraws it", async () => {
    const client = createMockClient({ scenario: "new", clock });
    client.demo.setInstantBook(false);
    expect(client.demo.instantBook).toBe(false);
    const night = nightFrom(client.now(), 1);
    const created = await client.createBooking({
      chargerId: aoife,
      from: night.start.toISOString(),
      to: night.end.toISOString(),
      vehiclePlate: "26D1",
    });
    expect(created.status).toBe("requested");
    expect(created.address).toBeNull();
    const cancelled = await client.cancelBooking(created.id);
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.payment?.status).toBe("cancelled");
  });
});

describe("mock client: on the night", () => {
  it("checks in, schedules a start before the slot, and charges", async () => {
    const client = createMockClient({ scenario: "booked", clock, startDelayMs: 1000 });
    const now = client.now();
    const tonight = nextDriverBooking(await client.myBookings(), now);
    if (tonight === undefined) throw new Error("expected tonight's booking");
    expect(
      freeCancellationUntil(
        new Date(tonight.start),
        tonight.cancellationCutoffMinutes,
      ).toISOString(),
    ).toBe("2026-11-29T21:00:00.000Z");

    const arrival = await client.arrive(tonight.id);
    expect(arrival.booking.status).toBe("arrived");
    const scheduled = await client.startCharging(tonight.id);
    expect(scheduled.status).toBe("scheduled");

    const messages: unknown[] = [];
    client.onMessage((m) => messages.push(m));
    vi.setSystemTime(new Date(REAL_NOW.getTime() + 4 * 3_600_000));
    expect((await client.startCharging(tonight.id)).status).toBe("starting");
    await vi.advanceTimersByTimeAsync(1000);
    const live = await client.session(tonight.id);
    expect(live.status).toBe("charging");
    for (const m of messages) serverMessageSchema.parse(m);

    await vi.advanceTimersByTimeAsync(2 * 3_600_000);
    expect((await client.session(tonight.id)).kwh).toBeCloseTo(14.4, 1);
    const stopped = await client.stopCharging(tonight.id);
    expect(stopped.status).toBe("stopped");
    const receipt = await client.receipt(tonight.id);
    expect(receipt.chargedCents).toBe(1920);
    expect(receipt.paymentOutcome).toBe("charged");
    expect(receipt.canReview).toBe(true);
    const { pending } = await client.pendingReviews();
    expect(pending.map((p) => p.otherFirstName)).toEqual(["Aoife"]);
    await client.review(tonight.id, { rating: 5 });
    expect((await client.pendingReviews()).pending).toEqual([]);
  });

  it("reports a start the charger never answers, and releases the hold when it fails", async () => {
    const client = createMockClient({ scenario: "booked", clock, startDelayMs: 10 });
    vi.setSystemTime(new Date(REAL_NOW.getTime() + 4.5 * 3_600_000));
    const tonight = nextDriverBooking(await client.myBookings(), client.now());
    if (tonight === undefined) throw new Error("expected tonight's booking");
    client.demo.setStartOutcome("no_response");
    expect(client.demo.startOutcome).toBe("no_response");
    await client.arrive(tonight.id);
    await client.startCharging(tonight.id);
    await vi.advanceTimersByTimeAsync(20);
    const failed = await client.session(tonight.id);
    expect(failed.status).toBe("failed");
    expect(failed.failure?.message).toContain("didn't respond");

    await client.stopCharging(tonight.id);
    expect((await client.receipt(tonight.id)).paymentOutcome).toBe("released");
    client.demo.setReceiptOutcome(tonight.id, "charged");
    expect((await client.receipt(tonight.id)).chargedCents).toBe(1920);
    client.demo.setReceiptOutcome(tonight.id, "released");
    const receipt = await client.receipt(tonight.id);
    expect(receipt.chargedCents).toBe(0);
    expect(receipt.paymentOutcome).toBe("released");
  });

  it("puts a session in every preview state", async () => {
    const client = createMockClient({ scenario: "booked", clock });
    const tonight = nextDriverBooking(await client.myBookings(), client.now());
    if (tonight === undefined) throw new Error("expected tonight's booking");
    for (const state of DEMO_SESSION_STATES) {
      client.demo.setSession(tonight.id, state);
      sessionStateSchema.parse(await client.session(tonight.id));
    }
    client.demo.setSession(tonight.id, "charging");
    const s = await client.session(tonight.id);
    expect(s.kwh).toBe(18.6);
    expect(s.elapsed).toBe(9300);
  });

  it("starts a session shown mid-charge inside the booked slot", async () => {
    const client = createMockClient({ scenario: "booked", clock });
    const tonight = nextDriverBooking(await client.myBookings(), client.now());
    if (tonight === undefined) throw new Error("expected tonight's booking");
    expect(client.now().getTime()).toBeLessThan(new Date(tonight.start).getTime());
    client.demo.setSession(tonight.id, "charging");
    const s = await client.session(tonight.id);
    expect(new Date(s.startAt ?? 0).getTime() - new Date(tonight.start).getTime()).toBe(120_000);
    expect(client.now().getTime() - new Date(s.startAt ?? 0).getTime()).toBe(9_300_000);
  });

  it("shows a one-hour booking mid-charge, with time still left in its slot", async () => {
    const client = createMockClient({ scenario: "new", clock });
    const { start } = nightFrom(client.now());
    const end = new Date(start.getTime() + 3_600_000);
    const created = await client.createBooking({
      chargerId: aoife,
      from: start.toISOString(),
      to: end.toISOString(),
      vehiclePlate: "26D1",
    });
    client.demo.setSession(created.id, "charging");
    const s = await client.session(created.id);
    expect(new Date(s.startAt ?? 0).getTime() - start.getTime()).toBe(120_000);
    // Halfway through the 58 minutes between the start and the end of the slot.
    expect(client.now().getTime() - new Date(s.startAt ?? 0).getTime()).toBe(1_740_000);
    expect(client.now().getTime()).toBeLessThan(end.getTime());
  });

  it("leaves the clock alone for a booking on another night", async () => {
    const client = createMockClient({ scenario: "new", clock });
    const before = client.now().getTime();
    const night = nightFrom(client.now(), 2);
    const created = await client.createBooking({
      chargerId: aoife,
      from: night.start.toISOString(),
      to: night.end.toISOString(),
      vehiclePlate: "26D1",
    });
    client.demo.setSession(created.id, "charging");
    expect(client.now().getTime() - before).toBeLessThan(1000);
  });

  it("keeps the clock and tonight's booking when a session changes inside the slot", async () => {
    const client = createMockClient({ scenario: "host", clock });
    const before = client.now().getTime();
    const conor = (await client.hostDashboard()).tonight[0];
    if (conor === undefined) throw new Error("expected Conor's booking");
    client.demo.setSession(conor.id, "stale");
    // The demo clock ticks in real time, so allow the moment the test takes.
    expect(client.now().getTime() - before).toBeLessThan(1000);
    expect((await client.hostDashboard()).tonight.map((b) => b.driverFirstName)).toEqual(["Conor"]);
    const s = await client.session(conor.id);
    expect(new Date(s.startAt ?? 0).getTime() - new Date(conor.start).getTime()).toBe(120_000);
  });
});

describe("mock client: hosting", () => {
  it("shows Conor charging tonight, Siobhán's request and the month's earnings", async () => {
    const client = createMockClient({ scenario: "host", clock });
    const me = await client.me();
    expect(homeKind(me, await client.myBookings(), client.now())).toBe("host");
    const dash = await client.hostDashboard();
    expect(dash.tonight.map((b) => b.driverFirstName)).toEqual(["Conor"]);
    expect(dash.pendingRequests.map((b) => [b.driverFirstName, b.quotedAmountCents])).toEqual([
      ["Siobhán", 2000],
    ]);
    expect(dash.chargers[0]?.pill).toBe("charging");
    expect(dash.weeks).toHaveLength(8);
    expect(dash.month.earningsCents).toBeGreaterThan(0);
    expect((await client.pendingReviews()).pending.map((p) => p.otherFirstName)).toEqual([
      "Ruairí",
    ]);

    const request = dash.pendingRequests[0];
    if (request === undefined) throw new Error("expected a request");
    expect((await client.approve(request.id)).status).toBe("confirmed");
    const conor = dash.tonight[0];
    if (conor === undefined) throw new Error("expected Conor");
    expect((await client.session(conor.id)).status).toBe("charging");
    await client.emergencyStop(HOST_CHARGER.id);
    const stopped = await client.booking(conor.id);
    expect(stopped.status).toBe("cancelled");
    expect(stopped.payment?.status).toBe("cancelled");
    await expect(client.emergencyStop(HOST_CHARGER.id)).rejects.toMatchObject({
      code: "nothing-charging",
    });
  });

  it("changes the charger's settings, and declines a request", async () => {
    const client = createMockClient({ scenario: "host", clock });
    const updated = await client.updateCharger(HOST_CHARGER.id, {
      pricePerHourCents: 260,
      instantBook: true,
      acceptingBookings: true,
      availability: [1, 2, 3].map((weekday) => ({ weekday, start: "22:00", end: "06:00" })),
    });
    expect(updated.pricePerHourCents).toBe(260);
    expect(updated.availability.map((w) => w.weekday)).toEqual([1, 2, 3]);
    const [request] = (await client.hostDashboard()).pendingRequests;
    if (request === undefined) throw new Error("expected a request");
    expect((await client.decline(request.id)).status).toBe("cancelled");
  });

  it("onboards a charger, or finds it taken", async () => {
    const client = createMockClient({ scenario: "new", clock });
    const creds = await client.createCharger({
      serial: "21048731",
      connectorType: "tethered",
      address: "14 Larch Grove",
      location: { lat: 53.3, lng: -6.2 },
    });
    expect(creds.wssUrl).toMatch(/^wss:\/\//);
    const pending = client.chargerOnboarding(creds.chargerId, 30);
    await vi.advanceTimersByTimeAsync(3500);
    expect((await pending).connected).toBe(true);
    client.demo.setOnboardingOutcome("taken");
    expect(client.demo.onboardingOutcome).toBe("taken");
    expect((await client.chargerOnboarding(creds.chargerId, 0)).notice).toContain("another");
  });
});

describe("mock client: scenarios", () => {
  it("switches between the three homes", async () => {
    const client = createMockClient({ clock });
    for (const scenario of ["booked", "host", "new"] as const) {
      client.demo.setScenario(scenario);
      expect(client.demo.scenario).toBe(scenario);
      expect(homeKind(await client.me(), await client.myBookings(), client.now())).toBe(scenario);
    }
    await client.reportReview("x", { reason: "spam" });
    await client.dispute("x", "reason");
    await client.deleteAccount();
    await client.signOut();
  });

  it("knows tonight after midnight", () => {
    const night = nightFrom(new Date("2026-11-30T01:30:00Z"));
    expect(night.start.toISOString()).toBe("2026-11-29T23:00:00.000Z");
    expect(nightFrom(new Date("2026-11-29T15:00:00Z"), 2).end.toISOString()).toBe(
      "2026-12-02T07:00:00.000Z",
    );
  });
});
