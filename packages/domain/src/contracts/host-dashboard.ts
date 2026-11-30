import { z } from "zod";

import { bookingStatusSchema, chargerStatusSchema, currencySchema } from "../status.ts";
import { driverStandingSchema } from "./reviews.ts";

const isoDay = z.iso.date().describe("A day in the host's time zone, YYYY-MM-DD");

const periodSchema = z.object({
  start: isoDay.describe("First day of the period in the host's time zone"),
  grossCents: z
    .number()
    .int()
    .describe("What drivers paid for the period's bookings, less refunds"),
  cardFeeCents: z.number().int().describe("The card fees passed on to the host"),
  earningsCents: z.number().int().describe("What the host receives: gross less fees"),
  sessions: z.number().int(),
  kwh: z.number(),
});

/** A booking on the host's dashboard or calendar, with the driver's standing. */
export const hostBookingItemSchema = z
  .object({
    id: z.uuid(),
    chargerId: z.uuid(),
    status: bookingStatusSchema,
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    quotedAmountCents: z.number().int(),
    currency: currencySchema,
    driverFirstName: z.string(),
    vehiclePlate: z.string().nullable(),
    driver: driverStandingSchema,
  })
  .meta({ id: "HostBookingItem" });
export type HostBookingItem = z.infer<typeof hostBookingItemSchema>;

/** What a charger card's status pill shows, most urgent first. */
export const CHARGER_PILLS = [
  "faulted",
  "offline",
  "onboarding",
  "charging",
  "locked",
  "online",
] as const;
export type ChargerPill = (typeof CHARGER_PILLS)[number];

/** A charger on the host's dashboard. */
export const hostChargerCardSchema = z
  .object({
    id: z.uuid(),
    model: z.string(),
    status: chargerStatusSchema,
    pill: z
      .enum(CHARGER_PILLS)
      .describe(
        "faulted, offline or onboarding as the gateway reports; otherwise charging during a session, locked while it waits for an authorised driver, or online",
      ),
    acceptingBookings: z.boolean(),
    lastHeartbeatAt: z.iso.datetime().nullable(),
    nextBooking: z
      .object({
        id: z.uuid(),
        status: bookingStatusSchema,
        start: z.iso.datetime(),
        end: z.iso.datetime(),
      })
      .nullable(),
  })
  .meta({ id: "HostChargerCard" });
export type HostChargerCard = z.infer<typeof hostChargerCardSchema>;

/** `GET /hosts/dashboard`: the host's home screen. */
export const hostDashboardSchema = z
  .object({
    timezone: z.string(),
    month: periodSchema
      .extend({ currency: currencySchema })
      .describe(
        "This calendar month: the host's share of captured payments (paid out or pending), finished sessions and their kWh",
      ),
    weeks: z
      .array(periodSchema)
      .length(8)
      .describe("The last 8 weeks, Monday to Sunday, oldest first; the last is this week"),
    chargers: z.array(hostChargerCardSchema),
    tonight: z
      .array(hostBookingItemSchema)
      .describe("Bookings starting between noon today and noon tomorrow"),
    pendingRequests: z.array(hostBookingItemSchema).describe("Requests to approve or decline"),
  })
  .meta({ id: "HostDashboard" });
export type HostDashboard = z.infer<typeof hostDashboardSchema>;

/** Query of `GET /hosts/calendar`. */
export const hostCalendarQuerySchema = z.object({
  from: isoDay.optional().describe("First day; defaults to today"),
  to: isoDay.optional().describe("Last day, inclusive; defaults to 29 days after `from`"),
});
export type HostCalendarQuery = z.input<typeof hostCalendarQuerySchema>;

/** `GET /hosts/calendar`: the host's bookings by day. */
export const hostCalendarSchema = z
  .object({
    timezone: z.string(),
    from: isoDay,
    to: isoDay,
    days: z.array(z.object({ date: isoDay, bookings: z.array(hostBookingItemSchema) })),
  })
  .meta({ id: "HostCalendar" });
export type HostCalendar = z.infer<typeof hostCalendarSchema>;
