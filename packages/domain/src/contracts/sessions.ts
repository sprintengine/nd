import { z } from "zod";

import { bookingSchema } from "./bookings.ts";

// Arrival, remote start and stop. The live session itself is `sessionStateSchema`
// (../realtime.ts), the answer to start, stop and `GET /bookings/:id/session`.

/** `POST /bookings/:id/arrive` body: where the driver is, optionally; may be empty. */
export const arriveBodySchema = z
  .object({
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  })
  .refine((body) => (body.lat === undefined) === (body.lng === undefined), {
    path: ["lng"],
    error: "send both lat and lng, or neither",
  })
  .nullish();
export type ArriveBody = z.input<typeof arriveBodySchema>;

/** `POST /bookings/:id/arrive`: the booking, and how the check-in was recorded. */
export const arrivalSchema = z.object({
  booking: bookingSchema,
  arrival: z.object({
    arrivedAt: z.iso.datetime().nullable(),
    distanceM: z
      .int()
      .nullable()
      .describe("How far from the charger the position given on arrival was, in metres"),
    nearCharger: z
      .boolean()
      .nullable()
      .describe("Within 300 m of the charger; recorded, never enforced"),
  }),
});
export type Arrival = z.infer<typeof arrivalSchema>;

/** `POST /bookings/:id/start` body; may be empty. */
export const startChargingBodySchema = z
  .object({
    startAt: z.iso
      .datetime({ offset: true })
      .optional()
      .describe(
        "Start charging later, inside the slot (for a cheaper night rate). The driver plugs in now; the booked hours are what is charged, and waiting is never billed.",
      ),
  })
  .nullish();
export type StartChargingBody = z.input<typeof startChargingBodySchema>;

/** `POST /hosts/chargers/:id/stop` (202): the host's emergency stop was sent. */
export const emergencyStopSchema = z.object({ chargerId: z.uuid(), bookingId: z.uuid() });
export type EmergencyStop = z.infer<typeof emergencyStopSchema>;
