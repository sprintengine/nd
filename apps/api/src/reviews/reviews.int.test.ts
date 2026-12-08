import { randomBytes } from "node:crypto";

import { bookings, chargers, hosts, reviews, users } from "@nd/db";
import { REVIEW_WINDOW_DAYS } from "@nd/domain";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { type Harness, startHarness } from "../../test/harness.ts";
import { APP_ORIGIN } from "../../test/http.ts";
import { reviewerIdsOf } from "../data/reviews.ts";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** A clock the tests move; starts at the real time so Postgres and the app agree. */
const clock = {
  current: new Date(),
  now() {
    return this.current;
  },
};

let h: Harness;
let driver: string;
let driverId: string;
let host: string;
let hostUserId: string;
let chargerId: string;
let stranger: string;

const call = (method: "GET" | "POST", url: string, cookie?: string, payload?: object) =>
  h.app.inject({
    method,
    url,
    headers: { origin: APP_ORIGIN, ...(cookie === undefined ? {} : { cookie }) },
    ...(payload === undefined ? {} : { payload }),
  });

async function signedIn(email: string, name: string): Promise<{ cookie: string; id: string }> {
  const cookie = await h.user(email);
  const [row] = await h.database.db
    .update(users)
    .set({ name })
    .where(eq(users.email, email))
    .returning({ id: users.id });
  if (row === undefined) throw new Error(`no user ${email}`);
  return { cookie, id: row.id };
}

let night = 0;

/** A booking of the driver at the host's charger whose 8-hour slot ended `endedAgo` before now. */
async function finishedBooking(
  status: "completed" | "no_show" | "cancelled" | "active" = "completed",
  endedAgo = HOUR,
  by = driverId,
): Promise<string> {
  night += 1;
  // Each booking gets its own slot, so none overlap on the charger.
  const end = new Date(clock.now().getTime() - endedAgo - night * 10 * HOUR);
  const [row] = await h.database.db
    .insert(bookings)
    .values({
      chargerId,
      driverId: by,
      slot: { start: new Date(end.getTime() - 8 * HOUR), end },
      status,
      idTag: `R${randomBytes(9).toString("hex").toUpperCase()}`,
      quotedAmountCents: 2000,
      ...(status === "cancelled" ? { cancelledAt: end, cancelledBy: "driver" as const } : {}),
    })
    .returning({ id: bookings.id });
  if (row === undefined) throw new Error("no booking");
  return row.id;
}

const review = (bookingId: string, cookie: string, payload: object = { rating: 5 }) =>
  call("POST", `/bookings/${bookingId}/review`, cookie, payload);

beforeAll(async () => {
  h = await startHarness({ clock });
  ({ cookie: driver, id: driverId } = await signedIn("cian.driver@example.com", "Cian Byrne"));
  ({ cookie: host, id: hostUserId } = await signedIn("niamh.host@example.com", "Niamh Kelly"));
  ({ cookie: stranger } = await signedIn("someone@example.com", "Someone Else"));
  const [hostRow] = await h.database.db
    .insert(hosts)
    .values({ userId: hostUserId, payoutStatus: "enabled" })
    .returning({ id: hosts.id });
  if (hostRow === undefined) throw new Error("no host");
  const [charger] = await h.database.db
    .insert(chargers)
    .values({
      hostId: hostRow.id,
      model: "zappi_v2_1",
      serial: `2${randomBytes(4).toString("hex")}`,
      chargeboxId: `rev-${randomBytes(4).toString("hex")}`,
      firmware: "5.794",
      maxKw: 7.4,
      connectorType: "tethered",
      location: { lat: 53.33, lng: -6.25 },
      address: "7 Test Row, Dublin 6",
      status: "online",
      acceptingBookings: true,
    })
    .returning({ id: chargers.id });
  if (charger === undefined) throw new Error("no charger");
  chargerId = charger.id;
});

afterAll(async () => {
  await h.close();
});

