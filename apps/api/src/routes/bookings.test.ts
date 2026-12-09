import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BOOKING_ID,
  bookingDetail,
  CHARGER_ID,
  HOST_USER_ID,
  PAYMENT_ID,
  recordHoldDecisions,
} from "../../test/booking-detail.ts";
import type { fakePayments, memoryJobs } from "../../test/fakes.ts";
import { NOW, SESSION_COOKIE, signInAs, startUnitApp, USER_ID } from "../../test/unit-app.ts";
import * as data from "../data/bookings.ts";
import * as listing from "../data/listing.ts";
import * as paymentData from "../data/payments.ts";
import * as reviewData from "../data/reviews.ts";

vi.mock("../data/bookings.ts");
vi.mock("../data/reviews.ts");
vi.mock("../data/listing.ts");
vi.mock("../data/payments.ts");

let app: FastifyInstance;
let payments: ReturnType<typeof fakePayments>;
let jobs: ReturnType<typeof memoryJobs>;

const charger = {
  id: CHARGER_ID,
  status: "online",
  acceptingBookings: true,
  timezone: "Europe/Dublin",
  hostId: "host-1",
  hostUserId: HOST_USER_ID,
  maxSessionsPerDay: 2,
  stripeAccountId: "acct_host",
  payoutStatus: "enabled",
  cancellationCutoffMinutes: 90,
} satisfies data.BookableCharger;

const rule = (
  overrides: Partial<Awaited<ReturnType<typeof listing.chargerRules>>[number]> = {},
) => ({
  weekday: 2,
  startTime: "20:00:00",
  endTime: "08:00:00",
  pricePerHourCents: 250,
  currency: "EUR" as const,
  kwhCap: null,
  instantBook: true,
  ...overrides,
});

// NOW is Monday 2027-01-11 12:00 UTC; the slot is Tuesday night.
const request = {
  chargerId: CHARGER_ID,
  from: "2027-01-12T22:00:00Z",
  to: "2027-01-13T02:00:00Z",
  vehiclePlate: " 251 d  1234 ",
};

/** The booking every read returns; hold decisions land on its payment. */
function given(detail: data.BookingDetail | undefined) {
  vi.mocked(data.findBookingDetail).mockResolvedValue(detail);
  if (detail !== undefined) recordHoldDecisions(detail);
}

const send = (method: "GET" | "POST", url: string, payload?: object) =>
  app.inject({
    method,
    url,
    headers: SESSION_COOKIE,
    ...(payload === undefined ? {} : { payload }),
  });

beforeEach(() => {
  ({ app, payments, jobs } = startUnitApp());
  signInAs(app);
  vi.mocked(reviewData.visibleRatings).mockResolvedValue(new Map());
  vi.mocked(reviewData.completedBookingCounts).mockResolvedValue(new Map());
  vi.mocked(data.findBookableCharger).mockResolvedValue(charger);
  vi.mocked(listing.chargerRules).mockResolvedValue([rule()]);
  vi.mocked(data.slotTaken).mockResolvedValue(false);
  vi.mocked(data.findCustomer).mockResolvedValue({
    id: USER_ID,
    name: "Aoife",
    email: "aoife@example.com",
    stripeCustomerId: "cus_1",
  });
  vi.mocked(data.insertBookingWithPayment).mockResolvedValue({
    bookingId: BOOKING_ID,
    paymentId: PAYMENT_ID,
  });
  vi.mocked(data.updatePaymentFrom).mockResolvedValue(true);
  vi.mocked(data.updateBookingFrom).mockResolvedValue(true);
  given(bookingDetail(USER_ID));
  vi.mocked(paymentData.updateBookingWithRefund).mockImplementation(
    (_db, _id, _from, _change, refund) =>
      Promise.resolve({
        changed: true,
        refund:
          refund === undefined
            ? undefined
            : {
                ...refund,
                // The payment fixture is 1000 cents, nothing refunded yet.
                amountCents: refund.amountCents === "remainder" ? 1000 : refund.amountCents,
                id: "refund-1",
                currency: "EUR",
                status: "pending",
                stripeRefundId: null,
                issuedById: null,
                note: null,
                operationId: null,
                failureReason: null,
                createdAt: NOW,
                updatedAt: NOW,
              },
      }),
  );
});

afterEach(async () => {
  await app.close();
  vi.resetAllMocks();
});

