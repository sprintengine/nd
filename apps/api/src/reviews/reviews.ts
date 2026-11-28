import {
  firstNameOf,
  type RatingSummary,
  REVIEW_WINDOW_DAYS,
  type ReviewEligibility,
  reviewEligibility,
  reviewerSideOf,
  type ReviewInput,
  type ReviewSide,
  reviewWindowClosesAt,
  summarizeRating,
} from "@nd/domain";

import { findListingCharger, hasSlotHoldingBooking } from "../data/listing.ts";
import {
  completedBookingCounts,
  findReviewBooking,
  findReviewById,
  hostsDriver,
  insertReview,
  insertReviewReport,
  pendingReviewsOf,
  type ReviewCursor,
  type ReviewRow,
  reviewsOfBooking,
  visibleRatings,
  visibleReviewsAbout,
} from "../data/reviews.ts";
import { HttpProblem } from "../http/problem.ts";
import type { Services } from "../services.ts";

// Two-way, double-blind reviews (ADR 0007). Either side of a finished booking
// rates the other once, within 14 days of the slot's end. A review stays
// hidden from the other side (and out of every average) until both sides
// have reviewed or the window closes. The reviewer always sees their own.

type ReviewServices = Pick<Services, "db" | "clock" | "log">;

/** A review as its author sees it. */
export interface OwnReview {
  readonly id: string;
  readonly side: ReviewSide;
  readonly rating: number;
  readonly comment: string | null;
  readonly createdAt: string;
  /** When the other side sees it: once they review too, or when the window closes. */
  readonly visibleAt: string;
}

/** A visible review as anyone allowed to read it sees it: a first name, no booking details. */
export interface PublicReview {
  readonly id: string;
  readonly rating: number;
  readonly comment: string | null;
  readonly createdAt: string;
  /** Null once the reviewer's account was deleted. */
  readonly reviewerFirstName: string | null;
}

export interface ReviewPage {
  readonly reviews: PublicReview[];
  /** Pass as `cursor` for the next page; null on the last. */
  readonly nextCursor: string | null;
}

const ownReview = (row: ReviewRow): OwnReview => ({
  id: row.id,
  side: row.reviewerSide,
  rating: row.rating,
  comment: row.comment,
  createdAt: row.createdAt.toISOString(),
  visibleAt: row.visibleAt.toISOString(),
});

const notFound = () => new HttpProblem(404, "booking-not-found", "No such booking");

/** Why a review is refused, as the API says it. */
const REVIEW_PROBLEMS: Record<Exclude<ReviewEligibility, "open">, () => HttpProblem> = {
  "not-finished": () =>
    new HttpProblem(409, "booking-not-completed", "You can review a booking once it has finished"),
  "not-reviewable": () =>
    new HttpProblem(
      409,
      "booking-not-reviewable",
      "This booking cannot be reviewed",
      "Cancelled bookings, a driver's no-show and deleted accounts are not reviewed.",
    ),
  "window-closed": () =>
    new HttpProblem(
      409,
      "review-window-closed",
      "The time to review this booking has passed",
      `Reviews can be left for ${String(REVIEW_WINDOW_DAYS)} days after the booking ends.`,
    ),
  "already-reviewed": () =>
    new HttpProblem(409, "already-reviewed", "You have already reviewed this booking"),
};

/** Loads a booking for one of its parties, with the caller's side; 404 for anyone else. */
async function bookingFor(services: ReviewServices, userId: string, bookingId: string) {
  const booking = await findReviewBooking(services.db, bookingId);
  const side = booking === undefined ? undefined : reviewerSideOf(booking, userId);
  if (booking === undefined || side === undefined) throw notFound();
  return { booking, side };
}

/**
 * The caller rates the other side of a booking: the driver rates the host,
 * the host rates the driver, whichever the caller is. The driver may review a
 * completed booking; the host a completed one or a no-show; nobody a
 * cancelled one or a deleted account; within the window; once.
 */
