import {
  availabilityRules,
  bookings,
  bookingsInWindow,
  chargers,
  type Executor,
  hosts,
  reviews,
  users,
} from "@nd/db";
import {
  type RatingCounts,
  type RatingSummary,
  SLOT_HOLDING_BOOKING_STATUSES,
  summarizeRating,
} from "@nd/domain";
import { and, avg, count, eq, inArray, lte } from "drizzle-orm";

import type { AvailabilityRule } from "../chargers/slots.ts";

// Reads behind GET /chargers/:id. Integration tests cover them against Postgres.

/** A charger with what its public listing needs from its host. */
export async function findListingCharger(db: Executor, chargerId: string) {
  const [row] = await db
    .select({
      id: chargers.id,
      brand: chargers.brand,
      model: chargers.model,
      connectorType: chargers.connectorType,
      maxKw: chargers.maxKw,
      timezone: chargers.timezone,
      location: chargers.location,
      address: chargers.address,
      area: chargers.area,
      finish: chargers.finish,
      status: chargers.status,
      acceptingBookings: chargers.acceptingBookings,
      hostId: hosts.id,
      hostUserId: hosts.userId,
      hostName: users.name,
      hostSince: users.createdAt,
      cancellationCutoffMinutes: hosts.cancellationCutoffMinutes,
    })
    .from(chargers)
    .innerJoin(hosts, eq(hosts.id, chargers.hostId))
    .innerJoin(users, eq(users.id, hosts.userId))
    .where(eq(chargers.id, chargerId))
    .limit(1);
  return row;
}

/** Whether a driver holds the charger with a confirmed, arrived or active booking. */
export async function hasSlotHoldingBooking(
  db: Executor,
  chargerId: string,
  driverId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.chargerId, chargerId),
        eq(bookings.driverId, driverId),
        inArray(bookings.status, [...SLOT_HOLDING_BOOKING_STATUSES]),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** A charger's availability windows. */
export function chargerRules(db: Executor, chargerId: string): Promise<AvailabilityRule[]> {
  return db
    .select({
      weekday: availabilityRules.weekday,
      startTime: availabilityRules.startTime,
      endTime: availabilityRules.endTime,
      pricePerHourCents: availabilityRules.pricePerHourCents,
      currency: availabilityRules.currency,
      kwhCap: availabilityRules.kwhCap,
      instantBook: availabilityRules.instantBook,
    })
    .from(availabilityRules)
    .where(eq(availabilityRules.chargerId, chargerId));
}

/** Slots held by bookings on a charger in a window. */
export async function heldSlots(
  db: Executor,
  chargerId: string,
  window: { start: Date; end: Date },
): Promise<{ start: Date; end: Date }[]> {
  const rows = await bookingsInWindow(db, {
    chargerId,
    window,
    statuses: SLOT_HOLDING_BOOKING_STATUSES,
  });
  return rows.map((row) => row.slot);
}

const toSummary = (row: { rating: string | null; count: number } | undefined): RatingSummary =>
  summarizeRating(
    row === undefined || row.rating === null ? null : Number(row.rating),
    row?.count ?? 0,
  );

/** Drivers' rating of the host for bookings at one charger: visible reviews only. */
export async function chargerRating(
  db: Executor,
  chargerId: string,
  hostUserId: string,
  now: Date,
): Promise<RatingSummary> {
  const [row] = await db
    .select({ rating: avg(reviews.rating), count: count(reviews.id) })
    .from(reviews)
    .innerJoin(bookings, eq(bookings.id, reviews.bookingId))
    .where(
      and(
        eq(bookings.chargerId, chargerId),
        eq(reviews.revieweeId, hostUserId),
        eq(reviews.reviewerSide, "driver"),
        lte(reviews.visibleAt, now),
      ),
    );
  return toSummary(row);
}

/** Drivers' rating of the host across all their chargers: visible reviews only. */
export async function hostRating(
  db: Executor,
  hostUserId: string,
  now: Date,
): Promise<RatingSummary> {
  const [row] = await db
    .select({ rating: avg(reviews.rating), count: count(reviews.id) })
    .from(reviews)
    .where(
      and(
        eq(reviews.revieweeId, hostUserId),
        eq(reviews.reviewerSide, "driver"),
        lte(reviews.visibleAt, now),
      ),
    );
  return toSummary(row);
}

/**
 * Drivers' visible reviews of the host across all their chargers, counted by
 * star from 5 down to 1: the same reviews as the host's rating and review list.
 */
export async function hostRatingCounts(
  db: Executor,
  hostUserId: string,
  now: Date,
): Promise<RatingCounts> {
  const rows = await db
    .select({ rating: reviews.rating, count: count(reviews.id) })
    .from(reviews)
    .where(
      and(
        eq(reviews.revieweeId, hostUserId),
        eq(reviews.reviewerSide, "driver"),
        lte(reviews.visibleAt, now),
      ),
    )
    .groupBy(reviews.rating);
  const of = (stars: number) => rows.find((row) => row.rating === stars)?.count ?? 0;
  return [of(5), of(4), of(3), of(2), of(1)];
}