describe("POST /bookings", () => {
  it("needs a session and a verified phone", async () => {
    vi.restoreAllMocks();
    const anonymous = await app.inject({ method: "POST", url: "/bookings", payload: request });
    expect(anonymous.statusCode).toBe(401);
    signInAs(app, { phoneVerified: false });
    expect((await send("POST", "/bookings", request)).statusCode).toBe(403);
  });

  it("books an instant slot: prices it, holds the price on the card and schedules the no-show check", async () => {
    given(bookingDetail(USER_ID, { payment: { status: "pending", stripePaymentIntentId: null } }));
    const response = await send("POST", "/bookings", request);
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toMatchObject({
      id: BOOKING_ID,
      status: "confirmed",
      role: "driver",
      paymentAction: null,
    });
    const [, inserted, payment, cap] = vi.mocked(data.insertBookingWithPayment).mock.calls[0] ?? [];
    expect(inserted).toMatchObject({
      status: "confirmed",
      quotedAmountCents: 1000,
      pricePerHourCents: 250,
      vehiclePlate: "251 D 1234",
      cancellationCutoffMinutes: 90,
    });
    expect(inserted?.idTag).toMatch(/^[A-Z2-9]{20}$/);
    expect(payment).toEqual({
      paymentMethodId: "pm_card_visa",
      amountCents: 1000,
      platformFeeCents: 0,
      cardFeeCents: 40,
      captureMethod: "manual",
    });
    expect(cap).toMatchObject({ hostId: "host-1", maxSessionsPerDay: 2, maxOpenRequests: 3 });
    expect(payments.callsTo("charge")[0]?.input).toEqual({
      bookingId: BOOKING_ID,
      amountCents: 1000,
      currency: "EUR",
      customerId: "cus_1",
      paymentMethodId: "pm_card_visa",
      destination: "acct_host",
      applicationFeeCents: 40,
      captureMethod: "manual",
      idempotencyKey: `booking-${BOOKING_ID}-charge`,
    });
    expect(data.updatePaymentFrom).toHaveBeenCalledWith(
      expect.anything(),
      PAYMENT_ID,
      ["pending"],
      {
        status: "authorised",
        stripePaymentIntentId: "pi_1",
        holdExpiresAt: null,
        failureReason: null,
      },
    );
    // Nothing is captured until the session is over.
    expect(payments.callsTo("capture")).toEqual([]);
    expect(jobs.sent).toEqual([
      {
        name: "booking-no-show",
        payload: { bookingId: BOOKING_ID },
        options: { startAfter: new Date("2027-01-13T02:15:00Z"), singletonKey: BOOKING_ID },
      },
      {
        name: "notify",
        payload: { type: "booking_created", bookingId: BOOKING_ID },
        options: { singletonKey: `booking:${BOOKING_ID}:booking_created` },
      },
    ]);
  });

  it("holds a request's price on the card and lets the host answer within 24 hours", async () => {
    vi.mocked(listing.chargerRules).mockResolvedValue([rule({ instantBook: false })]);
    given(
      bookingDetail(USER_ID, {
        booking: { status: "requested", idTag: null },
        payment: { status: "pending", captureMethod: "manual", stripePaymentIntentId: null },
      }),
    );
    expect((await send("POST", "/bookings", request)).statusCode).toBe(201);
    const [, inserted, payment] = vi.mocked(data.insertBookingWithPayment).mock.calls[0] ?? [];
    expect(inserted).toMatchObject({ status: "requested", idTag: null });
    expect(payment?.captureMethod).toBe("manual");
    expect(payments.callsTo("charge")[0]?.input).toMatchObject({ captureMethod: "manual" });
    expect(vi.mocked(data.updatePaymentFrom).mock.calls[0]?.[3]).toMatchObject({
      status: "authorised",
    });
    // The booking was made 2027-01-10 12:00: the host has until the next day at noon.
    expect(jobs.sent[0]).toMatchObject({
      name: "booking-expire-request",
      options: { startAfter: new Date("2027-01-11T12:00:00Z") },
    });
  });

  it("refuses a slot ending more than 6 days ahead, before any call to Stripe", async () => {
    vi.mocked(listing.chargerRules).mockResolvedValue([rule(), rule({ weekday: 6 })]);
    // NOW is Monday 12:00: the horizon ends the next Sunday at 12:00.
    const tooFar = await send("POST", "/bookings", {
      ...request,
      from: "2027-01-19T22:00:00Z",
      to: "2027-01-20T02:00:00Z",
    });
    expect(tooFar.statusCode).toBe(422);
    expect(tooFar.json()).toMatchObject({
      code: "beyond-booking-horizon",
      detail: expect.stringContaining("within 6 days") as unknown,
    });
    expect(tooFar.json<{ detail: string }>().detail).toContain("2027-01-17T12:00:00.000Z");
    expect(payments.callsTo("charge")).toHaveLength(0);
    expect(data.insertBookingWithPayment).not.toHaveBeenCalled();

    // Saturday night, ending Sunday 02:00: inside the horizon.
    const inside = await send("POST", "/bookings", {
      ...request,
      from: "2027-01-16T22:00:00Z",
      to: "2027-01-17T02:00:00Z",
    });
    expect(inside.statusCode, inside.body).toBe(201);
    expect(payments.callsTo("charge")).toHaveLength(1);
  });

  it("returns the client secret when the driver's bank wants authentication, and resumes the hold", async () => {
    payments.state.charge = { status: "requires_action" };
    const response = await send("POST", "/bookings", request);
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ paymentAction: { clientSecret: "pi_1_secret_x" } });
    expect(data.updatePaymentFrom).toHaveBeenCalledWith(
      expect.anything(),
      PAYMENT_ID,
      ["pending"],
      { stripePaymentIntentId: "pi_1", failureReason: "requires_action" },
    );
    expect(jobs.sent[0]).toMatchObject({
      name: "resume-payment",
      payload: { paymentId: PAYMENT_ID },
    });
  });

  it("refuses, and releases, a hold that lapses too soon after the slot to be captured", async () => {
    const lapses = new Date("2027-01-13T03:00:00Z"); // an hour after the slot ends
    payments.state.holdExpiresAt = lapses;
    given(bookingDetail(USER_ID, { payment: { holdExpiresAt: lapses } }));
    const response = await send("POST", "/bookings", request);
    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "hold-too-short" });
    expect(vi.mocked(data.updatePaymentFrom).mock.calls[0]?.[3]).toMatchObject({
      status: "authorised",
      holdExpiresAt: lapses,
    });
    expect(paymentData.updateBookingWithHold).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      ["requested", "confirmed"],
      expect.objectContaining({ status: "cancelled", cancellationReason: "hold_too_short" }),
      { paymentId: PAYMENT_ID, action: "release" },
    );
    expect(payments.callsTo("cancelAuthorisation")).toHaveLength(1);
    expect(jobs.sent).toEqual([]);
  });

  it("keeps a hold that outlives the slot by two hours or more", async () => {
    given(bookingDetail(USER_ID, { payment: { holdExpiresAt: new Date("2027-01-13T04:00:00Z") } }));
    expect((await send("POST", "/bookings", request)).statusCode).toBe(201);
    expect(paymentData.updateBookingWithHold).not.toHaveBeenCalled();
    expect(payments.callsTo("cancelAuthorisation")).toEqual([]);
  });

  it("uses the card asked for, if it is the driver's", async () => {
    const ok = await send("POST", "/bookings", { ...request, paymentMethodId: "pm_card_visa" });
    expect(ok.statusCode).toBe(201);
    const other = await send("POST", "/bookings", { ...request, paymentMethodId: "pm_other" });
    expect(other.statusCode).toBe(422);
    expect(other.json()).toMatchObject({ code: "payment-method-invalid" });
  });

  it("needs a saved card", async () => {
    payments.state.defaultCardId = null;
    expect((await send("POST", "/bookings", request)).json()).toMatchObject({
      code: "payment-method-required",
    });
    vi.mocked(data.findCustomer).mockResolvedValue(undefined);
    expect((await send("POST", "/bookings", request)).json()).toMatchObject({
      code: "payment-method-required",
    });
  });

  it.each([
    [
      "charger-not-found",
      404,
      () => vi.mocked(data.findBookableCharger).mockResolvedValue(undefined),
    ],
    [
      "own-charger",
      409,
      () =>
        vi.mocked(data.findBookableCharger).mockResolvedValue({ ...charger, hostUserId: USER_ID }),
    ],
    [
      "charger-unavailable",
      409,
      () =>
        vi.mocked(data.findBookableCharger).mockResolvedValue({ ...charger, status: "offline" }),
    ],
    [
      "charger-unavailable",
      409,
      () =>
        vi
          .mocked(data.findBookableCharger)
          .mockResolvedValue({ ...charger, acceptingBookings: false }),
    ],
    [
      "charger-unavailable",
      409,
      () =>
        vi
          .mocked(data.findBookableCharger)
          .mockResolvedValue({ ...charger, payoutStatus: "pending" }),
    ],
    [
      "charger-unavailable",
      409,
      () =>
        vi
          .mocked(data.findBookableCharger)
          .mockResolvedValue({ ...charger, stripeAccountId: null }),
    ],
    ["outside-availability", 422, () => vi.mocked(listing.chargerRules).mockResolvedValue([])],
    [
      "too-many-requests",
      409,
      () => vi.mocked(data.insertBookingWithPayment).mockResolvedValue("too-many-requests"),
    ],
    [
      "host-day-full",
      409,
      () => vi.mocked(data.insertBookingWithPayment).mockResolvedValue("host-day-full"),
    ],
    ["slot-taken", 409, () => vi.mocked(data.slotTaken).mockResolvedValue(true)],
    [
      "amount-too-small",
      422,
      () => vi.mocked(listing.chargerRules).mockResolvedValue([rule({ pricePerHourCents: 10 })]),
    ],
    [
      "slot-taken",
      409,
      () => vi.mocked(data.insertBookingWithPayment).mockResolvedValue("slot-taken"),
    ],
  ] as const)("answers %s (%d) without charging", async (code, status, arrange) => {
    arrange();
    const response = await send("POST", "/bookings", request);
    expect(response.statusCode).toBe(status);
    expect(response.json()).toMatchObject({ code });
    expect(payments.callsTo("charge")).toHaveLength(0);
  });

  it("refuses a booking made under a cutoff that the host has since changed", async () => {
    const stale = await send("POST", "/bookings", { ...request, cancellationCutoffMinutes: 60 });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: "cutoff-changed" });
    expect(payments.callsTo("charge")).toHaveLength(0);
    expect(data.insertBookingWithPayment).not.toHaveBeenCalled();

    const current = await send("POST", "/bookings", { ...request, cancellationCutoffMinutes: 90 });
    expect(current.statusCode).toBe(201);
  });

  it("refuses a slot that is not bookable as asked", async () => {
    const response = await send("POST", "/bookings", { ...request, from: "2027-01-12T22:00:30Z" });
    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "invalid-slot" });
  });

  it("answers 402 and cancels the booking when the card is declined", async () => {
    payments.state.charge = { status: "failed", reason: "insufficient_funds" };
    const response = await send("POST", "/bookings", request);
    expect(response.statusCode).toBe(402);
    expect(data.updatePaymentFrom).toHaveBeenCalledWith(
      expect.anything(),
      PAYMENT_ID,
      ["pending"],
      {
        status: "failed",
        stripePaymentIntentId: "pi_1",
        failureReason: "insufficient_funds",
      },
    );
    expect(data.updateBookingFrom).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      ["requested", "confirmed"],
      expect.objectContaining({ status: "cancelled", cancelledBy: "system" }),
    );
    expect(jobs.sent.map((job) => job.name)).toEqual(["notify"]);
  });

  it("cancels the booking, and does not retry, when Stripe refuses the charge for good", async () => {
    payments.state.charge = { status: "rejected", code: "account_invalid" };
    const response = await send("POST", "/bookings", request);
    expect(response.statusCode).toBe(402);
    expect(data.updatePaymentFrom).toHaveBeenCalledWith(
      expect.anything(),
      PAYMENT_ID,
      ["pending"],
      {
        status: "failed",
        failureReason: "account_invalid",
      },
    );
    expect(jobs.sent.map((job) => job.name)).not.toContain("resume-payment");
  });

  it("keeps the booking with its payment pending, and resumes it, when Stripe does not answer", async () => {
    payments.state.charge = { status: "error" };
    const response = await send("POST", "/bookings", request);
    expect(response.statusCode).toBe(201);
    expect(data.updatePaymentFrom).toHaveBeenCalledWith(
      expect.anything(),
      PAYMENT_ID,
      ["pending"],
      {
        failureReason: "outcome_unknown",
      },
    );
    expect(data.updateBookingFrom).not.toHaveBeenCalled();
    expect(jobs.sent[0]).toMatchObject({
      name: "resume-payment",
      payload: { paymentId: PAYMENT_ID },
      options: { singletonKey: PAYMENT_ID, startAfter: new Date(NOW.getTime() + 60_000) },
    });
  });

  it("resumes a charge Stripe is still processing", async () => {
    payments.state.charge = { status: "processing" };
    expect((await send("POST", "/bookings", request)).statusCode).toBe(201);
    expect(jobs.sent[0]?.name).toBe("resume-payment");
  });

  it("passes on a problem from the payments layer, such as Stripe not being configured", async () => {
    const { HttpProblem } = await import("../http/problem.ts");
    vi.spyOn(payments.payments, "charge").mockRejectedValue(
      new HttpProblem(503, "payments-unavailable", "Payments are not configured"),
    );
    expect((await send("POST", "/bookings", request)).statusCode).toBe(503);
  });

  it("fails loudly when the saved booking cannot be read back", async () => {
    given(undefined);
    expect((await send("POST", "/bookings", request)).statusCode).toBe(500);
  });
});

