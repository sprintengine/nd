import { describe, expect, it } from "vitest";

import {
  arriveBodySchema,
  availabilityWindowSchema,
  bookingListQuerySchema,
  bookingSchema,
  chargerListingSchema,
  chargerSearchQuerySchema,
  createBookingBodySchema,
  createChargerBodySchema,
  hostBookingListQuerySchema,
  isTimeZone,
  isWebPushEndpoint,
  MAX_SEARCH_RADIUS_M,
  notificationPreferencesPatchSchema,
  receiptSchema,
  taxDetailsBodySchema,
  vehiclePlateSchema,
} from "./index.ts";

const BOOKING_ID = "0b7f3c1e-4d2a-4f8e-9a6b-1c2d3e4f5a6b";
const CHARGER_ID = "1c8e4d2f-5e3b-4a9f-8b7c-2d3e4f5a6b7c";
const SESSION_ID = "2d9f5e3a-6f4c-4b0a-9c8d-3e4f5a6b7c8d";

const rating = { rating: 4.7, reviewCount: 12, isNew: false };

const listing = {
  id: CHARGER_ID,
  brand: "myenergi",
  model: "zappi_v2_1",
  connectorType: "tethered",
  maxKw: 7.4,
  timezone: "Europe/Dublin",
  approximateLocation: { lat: 53.3265, lng: -6.2555 },
  area: "Ranelagh",
  finish: "black",
  pricePerHourCents: 250,
  currency: "EUR",
  instantBook: true,
  ...rating,
  host: {
    firstName: "Aoife",
    memberSince: "2026-03-01T10:00:00.000Z",
    ...rating,
    ratingCounts: [9, 2, 1, 0, 0],
  },
  slots: [
    {
      start: "2027-01-12T20:00:00.000Z",
      end: "2027-01-13T08:00:00.000Z",
      pricePerHourCents: 250,
      currency: "EUR",
      kwhCap: null,
      instantBook: true,
    },
  ],
  cancellationCutoffMinutes: 120,
  addressVisible: false,
  address: null,
  location: null,
};

const booking = {
  id: BOOKING_ID,
  chargerId: CHARGER_ID,
  role: "host",
  status: "confirmed",
  start: "2027-01-12T20:00:00.000Z",
  end: "2027-01-12T23:00:00.000Z",
  quotedAmountCents: 750,
  pricePerHourCents: 250,
  currency: "EUR",
  kwhCap: 20,
  vehiclePlate: "251 D 1234",
  driverFirstName: "Seán",
  hostFirstName: "Aoife",
  createdAt: "2027-01-10T09:00:00.000Z",
  cancelledAt: null,
  cancelledBy: null,
  cancellationReason: null,
  cancellationCutoffMinutes: 120,
  payment: { status: "authorised", amountCents: 750 },
  addressVisible: true,
  address: "1 Example Road, Dublin",
  location: { lat: 53.32651, lng: -6.25549 },
  timezone: "Europe/Dublin",
  driver: { rating: null, reviewCount: 1, isNew: true, completedBookings: 2 },
  arrivedAt: null,
  kwh: null,
};

const receipt = {
  bookingId: BOOKING_ID,
  role: "driver",
  bookingStatus: "completed",
  currency: "EUR",
  start: "2027-01-12T20:00:00.000Z",
  end: "2027-01-12T23:00:00.000Z",
  bookedMinutes: 180,
  pricePerHourCents: 250,
  heldCents: 750,
  chargedCents: 750,
  paymentOutcome: "charged",
  paymentSummary: "Held €7.50 at booking · Charged €7.50 after your session",
  refunds: [
    {
      amountCents: 100,
      reason: "support",
      status: "succeeded",
      createdAt: "2027-01-13T09:00:00.000Z",
    },
  ],
  refundedCents: 100,
  totalCents: 650,
  session: {
    sessionId: SESSION_ID,
    status: "stopped",
    startedAt: "2027-01-12T20:02:00.000Z",
    stoppedAt: "2027-01-12T22:58:00.000Z",
    stopReason: "Remote",
    kwh: 18.4,
    meter: { startKwh: 1200.1, stopKwh: 1218.5 },
    samples: [{ at: "2027-01-12T21:00:00.000Z", registerKwh: 1206.3, kw: 7.2 }],
  },
  effectiveCentsPerKwh: 41,
  card: { brand: "visa", last4: "4242" },
  hostEarnings: null,
  review: null,
  canReview: true,
};

describe("response contracts", () => {
  it("parse a charger listing", () => {
    expect(chargerListingSchema.parse(listing)).toEqual(listing);
  });

  it("parse a booking as its host sees it", () => {
    expect(bookingSchema.parse(booking)).toEqual(booking);
    expect(bookingSchema.safeParse({ ...booking, role: "admin" }).success).toBe(false);
  });

  it("parse a receipt", () => {
    expect(receiptSchema.parse(receipt)).toEqual(receipt);
    expect(receiptSchema.safeParse({ ...receipt, paymentOutcome: "refunded" }).success).toBe(false);
  });
});

