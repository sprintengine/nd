import {
  bookingStatusSchema,
  centsPerKwh,
  type Currency,
  currencySchema,
  hostEarnings,
  isOpenSession,
  refundReasonSchema,
  refundStatusSchema,
  reviewEligibility,
  sessionStatusSchema,
  slotMinutes,
  TERMINAL_BOOKING_STATUSES,
} from "@nd/domain";
import { z } from "zod";

import { type BookingDetail, findBookingDetail } from "../data/bookings.ts";
import { type Refund, refundsOf } from "../data/payments.ts";
import { billedSessionOf, findReview, meterSamples, type Session } from "../data/settlement.ts";
import { HttpProblem } from "../http/problem.ts";
import type { Services } from "../services.ts";
import type { SavedCard } from "../stripe/payments.ts";

// The receipt for a booking, for its driver or its host: the price held on the
// card at booking for the booked hours, and whether it was then charged after
// the session (or after a late cancellation or no-show) or released; any
// refunds; and the session as evidence of what the charger did (start and
// stop, kWh, meter readings and power samples). Nothing on it depends on the
// energy or the minutes used. The host also sees the card fee passed on to
// them and what they keep.

/** Most meter samples a receipt lists. */
export const RECEIPT_SAMPLE_LIMIT = 500;

const isoDateTime = z.iso.datetime();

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

type Sample = Awaited<ReturnType<typeof meterSamples>>[number];

export interface ReceiptInput {
  readonly detail: BookingDetail & { payment: NonNullable<BookingDetail["payment"]> };
  readonly role: "driver" | "host";
  readonly session: Session | undefined;
  readonly samples: readonly Sample[];
  readonly refunds: readonly Refund[];
  readonly card: SavedCard | undefined;
  /** The viewer's own review of the booking. */
  readonly review: { rating: number; comment: string | null; createdAt: Date } | undefined;
  readonly now: Date;
}

const toKwh = (wh: number | null) => (wh === null ? null : wh / 1000);

/** An amount as the receipt shows it: "€12.00", "£8.50". */
export function formatMoney(cents: number, currency: Currency): string {
  return new Intl.NumberFormat(currency === "GBP" ? "en-GB" : "en-IE", {
    style: "currency",
    currency,
  }).format(cents / 100);
}

type PaymentOutcome = Receipt["paymentOutcome"];

/** What became of a booking's hold, from its payment's status. */
function outcomeOf(status: NonNullable<BookingDetail["payment"]>["status"]): PaymentOutcome {
  if (status === "paid") return "charged";
  if (status === "unpaid") return "unpaid";
  if (status === "authorised") return "held";
  return "released";
}

/** The receipt's one-line account of the payment. */
function paymentSummary(
  outcome: PaymentOutcome,
  input: {
    readonly amountCents: number;
    readonly currency: Currency;
    readonly bookingStatus: Receipt["bookingStatus"];
    readonly chargedUpfront: boolean;
  },
): string {
  const amount = formatMoney(input.amountCents, input.currency);
  // A booking charged upfront, before holds replaced that.
  if (input.chargedUpfront) return `Charged ${amount} at booking`;
  const held = `Held ${amount} at booking`;
  switch (outcome) {
    case "charged":
      if (input.bookingStatus === "no_show") return `${held} · Charged ${amount}: no-show`;
      if (input.bookingStatus === "cancelled") {
        return `${held} · Charged ${amount}: cancelled after the cutoff`;
      }
      return `${held} · Charged ${amount} after your session`;
    case "released":
      return `${held} · Released`;
    case "held":
      return `${held} · To be charged after your session`;
    case "unpaid":
      return `${held} · Not charged yet: we will be in touch`;
  }
}

