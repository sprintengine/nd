import { checkMeter, type SessionStatus, whToKwh } from "@nd/domain";

import { settleBookingHold } from "../bookings/lifecycle.ts";
import { findSettlementSession, updateSessionFrom } from "../data/settlement.ts";
import { queueNotification } from "../notifications/queue.ts";
import { captureForSession, chargerEndedSession, releaseForChargerFault } from "./charger-fault.ts";
import type { SettlementServices } from "./services.ts";

// Reconciliation: after a session stops, check its meter and record the
// energy delivered for the receipt, then capture the booking's hold: the
// booked price, whatever the meter says (docs/adr/0006-hold-then-charge.md).
// A session the charger ended without delivering anything is released
// instead. A meter that does not add up is flagged for support and captured
// all the same; support may refund by hand.

/** What reconciling a session did. */
export type ReconcileOutcome =
  "reconciled" | "needs_review" | "waiting" | "already_reconciled" | "not_found";

/**
 * Reconciles a stopped session: the meter delta must agree with the last
 * MeterValue within 0.2 kWh; then its kWh is recorded and the session is
 * `reconciled`, the hold is captured, and the host hears it ended. A session
 * that delivered nothing because the charger ended it or faulted has its hold
 * released instead. A disagreement sends it to `needs_review`, and the hold
 * is captured. The capture or release is decided before the session is
 * closed, so a run that stops half way is finished by the retry or the sweep.
 */
export async function reconcileSession(
  services: SettlementServices,
  sessionId: string,
): Promise<ReconcileOutcome> {
  const found = await findSettlementSession(services.db, sessionId);
  if (found === undefined) return "not_found";
  const { session, booking } = found;
  if (session.status === "reconciled") return "already_reconciled";
  if (session.status === "needs_review") {
    // The gateway flags a stop reading below the start without a reason.
    if (session.reviewReason === null) {
      await flag(services, sessionId, booking.id, ["needs_review"], "meter_invalid");
    }
    await captureForSession(services, found);
    await settleBookingHold(services, booking.id);
    return "needs_review";
  }
  if (session.status !== "stopped") return "waiting";

  const meter = checkMeter({
    meterStartWh: session.meterStartWh,
    meterStopWh: session.meterStopWh,
    lastMeterValueWh: found.lastMeterValue?.energyWh ?? null,
  });
  if (!meter.ok) {
    await captureForSession(services, found);
    await flag(services, sessionId, booking.id, ["stopped"], meter.reason);
    await settleBookingHold(services, booking.id);
    return "needs_review";
  }
  // Decide before closing the session, so a run that stops half way is retried.
  if (meter.deliveredWh === 0 && (await chargerEndedSession(services, found))) {
    await releaseForChargerFault(services, found);
  } else {
    await captureForSession(services, found);
  }
  const changed = await updateSessionFrom(services.db, sessionId, ["stopped"], {
    status: "reconciled",
    kwh: whToKwh(meter.deliveredWh),
    reconciledAt: services.clock.now(),
  });
  if (!changed) return "already_reconciled";
  services.realtime.sessionChanged(booking.id);
  await settleBookingHold(services, booking.id);
  // The host hears what they earned (once, whichever of this and the fallback comes first).
  await queueNotification(services, {
    type: "session_settled",
    bookingId: booking.id,
    sessionId,
  });
  return "reconciled";
}

async function flag(
  services: SettlementServices,
  sessionId: string,
  bookingId: string,
  from: readonly SessionStatus[],
  reason: "meter_invalid" | "meter_mismatch",
): Promise<void> {
  await updateSessionFrom(services.db, sessionId, from, {
    status: "needs_review",
    reviewReason: reason,
  });
  services.realtime.sessionChanged(bookingId);
  services.log.warn({ sessionId, bookingId, reason }, "session meter needs review");
}
