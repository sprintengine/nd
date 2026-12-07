import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BOOKING_ID, CHARGER_ID, HOST_USER_ID } from "../../test/booking-detail.ts";
import { NOW, SESSION_COOKIE, signInAs, startUnitApp, USER_ID } from "../../test/unit-app.ts";
import * as listing from "../data/listing.ts";
import * as data from "../data/reviews.ts";
import { decodeCursor, encodeCursor } from "../reviews/reviews.ts";

vi.mock("../data/reviews.ts");
vi.mock("../data/listing.ts");

const REVIEW_ID = "77777777-7777-4777-8777-777777777777";
const OTHER_REVIEW_ID = "88888888-8888-4888-8888-888888888888";
const REPORT_ID = "99999999-9999-4999-8999-999999999990";
const DAY = 24 * 60 * 60 * 1000;

let app: FastifyInstance;

const send = (method: "GET" | "POST", url: string, payload?: object, signedIn = true) =>
  app.inject({
    method,
    url,
    ...(signedIn ? { headers: SESSION_COOKIE } : {}),
    ...(payload === undefined ? {} : { payload }),
  });

// NOW is 2027-01-11 12:00 UTC; this slot ended five days before, inside the 14-day window.
const SLOT = { start: new Date("2027-01-05T22:00:00Z"), end: new Date("2027-01-06T06:00:00Z") };

/** The booking under review, with the signed-in user as its driver unless told otherwise. */
const booking = (overrides: Partial<data.ReviewBooking> = {}): data.ReviewBooking => ({
  id: BOOKING_ID,
  chargerId: CHARGER_ID,
  status: "completed",
  slot: SLOT,
  driverId: USER_ID,
  hostUserId: HOST_USER_ID,
  driverDeleted: false,
  hostDeleted: false,
  ...overrides,
});

const row = (overrides: Partial<data.ReviewRow> = {}): data.ReviewRow => ({
  id: REVIEW_ID,
  bookingId: BOOKING_ID,
  reviewerId: USER_ID,
  reviewerSide: "driver",
  rating: 4,
  comment: "Easy to find",
  visibleAt: new Date(SLOT.end.getTime() + 14 * DAY),
  createdAt: new Date("2027-01-06T09:00:00Z"),
  ...overrides,
});

beforeEach(() => {
  ({ app } = startUnitApp());
  signInAs(app);
  vi.mocked(data.findReviewBooking).mockResolvedValue(booking());
  vi.mocked(data.reviewsOfBooking).mockResolvedValue([]);
  vi.mocked(data.insertReview).mockImplementation((_db, review) =>
    Promise.resolve(
      row({
        reviewerId: review.reviewerId,
        reviewerSide: review.reviewerSide,
        rating: review.rating,
        comment: review.comment,
        visibleAt: review.windowClosesAt,
      }),
    ),
  );
});

afterEach(async () => {
  await app.close();
  vi.resetAllMocks();
});

