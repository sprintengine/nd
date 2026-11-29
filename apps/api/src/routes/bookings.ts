import {
  BOOKING_STATUSES,
  bookingStatusSchema,
  cancelledBySchema,
  currencySchema,
  paymentStatusSchema,
} from "@nd/domain";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";

import { requireUser, requireVerifiedPhone, sessionOf } from "../auth/session.ts";
import {
  approveBooking,
  cancelBooking,
  createBooking,
  declineBooking,
} from "../bookings/lifecycle.ts";
import { driverSeesAddress, vehiclePlateSchema } from "../bookings/rules.ts";
import {
  type BookingDetail,
  driverBookingIds,
  findBookingDetail,
  findBookingDetails,
  hostBookingIds,
} from "../data/bookings.ts";
import { HttpProblem, problemResponses } from "../http/problem.ts";
import { type DriverStanding, driverStandings } from "../reviews/reviews.ts";
import type { Services } from "../services.ts";
import { driverStandingSchema } from "./reviews.ts";

const dateTime = z.iso.datetime({ offset: true }).describe("ISO 8601 date-time with offset");

const createBookingBody = z.object({
  chargerId: z.uuid(),
  from: dateTime.describe("Start of the slot, on a whole minute"),
  to: dateTime.describe("End of the slot (exclusive), on a whole minute"),
  vehiclePlate: vehiclePlateSchema,
  paymentMethodId: z
    .string()
    .regex(/^pm_[A-Za-z0-9_]+$/, "must be a saved card id (pm_…)")
    .optional()
    .describe("A saved card; the default card when omitted"),
});

const latLngSchema = z.object({ lat: z.number(), lng: z.number() });

export const bookingSchema = z
  .object({
    id: z.uuid(),
    chargerId: z.uuid(),
    role: z.enum(["driver", "host"]).describe("How the caller relates to this booking"),
    status: bookingStatusSchema,
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    quotedAmountCents: z
      .number()
      .int()
      .describe("The booking's price, held on the card at booking and charged after the session"),
    pricePerHourCents: z.number().int(),
    currency: currencySchema,
    kwhCap: z.number().nullable(),
    vehiclePlate: z.string().nullable(),
    driverFirstName: z.string().nullable().describe("Shown to the host only"),
    createdAt: z.iso.datetime(),
    cancelledAt: z.iso.datetime().nullable(),
    cancelledBy: cancelledBySchema.nullable(),
    cancellationReason: z.string().nullable(),
    payment: z
      .object({
        status: paymentStatusSchema.describe(
          "`pending` until the hold is in place (or while the driver's bank wants authentication), `authorised` while the price is held on the card, `paid` once charged after the session, `cancelled` once released, `failed` when the card was declined, `unpaid` when a charge that was owed could not be taken",
        ),
        amountCents: z.number().int(),
      })
      .nullable(),
    addressVisible: z
      .boolean()
      .describe("For the driver, only while the booking is confirmed, arrived or active"),
    address: z.string().nullable(),
    location: latLngSchema.nullable(),
    timezone: z.string().describe("The charger's time zone"),
    driver: driverStandingSchema
      .nullable()
      .describe("The driver's rating and completed bookings; shown to the host only"),
  })
  .meta({ id: "Booking" });

type BookingView = z.infer<typeof bookingSchema>;

const createdBookingSchema = bookingSchema
  .extend({
    paymentAction: z
      .object({
        clientSecret: z
          .string()
          .describe("The PaymentIntent's client secret, for Stripe's SDK in the app"),
      })
      .nullable()
      .describe(
        "Set when the driver's bank wants authentication (3-D Secure) before the hold is placed: complete it with Stripe's SDK within 15 minutes, or the booking is cancelled. Null otherwise.",
      ),
  })
  .meta({ id: "CreatedBooking" });

/**
 * A booking as its driver or host sees it. The host also sees the driver's
 * standing, from `standings` (by driver id) when given.
 */
