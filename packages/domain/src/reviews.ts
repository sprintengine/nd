import { z } from "zod";

import type { BookingStatus } from "./status.ts";

// Two-way reviews (ADR 0007). After a booking, the driver rates the host (the
// charger and the stay) and the host rates the driver, 1 to 5 with an
// optional comment, once each. Reviews are double-blind: each stays hidden
// from the other side until both have reviewed or the review window closes.
// Averages are shown only from MIN_REVIEWS_FOR_AVERAGE reviews; below that
// the person is "New".

/** Which side of a booking wrote a review: the driver rates the host, the host rates the driver. */
export const REVIEW_SIDES = ["driver", "host"] as const;
export type ReviewSide = (typeof REVIEW_SIDES)[number];
export const reviewSideSchema = z.enum(REVIEW_SIDES);

/** Days after the slot ends that either side may review; then hidden reviews are revealed. */
export const REVIEW_WINDOW_DAYS = 14;

/** Fewer visible reviews than this and the person shows as "New", with no average. */
export const MIN_REVIEWS_FOR_AVERAGE = 3;

/** Longest comment, in characters, after trimming. */
export const REVIEW_COMMENT_MAX_LENGTH = 500;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Booking statuses each side may review: a host may also rate a driver who never came. */
const REVIEWABLE_STATUSES: Readonly<Record<ReviewSide, readonly BookingStatus[]>> = {
  driver: ["completed"],
  host: ["completed", "no_show"],
};

/** A web address: a scheme, `www.`, or a name ending in a common top-level domain. */
const LINK =
  /\b(?:https?:\/\/|www\.)|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|ie|uk|eu|io|co|info|biz|me|app|dev|ly|xyz|site|online|link|shop)\b/i;

/** Seven or more digits in a row, allowing spaces, dashes and brackets between them. */
const PHONE_NUMBER = /(?:\+|\(|\b)\d(?:[\s()-]*\d){6,}/;

/** Whether `text` contains a web address. */
export function containsLink(text: string): boolean {
  return LINK.test(text);
}

/** Whether `text` contains something that looks like a phone number. */
export function containsPhoneNumber(text: string): boolean {
  return PHONE_NUMBER.test(text);
}

/**
 * A review comment: trimmed, at most 500 characters, with no links or phone
 * numbers (reviews are not a way to take bookings off the platform). An empty
 * comment counts as none.
 */
export const reviewCommentSchema = z
  .string()
  .trim()
  .max(REVIEW_COMMENT_MAX_LENGTH)
  .refine((text) => !containsLink(text), { error: "must not contain links" })
  .refine((text) => !containsPhoneNumber(text), { error: "must not contain phone numbers" });

/** What a reviewer sends. */
export const reviewInputSchema = z.object({
  rating: z.number().int().min(1).max(5).describe("1 (poor) to 5 (excellent)"),
  comment: reviewCommentSchema
    .optional()
    .describe(
      `Optional, at most ${String(REVIEW_COMMENT_MAX_LENGTH)} characters after trimming; no links or phone numbers`,
    ),
});
export type ReviewInput = z.infer<typeof reviewInputSchema>;

/** Why a support flag was raised on a review. */
export const REVIEW_REPORT_REASONS = [
  "offensive",
  "personal_information",
  "not_about_this_booking",
  "spam",
  "other",
] as const;
export const reviewReportReasonSchema = z.enum(REVIEW_REPORT_REASONS);

/** When the review window of a booking whose slot ends at `slotEnd` closes. */
export function reviewWindowClosesAt(slotEnd: Date): Date {
  return new Date(slotEnd.getTime() + REVIEW_WINDOW_DAYS * DAY_MS);
}

/** The side `userId` reviews from on a booking, or undefined when they are not a party to it. */
export function reviewerSideOf(
  booking: { readonly driverId: string; readonly hostUserId: string },
  userId: string,
): ReviewSide | undefined {
  if (booking.driverId === userId) return "driver";
  if (booking.hostUserId === userId) return "host";
  return undefined;
}

/** Whether one side may review a booking now, and if not, why not. */
export type ReviewEligibility =
  "open" | "not-reviewable" | "not-finished" | "window-closed" | "already-reviewed";

/**
 * Whether `side` may review a booking: the driver once it is completed, the
 * host once it is completed or a no-show, until the window closes, once.
 * Cancelled bookings are never reviewed.
 */
export function reviewEligibility(input: {
  readonly side: ReviewSide;
  readonly status: BookingStatus;
  readonly slotEnd: Date;
  readonly now: Date;
  readonly alreadyReviewed: boolean;
}): ReviewEligibility {
  if (input.status === "cancelled") return "not-reviewable";
  if (!REVIEWABLE_STATUSES[input.side].includes(input.status)) {
    return input.status === "no_show" ? "not-reviewable" : "not-finished";
  }
  if (input.alreadyReviewed) return "already-reviewed";
  if (input.now.getTime() >= reviewWindowClosesAt(input.slotEnd).getTime()) return "window-closed";
  return "open";
}

/** The booking statuses `side` may review, for queries. */
export function reviewableStatuses(side: ReviewSide): readonly BookingStatus[] {
  return REVIEWABLE_STATUSES[side];
}

/** A person's rating as the apps show it. */
export interface RatingSummary {
  /** Mean of their visible reviews to one decimal place; null while they are New. */
  readonly rating: number | null;
  /** Visible reviews. */
  readonly reviewCount: number;
  /** Fewer than MIN_REVIEWS_FOR_AVERAGE visible reviews: show "New", not an average. */
  readonly isNew: boolean;
}

/** Turns an average and a count of visible reviews into what the apps show. */
export function summarizeRating(average: number | null, count: number): RatingSummary {
  const isNew = count < MIN_REVIEWS_FOR_AVERAGE || average === null;
  return {
    rating: isNew ? null : Math.round(average * 10) / 10,
    reviewCount: count,
    isNew,
  };
}

/** The fields a rating adds to a response, in the same shape everywhere. */
export const ratingSummaryFields = {
  rating: z
    .number()
    .nullable()
    .describe(
      `Average of visible reviews, to one decimal place; null while fewer than ${String(MIN_REVIEWS_FOR_AVERAGE)} (show "New")`,
    ),
  reviewCount: z.number().int().describe("Visible reviews"),
  isNew: z
    .boolean()
    .describe(`Fewer than ${String(MIN_REVIEWS_FOR_AVERAGE)} visible reviews: show "New"`),
};

/** First word of a display name, which is all reviews and requests show of a person. */
export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}