describe("reading bookings", () => {
  it("shows the driver their booking with the address while it holds the slot", async () => {
    const response = await send("GET", `/bookings/${BOOKING_ID}`);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      role: "driver",
      status: "confirmed",
      start: "2027-01-12T22:00:00.000Z",
      addressVisible: true,
      address: "7 Test Row, Dublin 6",
      driverFirstName: null,
      hostFirstName: "Niamh",
      payment: { status: "authorised", amountCents: 1000 },
    });
  });

  it("shows when the driver checked in and what the session delivered", async () => {
    given(
      bookingDetail(USER_ID, {
        booking: { status: "completed", arrivedAt: new Date("2027-01-12T21:40:00Z") },
        energy: { kwh: "18.4004" },
      }),
    );
    expect((await send("GET", `/bookings/${BOOKING_ID}`)).json()).toMatchObject({
      arrivedAt: "2027-01-12T21:40:00.000Z",
      kwh: 18.4,
    });
  });

  it("sends no energy and no check-in before either happened", async () => {
    expect((await send("GET", `/bookings/${BOOKING_ID}`)).json()).toMatchObject({
      arrivedAt: null,
      kwh: null,
    });
  });

  it("hides the address from the driver of a request", async () => {
    given(
      bookingDetail(USER_ID, {
        booking: { status: "requested", idTag: null, pricePerHourCents: null },
        payment: null,
      }),
    );
    expect((await send("GET", `/bookings/${BOOKING_ID}`)).json()).toMatchObject({
      addressVisible: false,
      address: null,
      location: null,
      payment: null,
      pricePerHourCents: 0,
    });
  });

  it("shows the host the driver's first name and the address", async () => {
    given({
      ...bookingDetail("user-cian", {
        booking: { status: "cancelled", cancelledAt: new Date("2027-01-11T10:00:00Z") },
      }),
      host: {
        id: "host-1",
        userId: USER_ID,
        stripeAccountId: "acct_host",
        name: "Niamh Walsh",
      },
    });
    vi.mocked(reviewData.visibleRatings).mockResolvedValue(
      new Map([["user-cian", { average: 5, count: 2 }]]),
    );
    vi.mocked(reviewData.completedBookingCounts).mockResolvedValue(new Map([["user-cian", 2]]));
    expect((await send("GET", `/bookings/${BOOKING_ID}`)).json()).toMatchObject({
      role: "host",
      driverFirstName: "Cian",
      addressVisible: true,
      cancelledAt: "2027-01-11T10:00:00.000Z",
      // Two reviews: New, without an average.
      driver: { rating: null, reviewCount: 2, isNew: true, completedBookings: 2 },
    });
    expect(reviewData.visibleRatings).toHaveBeenCalledWith(
      expect.anything(),
      ["user-cian"],
      "driver",
      NOW,
    );
  });

  it("is 404 for anyone else", async () => {
    given(bookingDetail("user-someone"));
    expect((await send("GET", `/bookings/${BOOKING_ID}`)).statusCode).toBe(404);
    given(undefined);
    expect((await send("GET", `/bookings/${BOOKING_ID}`)).statusCode).toBe(404);
  });

  it("lists the driver's bookings, filtered by status", async () => {
    vi.mocked(data.driverBookingIds).mockResolvedValue([BOOKING_ID]);
    vi.mocked(data.findBookingDetails).mockResolvedValue([bookingDetail(USER_ID)]);
    const response = await send("GET", "/bookings?status=confirmed,arrived&limit=10");
    expect(response.json<{ bookings: unknown[] }>().bookings).toHaveLength(1);
    expect(data.driverBookingIds).toHaveBeenCalledWith(expect.anything(), USER_ID, {
      statuses: ["confirmed", "arrived"],
      limit: 10,
    });
    await send("GET", "/bookings");
    expect(data.driverBookingIds).toHaveBeenLastCalledWith(expect.anything(), USER_ID, {
      limit: 50,
    });
    expect((await send("GET", "/bookings?status=lost")).statusCode).toBe(400);
  });

  it("lists the host's bookings by status and window", async () => {
    vi.mocked(data.hostBookingIds).mockResolvedValue([]);
    vi.mocked(data.findBookingDetails).mockResolvedValue([]);
    const ok = await send(
      "GET",
      "/hosts/bookings?status=requested&from=2027-01-12T00:00:00Z&to=2027-01-13T00:00:00Z",
    );
    expect(ok.json()).toEqual({ bookings: [] });
    expect(data.hostBookingIds).toHaveBeenCalledWith(expect.anything(), USER_ID, {
      statuses: ["requested"],
      window: {
        start: new Date("2027-01-12T00:00:00Z"),
        end: new Date("2027-01-13T00:00:00Z"),
      },
      limit: 50,
    });
    await send("GET", "/hosts/bookings");
    expect(data.hostBookingIds).toHaveBeenLastCalledWith(expect.anything(), USER_ID, { limit: 50 });
    expect((await send("GET", "/hosts/bookings?from=2027-01-12T00:00:00Z")).statusCode).toBe(400);
    expect(
      (await send("GET", "/hosts/bookings?from=2027-01-13T00:00:00Z&to=2027-01-12T00:00:00Z"))
        .statusCode,
    ).toBe(400);
  });
});

