import { staleSessionCloseAt } from "@nd/domain";

import { queueResume, settleBookingHold } from "../bookings/lifecycle.ts";
import { findBookingDetail } from "../data/bookings.ts";
import { updateBookingWithHold, updateBookingWithRefund } from "../data/payments.ts";
import { billedSessionOf, startFailedAtCharger } from "../data/settlement.ts";
import { sendRefund } from "../payments/charges.ts";
import type { SettlementServices } from "./services.ts";

// A driver who checked in ("I'm here") but never got a charging session
// would leave the booking `arrived` forever. A few minutes after the slot:
// - if the charger is not online, or a start failed because of it (see
//   `startFailedAtCharger`), the charger let the driver down: the booking is
//   `completed` and its hold released, never captured (a booking charged
//   upfront before holds is refunded in full);
// - otherwise (the driver never started, or stopped before charging began)
//   it is a no-show, and its hold is captured in full.

/** What closing an arrival did. */
export type ArrivalOutcome = "released" | "no_show" | "skipped";

export async function closeArrivedBooking(
  services: SettlementServices,
  bookingId: string,
): Promise<ArrivalOutcome> {
  const detail = await findBookingDetail(services.db, bookingId);
  if (detail?.booking.status !== "arrived") return "skipped";
  const { booking, payment, charger } = detail;
  const closeAt = staleSessionCloseAt(booking.slot.end, services.timings.staleSessionGraceMinutes);
  if (services.clock.now() < closeAt) return "skipped";
  // A session that started is closed by reconciliation, not here.
  if ((await billedSessionOf(services.db, bookingId)) !== undefined) return "skipped";

  const chargerFault =
    charger.status !== "online" || (await startFailedAtCharger(services.db, bookingId, charger.id));
  const held = payment?.status === "authorised" ? payment : null;
  if (!chargerFault) {
    const changed = await updateBookingWithHold(
      services.db,
      bookingId,
      ["arrived"],
      { status: "no_show" },
      held === null ? undefined : { paymentId: held.id, action: "capture" },
    );
    if (!changed) return "skipped";
    services.realtime.bookingChanged(bookingId);
    await settleBookingHold(services, bookingId);
    return "no_show";
  }
  if (held !== null) {
    const changed = await updateBookingWithHold(
      services.db,
      bookingId,
      ["arrived"],
      { status: "completed" },
      { paymentId: held.id, action: "release" },
    );
    if (!changed) return "skipped";
    services.realtime.bookingChanged(bookingId);
    await settleBookingHold(services, bookingId);
    services.log.info({ bookingId }, "charger never charged an arrived driver; hold released");
    return "released";
  }
  const { changed, refund } = await updateBookingWithRefund(
    services.db,
    bookingId,
    ["arrived"],
    { status: "completed" },
    payment?.status === "paid"
      ? { paymentId: payment.id, amountCents: "remainder", reason: "charger_fault" }
      : undefined,
  );
  if (!changed) return "skipped";
  services.realtime.bookingChanged(bookingId);
  if (refund !== undefined && payment !== null) {
    if ((await sendRefund(services, payment, refund)) === "pending") {
      await queueResume(services, payment.id);
    }
  }
  services.log.info({ bookingId }, "charger never charged an arrived driver; refunded in full");
  return "released";
}