describe("POST /bookings/:id/review", () => {
  const review = (payload: object) => send("POST", `/bookings/${BOOKING_ID}/review`, payload);

  it("lets the driver rate the host, hidden until the window closes", async () => {
    const response = await review({ rating: 4, comment: "  Easy to find  " });
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toEqual({
      id: REVIEW_ID,
      side: "driver",
      rating: 4,
      comment: "Easy to find",
      createdAt: "2027-01-06T09:00:00.000Z",
      visibleAt: "2027-01-20T06:00:00.000Z",
    });
    expect(data.insertReview).toHaveBeenCalledWith(expect.anything(), {
      bookingId: BOOKING_ID,
      reviewerId: USER_ID,
      revieweeId: HOST_USER_ID,
      reviewerSide: "driver",
      rating: 4,
      comment: "Easy to find",
      windowClosesAt: new Date("2027-01-20T06:00:00Z"),
      now: NOW,
    });
  });

  it("lets the host rate the driver, of a completed booking or a no-show", async () => {
    for (const status of ["completed", "no_show"] as const) {
      vi.mocked(data.findReviewBooking).mockResolvedValue(
        booking({ status, driverId: "user-cian", hostUserId: USER_ID }),
      );
      const response = await review({ rating: 2 });
      expect(response.statusCode, response.body).toBe(201);
      expect(response.json()).toMatchObject({ side: "host", comment: null });
      expect(data.insertReview).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ reviewerSide: "host", revieweeId: "user-cian" }),
      );
    }
  });

  it("treats a blank comment as none", async () => {
    await review({ rating: 5, comment: "   " });
    expect(data.insertReview).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ comment: null }),
    );
  });

  it.each([
    ["a rating above 5", { rating: 6 }],
    ["a rating below 1", { rating: 0 }],
    ["a fractional rating", { rating: 3.5 }],
    ["no rating", { comment: "Nice" }],
    ["a comment over 500 characters", { rating: 4, comment: "a".repeat(501) }],
    ["a link", { rating: 4, comment: "Cheaper at www.example.com" }],
    ["a phone number", { rating: 4, comment: "Text me on 087 123 4567 next time" }],
  ])("refuses %s", async (_label, payload) => {
    const response = await review(payload);
    expect(response.statusCode).toBe(400);
    expect(data.insertReview).not.toHaveBeenCalled();
  });

  it.each([
    ["a booking not finished yet", booking({ status: "active" }), "booking-not-completed"],
    ["a cancelled booking", booking({ status: "cancelled" }), "booking-not-reviewable"],
    ["the driver of a no-show", booking({ status: "no_show" }), "booking-not-reviewable"],
    ["a deleted host", booking({ hostDeleted: true }), "booking-not-reviewable"],
    [
      "after the window",
      booking({
        slot: { start: new Date("2026-12-27T22:00:00Z"), end: new Date("2026-12-28T06:00:00Z") },
      }),
      "review-window-closed",
    ],
  ])("refuses %s (409)", async (_label, found, code) => {
    vi.mocked(data.findReviewBooking).mockResolvedValue(found);
    const response = await review({ rating: 4 });
    expect(response.json()).toMatchObject({ status: 409, code });
    expect(data.insertReview).not.toHaveBeenCalled();
  });

  it("allows one review per side, even when two arrive together", async () => {
    vi.mocked(data.reviewsOfBooking).mockResolvedValue([row()]);
    expect((await review({ rating: 1 })).json()).toMatchObject({
      status: 409,
      code: "already-reviewed",
    });
    vi.mocked(data.reviewsOfBooking).mockResolvedValue([]);
    vi.mocked(data.insertReview).mockResolvedValue(undefined);
    expect((await review({ rating: 1 })).json()).toMatchObject({
      status: 409,
      code: "already-reviewed",
    });
  });

  it("is 404 for anyone but the driver and host, and 401 signed out", async () => {
    vi.mocked(data.findReviewBooking).mockResolvedValue(
      booking({ driverId: "user-cian", hostUserId: "user-orla" }),
    );
    expect((await review({ rating: 4 })).statusCode).toBe(404);
    vi.mocked(data.findReviewBooking).mockResolvedValue(undefined);
    expect((await review({ rating: 4 })).statusCode).toBe(404);
    const signedOut = await send("POST", `/bookings/${BOOKING_ID}/review`, { rating: 4 }, false);
    expect(signedOut.statusCode).toBe(401);
  });
});

describe("GET /bookings/:id/reviews", () => {
  const get = () => send("GET", `/bookings/${BOOKING_ID}/reviews`);
  const theirs = (visibleAt: Date) =>
    row({
      id: OTHER_REVIEW_ID,
      reviewerId: HOST_USER_ID,
      reviewerSide: "host",
      rating: 2,
      comment: "Late",
      visibleAt,
    });

  it("hides the other side's review until it is visible, but says it was written", async () => {
    vi.mocked(data.reviewsOfBooking).mockResolvedValue([
      theirs(new Date(SLOT.end.getTime() + 14 * DAY)),
    ]);
    expect((await get()).json()).toEqual({
      bookingId: BOOKING_ID,
      side: "driver",
      canReview: true,
      reviewWindowClosesAt: "2027-01-20T06:00:00.000Z",
      mine: null,
      theirs: null,
      theirsSubmitted: true,
    });
  });

  it("shows the caller's own review always, and both once revealed", async () => {
    vi.mocked(data.reviewsOfBooking).mockResolvedValue([row()]);
    expect((await get()).json()).toMatchObject({
      canReview: false,
      mine: { id: REVIEW_ID, rating: 4, side: "driver" },
      theirs: null,
      theirsSubmitted: false,
    });
    vi.mocked(data.reviewsOfBooking).mockResolvedValue([row({ visibleAt: NOW }), theirs(NOW)]);
    expect((await get()).json()).toMatchObject({
      mine: { id: REVIEW_ID },
      theirs: { id: OTHER_REVIEW_ID, rating: 2, comment: "Late" },
    });
  });

  it("is 404 for strangers", async () => {
    vi.mocked(data.findReviewBooking).mockResolvedValue(
      booking({ driverId: "user-cian", hostUserId: "user-orla" }),
    );
    expect((await get()).statusCode).toBe(404);
  });
});

