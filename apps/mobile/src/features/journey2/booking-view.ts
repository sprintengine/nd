import type { Booking, ChargerListing } from "@nd/domain";

import type { NdClient } from "../../data/client.ts";

/** A driver's booking with the charger's listing: what the night's screens show. */
export interface BookingView {
  readonly booking: Booking;
  readonly listing: ChargerListing;
}

export async function loadBookingView(client: NdClient, id: string): Promise<BookingView> {
  const booking = await client.booking(id);
  const listing = await client.charger(booking.chargerId);
  return { booking, listing };
}

/** "3 Fern Court" from "3 Fern Court, Ranelagh, Dublin 6". */
export function streetOf(address: string | null): string | undefined {
  if (address === null) return undefined;
  return address.split(",")[0]?.trim();
}

/** Booked minutes of a slot. */
export function bookedMinutes(booking: { readonly start: string; readonly end: string }): number {
  return Math.round((Date.parse(booking.end) - Date.parse(booking.start)) / 60_000);
}
