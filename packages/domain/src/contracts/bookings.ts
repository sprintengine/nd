import { z } from "zod";

import {
  BOOKING_STATUSES,
  bookingStatusSchema,
  cancelledBySchema,
  currencySchema,
  paymentStatusSchema,
} from "../status.ts";
import { driverStandingSchema } from "./reviews.ts";

const dateTime = z.iso.datetime({ offset: true }).describe("ISO 8601 date-time with offset");

/** A number plate as the host will read it: upper case, single spaces. */
export const vehiclePlateSchema = z
  .string()
  .transform((plate) => plate.trim().replace(/\s+/g, " ").toUpperCase())
  .pipe(
    z
      .string()
      .min(2)
      .max(12)
      .regex(/^[A-Z0-9][A-Z0-9 -]*$/, "letters, digits, spaces and hyphens only"),
  )
  .describe("Number plate of the car being charged; shown to the host");

/** `POST /bookings` body. */
export const createBookingBodySchema = z.object({
  chargerId: z.uuid(),
  from: dateTime.describe("Start of the slot, on a whole minute"),
  to: dateTime.describe("End of the slot (exclusive), on a whole minute"),
  vehiclePlate: vehiclePlateSchema,
  paymentMethodId: z
    .string()
    .regex(/^pm_[A-Za-z0-9_]+$/, "must be a saved card id (pm_…)")
    .optional()
    .describe("A saved card; the default card when omitted"),
  cancellationCutoffMinutes: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      "The free-cancellation cutoff that the driver was shown. When the host has changed it since, the booking is refused (409 `cutoff-changed`) and nothing is held",
    ),
});
export type CreateBookingBody = z.input<typeof createBookingBodySchema>;

const latLngSchema = z.object({ lat: z.number(), lng: z.number() });

/** A booking as its driver or the host of its charger sees it. */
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
    hostFirstName: z.string().describe("The host's first name only, never their surname"),
    createdAt: z.iso.datetime(),
    cancelledAt: z.iso.datetime().nullable(),
    cancelledBy: cancelledBySchema.nullable(),
    cancellationReason: z.string().nullable(),
    cancellationCutoffMinutes: z
      .number()
      .int()
      .describe(
        "Free cancellation for the driver until this many minutes before the start: the host's setting when the booking was made, kept if the host changes it later",
      ),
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
    arrivedAt: z.iso
      .datetime()
      .nullable()
      .describe('When the driver checked in ("I\'m here"); null before'),
    kwh: z
      .number()
      .nonnegative()
      .nullable()
      .describe(
        "Energy the booking's sessions delivered, in kWh, once they have ended; null while none has. For information only: the price is the booked hours",
      ),
  })
  .meta({ id: "Booking" });
export type Booking = z.infer<typeof bookingSchema>;

/** `POST /bookings` (201): the booking, and what the app must do for the payment. */
export const createdBookingSchema = bookingSchema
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
export type CreatedBooking = z.infer<typeof createdBookingSchema>;

/** Body of `POST /bookings/:id/decline` and `POST /bookings/:id/cancel`; may be empty. */
export const bookingReasonBodySchema = z
  .object({ reason: z.string().trim().min(1).max(500).optional() })
  .nullish();
export type BookingReasonBody = z.input<typeof bookingReasonBodySchema>;

const statusList = z
  .string()
  .transform((value) => value.split(",").map((item) => item.trim()))
  .pipe(z.array(z.enum(BOOKING_STATUSES)))
  .optional()
  .describe("Comma-separated statuses");

/** Query of `GET /bookings`, the driver's bookings. */
export const bookingListQuerySchema = z.object({
  status: statusList,
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type BookingListQuery = z.input<typeof bookingListQuerySchema>;

/** Query of `GET /hosts/bookings`, the bookings at the host's chargers. */
export const hostBookingListQuerySchema = bookingListQuerySchema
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
export type HostBookingListQuery = z.input<typeof hostBookingListQuerySchema>;

/** `GET /bookings` and `GET /hosts/bookings`: latest slot first. */
export const bookingListSchema = z.object({ bookings: z.array(bookingSchema) });
export type BookingList = z.infer<typeof bookingListSchema>;