describe("GET /me/reviews/pending", () => {
  it("lists bookings waiting for the caller's review, with first names only", async () => {
    vi.mocked(data.pendingReviewsOf).mockResolvedValue([
      {
        bookingId: BOOKING_ID,
        chargerId: CHARGER_ID,
        status: "completed",
        start: SLOT.start,
        end: SLOT.end,
        side: "host",
        otherName: "Cian Byrne",
        otherReviewed: true,
      },
    ]);
    const response = await send("GET", "/me/reviews/pending?limit=5");
    expect(response.json()).toEqual({
      pending: [
        {
          bookingId: BOOKING_ID,
          chargerId: CHARGER_ID,
          side: "host",
          start: "2027-01-05T22:00:00.000Z",
          end: "2027-01-06T06:00:00.000Z",
          otherFirstName: "Cian",
          otherReviewed: true,
          reviewWindowClosesAt: "2027-01-20T06:00:00.000Z",
        },
      ],
    });
    expect(data.pendingReviewsOf).toHaveBeenCalledWith(expect.anything(), USER_ID, NOW, 5);
    expect((await send("GET", "/me/reviews/pending", undefined, false)).statusCode).toBe(401);
  });
});

describe("GET /chargers/:id/reviews", () => {
  const charger = {
    id: CHARGER_ID,
    brand: "myenergi",
    model: "zappi_v2_1",
    connectorType: "tethered" as const,
    maxKw: 7.4,
    timezone: "Europe/Dublin",
    location: { lat: 53.33, lng: -6.25 },
    address: "7 Test Row, Dublin 6",
    status: "online" as const,
    acceptingBookings: true,
    hostId: "host-1",
    hostUserId: HOST_USER_ID,
    hostName: "Niamh Byrne",
    hostSince: new Date("2026-01-01T00:00:00Z"),
    cancellationCutoffMinutes: 120,
    area: "Rathmines",
    finish: null,
  };
  const visible = (id: string, visibleAt: Date, reviewerDeleted = false) => ({
    id,
    rating: 5,
    comment: reviewerDeleted ? null : "Great",
    createdAt: new Date("2027-01-06T09:00:00Z"),
    visibleAt,
    reviewerName: reviewerDeleted ? "Deleted user" : "Orla Kelly",
    reviewerDeleted,
  });

  beforeEach(() => {
    vi.mocked(listing.findListingCharger).mockResolvedValue(charger);
  });

  it("pages through the host's visible reviews, public and by first name", async () => {
    const first = new Date("2027-01-10T00:00:00Z");
    const second = new Date("2027-01-09T00:00:00Z");
    vi.mocked(data.visibleReviewsAbout).mockResolvedValue([
      visible(REVIEW_ID, first),
      visible(OTHER_REVIEW_ID, second, true),
      visible("99999999-9999-4999-8999-999999999999", second),
    ]);
    const response = await send("GET", `/chargers/${CHARGER_ID}/reviews?limit=2`, undefined, false);
    const body = response.json<{ reviews: object[]; nextCursor: string }>();
    expect(body.reviews).toEqual([
      {
        id: REVIEW_ID,
        rating: 5,
        comment: "Great",
        createdAt: "2027-01-06T09:00:00.000Z",
        reviewerFirstName: "Orla",
      },
      {
        id: OTHER_REVIEW_ID,
        rating: 5,
        comment: null,
        createdAt: "2027-01-06T09:00:00.000Z",
        reviewerFirstName: null,
      },
    ]);
    expect(decodeCursor(body.nextCursor)).toEqual({ visibleAt: second, id: OTHER_REVIEW_ID });
    expect(data.visibleReviewsAbout).toHaveBeenCalledWith(expect.anything(), {
      userId: HOST_USER_ID,
      as: "host",
      now: NOW,
      limit: 3,
      after: undefined,
    });

    vi.mocked(data.visibleReviewsAbout).mockResolvedValue([]);
    const next = await send(
      "GET",
      `/chargers/${CHARGER_ID}/reviews?limit=2&cursor=${body.nextCursor}`,
    );
    expect(next.json()).toEqual({ reviews: [], nextCursor: null });
    expect(data.visibleReviewsAbout).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ after: { visibleAt: second, id: OTHER_REVIEW_ID } }),
    );
  });

  it("refuses a cursor it did not make", async () => {
    const response = await send("GET", `/chargers/${CHARGER_ID}/reviews?cursor=bm9wZQ`);
    expect(response.json()).toMatchObject({ status: 400, code: "invalid-cursor" });
  });

  it("is 404 for an unlisted charger, unless the caller holds a booking there", async () => {
    vi.mocked(listing.findListingCharger).mockResolvedValue({ ...charger, status: "offline" });
    vi.mocked(listing.hasSlotHoldingBooking).mockResolvedValue(false);
    vi.mocked(data.visibleReviewsAbout).mockResolvedValue([]);
    expect((await send("GET", `/chargers/${CHARGER_ID}/reviews`)).statusCode).toBe(404);
    vi.mocked(listing.hasSlotHoldingBooking).mockResolvedValue(true);
    expect((await send("GET", `/chargers/${CHARGER_ID}/reviews`)).statusCode).toBe(200);
    vi.mocked(listing.findListingCharger).mockResolvedValue(undefined);
    expect((await send("GET", `/chargers/${CHARGER_ID}/reviews`)).statusCode).toBe(404);
  });
});

