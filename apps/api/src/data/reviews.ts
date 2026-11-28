import { bookings, chargers, type Executor, hosts, reviewReports, reviews, users } from "@nd/db";
import {
  type BookingStatus,
  REVIEW_WINDOW_DAYS,
  reviewableStatuses,
  type ReviewSide,
} from "@nd/domain";
import { and, avg, count, desc, eq, inArray, lte, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

// Reads and writes behind two-way reviews (ADR 0007). Integration tests cover
// them against Postgres; unit tests mock this module.

const hostUsers = alias(users, "host_users");
const DAY_MS = 24 * 60 * 60 * 1000;

/** A booking with what reviewing it needs: its parties and whether either account is deleted. */
export async function findReviewBooking(db: Executor, bookingId: string) {
  const [row] = await db
    .select({
      id: bookings.id,
      chargerId: bookings.chargerId,
      status: bookings.status,
      slot: bookings.slot,
      driverId: bookings.driverId,
      hostUserId: hosts.userId,
      driverDeleted: sql<boolean>`${users.deletedAt} is not null`,
      hostDeleted: sql<boolean>`${hostUsers.deletedAt} is not null`,
    })
    .from(bookings)
    .innerJoin(chargers, eq(chargers.id, bookings.chargerId))
    .innerJoin(hosts, eq(hosts.id, chargers.hostId))
    .innerJoin(users, eq(users.id, bookings.driverId))
    .innerJoin(hostUsers, eq(hostUsers.id, hosts.userId))
    .where(eq(bookings.id, bookingId))
    .limit(1);
  return row;
}

export type ReviewBooking = NonNullable<Awaited<ReturnType<typeof findReviewBooking>>>;

const reviewColumns = {
  id: reviews.id,
  bookingId: reviews.bookingId,
  reviewerId: reviews.reviewerId,
  reviewerSide: reviews.reviewerSide,
  rating: reviews.rating,
  comment: reviews.comment,
  visibleAt: reviews.visibleAt,
  createdAt: reviews.createdAt,
};

/** Both reviews of a booking, if written. */
export function reviewsOfBooking(db: Executor, bookingId: string) {
  return db.select(reviewColumns).from(reviews).where(eq(reviews.bookingId, bookingId));
}

export type ReviewRow = Awaited<ReturnType<typeof reviewsOfBooking>>[number];

export interface NewReview {
  readonly bookingId: string;
  readonly reviewerId: string;
  readonly revieweeId: string;
  readonly reviewerSide: ReviewSide;
  readonly rating: number;
  readonly comment: string | null;
  /** When the review window closes: the latest it stays hidden. */
  readonly windowClosesAt: Date;
  readonly now: Date;
}

/**
 * Saves a review, hidden from the other side until the window closes; if the
 * other side has already reviewed, both are revealed now. Serialised per
 * booking by an advisory lock, so two reviews arriving together still reveal
 * each other. Resolves to the saved review, or undefined when this side has
 * already reviewed the booking.
 */
export function insertReview(db: Executor, review: NewReview): Promise<ReviewRow | undefined> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`booking-reviews:${review.bookingId}`}))`,
    );
    const [inserted] = await tx
      .insert(reviews)
      .values({
        bookingId: review.bookingId,
        reviewerId: review.reviewerId,
        revieweeId: review.revieweeId,
        reviewerSide: review.reviewerSide,
        rating: review.rating,
        comment: review.comment,
        visibleAt: review.windowClosesAt,
      })
      .onConflictDoNothing()
      .returning({ id: reviews.id });
    if (inserted === undefined) return undefined;
    const [other] = await tx
      .select({ id: reviews.id })
      .from(reviews)
      .where(and(eq(reviews.bookingId, review.bookingId), ne(reviews.id, inserted.id)))
      .limit(1);
    if (other !== undefined) {
      await tx
        .update(reviews)
        .set({ visibleAt: review.now })
        .where(
          and(
            eq(reviews.bookingId, review.bookingId),
            sql`${reviews.visibleAt} > ${review.now.toISOString()}::timestamptz`,
          ),
        );
    }
    const [saved] = await tx.select(reviewColumns).from(reviews).where(eq(reviews.id, inserted.id));
    return saved;
  });
}

/** A booking the user can still review. */
export interface PendingReviewRow {
  readonly bookingId: string;
  readonly chargerId: string;
  readonly status: BookingStatus;
  readonly start: Date;
  readonly end: Date;
  readonly side: ReviewSide;
  readonly otherName: string;
  readonly otherReviewed: boolean;
}

interface PendingSqlRow extends Record<string, unknown> {
  booking_id: string;
  charger_id: string;
  status: BookingStatus;
  start_at: Date | string;
  end_at: Date | string;
  side: ReviewSide;
  other_name: string;
  other_reviewed: boolean;
}

const statusList = (statuses: readonly BookingStatus[]) =>
  sql.join(
    statuses.map((status) => sql`${status}::booking_status`),
    sql`, `,
  );

/**
 * Bookings the user may still review, as driver or host, latest slot first:
 * finished as their side allows, inside the review window, not reviewed by
 * them yet, and with the other party's account not deleted.
 */
export async function pendingReviewsOf(
  db: Executor,
  userId: string,
  now: Date,
  limit: number,
): Promise<PendingReviewRow[]> {
  const since = new Date(now.getTime() - REVIEW_WINDOW_DAYS * DAY_MS).toISOString();
  const result = await db.execute<PendingSqlRow>(sql`
    select b.id as booking_id, b.charger_id, b.status,
      lower(b.slot) as start_at, upper(b.slot) as end_at,
      case when b.driver_id = ${userId} then 'driver' else 'host' end as side,
      case when b.driver_id = ${userId} then hu.name else du.name end as other_name,
      exists (
        select 1 from reviews o where o.booking_id = b.id and o.reviewer_id <> ${userId}
      ) as other_reviewed
    from bookings b
    join chargers c on c.id = b.charger_id
    join hosts h on h.id = c.host_id
    join users du on du.id = b.driver_id
    join users hu on hu.id = h.user_id
    where b.driver_id <> h.user_id
      and (
        (b.driver_id = ${userId} and b.status in (${statusList(reviewableStatuses("driver"))})
          and hu.deleted_at is null)
        or (h.user_id = ${userId} and b.status in (${statusList(reviewableStatuses("host"))})
          and du.deleted_at is null)
      )
      and upper(b.slot) > ${since}::timestamptz
      and not exists (
        select 1 from reviews r where r.booking_id = b.id and r.reviewer_id = ${userId}
      )
    order by upper(b.slot) desc, b.id
    limit ${limit}
  `);
  return result.rows.map((row) => ({
    bookingId: row.booking_id,
    chargerId: row.charger_id,
    status: row.status,
    start: new Date(row.start_at),
    end: new Date(row.end_at),
    side: row.side,
    otherName: row.other_name,
    otherReviewed: row.other_reviewed,
  }));
}

/** Where a page of reviews starts: after this review, in newest-first order. */
export interface ReviewCursor {
  readonly visibleAt: Date;
  readonly id: string;
}

/**
 * Reviews about a user as a host (written by drivers) or as a driver
 * (written by hosts) that are visible at `now`, newest first, with the
 * reviewer's name. Returns at most `limit`.
 */
export function visibleReviewsAbout(
  db: Executor,
  input: {
    readonly userId: string;
    readonly as: ReviewSide;
    readonly now: Date;
    readonly limit: number;
    readonly after?: ReviewCursor | undefined;
  },
) {
  const { after } = input;
  return db
    .select({
      id: reviews.id,
      rating: reviews.rating,
      comment: reviews.comment,
      createdAt: reviews.createdAt,
      visibleAt: reviews.visibleAt,
      reviewerName: users.name,
      reviewerDeleted: sql<boolean>`${users.deletedAt} is not null`,
    })
    .from(reviews)
    .innerJoin(users, eq(users.id, reviews.reviewerId))
    .where(
      and(
        eq(reviews.revieweeId, input.userId),
        eq(reviews.reviewerSide, writtenBy(input.as)),
        lte(reviews.visibleAt, input.now),
        after === undefined
          ? undefined
          : sql`(${reviews.visibleAt}, ${reviews.id}) < (${after.visibleAt.toISOString()}::timestamptz, ${after.id}::uuid)`,
      ),
    )
    .orderBy(desc(reviews.visibleAt), desc(reviews.id))
    .limit(input.limit);
}

/** The side that writes reviews about someone acting `as` a host or a driver. */
const writtenBy = (as: ReviewSide): ReviewSide => (as === "host" ? "driver" : "host");

/** The average and count of visible reviews of each user, as a host or as a driver. */
export async function visibleRatings(
  db: Executor,
  userIds: readonly string[],
  as: ReviewSide,
  now: Date,
): Promise<Map<string, { average: number | null; count: number }>> {
  if (userIds.length === 0) return new Map();
  const rows = await db
    .select({ userId: reviews.revieweeId, average: avg(reviews.rating), count: count(reviews.id) })
    .from(reviews)
    .where(
      and(
        inArray(reviews.revieweeId, [...new Set(userIds)]),
        eq(reviews.reviewerSide, writtenBy(as)),
        lte(reviews.visibleAt, now),
      ),
    )
    .groupBy(reviews.revieweeId);
  return new Map(
    rows.map((row) => [
      row.userId,
      { average: row.average === null ? null : Number(row.average), count: row.count },
    ]),
  );
}

/** How many completed bookings each driver has, with any host. */
export async function completedBookingCounts(
  db: Executor,
  driverIds: readonly string[],
): Promise<Map<string, number>> {
  if (driverIds.length === 0) return new Map();
  const rows = await db
    .select({ driverId: bookings.driverId, count: count(bookings.id) })
    .from(bookings)
    .where(
      and(inArray(bookings.driverId, [...new Set(driverIds)]), eq(bookings.status, "completed")),
    )
    .groupBy(bookings.driverId);
  return new Map(rows.map((row) => [row.driverId, row.count]));
}

/** Whether `hostUserId` hosts (or hosted) any booking of `driverId`. */
export async function hostsDriver(
  db: Executor,
  hostUserId: string,
  driverId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(chargers, eq(chargers.id, bookings.chargerId))
    .innerJoin(hosts, eq(hosts.id, chargers.hostId))
    .where(and(eq(bookings.driverId, driverId), eq(hosts.userId, hostUserId)))
    .limit(1);
  return row !== undefined;
}

/** A review with who wrote it, who it is about and when it became visible. */
export async function findReviewById(db: Executor, reviewId: string) {
  const [row] = await db
    .select({
      id: reviews.id,
      reviewerId: reviews.reviewerId,
      revieweeId: reviews.revieweeId,
      reviewerSide: reviews.reviewerSide,
      visibleAt: reviews.visibleAt,
    })
    .from(reviews)
    .where(eq(reviews.id, reviewId))
    .limit(1);
  return row;
}

/** Records a report unless the reporter already reported the review; resolves to its id. */
export async function insertReviewReport(
  db: Executor,
  report: {
    reviewId: string;
    reporterId: string;
    reason: (typeof reviewReports.$inferInsert)["reason"];
    details: string | null;
  },
): Promise<string | undefined> {
  const [row] = await db
    .insert(reviewReports)
    .values(report)
    .onConflictDoNothing()
    .returning({ id: reviewReports.id });
  return row?.id;
}

/** Who has reviewed a booking so far. */
export async function reviewerIdsOf(db: Executor, bookingId: string): Promise<string[]> {
  const rows = await db
    .select({ reviewerId: reviews.reviewerId })
    .from(reviews)
    .where(eq(reviews.bookingId, bookingId));
  return rows.map((row) => row.reviewerId);
}