/** Builds a booking's receipt. */
export function buildReceipt(input: ReceiptInput): Receipt {
  const { detail, role, session, review } = input;
  const { booking, payment } = detail;
  const refundedCents = input.refunds
    .filter((refund) => refund.status !== "failed")
    .reduce((total, refund) => total + refund.amountCents, 0);
  const paymentOutcome = outcomeOf(payment.status);
  const chargedCents = paymentOutcome === "charged" ? payment.amountCents : 0;
  const totalCents = chargedCents - refundedCents;
  const charged =
    paymentOutcome === "charged"
      ? payment
      : { amountCents: 0, platformFeeCents: 0, cardFeeCents: 0 };
  const start = session?.meterStartWh ?? null;
  const stop = session?.meterStopWh ?? null;
  const deliveredWh = start !== null && stop !== null && stop >= start ? stop - start : null;
  return {
    bookingId: booking.id,
    role,
    bookingStatus: booking.status,
    currency: booking.currency,
    start: booking.slot.start.toISOString(),
    end: booking.slot.end.toISOString(),
    bookedMinutes: slotMinutes(booking.slot),
    pricePerHourCents: booking.pricePerHourCents ?? 0,
    heldCents: payment.amountCents,
    chargedCents,
    paymentOutcome,
    paymentSummary: paymentSummary(paymentOutcome, {
      amountCents: payment.amountCents,
      currency: booking.currency,
      bookingStatus: booking.status,
      chargedUpfront: payment.captureMethod === "automatic",
    }),
    refunds: input.refunds.map((refund) => ({
      amountCents: refund.amountCents,
      reason: refund.reason,
      status: refund.status,
      createdAt: refund.createdAt.toISOString(),
    })),
    refundedCents,
    totalCents,
    session:
      session === undefined
        ? null
        : {
            sessionId: session.id,
            status: session.status,
            startedAt: session.startedAt?.toISOString() ?? null,
            stoppedAt: session.stoppedAt?.toISOString() ?? null,
            stopReason: session.stopReason,
            kwh: deliveredWh === null ? session.kwh : deliveredWh / 1000,
            meter: { startKwh: toKwh(session.meterStartWh), stopKwh: toKwh(session.meterStopWh) },
            samples: input.samples.map((sample) => ({
              at: sample.ts.toISOString(),
              registerKwh: toKwh(sample.energyWh),
              kw: sample.powerW === null ? null : sample.powerW / 1000,
            })),
          },
    effectiveCentsPerKwh:
      deliveredWh === null ? null : (centsPerKwh(totalCents, deliveredWh) ?? null),
    card:
      role === "driver" && input.card !== undefined
        ? { brand: input.card.brand, last4: input.card.last4 }
        : null,
    hostEarnings: role === "host" ? hostEarnings(charged, refundedCents) : null,
    review:
      review === undefined
        ? null
        : {
            rating: review.rating,
            comment: review.comment,
            createdAt: review.createdAt.toISOString(),
          },
    canReview:
      reviewEligibility({
        side: role,
        status: booking.status,
        slotEnd: booking.slot.end,
        now: input.now,
        alreadyReviewed: review !== undefined,
      }) === "open",
  };
}

/** Payment statuses a receipt can be shown for: the price was held at some point. */
const RECEIPT_PAYMENT_STATUSES = ["authorised", "paid", "cancelled", "unpaid"] as const;

/**
 * A booking's receipt for its driver or host; 404 for anyone else, 409 until
 * its price was held and it has finished (or its session has stopped). A
 * released payment needs a release on record: a hold that never went
 * through has no receipt.
 */
export async function loadReceipt(
  services: Services,
  bookingId: string,
  viewerId: string,
): Promise<Receipt> {
  const detail = await findBookingDetail(services.db, bookingId);
  if (
    detail === undefined ||
    (detail.booking.driverId !== viewerId && detail.host.userId !== viewerId)
  ) {
    throw new HttpProblem(404, "booking-not-found", "No such booking");
  }
  const role = detail.host.userId === viewerId ? "host" : "driver";
  const { payment, driver, booking } = detail;
  const session = await billedSessionOf(services.db, bookingId);
  const finished =
    (TERMINAL_BOOKING_STATUSES as readonly string[]).includes(booking.status) ||
    (session !== undefined && !isOpenSession(session.status));
  const held =
    payment !== null &&
    (RECEIPT_PAYMENT_STATUSES as readonly string[]).includes(payment.status) &&
    (payment.status !== "cancelled" || payment.holdAction === "release");
  if (payment === null || !held || !finished) {
    throw new HttpProblem(
      409,
      "receipt-not-ready",
      "There is no receipt yet",
      "A receipt is ready once a booking whose price was held has finished or its session has stopped.",
    );
  }
  const [card, refunds, samples, review] = await Promise.all([
    role === "driver" && payment.stripePaymentMethodId && driver.stripeCustomerId
      ? services.payments
          .findCard(driver.stripeCustomerId, payment.stripePaymentMethodId)
          .catch((error: unknown) => {
            services.log.warn({ bookingId, err: error }, "card for a receipt not found");
            return undefined;
          })
      : undefined,
    refundsOf(services.db, payment.id),
    session === undefined ? [] : meterSamples(services.db, session.id, RECEIPT_SAMPLE_LIMIT),
    findReview(services.db, bookingId, viewerId),
  ]);
  return buildReceipt({
    detail: { ...detail, payment },
    role,
    session,
    samples,
    refunds,
    card,
    review,
    now: services.clock.now(),
  });
}
