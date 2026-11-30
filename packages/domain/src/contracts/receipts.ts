import { z } from "zod";

import {
  bookingStatusSchema,
  currencySchema,
  refundReasonSchema,
  refundStatusSchema,
  sessionStatusSchema,
} from "../status.ts";

const isoDateTime = z.iso.datetime();

/**
 * `GET /bookings/:id/receipt`, for its driver or its host: the price held on
 * the card at booking for the booked hours, and whether it was then charged
 * after the session (or after a late cancellation or no-show) or released;
 * any refunds; and the session as evidence of what the charger did. Nothing on
 * it depends on the energy or the minutes used. The host also sees the card
 * fee passed on to them and what they keep.
 */
export const receiptSchema = z
  .object({
    bookingId: z.uuid(),
    role: z.enum(["driver", "host"]),
    bookingStatus: bookingStatusSchema,
    currency: currencySchema,
    start: isoDateTime.describe("The booked slot, which is the charging window"),
    end: isoDateTime,
    bookedMinutes: z.number().int(),
    pricePerHourCents: z.number().int(),
    heldCents: z
      .number()
      .int()
      .describe("The booking's price, held on the card when the booking was made"),
    chargedCents: z
      .number()
      .int()
      .describe("What was captured of the hold: the booked price, or 0 when it was not charged"),
    paymentOutcome: z
      .enum(["charged", "released", "held", "unpaid"])
      .describe(
        "`charged`: captured; `released`: let go without charging; `held`: still held, to be charged once the session is settled; `unpaid`: the capture could not be made and support will follow up",
      ),
    paymentSummary: z
      .string()
      .describe(
        "One line for the receipt, e.g. “Held €12.00 at booking · Charged €12.00 after your session”",
      ),
    refunds: z.array(
      z.object({
        amountCents: z.number().int(),
        reason: refundReasonSchema,
        status: refundStatusSchema,
        createdAt: isoDateTime,
      }),
    ),
    refundedCents: z.number().int().describe("Refunded, or being refunded"),
    totalCents: z.number().int().describe("What the driver was charged, less refunds"),
    session: z
      .object({
        sessionId: z.uuid(),
        status: sessionStatusSchema,
        startedAt: isoDateTime.nullable(),
        stoppedAt: isoDateTime.nullable(),
        stopReason: z.string().nullable(),
        kwh: z.number().nullable().describe("Energy delivered: the meter delta"),
        meter: z.object({ startKwh: z.number().nullable(), stopKwh: z.number().nullable() }),
        samples: z
          .array(
            z.object({
              at: isoDateTime,
              registerKwh: z.number().nullable(),
              kw: z.number().nullable(),
            }),
          )
          .describe(
            "Meter readings and power while charging, oldest first: evidence the charger worked",
          ),
      })
      .nullable()
      .describe("The charging session; null when none started"),
    effectiveCentsPerKwh: z
      .number()
      .int()
      .nullable()
      .describe("What was charged divided by the energy delivered, for comparison only"),
    card: z
      .object({ brand: z.string(), last4: z.string() })
      .nullable()
      .describe("The driver's card; driver only"),
    hostEarnings: z
      .object({
        grossCents: z.number().int(),
        cardFeeCents: z.number().int().describe("The card fee, passed on to the host"),
        platformFeeCents: z.number().int(),
        netCents: z.number().int().describe("What the host receives"),
      })
      .nullable()
      .describe("Host only"),
    review: z
      .object({
        rating: z.number().int(),
        comment: z.string().nullable(),
        createdAt: isoDateTime,
      })
      .nullable()
      .describe("The viewer's own review of this booking"),
    canReview: z
      .boolean()
      .describe("The viewer can still review the other side (POST /bookings/:id/review)"),
  })
  .meta({ id: "Receipt" });
export type Receipt = z.infer<typeof receiptSchema>;