export function bookingView(
  detail: BookingDetail,
  viewerId: string,
  standings?: ReadonlyMap<string, DriverStanding>,
): BookingView {
  const { booking, charger, host, driver, payment } = detail;
  const role = host.userId === viewerId ? "host" : "driver";
  const addressVisible = role === "host" || driverSeesAddress(booking.status);
  return {
    id: booking.id,
    chargerId: booking.chargerId,
    role,
    status: booking.status,
    start: booking.slot.start.toISOString(),
    end: booking.slot.end.toISOString(),
    quotedAmountCents: booking.quotedAmountCents,
    pricePerHourCents: booking.pricePerHourCents ?? 0,
    currency: booking.currency,
    kwhCap: booking.kwhCap,
    vehiclePlate: booking.vehiclePlate,
    driverFirstName: role === "host" ? (driver.name.trim().split(/\s+/)[0] ?? "") : null,
    createdAt: booking.createdAt.toISOString(),
    cancelledAt: booking.cancelledAt?.toISOString() ?? null,
    cancelledBy: booking.cancelledBy,
    cancellationReason: booking.cancellationReason,
    payment: payment === null ? null : { status: payment.status, amountCents: payment.amountCents },
    addressVisible,
    address: addressVisible ? charger.address : null,
    location: addressVisible ? charger.location : null,
    timezone: charger.timezone,
    driver: role === "host" ? (standings?.get(booking.driverId) ?? null) : null,
  };
}

const bookingParams = z.object({ id: z.uuid() });

const reasonBody = z.object({ reason: z.string().trim().min(1).max(500).optional() }).nullish();

const statusList = z
  .string()
  .transform((value) => value.split(",").map((item) => item.trim()))
  .pipe(z.array(z.enum(BOOKING_STATUSES)))
  .optional()
  .describe("Comma-separated statuses");

