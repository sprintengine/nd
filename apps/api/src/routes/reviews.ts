import {
  MIN_REVIEWS_FOR_AVERAGE,
  ratingSummaryFields,
  REVIEW_WINDOW_DAYS,
  reviewInputSchema,
  reviewReportReasonSchema,
  reviewSideSchema,
} from "@nd/domain";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";

import { requireUser, sessionOf } from "../auth/session.ts";
import { problemResponses } from "../http/problem.ts";
import {
  bookingReviewsFor,
  driverReviewsForBooking,
  hostReviewsForCharger,
  pendingReviews,
  reportReview,
  submitReview,
} from "../reviews/reviews.ts";
import type { Services } from "../services.ts";

const idParams = z.object({ id: z.uuid() });
const isoDateTime = z.iso.datetime();

const ownReviewSchema = z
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

const otherReviewSchema = z
  .object({
    id: z.uuid(),
    rating: z.number().int(),
    comment: z.string().nullable(),
    createdAt: isoDateTime,
  })
  .meta({ id: "OtherSideReview" });

const bookingReviewsSchema = z
  .object({
    bookingId: z.uuid(),
    side: reviewSideSchema.describe("The caller's side of the booking"),
    canReview: z.boolean(),
    reviewWindowClosesAt: isoDateTime,
    mine: ownReviewSchema.nullable(),
    theirs: otherReviewSchema
      .nullable()
      .describe("Hidden (null) until you have reviewed too or the window has closed"),
    theirsSubmitted: z.boolean().describe("Whether the other side has reviewed yet"),
  })
  .meta({ id: "BookingReviews" });

const publicReviewSchema = z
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

const reviewPageSchema = z
  .object({
    reviews: z.array(publicReviewSchema).describe("Newest first"),
    nextCursor: z.string().nullable().describe("Pass as `cursor` for the next page"),
  })
  .meta({ id: "ReviewPage" });

const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).max(200).optional().describe("`nextCursor` from the previous page"),
});

const pendingReviewSchema = z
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

const reportBody = z.object({
  reason: reviewReportReasonSchema,
  details: z.string().trim().min(1).max(1000).optional(),
});

const BLIND_RULES = `Reviews are double-blind: the other side sees a review only once they have reviewed too, or when the review window closes ${String(REVIEW_WINDOW_DAYS)} days after the slot ends; until then it counts in no average.`;

export function registerReviewRoutes(
  app: FastifyInstance,
  services: Services,
  searchRateLimitPerMinute: number,
): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.post(
    "/bookings/:id/review",
    {
      onRequest: requireUser,
      schema: {
        summary: "Review the other side of a booking",
        description: `The driver rates the host (the charger and the stay), or the host rates the driver, whichever the caller is: 1 to 5, with an optional comment of at most 500 characters and no links or phone numbers. The driver can review a completed booking; the host a completed booking or a no-show; nobody a cancelled booking. Once per side, within ${String(REVIEW_WINDOW_DAYS)} days of the slot's end, and never changed afterwards. ${BLIND_RULES} 404 for anyone but the booking's driver and host; 409 when the booking cannot be reviewed (yet, or any more) or was already reviewed.`,
        tags: ["reviews"],
        params: idParams,
        body: reviewInputSchema,
        response: { 201: ownReviewSchema, ...problemResponses(400, 401, 404, 409) },
      },
    },
    async (request, reply) => {
      const review = await submitReview(
        services,
        sessionOf(request).userId,
        request.params.id,
        request.body,
      );
      void reply.code(201);
      return review;
    },
  );

  typed.get(
    "/bookings/:id/reviews",
    {
      onRequest: requireUser,
      schema: {
        summary: "A booking's reviews",
        description: `For the booking's driver or host: their own review, always, and the other side's once it is visible. ${BLIND_RULES}`,
        tags: ["reviews"],
        params: idParams,
        response: { 200: bookingReviewsSchema, ...problemResponses(400, 401, 404) },
      },
    },
    (request) => bookingReviewsFor(services, sessionOf(request).userId, request.params.id),
  );

  typed.get(
    "/bookings/:id/driver-reviews",
    {
      onRequest: requireUser,
      schema: {
        summary: "Hosts' reviews of a booking's driver",
        description:
          "For the booking's host (to decide on a request) or its driver: what hosts said about the driver, visible reviews only, newest first. Reviewers appear by first name; nothing about their bookings is shown.",
        tags: ["reviews"],
        params: idParams,
        querystring: pageQuery,
        response: { 200: reviewPageSchema, ...problemResponses(400, 401, 404) },
      },
    },
    (request) =>
      driverReviewsForBooking(services, sessionOf(request).userId, request.params.id, {
        limit: request.query.limit,
        cursor: request.query.cursor,
      }),
  );

  typed.get(
    "/chargers/:id/reviews",
    {
      config: { rateLimit: { max: searchRateLimitPerMinute, timeWindow: "1 minute" } },
      schema: {
        summary: "Drivers' reviews of a charger's host",
        description:
          "What drivers said about the host, across all their chargers: visible reviews only, newest first. Public for a listed charger, like the listing. Reviewers appear by first name; nothing about their bookings is shown.",
        tags: ["reviews", "chargers"],
        params: idParams,
        querystring: pageQuery,
        response: { 200: reviewPageSchema, ...problemResponses(400, 404, 429) },
      },
    },
    (request) =>
      hostReviewsForCharger(services, request.params.id, request.session?.userId, {
        limit: request.query.limit,
        cursor: request.query.cursor,
      }),
  );

  typed.get(
    "/me/reviews/pending",
    {
      onRequest: requireUser,
      schema: {
        summary: "Bookings waiting for your review",
        description: `Finished bookings the caller can still review, as driver or host, latest first, so the app can prompt after a session. Each stays here until reviewed or until its window closes ${String(REVIEW_WINDOW_DAYS)} days after the slot ends.`,
        tags: ["reviews"],
        querystring: z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) }),
        response: {
          200: z.object({ pending: z.array(pendingReviewSchema) }),
          ...problemResponses(400, 401),
        },
      },
    },
    async (request) => ({
      pending: await pendingReviews(services, sessionOf(request).userId, request.query.limit),
    }),
  );

  typed.post(
    "/reviews/:id/report",
    {
      onRequest: requireUser,
      schema: {
        summary: "Report a review",
        description:
          "Flags a visible review for support to look at: one about the caller, about a host, or about a driver the caller hosts. Not your own review; once per review. Reporting changes nothing by itself.",
        tags: ["reviews"],
        params: idParams,
        body: reportBody,
        response: {
          201: z.object({ reportId: z.uuid() }),
          ...problemResponses(400, 401, 404, 409),
        },
      },
    },
    async (request, reply) => {
      const reportId = await reportReview(services, sessionOf(request).userId, request.params.id, {
        reason: request.body.reason,
        details: request.body.details ?? null,
      });
      void reply.code(201);
      return { reportId };
    },
  );
}