describe("host answers", () => {
  const asHost = (overrides: Parameters<typeof bookingDetail>[1] = {}) => {
    given({
      ...bookingDetail("user-cian", {
        ...overrides,
        booking: { status: "requested", idTag: null, ...overrides.booking },
        payment: { status: "authorised", captureMethod: "manual", ...overrides.payment },
      }),
      host: {
        id: "host-1",
        userId: USER_ID,
        stripeAccountId: "acct_host",
        name: "Niamh Walsh",
      },
    });
  };

  it("approves a request with a new idTag, keeping the hold for after the session", async () => {
    asHost();
    const response = await send("POST", `/bookings/${BOOKING_ID}/approve`);
    expect(response.statusCode).toBe(200);
    const change = vi.mocked(data.updateBookingFrom).mock.calls[0]?.[3];
    expect(change?.status).toBe("confirmed");
    expect(change?.idTag).toMatch(/^[A-Z2-9]{20}$/);
    expect(payments.calls).toEqual([]);
    expect(data.updatePaymentFrom).not.toHaveBeenCalled();
    expect(jobs.sent.map((job) => job.name)).toEqual(["booking-no-show", "notify"]);
  });

  it("waits for a request's hold to be in place", async () => {
    asHost({ payment: { status: "pending" } });
    expect((await send("POST", `/bookings/${BOOKING_ID}/approve`)).json()).toMatchObject({
      code: "payment-in-progress",
    });
    expect(data.updateBookingFrom).not.toHaveBeenCalled();
  });

  it("answers 409 when the slot was taken, or the request already answered", async () => {
    asHost();
    vi.mocked(data.updateBookingFrom).mockRejectedValueOnce(
      Object.assign(new Error("exclusion"), { code: "23P01" }),
    );
    expect((await send("POST", `/bookings/${BOOKING_ID}/approve`)).json()).toMatchObject({
      code: "slot-taken",
    });
    vi.mocked(data.updateBookingFrom).mockRejectedValueOnce(new Error("database down"));
    expect((await send("POST", `/bookings/${BOOKING_ID}/approve`)).statusCode).toBe(500);
    vi.mocked(data.updateBookingFrom).mockResolvedValueOnce(false);
    expect((await send("POST", `/bookings/${BOOKING_ID}/approve`)).json()).toMatchObject({
      code: "not-requested",
    });
    expect(payments.callsTo("capture")).toHaveLength(0);
    asHost({ booking: { status: "confirmed" } });
    expect((await send("POST", `/bookings/${BOOKING_ID}/approve`)).statusCode).toBe(409);
    expect((await send("POST", `/bookings/${BOOKING_ID}/decline`)).statusCode).toBe(409);
  });

  it("is 404 for the driver or anyone but the host", async () => {
    given(bookingDetail(USER_ID));
    expect((await send("POST", `/bookings/${BOOKING_ID}/approve`)).statusCode).toBe(404);
    expect((await send("POST", `/bookings/${BOOKING_ID}/decline`)).statusCode).toBe(404);
  });

  it("declines a request, recording the release with it, then releases the hold", async () => {
    asHost();
    const response = await send("POST", `/bookings/${BOOKING_ID}/decline`, { reason: "Away" });
    expect(response.statusCode).toBe(200);
    expect(paymentData.updateBookingWithHold).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      ["requested"],
      expect.objectContaining({
        status: "cancelled",
        cancelledBy: "host",
        cancellationReason: "Away",
      }),
      { paymentId: PAYMENT_ID, action: "release" },
    );
    expect(payments.callsTo("cancelAuthorisation")[0]?.input).toEqual({
      paymentIntentId: "pi_1",
      idempotencyKey: `booking-${BOOKING_ID}-release`,
    });
    vi.mocked(paymentData.updateBookingWithHold).mockResolvedValueOnce(false);
    expect((await send("POST", `/bookings/${BOOKING_ID}/decline`)).statusCode).toBe(409);
    expect(payments.callsTo("cancelAuthorisation")).toHaveLength(1);
  });

  it("resumes a release Stripe did not answer, and one whose hold is not known yet", async () => {
    asHost();
    payments.state.release = "error";
    expect((await send("POST", `/bookings/${BOOKING_ID}/decline`)).statusCode).toBe(200);
    expect(jobs.sent[0]).toMatchObject({ name: "resume-payment" });
    asHost({ payment: { status: "pending", stripePaymentIntentId: null } });
    jobs.clear();
    expect((await send("POST", `/bookings/${BOOKING_ID}/decline`)).statusCode).toBe(200);
    expect(payments.callsTo("cancelAuthorisation")).toHaveLength(1);
    expect(jobs.sent[0]).toMatchObject({ name: "resume-payment" });
  });
});

