import { queueResume } from "../bookings/lifecycle.ts";
import { decideHold, insertRefund } from "../data/payments.ts";
import { chargerFaultedBetween, type SettlementSession } from "../data/settlement.ts";
import { sendRefund } from "../payments/charges.ts";
import type { SettlementServices } from "./services.ts";

// A session that started but delivered nothing because of the charger is
// never charged: its hold is released, like an arrival the charger never
// started. Anything else that delivered nothing (the car was full, the
// driver unplugged) is captured; support may refund it.

/** StopTransaction reasons that mean the charger itself ended the session. */
const CHARGER_STOP_REASONS = ["PowerLoss", "Reboot", "HardReset", "SoftReset"];

/** Whether the charger ended the session, or reported a fault while it ran. */
export async function chargerEndedSession(
  services: SettlementServices,
  found: SettlementSession,
): Promise<boolean> {
  const { session } = found;
  if (session.stopReason !== null && CHARGER_STOP_REASONS.includes(session.stopReason)) {
    return true;
  }
  return chargerFaultedBetween(services.db, found.charger.id, {
    from: session.startedAt ?? session.createdAt,
    to: session.stoppedAt ?? services.clock.now(),
  });
}

/**
 * Records that the booking's hold is to be released because the charger let
 * the driver down. A booking charged upfront before holds is refunded in full
 * instead (recorded and sent here). Safe to repeat: the first hold decision
 * stands, and one charger-fault refund is recorded per payment. The release
 * itself follows once the session is closed (`settleBookingHold`).
 */
export async function releaseForChargerFault(
  services: SettlementServices,
  found: SettlementSession,
): Promise<void> {
  const payment = found.payment;
  if (payment?.status === "authorised") {
    await decideHold(services.db, payment.id, "release");
    services.log.info(
      { bookingId: found.booking.id },
      "the charger delivered nothing; the hold is released",
    );
    return;
  }
  if (payment?.status !== "paid") return;
  const refund = await insertRefund(services.db, {
    paymentId: payment.id,
    amountCents: "remainder",
    reason: "charger_fault",
  });
  if (refund === undefined) return;
  services.log.info(
    { bookingId: found.booking.id },
    "the charger delivered nothing; refunded in full",
  );
  if ((await sendRefund(services, payment, refund)) === "pending") {
    await queueResume(services, payment.id);
  }
}

/** Records that the booking's hold is to be captured: the session is over and the booked price is owed. */
export async function captureForSession(
  services: SettlementServices,
  found: SettlementSession,
): Promise<void> {
  const payment = found.payment;
  if (payment?.status === "authorised") await decideHold(services.db, payment.id, "capture");
}
