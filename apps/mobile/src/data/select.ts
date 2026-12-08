/**
 * Screen-independent rules the screens share: which home to show, which
 * booking is "tonight", and the night a driver is looking for.
 */
import { type Booking, type CreatedBooking, holdsSlot, type Me } from "@nd/domain";

import { addDays, zonedTime } from "../lib/format.ts";
import type { Night } from "./client.ts";

export type HomeKind = "host" | "booked" | "new";

const HOUR = 3_600_000;

/** Hosts see their charger; a driver with a booking in the next day sees it; everyone else searches. */
export function homeKind(
  me: Pick<Me, "isHost">,
  bookings: readonly Booking[],
  now: Date,
): HomeKind {
  if (me.isHost) return "host";
  return nextDriverBooking(bookings, now, 24) === undefined ? "new" : "booked";
}

/** The driver's next booking that still holds (or asks for) a slot and has not ended. */
export function nextDriverBooking(
  bookings: readonly Booking[],
  now: Date,
  withinHours = Number.POSITIVE_INFINITY,
): Booking | undefined {
  return bookings
    .filter((b) => b.role === "driver")
    .filter((b) => holdsSlot(b.status) || b.status === "requested")
    .filter((b) => Date.parse(b.end) > now.getTime())
    .filter((b) => Date.parse(b.start) - now.getTime() <= withinHours * HOUR)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
}

/** The overnight slot a driver searches for, `offset` nights from tonight: 23:00–07:00. */
export function nightFrom(now: Date, offset = 0): Night {
  // After midnight and before the morning, "tonight" is the night already under way.
  const morning =
    Number(
      new Intl.DateTimeFormat("en-GB", {
        hour: "numeric",
        hourCycle: "h23",
        timeZone: "Europe/Dublin",
      }).format(now),
    ) < 7;
  const day = addDays(now, offset - (morning ? 1 : 0));
  return { start: zonedTime(day, 23), end: zonedTime({ ...day, day: day.day + 1 }, 7) };
}

/**
 * When free cancellation ends for a booking starting at `start`. A booking
 * passes its own cutoff, which it keeps when the host changes theirs; a slot
 * not yet booked passes the listing's.
 */
export function freeCancellationUntil(start: Date, cutoffMinutes: number): Date {
  return new Date(start.getTime() - cutoffMinutes * 60_000);
}

/**
 * Whether a booking that the server has just made is the driver's for certain:
 * confirmed, and with the price held on the card. A request that waits for
 * the host does not count, and neither does a booking whose bank still wants
 * the driver to authenticate or whose hold the payment provider has not yet
 * placed.
 */
export function justConfirmed(
  created: Pick<CreatedBooking, "status" | "paymentAction" | "payment">,
): boolean {
  return (
    created.status === "confirmed" &&
    created.paymentAction === null &&
    created.payment?.status === "authorised"
  );
}