describe("POST /bookings/:id/cancel", () => {
  // An hour after NOW: past the default two-hour cutoff.
  const soon = new Date("2027-01-11T13:00:00Z");
  const soonEnd = new Date("2027-01-11T17:00:00Z");

  it("releases the hold when the driver cancels before the cutoff", async () => {
    const response = await send("POST", `/bookings/${BOOKING_ID}/cancel`);
    expect(response.statusCode).toBe(200);
    expect(paymentData.updateBookingWithHold).toHaveBeenCalledWith(
      expect.anything(),
      BOOKING_ID,
      ["confirmed"],
      expect.objectContaining({
        status: "cancelled",
        cancelledBy: "driver",
        cancellationReason: "cancelled_by_driver",
      }),
      { paymentId: PAYMENT_ID, action: "release" },
    );
    expect(payments.callsTo("cancelAuthorisation")[0]?.input).toEqual({
      paymentIntentId: "pi_1",
      idempotencyKey: `booking-${BOOKING_ID}-release`,
    });
    expect(data.updatePaymentFrom).toHaveBeenCalledWith(
      expect.anything(),
      PAYMENT_ID,
      ["authorised"],
      { status: "cancelled" },
    );
    expect(payments.callsTo("capture")).toEqual([]);
    expect(payments.callsTo("refund")).toEqual([]);
  });

  it("captures the hold in full when the driver cancels after the booking's cutoff", async () => {
    given(bookingDetail(USER_ID, { booking: { slot: { start: soon, end: soonEnd } } }));
    const response = await send("POST", `/bookings/${BOOKING_ID}/cancel`, { reason: "Plans" });
    expect(response.statusCode).toBe(200);
    expect(vi.mocked(paymentData.updateBookingWithHold).mock.calls[0]?.[4]).toEqual({
      paymentId: PAYMENT_ID,
      action: "capture",
    });
    expect(payments.callsTo("capture")[0]?.input).toEqual({
      paymentIntentId: "pi_1",
      idempotencyKey: `booking-${BOOKING_ID}-capture`,
    });
    expect(payments.callsTo("cancelAuthorisation")).toEqual([]);
  });

  it("keeps the cutoff the booking was made under, whatever the host's setting is now", async () => {
    // An hour before the start: free under the booking's 30 minutes.
    given(
      bookingDetail(USER_ID, {
        booking: { slot: { start: soon, end: soonEnd }, cancellationCutoffMinutes: 30 },
      }),
    );
    expect((await send("POST", `/bookings/${BOOKING_ID}/cancel`)).statusCode).toBe(200);
    expect(vi.mocked(paymentData.updateBookingWithHold).mock.calls[0]?.[4]).toEqual({
      paymentId: PAYMENT_ID,
      action: "release",
    });
  });

  it("releases the hold when the host cancels, even late", async () => {
    given({
      ...bookingDetail("user-cian", { booking: { slot: { start: soon, end: soonEnd } } }),
      host: {
        id: "host-1",
        userId: USER_ID,
        stripeAccountId: "acct_host",
        name: "Niamh Walsh",
      },
    });
    await send("POST", `/bookings/${BOOKING_ID}/cancel`);
    expect(vi.mocked(paymentData.updateBookingWithHold).mock.calls[0]?.[4]).toEqual({
      paymentId: PAYMENT_ID,
      action: "release",
    });
    expect(payments.callsTo("cancelAuthorisation")).toHaveLength(1);
  });

  it("resumes a release or capture Stripe did not answer", async () => {
    payments.state.release = "error";
    expect((await send("POST", `/bookings/${BOOKING_ID}/cancel`)).statusCode).toBe(200);
    expect(jobs.sent[0]).toMatchObject({ name: "resume-payment" });
  });

  describe("a booking charged upfront before holds", () => {
    const upfront = { status: "paid" as const, captureMethod: "automatic" as const };

    it("is refunded in full when the driver cancels before the cutoff", async () => {
      given(bookingDetail(USER_ID, { payment: upfront }));
      expect((await send("POST", `/bookings/${BOOKING_ID}/cancel`)).statusCode).toBe(200);
      expect(paymentData.updateBookingWithRefund).toHaveBeenCalledWith(
        expect.anything(),
        BOOKING_ID,
        ["confirmed"],
        expect.objectContaining({ status: "cancelled", cancelledBy: "driver" }),
        { paymentId: PAYMENT_ID, amountCents: "remainder", reason: "driver_cancelled" },
      );
      expect(payments.callsTo("refund")[0]?.input).toEqual({
        paymentIntentId: "pi_1",
        amountCents: 1000,
        metadata: { bookingId: BOOKING_ID, refundId: "refund-1", reason: "driver_cancelled" },
        idempotencyKey: "refund-refund-1",
      });
      expect(paymentData.updatePendingRefund).toHaveBeenCalledWith(expect.anything(), "refund-1", {
        status: "succeeded",
        stripeRefundId: "re_refund-refund-1",
      });
    });

    it("is not refunded after the cutoff, and is when the host cancels", async () => {
      given(
        bookingDetail(USER_ID, {
          booking: { slot: { start: soon, end: soonEnd } },
          payment: upfront,
        }),
      );
      await send("POST", `/bookings/${BOOKING_ID}/cancel`);
      expect(vi.mocked(paymentData.updateBookingWithRefund).mock.calls[0]?.[4]).toBeUndefined();
      expect(payments.calls).toHaveLength(0);
      given({
        ...bookingDetail("user-cian", {
          booking: { slot: { start: soon, end: soonEnd } },
          payment: upfront,
        }),
        host: {
          id: "host-1",
          userId: USER_ID,
          stripeAccountId: "acct_host",
          name: "Niamh Walsh",
        },
      });
      await send("POST", `/bookings/${BOOKING_ID}/cancel`);
      expect(vi.mocked(paymentData.updateBookingWithRefund).mock.calls[1]?.[4]).toEqual({
        paymentId: PAYMENT_ID,
        amountCents: "remainder",
        reason: "host_cancelled",
      });
    });

    it("resumes a refund Stripe did not answer, and refuses after a race", async () => {
      given(bookingDetail(USER_ID, { payment: upfront }));
      payments.state.refund = "error";
      expect((await send("POST", `/bookings/${BOOKING_ID}/cancel`)).statusCode).toBe(200);
      expect(jobs.sent[0]).toMatchObject({ name: "resume-payment" });
      vi.mocked(paymentData.updateBookingWithRefund).mockResolvedValueOnce({
        changed: false,
        refund: undefined,
      });
      expect((await send("POST", `/bookings/${BOOKING_ID}/cancel`)).statusCode).toBe(409);
    });
  });

  it("releases a request's hold", async () => {
    given(
      bookingDetail(USER_ID, {
        booking: { status: "requested", idTag: null },
        payment: { status: "authorised", captureMethod: "manual" },
      }),
    );
    expect((await send("POST", `/bookings/${BOOKING_ID}/cancel`)).statusCode).toBe(200);
    expect(payments.callsTo("cancelAuthorisation")).toHaveLength(1);
    expect(paymentData.updateBookingWithRefund).not.toHaveBeenCalled();
    vi.mocked(paymentData.updateBookingWithHold).mockResolvedValueOnce(false);
    expect((await send("POST", `/bookings/${BOOKING_ID}/cancel`)).statusCode).toBe(409);
  });

  it("waits while the payment is still going through", async () => {
    given(bookingDetail(USER_ID, { payment: { status: "pending" } }));
    expect((await send("POST", `/bookings/${BOOKING_ID}/cancel`)).json()).toMatchObject({
      code: "payment-in-progress",
    });
  });

  it("is refused once arrived, after a race, and to strangers", async () => {
    given(bookingDetail(USER_ID, { booking: { status: "arrived" } }));
    const arrived = await send("POST", `/bookings/${BOOKING_ID}/cancel`);
    expect(arrived.statusCode).toBe(409);
    expect(arrived.json()).toMatchObject({
      detail: "A session that has started can only be stopped.",
    });
    given(bookingDetail(USER_ID, { booking: { status: "completed" } }));
    expect((await send("POST", `/bookings/${BOOKING_ID}/cancel`)).json()).not.toHaveProperty(
      "detail",
    );
    given(bookingDetail(USER_ID));
    vi.mocked(paymentData.updateBookingWithHold).mockResolvedValueOnce(false);
    expect((await send("POST", `/bookings/${BOOKING_ID}/cancel`)).statusCode).toBe(409);
    expect(payments.calls.filter((call) => call.method !== "listCards")).toHaveLength(0);
    given(bookingDetail("user-someone"));
    expect((await send("POST", `/bookings/${BOOKING_ID}/cancel`)).statusCode).toBe(404);
  });
});
