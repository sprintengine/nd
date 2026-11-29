import { findBookingDetail, findPayment } from "../data/bookings.ts";
import { decideHold, insertRefund, unsentRefunds } from "../data/payments.ts";
import {
  AWAITING_AUTHENTICATION,
  chargeBooking,
  checkPendingRefunds,
  dropUnauthenticatedHold,
  type MoneyOutcome,
  refreshCharge,
  sendUnsentRefunds,
  settleHold,
} from "../payments/charges.ts";
import type { Services } from "../services.ts";
import { cancelForPayment } from "./lifecycle.ts";

// Resuming a payment that stopped half way: Stripe did not answer, the
// driver's bank is still waiting for authentication, or the process stopped
// between saving a booking change (with the capture or release it decided)
// and the Stripe call that follows it. What to do is read from the rows, and
// every Stripe call reuses its action's idempotency key, so a resume never
// holds, captures, releases or refunds twice. The `resume-payment` job runs
// it; the settlement sweep queues that job for whatever needs it.

/** What resuming did. */
export type ResumeOutcome = MoneyOutcome | "booking_cancelled" | "refunds_sent" | "nothing";

/** How long the driver has to complete authentication their bank asked for before the hold is dropped. */
export const AUTHENTICATION_DEADLINE_MS = 15 * 60_000;

/** Error thrown so the job retries a call Stripe still did not answer. */
class StillUnknownError extends Error {
  override name = "StillUnknownError";
}

export async function resumePayment(services: Services, paymentId: string): Promise<ResumeOutcome> {
  const found = await findPayment(services.db, paymentId);
  if (found === undefined) return "nothing";
  const detail = await findBookingDetail(services.db, found.bookingId);
  if (detail?.payment === undefined || detail.payment === null) return "nothing";
  const { booking } = detail;
  let payment = detail.payment;

  if (payment.status === "pending") {
    const customerId = detail.driver.stripeCustomerId;
    const destination = detail.host.stripeAccountId;
    let outcome;
    if (payment.stripePaymentIntentId !== null) {
      // Stripe has the PaymentIntent (processing, or waiting for authentication): ask how it is.
      outcome = await refreshCharge(services, payment);
    } else if (customerId === null || destination === null) {
      services.log.error({ paymentId }, "a pending payment has no customer or host account");
      return "nothing";
    } else {
      // No answer at all: the same idempotency key, so Stripe answers with what it did then.
      outcome = (await chargeBooking(services, payment, { customerId, destination })).outcome;
    }
    if (outcome === "requires_action") {
      const waited = services.clock.now().getTime() - payment.createdAt.getTime();
      if (waited < AUTHENTICATION_DEADLINE_MS) {
        throw new StillUnknownError(`payment ${paymentId} is waiting for authentication`);
      }
      const reloaded = await findPayment(services.db, paymentId);
      if (reloaded?.failureReason === AWAITING_AUTHENTICATION) {
        outcome = await dropUnauthenticatedHold(services, reloaded);
      }
    }
    if (outcome === "unknown") throw new StillUnknownError(`payment ${paymentId} is still unknown`);
    const reloaded = await findPayment(services.db, paymentId);
    if (reloaded === undefined) return "nothing";
    payment = reloaded;
  }

  const live = booking.status === "requested" || booking.status === "confirmed";
  if (payment.status === "failed" || payment.status === "cancelled") {
    if (!live) return payment.status;
    await cancelForPayment(services, booking.id, payment.failureReason ?? payment.status);
    return "booking_cancelled";
  }
  if (payment.status === "authorised") {
    if (payment.holdAction === null && booking.status === "cancelled") {
      // Cancelled before the hold went through (by the platform, or a webhook): release it.
      await decideHold(services.db, payment.id, "release");
      payment = (await findPayment(services.db, paymentId)) ?? payment;
    }
    if (payment.holdAction === null) return "authorised";
    const outcome = await settleHold(services, payment);
    if (outcome === "unknown") {
      throw new StillUnknownError(`${payment.holdAction} of ${paymentId} unanswered`);
    }
    return outcome;
  }
  if (payment.status === "paid") {
    // The platform cancelled the booking (its payment had not gone through):
    // a charge that settled afterwards (only possible for bookings charged
    // upfront before holds) is refunded in full.
    if (booking.status === "cancelled" && booking.cancelledBy === "system") {
      await insertRefund(services.db, {
        paymentId,
        amountCents: "remainder",
        reason: "system_cancelled",
      });
    }
    await sendUnsentRefunds(services, payment);
    await checkPendingRefunds(services, payment);
    if ((await unsentRefunds(services.db, paymentId)).length > 0) {
      throw new StillUnknownError(`refunds of ${paymentId} unanswered`);
    }
    return "refunds_sent";
  }
  return payment.status;
}