const listQuery = z.object({
  status: statusList,
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const hostListQuery = listQuery
  .extend({
    from: dateTime.optional().describe("Only bookings overlapping from … to"),
    to: dateTime.optional(),
  })
  .refine((query) => (query.from === undefined) === (query.to === undefined), {
    path: ["to"],
    error: "send both from and to, or neither",
  })
  .refine(
    (query) =>
      query.from === undefined ||
      query.to === undefined ||
      Date.parse(query.to) > Date.parse(query.from),
    { path: ["to"], error: "must be after from" },
  );

const bookingList = z.object({ bookings: z.array(bookingSchema) });

export function registerBookingRoutes(
  app: FastifyInstance,
  services: Services,
  bookingRateLimitPerHour: number,
): void {
  const { db } = services;
  const typed = app.withTypeProvider<ZodTypeProvider>();

  /** Views of bookings for one viewer, with each driver's standing where the viewer hosts. */
  async function viewsOf(details: readonly BookingDetail[], viewerId: string) {
    const hosted = details.filter((detail) => detail.host.userId === viewerId);
    const standings = await driverStandings(
      services,
      hosted.map((detail) => detail.booking.driverId),
    );
    return details.map((detail) => bookingView(detail, viewerId, standings));
  }

  async function viewFor(bookingId: string, viewerId: string): Promise<BookingView> {
    const detail = await findBookingDetail(db, bookingId);
    if (
      detail === undefined ||
      (detail.booking.driverId !== viewerId && detail.host.userId !== viewerId)
    ) {
      throw new HttpProblem(404, "booking-not-found", "No such booking");
    }
    const [view] = await viewsOf([detail], viewerId);
    if (view === undefined) throw new Error("no booking view");
    return view;
  }

  typed.post(
    "/bookings",
    {
      onRequest: requireVerifiedPhone,
      config: {
        rateLimit: {
          max: bookingRateLimitPerHour,
          timeWindow: "1 hour",
          keyGenerator: (request) => request.session?.userId ?? request.ip,
        },
      },
      schema: {
        summary: "Book a slot",
        description:
          "Books a charger for a slot inside one of its availability windows; the slot is the charging window. The price is the slot's minutes at the hourly price, with no fee added. It is held on the card now and charged after the session (docs/adr/0006-hold-then-charge.md): with instant book the booking is confirmed at once; otherwise it waits for the host to approve (the hold is kept) or decline or let the request expire after 24 hours (the hold is released). The slot must end within 6 days (422 `beyond-booking-horizon`), so the hold outlives it; a card whose hold would lapse too soon after the slot is 422 `hold-too-short`. A driver may have at most 3 requests waiting, and make a limited number of bookings an hour (429). An overlapping slot is 409 and nothing is held; a declined card is 402. When the driver's bank wants authentication, `paymentAction` carries the client secret to complete it in the app. When the payment provider does not answer, the booking is returned with its payment `pending` and finished in the background.",
        tags: ["bookings"],
        body: createBookingBody,
        response: {
          201: createdBookingSchema,
          ...problemResponses(400, 401, 402, 403, 404, 409, 422, 429, 503),
        },
      },
    },
    async (request, reply) => {
      const { userId } = sessionOf(request);
      const body = request.body;
      const { bookingId, paymentAction } = await createBooking(services, {
        driverId: userId,
        chargerId: body.chargerId,
        window: { start: new Date(body.from), end: new Date(body.to) },
        vehiclePlate: body.vehiclePlate,
        paymentMethodId: body.paymentMethodId,
      });
      void reply.code(201);
      return { ...(await viewFor(bookingId, userId)), paymentAction };
    },
  );

  typed.get(
    "/bookings",
    {
      onRequest: requireUser,
      schema: {
        summary: "The driver's bookings",
        description: "Latest slot first.",
        tags: ["bookings"],
        querystring: listQuery,
        response: { 200: bookingList, ...problemResponses(400, 401) },
      },
    },
    async (request) => {
      const { userId } = sessionOf(request);
      const ids = await driverBookingIds(db, userId, {
        ...(request.query.status === undefined ? {} : { statuses: request.query.status }),
        limit: request.query.limit,
      });
      return { bookings: await viewsOf(await findBookingDetails(db, ids), userId) };
    },
  );

  typed.get(
    "/hosts/bookings",
    {
      onRequest: requireUser,
      schema: {
        summary: "Bookings at the host's chargers",
        description:
          "Latest slot first; filter by status and by a window the slot overlaps. Each carries the driver's rating and completed bookings (`driver`), so the host can decide on requests.",
        tags: ["bookings", "hosts"],
        querystring: hostListQuery,
        response: { 200: bookingList, ...problemResponses(400, 401) },
      },
    },
    async (request) => {
      const { userId } = sessionOf(request);
      const { status, from, to, limit } = request.query;
      const ids = await hostBookingIds(db, userId, {
        ...(status === undefined ? {} : { statuses: status }),
        ...(from === undefined || to === undefined
          ? {}
          : { window: { start: new Date(from), end: new Date(to) } }),
        limit,
      });
      return { bookings: await viewsOf(await findBookingDetails(db, ids), userId) };
    },
  );

  typed.get(
    "/bookings/:id",
    {
      onRequest: requireUser,
      schema: {
        summary: "A booking",
        description:
          "For its driver or the host of its charger; anyone else gets 404. The driver sees the address and exact position only while the booking is confirmed, arrived or active.",
        tags: ["bookings"],
        params: bookingParams,
        response: { 200: bookingSchema, ...problemResponses(400, 401, 404) },
      },
    },
    async (request) => viewFor(request.params.id, sessionOf(request).userId),
  );

  typed.post(
    "/bookings/:id/approve",
    {
      onRequest: requireVerifiedPhone,
      schema: {
        summary: "Approve a booking request",
        description:
          "The host of the charger confirms a requested booking; its idTag is issued. The price held on the driver's card stays held and is charged after the session, like any booking. 409 if the slot has been taken since or the hold is not in place yet.",
        tags: ["bookings", "hosts"],
        params: bookingParams,
        response: { 200: bookingSchema, ...problemResponses(400, 401, 403, 404, 409) },
      },
    },
    async (request) => {
      const { userId } = sessionOf(request);
      await approveBooking(services, userId, request.params.id);
      return viewFor(request.params.id, userId);
    },
  );

  typed.post(
    "/bookings/:id/decline",
    {
      onRequest: requireVerifiedPhone,
      schema: {
        summary: "Decline a booking request",
        description: "The host turns a request down; the hold on the driver's card is released.",
        tags: ["bookings", "hosts"],
        params: bookingParams,
        body: reasonBody,
        response: { 200: bookingSchema, ...problemResponses(400, 401, 403, 404, 409, 503) },
      },
    },
    async (request) => {
      const { userId } = sessionOf(request);
      await declineBooking(services, userId, request.params.id, request.body?.reason);
      return viewFor(request.params.id, userId);
    },
  );

  typed.post(
    "/bookings/:id/cancel",
    {
      onRequest: requireUser,
      schema: {
        summary: "Cancel a booking",
        description:
          "The driver or the host cancels a requested or confirmed booking. A request's hold is released. A confirmed booking's hold is released when the host cancels or the driver cancels before the host's cutoff (default 2 hours before the start), and charged in full when the driver cancels after it. Once the driver has arrived a booking can only be stopped (409).",
        tags: ["bookings"],
        params: bookingParams,
        body: reasonBody,
        response: { 200: bookingSchema, ...problemResponses(400, 401, 404, 409, 503) },
      },
    },
    async (request) => {
      const { userId } = sessionOf(request);
      await cancelBooking(services, userId, request.params.id, request.body?.reason);
      return viewFor(request.params.id, userId);
    },
  );
}
