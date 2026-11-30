import { z } from "zod";

import {
  MIN_REVIEWS_FOR_AVERAGE,
  ratingSummaryFields,
  reviewReportReasonSchema,
  reviewSideSchema,
} from "../reviews.ts";

// Reviews (ADR 0007). What a reviewer sends is `reviewInputSchema`, in ../reviews.ts.

const isoDateTime = z.iso.datetime();

/** `POST /bookings/:id/review` (201), and the caller's side of `GET /bookings/:id/reviews`. */
export const ownReviewSchema = z
  .object({
    id: z.uuid(),
    side: reviewSideSchema.describe("`driver`: you rated the host; `host`: you rated the driver"),
    rating: z.number().int(),
    comment: z.string().nullable(),
    createdAt: isoDateTime,
    visibleAt: isoDateTime.describe(
      "When the other side can see it: once they have reviewed too, or when the review window closes",
    ),
  })
  .meta({ id: "OwnReview" });
export type OwnReview = z.infer<typeof ownReviewSchema>;

/** The other side's review of a booking, once it is visible. */
export const otherSideReviewSchema = z
  .object({
    id: z.uuid(),
    rating: z.number().int(),
    comment: z.string().nullable(),
    createdAt: isoDateTime,
  })
  .meta({ id: "OtherSideReview" });
export type OtherSideReview = z.infer<typeof otherSideReviewSchema>;

/** `GET /bookings/:id/reviews`. */
export const bookingReviewsSchema = z
  .object({
    bookingId: z.uuid(),
    side: reviewSideSchema.describe("The caller's side of the booking"),
    canReview: z.boolean(),
    reviewWindowClosesAt: isoDateTime,
    mine: ownReviewSchema.nullable(),
    theirs: otherSideReviewSchema
      .nullable()
      .describe("Hidden (null) until you have reviewed too or the window has closed"),
    theirsSubmitted: z.boolean().describe("Whether the other side has reviewed yet"),
  })
  .meta({ id: "BookingReviews" });
export type BookingReviews = z.infer<typeof bookingReviewsSchema>;

/** One visible review in a public list. */
export const publicReviewSchema = z
  .object({
    id: z.uuid(),
    rating: z.number().int(),
    comment: z.string().nullable(),
    createdAt: isoDateTime,
    reviewerFirstName: z
      .string()
      .nullable()
      .describe("Null once the reviewer deleted their account"),
  })
  .meta({ id: "PublicReview" });
export type PublicReview = z.infer<typeof publicReviewSchema>;

/** `GET /chargers/:id/reviews` and `GET /bookings/:id/driver-reviews`. */
export const reviewPageSchema = z
  .object({
    reviews: z.array(publicReviewSchema).describe("Newest first"),
    nextCursor: z.string().nullable().describe("Pass as `cursor` for the next page"),
  })
  .meta({ id: "ReviewPage" });
export type ReviewPage = z.infer<typeof reviewPageSchema>;

/** Query of the review lists. */
export const reviewPageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).max(200).optional().describe("`nextCursor` from the previous page"),
});
export type ReviewPageQuery = z.input<typeof reviewPageQuerySchema>;

/** A finished booking the caller can still review. */
export const pendingReviewSchema = z
  .object({
    bookingId: z.uuid(),
    chargerId: z.uuid(),
    side: reviewSideSchema.describe("`driver`: rate the host; `host`: rate the driver"),
    start: isoDateTime,
    end: isoDateTime,
    otherFirstName: z.string(),
    otherReviewed: z.boolean().describe("The other side has reviewed; yours reveals both"),
    reviewWindowClosesAt: isoDateTime,
  })
  .meta({ id: "PendingReview" });
export type PendingReview = z.infer<typeof pendingReviewSchema>;

/** Query of `GET /me/reviews/pending`. */
export const pendingReviewsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type PendingReviewsQuery = z.input<typeof pendingReviewsQuerySchema>;

/** `GET /me/reviews/pending`. */
export const pendingReviewsSchema = z.object({ pending: z.array(pendingReviewSchema) });
export type PendingReviews = z.infer<typeof pendingReviewsSchema>;

/** What a host sees of a driver on a request or booking. */
export const driverStandingSchema = z
  .object({
    ...ratingSummaryFields,
    completedBookings: z
      .number()
      .int()
      .describe("Bookings the driver has completed, with any host"),
  })
  .describe(
    `The driver's rating from hosts' visible reviews (no average below ${String(MIN_REVIEWS_FOR_AVERAGE)}) and completed bookings`,
  )
  .meta({ id: "DriverStanding" });
export type DriverStanding = z.infer<typeof driverStandingSchema>;

/** `POST /reviews/:id/report` body. */
export const reviewReportBodySchema = z.object({
  reason: reviewReportReasonSchema,
  details: z.string().trim().min(1).max(1000).optional(),
});
export type ReviewReportBody = z.input<typeof reviewReportBodySchema>;

/** `POST /reviews/:id/report` (201). */
export const reviewReportCreatedSchema = z.object({ reportId: z.uuid() });
export type ReviewReportCreated = z.infer<typeof reviewReportCreatedSchema>;