describe("GET /bookings/:id/driver-reviews", () => {
  it("shows the booking's host what other hosts said about the driver", async () => {
    vi.mocked(data.findReviewBooking).mockResolvedValue(
      booking({ status: "requested", driverId: "user-cian", hostUserId: USER_ID }),
    );
    vi.mocked(data.visibleReviewsAbout).mockResolvedValue([]);
    const response = await send("GET", `/bookings/${BOOKING_ID}/driver-reviews`);
    expect(response.json()).toEqual({ reviews: [], nextCursor: null });
    expect(data.visibleReviewsAbout).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: "user-cian", as: "driver", limit: 21 }),
    );
  });

  it("is 404 for anyone but the booking's driver and host", async () => {
    vi.mocked(data.findReviewBooking).mockResolvedValue(
      booking({ driverId: "user-cian", hostUserId: "user-orla" }),
    );
    expect((await send("GET", `/bookings/${BOOKING_ID}/driver-reviews`)).statusCode).toBe(404);
  });
});

describe("POST /reviews/:id/report", () => {
  const report = (payload: object = { reason: "offensive" }) =>
    send("POST", `/reviews/${REVIEW_ID}/report`, payload);
  const found = (overrides: object = {}) => ({
    id: REVIEW_ID,
    reviewerId: HOST_USER_ID,
    revieweeId: USER_ID,
    reviewerSide: "host" as const,
    visibleAt: new Date(NOW.getTime() - DAY),
    ...overrides,
  });

  beforeEach(() => {
    vi.mocked(data.findReviewById).mockResolvedValue(found());
    vi.mocked(data.insertReviewReport).mockResolvedValue(REPORT_ID);
    vi.mocked(data.hostsDriver).mockResolvedValue(false);
  });

  it("records a flag on a visible review about the caller, once", async () => {
    const response = await report({ reason: "personal_information", details: " My plate " });
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toEqual({ reportId: REPORT_ID });
    expect(data.insertReviewReport).toHaveBeenCalledWith(expect.anything(), {
      reviewId: REVIEW_ID,
      reporterId: USER_ID,
      reason: "personal_information",
      details: "My plate",
    });
    vi.mocked(data.insertReviewReport).mockResolvedValue(undefined);
    expect((await report()).json()).toMatchObject({ status: 409, code: "already-reported" });
  });

  it("lets anyone report a visible review of a host, and a host report one of their driver", async () => {
    vi.mocked(data.findReviewById).mockResolvedValue(
      found({ reviewerId: "user-cian", revieweeId: "user-orla", reviewerSide: "driver" }),
    );
    expect((await report()).statusCode).toBe(201);
    vi.mocked(data.findReviewById).mockResolvedValue(
      found({ reviewerId: "user-orla", revieweeId: "user-cian" }),
    );
    expect((await report()).statusCode).toBe(404);
    vi.mocked(data.hostsDriver).mockResolvedValue(true);
    expect((await report()).statusCode).toBe(201);
    expect(data.hostsDriver).toHaveBeenCalledWith(expect.anything(), USER_ID, "user-cian");
  });

  it("is 404 for a hidden review, the caller's own and unknown ids", async () => {
    vi.mocked(data.findReviewById).mockResolvedValue(
      found({ visibleAt: new Date(NOW.getTime() + DAY) }),
    );
    expect((await report()).statusCode).toBe(404);
    vi.mocked(data.findReviewById).mockResolvedValue(
      found({ reviewerId: USER_ID, revieweeId: HOST_USER_ID, reviewerSide: "driver" }),
    );
    expect((await report()).statusCode).toBe(404);
    vi.mocked(data.findReviewById).mockResolvedValue(undefined);
    expect((await report()).statusCode).toBe(404);
    expect(data.insertReviewReport).not.toHaveBeenCalled();
  });

  it("validates the reason", async () => {
    expect((await report({ reason: "rude" })).statusCode).toBe(400);
  });
});

describe("page cursors", () => {
  it("round-trip the last review's position", () => {
    const cursor = { visibleAt: new Date("2027-01-10T00:00:00Z"), id: REVIEW_ID };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
    expect(() => decodeCursor("not-a-cursor")).toThrow("not valid");
  });
});