export async function submitReview(
  services: ReviewServices,
  userId: string,
  bookingId: string,
  input: ReviewInput,
): Promise<OwnReview> {
  const { booking, side } = await bookingFor(services, userId, bookingId);
  const now = services.clock.now();
  const existing = await reviewsOfBooking(services.db, bookingId);
  const otherDeleted = side === "driver" ? booking.hostDeleted : booking.driverDeleted;
  const eligibility = otherDeleted
    ? "not-reviewable"
    : reviewEligibility({
        side,
        status: booking.status,
        slotEnd: booking.slot.end,
        now,
        alreadyReviewed: existing.some((review) => review.reviewerId === userId),
      });
  if (eligibility !== "open") throw REVIEW_PROBLEMS[eligibility]();
  const comment = input.comment === undefined || input.comment === "" ? null : input.comment;
  const saved = await insertReview(services.db, {
    bookingId,
    reviewerId: userId,
    revieweeId: side === "driver" ? booking.hostUserId : booking.driverId,
    reviewerSide: side,
    rating: input.rating,
    comment,
    windowClosesAt: reviewWindowClosesAt(booking.slot.end),
    now,
  });
  if (saved === undefined) throw REVIEW_PROBLEMS["already-reviewed"]();
  return ownReview(saved);
}

/** Both reviews of a booking as one of its parties may see them. */
export interface BookingReviews {
  readonly bookingId: string;
  readonly side: ReviewSide;
  readonly canReview: boolean;
  readonly reviewWindowClosesAt: string;
  readonly mine: OwnReview | null;
  /** The other side's review, once it is visible to the caller. */
  readonly theirs: Omit<OwnReview, "side" | "visibleAt"> | null;
  /** Whether the other side has reviewed, even while their review is hidden. */
  readonly theirsSubmitted: boolean;
}

/** The caller's own review of a booking, always, and the other side's once it is visible. */
export async function bookingReviewsFor(
  services: ReviewServices,
  userId: string,
  bookingId: string,
): Promise<BookingReviews> {
  const { booking, side } = await bookingFor(services, userId, bookingId);
  const now = services.clock.now();
  const rows = await reviewsOfBooking(services.db, bookingId);
  const mine = rows.find((row) => row.reviewerId === userId);
  const theirs = rows.find((row) => row.reviewerId !== userId);
  const otherDeleted = side === "driver" ? booking.hostDeleted : booking.driverDeleted;
  return {
    bookingId,
    side,
    canReview:
      !otherDeleted &&
      reviewEligibility({
        side,
        status: booking.status,
        slotEnd: booking.slot.end,
        now,
        alreadyReviewed: mine !== undefined,
      }) === "open",
    reviewWindowClosesAt: reviewWindowClosesAt(booking.slot.end).toISOString(),
    mine: mine === undefined ? null : ownReview(mine),
    theirs:
      theirs === undefined || theirs.visibleAt.getTime() > now.getTime()
        ? null
        : {
            id: theirs.id,
            rating: theirs.rating,
            comment: theirs.comment,
            createdAt: theirs.createdAt.toISOString(),
          },
    theirsSubmitted: theirs !== undefined,
  };
}

/** A booking waiting for the caller's review. */
export interface PendingReview {
  readonly bookingId: string;
  readonly chargerId: string;
  readonly side: ReviewSide;
  readonly start: string;
  readonly end: string;
  readonly otherFirstName: string;
  readonly otherReviewed: boolean;
  readonly reviewWindowClosesAt: string;
}

/** Bookings the caller can still review, latest first, so the app can prompt after a session. */
export async function pendingReviews(
  services: ReviewServices,
  userId: string,
  limit: number,
): Promise<PendingReview[]> {
  const rows = await pendingReviewsOf(services.db, userId, services.clock.now(), limit);
  return rows.map((row) => ({
    bookingId: row.bookingId,
    chargerId: row.chargerId,
    side: row.side,
    start: row.start.toISOString(),
    end: row.end.toISOString(),
    otherFirstName: firstNameOf(row.otherName),
    otherReviewed: row.otherReviewed,
    reviewWindowClosesAt: reviewWindowClosesAt(row.end).toISOString(),
  }));
}

const CURSOR = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|([0-9a-f-]{36})$/;

/** An opaque page cursor: the last review's visibility time and id. */
export function encodeCursor(cursor: ReviewCursor): string {
  return Buffer.from(`${cursor.visibleAt.toISOString()}|${cursor.id}`).toString("base64url");
}

/** Reads a cursor from `encodeCursor`; 400 for anything else. */
export function decodeCursor(text: string): ReviewCursor {
  const match = CURSOR.exec(Buffer.from(text, "base64url").toString("utf8"));
  if (match?.[1] === undefined || match[2] === undefined) {
    throw new HttpProblem(400, "invalid-cursor", "This page cursor is not valid");
  }
  return { visibleAt: new Date(match[1]), id: match[2] };
}

