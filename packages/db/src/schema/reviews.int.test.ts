import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createMigratedDatabase, type MigratedDatabase, pgErrorCode } from "../../test/database.ts";
import { insertBooking, insertCharger, insertUser, utcWindow } from "../../test/fixtures.ts";
import { chargers, hosts, reviewReports, reviews } from "./tables.ts";

const INSUFFICIENT_PRIVILEGE = "42501";
const UNIQUE_VIOLATION = "23505";

let database: MigratedDatabase;
let bookingId: string;
let driverId: string;
let hostUserId: string;
let reviewId: string;

const visibleAt = new Date("2027-01-27T07:00:00Z");

beforeAll(async () => {
  database = await createMigratedDatabase();
  const chargerId = await insertCharger(database.db, { lat: 53.326, lng: -6.256 });
  const [host] = await database.db
    .select({ userId: hosts.userId })
    .from(chargers)
    .innerJoin(hosts, eq(hosts.id, chargers.hostId))
    .where(eq(chargers.id, chargerId));
  if (host === undefined) throw new Error("no host");
  hostUserId = host.userId;
  driverId = await insertUser(database.db);
  const [booking] = await insertBooking(
    database.db,
    chargerId,
    driverId,
    utcWindow("2027-01-12T22:00:00Z", 9),
    { status: "completed" },
  );
  if (booking === undefined) throw new Error("no booking");
  bookingId = booking.id;
  const [row] = await database.db
    .insert(reviews)
    .values({
      bookingId,
      reviewerId: driverId,
      revieweeId: hostUserId,
      reviewerSide: "driver",
      rating: 4,
      comment: "Easy to find",
      visibleAt,
    })
    .returning({ id: reviews.id });
  if (row === undefined) throw new Error("no review");
  reviewId = row.id;
});

afterAll(async () => {
  await database.dispose();
});

const change = (values: Partial<typeof reviews.$inferInsert>) =>
  pgErrorCode(database.db.update(reviews).set(values).where(eq(reviews.id, reviewId)));

describe("reviews", () => {
  it("cannot be changed once written", async () => {
    expect(await change({ rating: 1 })).toBe(INSUFFICIENT_PRIVILEGE);
    expect(await change({ comment: "Actually awful" })).toBe(INSUFFICIENT_PRIVILEGE);
    expect(await change({ revieweeId: driverId, reviewerId: hostUserId })).toBe(
      INSUFFICIENT_PRIVILEGE,
    );
    expect(await change({ reviewerSide: "host" })).toBe(INSUFFICIENT_PRIVILEGE);
    expect(await change({ visibleAt: new Date(visibleAt.getTime() + 1000) })).toBe(
      INSUFFICIENT_PRIVILEGE,
    );
  });

  it("can be revealed sooner and lose its comment", async () => {
    const sooner = new Date("2027-01-14T08:00:00Z");
    await expect(change({ visibleAt: sooner })).resolves.toBeUndefined();
    await expect(change({ comment: null })).resolves.toBeUndefined();
    const [row] = await database.db.select().from(reviews).where(eq(reviews.id, reviewId));
    expect(row).toMatchObject({ rating: 4, comment: null, visibleAt: sooner });
    // A removed comment cannot be put back.
    expect(await change({ comment: "Easy to find" })).toBe(INSUFFICIENT_PRIVILEGE);
  });

  it("allows one review per side of a booking", async () => {
    const code = await pgErrorCode(
      database.db.insert(reviews).values({
        bookingId,
        reviewerId: hostUserId,
        revieweeId: driverId,
        reviewerSide: "driver",
        rating: 5,
        visibleAt,
      }),
    );
    expect(code).toBe(UNIQUE_VIOLATION);
  });

  it("takes one report per reporter, removed with the review", async () => {
    const report = { reviewId, reporterId: hostUserId, reason: "offensive" as const };
    await database.db.insert(reviewReports).values(report);
    expect(await pgErrorCode(database.db.insert(reviewReports).values(report))).toBe(
      UNIQUE_VIOLATION,
    );
    await database.db.delete(reviews).where(eq(reviews.id, reviewId));
    expect(await database.db.select().from(reviewReports)).toEqual([]);
  });
});