describe("chargerSearchQuerySchema", () => {
  const query = {
    lat: "53.33",
    lng: "-6.26",
    from: "2027-01-12T20:00:00Z",
    to: "2027-01-13T06:00:00Z",
  };

  it("coerces the query string and defaults the radius", () => {
    expect(chargerSearchQuerySchema.parse(query)).toEqual({
      ...query,
      lat: 53.33,
      lng: -6.26,
      radius: 5_000,
    });
  });

  it.each([
    ["a radius over the maximum", { radius: String(MAX_SEARCH_RADIUS_M + 1) }],
    ["a window ending before it starts", { to: "2027-01-12T19:00:00Z" }],
    ["a window over 24 hours", { to: "2027-01-13T21:00:00Z" }],
  ])("refuses %s", (_name, change) => {
    expect(chargerSearchQuerySchema.safeParse({ ...query, ...change }).success).toBe(false);
  });
});

describe("booking requests", () => {
  it("normalise the number plate", () => {
    expect(vehiclePlateSchema.parse("  251 d   1234 ")).toBe("251 D 1234");
    expect(
      createBookingBodySchema.parse({
        chargerId: CHARGER_ID,
        from: "2027-01-12T20:00:00Z",
        to: "2027-01-12T23:00:00Z",
        vehiclePlate: "251-d-1",
      }).vehiclePlate,
    ).toBe("251-D-1");
  });

  it.each(["A", "TOO-LONG-PLATE-1", "AB_12", " -12"])("refuse the plate %j", (plate) => {
    expect(vehiclePlateSchema.safeParse(plate).success).toBe(false);
  });

  it("split a comma-separated status filter", () => {
    expect(bookingListQuerySchema.parse({ status: "requested, confirmed" })).toEqual({
      status: ["requested", "confirmed"],
      limit: 50,
    });
    expect(bookingListQuerySchema.safeParse({ status: "lost" }).success).toBe(false);
  });

  it("want both ends of a host's window, in order", () => {
    const from = "2027-01-12T00:00:00Z";
    const to = "2027-01-13T00:00:00Z";
    expect(hostBookingListQuerySchema.safeParse({ from, to }).success).toBe(true);
    expect(hostBookingListQuerySchema.safeParse({}).success).toBe(true);
    expect(hostBookingListQuerySchema.safeParse({ from }).success).toBe(false);
    expect(hostBookingListQuerySchema.safeParse({ from: to, to: from }).success).toBe(false);
  });

  it("want both coordinates on arrival, or neither", () => {
    expect(arriveBodySchema.safeParse({ lat: 53.3, lng: -6.2 }).success).toBe(true);
    expect(arriveBodySchema.safeParse(undefined).success).toBe(true);
    expect(arriveBodySchema.safeParse({ lat: 53.3 }).success).toBe(false);
  });
});

describe("host requests", () => {
  it("know IANA time zones", () => {
    expect(isTimeZone("Europe/Dublin")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
  });

  it("default a new charger's model, power and time zone", () => {
    const body = {
      serial: "21234567",
      connectorType: "tethered",
      address: "1 Example Road, Dublin",
      location: { lat: 53.3, lng: -6.2 },
    };
    expect(createChargerBodySchema.parse(body)).toMatchObject({
      model: "zappi",
      maxKw: 7.4,
      timezone: "Europe/Dublin",
    });
    expect(createChargerBodySchema.safeParse({ ...body, timezone: "Mars/Olympus" }).success).toBe(
      false,
    );
  });

  it("refuse an availability window that starts where it ends", () => {
    expect(
      availabilityWindowSchema.safeParse({ weekday: 1, start: "20:00", end: "08:00" }).success,
    ).toBe(true);
    expect(
      availabilityWindowSchema.safeParse({ weekday: 1, start: "20:00", end: "20:00" }).success,
    ).toBe(false);
  });

  it("check the TIN and company number of tax details", () => {
    const business = {
      type: "business",
      companyName: "Example Ltd",
      companyNumber: "123456",
      address: { line1: "1 Example Road", city: "Dublin", country: "ie" },
      taxCountry: "IE",
      tin: "1234567FA",
    };
    expect(taxDetailsBodySchema.safeParse(business).success).toBe(true);
    const bad = taxDetailsBodySchema.safeParse({ ...business, companyNumber: "X", tin: "1" });
    expect(bad.error?.issues.map((issue) => issue.path.join("."))).toEqual([
      "tin",
      "companyNumber",
    ]);
    const uk = taxDetailsBodySchema.safeParse({
      ...business,
      taxCountry: "GB",
      companyNumber: "X",
    });
    expect(uk.error?.issues.map((issue) => issue.message)).toContain(
      "must be a Companies House number: 8 digits, or 2 letters and 6 digits",
    );
  });
});

describe("notification and device requests", () => {
  it("want at least one switch", () => {
    expect(notificationPreferencesPatchSchema.safeParse({ chargerAlerts: false }).success).toBe(
      true,
    );
    expect(notificationPreferencesPatchSchema.safeParse({}).success).toBe(false);
  });

  it.each([
    "https://fcm.googleapis.com/fcm/send/abc:def",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://wns2-db5p.notify.windows.com/w/?token=abc",
    "https://web.push.apple.com/QGx3ZA",
  ])("accept the push endpoint %s", (endpoint) => {
    expect(isWebPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com:8443/fcm/send/abc",
    "https://user:pass@fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com.example.com/x",
    "https://evilnotify.windows.com/x",
    "https://push.example.com/x",
    "https://127.0.0.1/x",
    "https://localhost/x",
    "not a url",
  ])("refuse the push endpoint %s", (endpoint) => {
    expect(isWebPushEndpoint(endpoint)).toBe(false);
  });
});
