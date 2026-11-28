import type { BookingStatus, HostPayoutStatus } from "@nd/domain";
import Stripe from "stripe";

import { cancelForPayment } from "../bookings/lifecycle.ts";
import {
  findBookingDetail,
  findPaymentByIntent,
  type Payment,
  recordWebhookEvent,
  setPayoutStatusByAccount,
  updatePaymentFrom,
} from "../data/bookings.ts";
import { closeCardDispute, insertCardDispute } from "../data/disputes.ts";
import { recordStripeRefund } from "../data/payments.ts";
import type { Services } from "../services.ts";
import { refundStatusOf } from "../stripe/payments.ts";

// Stripe webhooks: signature checked against the raw body, each event id
// processed once (recorded in the same transaction as its effects), and
// only ids and statuses read from the payload, never card details. A webhook
// only records what Stripe did; it never moves money.

/** Checks a webhook's signature and parses it. Throws when the signature is wrong or stale. */
export function verifyStripeEvent(
  rawBody: Buffer,
  signature: string,
  secret: string,
): Stripe.Event {
  return Stripe.webhooks.constructEvent(rawBody, signature, secret);
}

/** What happened to an event. */
export type WebhookOutcome = "processed" | "duplicate" | "ignored";

/** A connected account's state as the host's payout status. */
export function payoutStatusOf(
  account: Pick<
    Stripe.Account,
    "payouts_enabled" | "charges_enabled" | "capabilities" | "requirements"
  >,
): Exclude<HostPayoutStatus, "not_started"> {
  const canReceive = account.charges_enabled || account.capabilities?.transfers === "active";
  if (account.payouts_enabled && canReceive) return "enabled";
  if (account.requirements?.disabled_reason) return "restricted";
  return "pending";
}

const idOf = (value: string | { id: string } | null | undefined): string | null =>
  value === null || value === undefined ? null : typeof value === "string" ? value : value.id;

/** The payment a PaymentIntent belongs to, by its id or, before that is stored, its booking. */
async function paymentOf(
  services: Services,
  intentId: string | null,
  bookingId: string | undefined,
): Promise<Payment | undefined> {
  if (intentId === null) return undefined;
  const byIntent = await findPaymentByIntent(services.db, intentId);
  if (byIntent !== undefined) return byIntent;
  if (bookingId === undefined) return undefined;
  const payment = (await findBookingDetail(services.db, bookingId))?.payment ?? null;
  // Only adopt the intent for a payment that does not have one yet.
  return payment !== null && payment.stripePaymentIntentId === null ? payment : undefined;
}

/** Booking statuses whose slot has been used (or forfeited): a hold lost now was owed a capture. */
const SERVED_BOOKING_STATUSES: readonly BookingStatus[] = [
  "arrived",
  "active",
  "completed",
  "no_show",
];

/**
 * Whether a booking's hold was owed a capture: one was decided, or the
 * driver has arrived (from then on the booking ends in a capture or a
 * charger-fault release, which would have been decided first).
 */
async function owesCapture(services: Services, payment: Payment): Promise<boolean> {
  if (payment.holdAction !== null) return payment.holdAction === "capture";
  const status = (await findBookingDetail(services.db, payment.bookingId))?.booking.status;
  return status !== undefined && SERVED_BOOKING_STATUSES.includes(status);
}

/** Records a held payment lost before its owed capture: unpaid, for support. */
async function markUnpaid(
  services: Services,
  payment: Payment,
  intentId: string,
  reason: string,
): Promise<boolean> {
  const changed = await updatePaymentFrom(services.db, payment.id, ["authorised"], {
    status: "unpaid",
    stripePaymentIntentId: intentId,
    failureReason: `capture_failed: ${reason}`,
  });
  if (changed) {
    services.log.error(
      { bookingId: payment.bookingId, paymentId: payment.id, reason },
      "a hold owed a capture was lost; the booking is unpaid and needs support",
    );
  }
  return changed;
}

async function applyPaymentIntent(
  services: Services,
  type: string,
  intent: Stripe.PaymentIntent,
): Promise<boolean> {
  const payment = await paymentOf(services, intent.id, intent.metadata.bookingId);
  if (payment === undefined) return false;
  const db = services.db;
  switch (type) {
    case "payment_intent.amount_capturable_updated":
      // The hold is in place: placed at booking, or after the driver
      // completed the authentication their bank asked for.
      if (intent.amount_capturable <= 0) return false;
      return updatePaymentFrom(db, payment.id, ["pending"], {
        status: "authorised",
        stripePaymentIntentId: intent.id,
        failureReason: null,
      });
    case "payment_intent.succeeded":
      // Captured (or, for a booking charged upfront before holds, charged).
      return updatePaymentFrom(db, payment.id, ["pending", "authorised"], {
        status: "paid",
        stripePaymentIntentId: intent.id,
        stripeChargeId: idOf(intent.latest_charge),
        failureReason: null,
      });
    case "payment_intent.canceled": {
      // Released by us, or lapsed at Stripe. A hold that was owed a capture
      // and lapsed leaves the booking unpaid.
      if (payment.status === "authorised" && (await owesCapture(services, payment))) {
        return markUnpaid(services, payment, intent.id, intent.cancellation_reason ?? "canceled");
      }
      return updatePaymentFrom(db, payment.id, ["pending", "authorised"], {
        status: "cancelled",
        stripePaymentIntentId: intent.id,
      });
    }
    default: {
      // payment_intent.payment_failed: the hold did not go through and will
      // not; the booking is cancelled (nothing was taken). A hold already
      // owed a capture is recorded as unpaid instead.
      const reason =
        intent.last_payment_error?.decline_code ??
        intent.last_payment_error?.code ??
        "payment_failed";
      if (payment.status === "authorised" && (await owesCapture(services, payment))) {
        return markUnpaid(services, payment, intent.id, reason);
      }
      const failed = await updatePaymentFrom(db, payment.id, ["pending", "authorised"], {
        status: "failed",
        stripePaymentIntentId: intent.id,
        failureReason: reason,
      });
      if (failed) await cancelForPayment(services, payment.bookingId, reason);
      return failed;
    }
  }
}