describe("two-way reviews", () => {
  it("keeps each side's review hidden until both have reviewed, then shows both", async () => {
    const bookingId = await finishedBooking();

    const pendingBefore = await call("GET", "/me/reviews/pending", host);
    expect(pendingBefore.json()).toMatchObject({
      pending: [{ bookingId, side: "host", otherFirstName: "Cian", otherReviewed: false }],
    });

    const byDriver = await review(bookingId, driver, {
      rating: 4,
      comment: "Easy to find, cable reached",
    });
    expect(byDriver.statusCode, byDriver.body).toBe(201);
    expect(byDriver.json()).toMatchObject({ side: "driver", rating: 4 });
    // Hidden until the window closes, 14 days after the slot.
    expect(Date.parse(byDriver.json<{ visibleAt: string }>().visibleAt)).toBeGreaterThan(
      clock.now().getTime(),
    );

    // The host knows a review is waiting, but cannot read it, and it counts nowhere yet.
    expect((await call("GET", `/bookings/${bookingId}/reviews`, host)).json()).toMatchObject({
      side: "host",
      canReview: true,
      mine: null,
      theirs: null,
      theirsSubmitted: true,
    });
    expect((await call("GET", `/chargers/${chargerId}`)).json()).toMatchObject({
      reviewCount: 0,
      host: { reviewCount: 0, rating: null, isNew: true },
    });
    expect((await call("GET", `/chargers/${chargerId}/reviews`)).json()).toEqual({
      reviews: [],
      nextCursor: null,
    });
    // The driver always sees their own.
    expect((await call("GET", `/bookings/${bookingId}/reviews`, driver)).json()).toMatchObject({
      mine: { rating: 4, comment: "Easy to find, cable reached" },
      theirs: null,
      theirsSubmitted: false,
      canReview: false,
    });
    expect(await reviewerIdsOf(h.database.db, bookingId)).toEqual([driverId]);

    const byHost = await review(bookingId, host, { rating: 5, comment: "Left the drive tidy" });
    expect(byHost.statusCode, byHost.body).toBe(201);
    expect(byHost.json()).toMatchObject({ side: "host", visibleAt: clock.now().toISOString() });

    expect((await call("GET", `/bookings/${bookingId}/reviews`, driver)).json()).toMatchObject({
      mine: { rating: 4, visibleAt: clock.now().toISOString() },
      theirs: { rating: 5, comment: "Left the drive tidy" },
    });
    expect((await call("GET", `/bookings/${bookingId}/reviews`, host)).json()).toMatchObject({
      theirs: { rating: 4, comment: "Easy to find, cable reached" },
    });
    expect((await call("GET", `/chargers/${chargerId}/reviews`)).json()).toMatchObject({
      reviews: [{ rating: 4, comment: "Easy to find, cable reached", reviewerFirstName: "Cian" }],
    });
    expect((await call("GET", "/me/reviews/pending", host)).json()).toEqual({ pending: [] });

    // Once submitted, a review cannot be sent again.
    expect((await review(bookingId, driver, { rating: 1 })).json()).toMatchObject({
      status: 409,
      code: "already-reviewed",
    });
  });

  it("reveals both when the two reviews arrive at the same moment", async () => {
    const bookingId = await finishedBooking();
    const [first, second] = await Promise.all([
      review(bookingId, driver, { rating: 5 }),
      review(bookingId, host, { rating: 4 }),
    ]);
    expect([first.statusCode, second.statusCode]).toEqual([201, 201]);
    const rows = await h.database.db
      .select({ visibleAt: reviews.visibleAt })
      .from(reviews)
      .where(eq(reviews.bookingId, bookingId));
    expect(rows.map((row) => row.visibleAt.getTime())).toEqual([
      clock.now().getTime(),
      clock.now().getTime(),
    ]);
  });

  it("lets the host review a no-show, but not the driver, and nobody a cancelled booking", async () => {
    const noShow = await finishedBooking("no_show");
    expect((await review(noShow, driver)).json()).toMatchObject({
      status: 409,
      code: "booking-not-reviewable",
    });
    expect((await review(noShow, host, { rating: 1, comment: "Never came" })).statusCode).toBe(201);
    const cancelled = await finishedBooking("cancelled");
    for (const cookie of [driver, host]) {
      expect((await review(cancelled, cookie)).json()).toMatchObject({
        code: "booking-not-reviewable",
      });
    }
    const active = await finishedBooking("active");
    expect((await review(active, driver)).json()).toMatchObject({ code: "booking-not-completed" });
    expect((await review(noShow, stranger)).statusCode).toBe(404);
  });

  it("closes the window 14 days after the slot, then shows a one-sided review", async () => {
    const late = await finishedBooking("completed", REVIEW_WINDOW_DAYS * DAY + HOUR);
    expect((await review(late, driver)).json()).toMatchObject({ code: "review-window-closed" });

    const oneSided = await finishedBooking("completed", HOUR);
    const written = await review(oneSided, driver, { rating: 2, comment: "Cable too short" });
    expect(written.statusCode).toBe(201);
    const seen = () => call("GET", `/bookings/${oneSided}/reviews`, host);
    expect((await seen()).json()).toMatchObject({ theirs: null, canReview: true });

    const saved = clock.current;
    clock.current = new Date(written.json<{ visibleAt: string }>().visibleAt);
    try {
      expect((await seen()).json()).toMatchObject({
        theirs: { rating: 2, comment: "Cable too short" },
        canReview: false,
      });
      expect((await review(oneSided, host)).json()).toMatchObject({
        code: "review-window-closed",
      });
    } finally {
      clock.current = saved;
    }
  });

  it('shows "New" until three reviews are visible, then the average, where decisions are made', async () => {
    // Three more drivers each complete a booking and review the host, and the host each of them.
    for (const [index, rating] of [5, 4, 4].entries()) {
      const other = await signedIn(`driver${String(index)}@example.com`, `Driver${String(index)}`);
      const bookingId = await finishedBooking("completed", HOUR, other.id);
      expect((await review(bookingId, other.cookie, { rating })).statusCode).toBe(201);
      expect((await review(bookingId, host, { rating: 5 })).statusCode).toBe(201);
    }
    // Visible host reviews so far: 4 (first test), 5 (simultaneous), then 5, 4, 4.
    const listing = await call("GET", `/chargers/${chargerId}`);
    expect(listing.json()).toMatchObject({
      rating: 4.4,
      reviewCount: 5,
      isNew: false,
      host: { rating: 4.4, reviewCount: 5, isNew: false, ratingCounts: [2, 3, 0, 0, 0] },
    });

    // The host sees the driver's standing on their bookings: two reviews of Cian are visible
    // (both revealed by both sides; the no-show's is still hidden), and only completed
    // bookings count, not the no-show, the cancelled or the active one.
    const cianBookings = await call("GET", "/hosts/bookings?limit=200", host);
    const cian = cianBookings
      .json<{ bookings: { driverFirstName: string; driver: object }[] }>()
      .bookings.find((booking) => booking.driverFirstName === "Cian");
    expect(cian?.driver).toEqual({
      rating: null,
      reviewCount: 2,
      isNew: true,
      completedBookings: 4,
    });
    // The driver never sees their own standing on a booking.
    const own = await call("GET", "/bookings?limit=1", driver);
    expect(own.json<{ bookings: { driver: unknown }[] }>().bookings[0]?.driver).toBeNull();
  });

  it("pages the host's reviews and lets the host read the driver's", async () => {
    const first = await call("GET", `/chargers/${chargerId}/reviews?limit=2`);
    const page = first.json<{ reviews: { id: string }[]; nextCursor: string | null }>();
    expect(page.reviews).toHaveLength(2);
    expect(page.nextCursor).not.toBeNull();
    const rest = await call(
      "GET",
      `/chargers/${chargerId}/reviews?limit=10&cursor=${page.nextCursor ?? ""}`,
    );
    const restIds = rest.json<{ reviews: { id: string }[] }>().reviews.map((item) => item.id);
    expect(restIds).toHaveLength(3);
    expect(restIds).not.toContain(page.reviews[0]?.id);

    const bookingId = await finishedBooking("completed", HOUR);
    const aboutCian = await call("GET", `/bookings/${bookingId}/driver-reviews`, host);
    expect(aboutCian.json<{ reviews: { reviewerFirstName: string }[] }>().reviews).toEqual([
      expect.objectContaining({ reviewerFirstName: "Niamh" }),
      expect.objectContaining({ reviewerFirstName: "Niamh" }),
    ]);
    expect((await call("GET", `/bookings/${bookingId}/driver-reviews`, stranger)).statusCode).toBe(
      404,
    );
  });

  it("lets the person a review is about report it once, for support", async () => {
    const [about] = await h.database.db
      .select({ id: reviews.id })
      .from(reviews)
      .where(eq(reviews.revieweeId, hostUserId))
      .limit(1);
    if (about === undefined) throw new Error("no review");
    const url = `/reviews/${about.id}/report`;
    const first = await call("POST", url, host, { reason: "not_about_this_booking" });
    expect(first.statusCode, first.body).toBe(201);
    expect((await call("POST", url, host, { reason: "spam" })).json()).toMatchObject({
      code: "already-reported",
    });
    // A review of a host is public, so anyone signed in may flag it.
    expect((await call("POST", url, stranger, { reason: "offensive" })).statusCode).toBe(201);
    expect((await call("POST", url, undefined, { reason: "offensive" })).statusCode).toBe(401);
  });

  it("lists a booking as pending only for the side that has not reviewed it", async () => {
    const bookingId = await finishedBooking();
    expect((await review(bookingId, driver, { rating: 3 })).statusCode).toBe(201);
    const pendingFor = async (cookie: string) =>
      (await call("GET", "/me/reviews/pending", cookie))
        .json<{ pending: { bookingId: string }[] }>()
        .pending.filter((item) => item.bookingId === bookingId);
    expect(await pendingFor(host)).toMatchObject([
      { bookingId, side: "host", otherFirstName: "Cian", otherReviewed: true },
    ]);
    expect(await pendingFor(driver)).toEqual([]);
  });
});