/** One page of the visible reviews about a user as a host or as a driver. */
async function reviewPage(
  services: ReviewServices,
  input: { userId: string; as: ReviewSide; limit: number; cursor: string | undefined },
): Promise<ReviewPage> {
  const rows = await visibleReviewsAbout(services.db, {
    userId: input.userId,
    as: input.as,
    now: services.clock.now(),
    limit: input.limit + 1,
    after: input.cursor === undefined ? undefined : decodeCursor(input.cursor),
  });
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return {
    reviews: page.map((row) => ({
      id: row.id,
      rating: row.rating,
      comment: row.comment,
      createdAt: row.createdAt.toISOString(),
      reviewerFirstName: row.reviewerDeleted ? null : firstNameOf(row.reviewerName),
    })),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ visibleAt: last.visibleAt, id: last.id })
        : null,
  };
}

/**
 * Drivers' visible reviews of a charger's host, across all their chargers.
 * Public for a listed charger, as the listing is; otherwise only for a driver
 * holding a booking there.
 */
export async function hostReviewsForCharger(
  services: ReviewServices,
  chargerId: string,
  viewerId: string | undefined,
  page: { limit: number; cursor: string | undefined },
): Promise<ReviewPage> {
  const charger = await findListingCharger(services.db, chargerId);
  const listed = charger?.status === "online" && charger.acceptingBookings;
  const hasBooking =
    charger !== undefined &&
    !listed &&
    viewerId !== undefined &&
    (await hasSlotHoldingBooking(services.db, chargerId, viewerId));
  if (charger === undefined || (!listed && !hasBooking)) {
    throw new HttpProblem(404, "charger-not-found", "No such charger");
  }
  return reviewPage(services, { userId: charger.hostUserId, as: "host", ...page });
}

/** Hosts' visible reviews of a booking's driver, for that booking's host or the driver. */
export async function driverReviewsForBooking(
  services: ReviewServices,
  userId: string,
  bookingId: string,
  page: { limit: number; cursor: string | undefined },
): Promise<ReviewPage> {
  const { booking } = await bookingFor(services, userId, bookingId);
  return reviewPage(services, { userId: booking.driverId, as: "driver", ...page });
}

/**
 * Flags a review for support. The caller must be able to see it: it is
 * visible and about them, or about a host (public), or about a driver they
 * host. Nobody reports their own review. Once per review and caller.
 */
export async function reportReview(
  services: ReviewServices,
  userId: string,
  reviewId: string,
  input: { reason: Parameters<typeof insertReviewReport>[1]["reason"]; details: string | null },
): Promise<string> {
  const review = await findReviewById(services.db, reviewId);
  const visible =
    review !== undefined &&
    review.reviewerId !== userId &&
    review.visibleAt.getTime() <= services.clock.now().getTime() &&
    (review.revieweeId === userId ||
      review.reviewerSide === "driver" ||
      (await hostsDriver(services.db, userId, review.revieweeId)));
  if (!visible) throw new HttpProblem(404, "review-not-found", "No such review");
  const reportId = await insertReviewReport(services.db, {
    reviewId,
    reporterId: userId,
    reason: input.reason,
    details: input.details,
  });
  if (reportId === undefined) {
    throw new HttpProblem(409, "already-reported", "You have already reported this review");
  }
  services.log.warn({ reviewId, reportId }, "review reported; needs support");
  return reportId;
}

/** What a host sees of a driver on a request or booking. */
export interface DriverStanding extends RatingSummary {
  /** Bookings the driver has completed, with any host. */
  readonly completedBookings: number;
}

/** Each driver's rating from hosts' visible reviews and their completed bookings. */
export async function driverStandings(
  services: Pick<Services, "db" | "clock">,
  driverIds: readonly string[],
): Promise<Map<string, DriverStanding>> {
  const [ratings, completed] = await Promise.all([
    visibleRatings(services.db, driverIds, "driver", services.clock.now()),
    completedBookingCounts(services.db, driverIds),
  ]);
  return new Map(
    driverIds.map((id) => {
      const rating = ratings.get(id);
      return [
        id,
        {
          ...summarizeRating(rating?.average ?? null, rating?.count ?? 0),
          completedBookings: completed.get(id) ?? 0,
        },
      ];
    }),
  );
}