/**
 * Records Stripe's status of each refund, matched by its Stripe id or, when
 * the event comes before that id is saved, by our refund id in its metadata.
 */
async function applyRefunds(
  services: Services,
  refunds: readonly Pick<Stripe.Refund, "id" | "status" | "metadata" | "failure_reason">[],
): Promise<boolean> {
  let matched = false;
  for (const refund of refunds) {
    const status = refundStatusOf(refund.status);
    const row = await recordStripeRefund(services.db, {
      stripeRefundId: refund.id,
      refundId: refund.metadata?.refundId,
      status,
      failureReason: refund.failure_reason ?? null,
    });
    if (row === undefined) continue;
    matched = true;
    if (status === "failed") {
      services.log.error({ refundId: row.id }, "a refund failed at Stripe; needs support");
    }
  }
  return matched;
}

/**
 * Records a card dispute's creation or closing, keyed by its Stripe id, so
 * the two may arrive in either order and the closed status wins.
 */
async function applyDispute(services: Services, event: Stripe.Event): Promise<boolean> {
  if (event.type !== "charge.dispute.created" && event.type !== "charge.dispute.closed") {
    return false;
  }
  const dispute = event.data.object;
  const payment = await paymentOf(services, idOf(dispute.payment_intent), undefined);
  if (payment === undefined) return false;
  const detail = await findBookingDetail(services.db, payment.bookingId);
  if (detail === undefined) return false;
  const known = {
    bookingId: payment.bookingId,
    driverId: detail.booking.driverId,
    stripeDisputeId: dispute.id,
    reason: dispute.reason,
  };
  if (event.type === "charge.dispute.closed") {
    return closeCardDispute(services.db, {
      ...known,
      outcome: dispute.status,
      at: services.clock.now(),
    });
  }
  services.log.warn({ bookingId: payment.bookingId }, "card dispute raised; needs support");
  return insertCardDispute(services.db, known);
}

/** Applies the events the hold-then-charge flow needs; every other type is recorded and ignored. */
async function apply(services: Services, event: Stripe.Event): Promise<boolean> {
  if (
    event.type === "payment_intent.amount_capturable_updated" ||
    event.type === "payment_intent.succeeded" ||
    event.type === "payment_intent.canceled" ||
    event.type === "payment_intent.payment_failed"
  ) {
    return applyPaymentIntent(services, event.type, event.data.object);
  }
  if (event.type === "charge.refunded") {
    return applyRefunds(services, event.data.object.refunds?.data ?? []);
  }
  if (
    event.type === "refund.updated" ||
    event.type === "refund.failed" ||
    event.type === "charge.refund.updated"
  ) {
    return applyRefunds(services, [event.data.object]);
  }
  if (event.type === "charge.dispute.created" || event.type === "charge.dispute.closed") {
    return applyDispute(services, event);
  }
  if (event.type === "setup_intent.succeeded") {
    const intent = event.data.object;
    const customerId = idOf(intent.customer);
    const paymentMethodId = idOf(intent.payment_method);
    if (customerId === null || paymentMethodId === null) return false;
    // The first card saved becomes the default.
    const { defaultCardId } = await services.payments.listCards(customerId);
    if (defaultCardId !== null) return false;
    await services.payments.setDefaultCard(customerId, paymentMethodId);
    return true;
  }
  if (event.type === "account.updated") {
    const account = event.data.object;
    return setPayoutStatusByAccount(services.db, account.id, payoutStatusOf(account));
  }
  return false;
}

/**
 * Processes a verified event once: its id is recorded in the same
 * transaction as its effects, so a redelivery is a no-op and a failure
 * leaves it to be retried.
 */
export async function handleStripeEvent(
  services: Services,
  event: Stripe.Event,
): Promise<WebhookOutcome> {
  return services.db.transaction(async (tx): Promise<WebhookOutcome> => {
    const scoped = { ...services, db: tx };
    if (!(await recordWebhookEvent(tx, { id: event.id, type: event.type }))) return "duplicate";
    return (await apply(scoped, event)) ? "processed" : "ignored";
  });
}
