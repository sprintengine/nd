import { z } from "zod";

import {
  chargerFinishSchema,
  chargerStatusSchema,
  connectorTypeSchema,
  currencySchema,
  hostCountrySchema,
  hostPayoutStatusSchema,
} from "../status.ts";
import { chargerAreaSchema } from "./chargers.ts";

/** Models a host can choose when connecting a charger. */
export const CHARGER_MODELS = ["zappi", "zappi_glo"] as const;
export type ChargerModel = (typeof CHARGER_MODELS)[number];

/** Whether `timeZone` is an IANA time zone this runtime knows. */
export function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone });
    return true;
  } catch {
    return false;
  }
}

const timeOfDay = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "must be HH:MM (24-hour)")
  .describe("Local time of day, HH:MM");

const latLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** `POST /hosts` body; may be empty. */
export const becomeHostBodySchema = z
  .object({
    country: hostCountrySchema
      .default("IE")
      .describe(
        "Country of the host's payouts account, fixed when it is created. Listings are priced in its currency: EUR for IE, GBP for GB",
      ),
  })
  .nullish();
export type BecomeHostBody = z.input<typeof becomeHostBodySchema>;

/** `POST /hosts`: a fresh link to the payouts onboarding. */
export const hostOnboardingLinkSchema = z
  .object({
    hostId: z.uuid(),
    payoutStatus: hostPayoutStatusSchema,
    onboardingUrl: z.url().describe("Stripe-hosted payouts onboarding; single use"),
    onboardingUrlExpiresAt: z.iso.datetime(),
  })
  .meta({ id: "HostOnboardingLink" });
export type HostOnboardingLink = z.infer<typeof hostOnboardingLinkSchema>;

/** `POST /hosts/chargers` body. */
export const createChargerBodySchema = z.object({
  serial: z.string().regex(/^\d{8}$/, "must be the 8-digit serial number"),
  model: z.enum(CHARGER_MODELS).default("zappi"),
  connectorType: connectorTypeSchema,
  maxKw: z.number().positive().max(22).default(7.4),
  address: z.string().trim().min(1).max(300),
  location: latLngSchema.describe("Exact position; shown to drivers only once booked"),
  area: chargerAreaSchema.optional(),
  finish: chargerFinishSchema.optional().describe("The colour of the charger's case"),
  timezone: z.string().refine(isTimeZone, "must be an IANA time zone").default("Europe/Dublin"),
});
export type CreateChargerBody = z.input<typeof createChargerBodySchema>;

/** `POST /hosts/chargers` (201): what to enter in the charger's OCPP settings. */
export const chargerCredentialsSchema = z
  .object({
    chargerId: z.uuid(),
    chargeboxId: z.string().describe("Enter as the ChargeboxID in the charger's OCPP settings"),
    wssUrl: z.string().describe("OCPP server URL to enter; ends in a slash"),
    secret: z
      .string()
      .describe("OCPP password. Shown only in this response; it cannot be retrieved again"),
  })
  .meta({ id: "ChargerCredentials" });
export type ChargerCredentials = z.infer<typeof chargerCredentialsSchema>;

/** Query of `GET /hosts/chargers/:id/onboarding`. */
export const chargerOnboardingQuerySchema = z.object({
  wait: z.coerce
    .number()
    .int()
    .min(0)
    .optional()
    .describe("Seconds to wait for the charger to connect (capped by the server)"),
});
export type ChargerOnboardingQuery = z.input<typeof chargerOnboardingQuerySchema>;

/** `GET /hosts/chargers/:id/onboarding`: whether the charger has connected yet. */
export const chargerOnboardingSchema = z
  .object({
    chargerId: z.uuid(),
    status: chargerStatusSchema,
    connected: z.boolean().describe("The charger has sent its first BootNotification"),
    firmware: z.string().nullable(),
    firmwareSupported: z.boolean().nullable(),
    maxKw: z.number(),
    notice: z.string().nullable(),
  })
  .meta({ id: "ChargerOnboarding" });
export type ChargerOnboarding = z.infer<typeof chargerOnboardingSchema>;

/** A weekly window a charger can be booked in. */
export const availabilityWindowSchema = z
  .object({ weekday: z.number().int().min(1).max(7), start: timeOfDay, end: timeOfDay })
  .refine((window) => window.start !== window.end, "start and end must differ")
  .describe("A weekly window; one ending at or before its start runs past midnight")
  .meta({ id: "AvailabilityWindow" });
export type AvailabilityWindow = z.input<typeof availabilityWindowSchema>;

/** `PATCH /hosts/chargers/:id` body: only the settings to change. */
export const chargerSettingsPatchSchema = z
  .object({
    pricePerHourCents: z.number().int().min(0).max(100_000).optional(),
    kwhCap: z.number().positive().max(200).nullable().optional(),
    instantBook: z.boolean().optional(),
    availability: z
      .array(availabilityWindowSchema)
      .max(28)
      .optional()
      .describe("Replaces every window"),
    maxSessionsPerDay: z.number().int().min(1).max(10).optional().describe("Applies to the host"),
    cancellationCutoffMinutes: z
      .number()
      .int()
      .min(0)
      .max(1440)
      .optional()
      .describe(
        "Free cancellation until this many minutes before the start; applies to the host's chargers. Bookings made from now on take the new value; a booking already made keeps the cutoff it was made under",
      ),
    nightRateWindow: z
      .object({ start: timeOfDay, end: timeOfDay })
      .nullable()
      .optional()
      .describe("The host's cheap electricity window"),
    acceptingBookings: z.boolean().optional().describe("Publish or unpublish the listing"),
    area: chargerAreaSchema.nullable().optional(),
    finish: chargerFinishSchema.nullable().optional().describe("The colour of the charger's case"),
  })
  .strict();
export type ChargerSettingsPatch = z.input<typeof chargerSettingsPatchSchema>;

const blockerSchema = z.object({ code: z.string(), message: z.string() });

/** A charger as its host manages it: `GET` and `PATCH /hosts/chargers/:id`. */
export const hostChargerSchema = z
  .object({
    id: z.uuid(),
    chargeboxId: z.string(),
    serial: z.string(),
    model: z.string(),
    status: chargerStatusSchema,
    firmware: z.string().nullable(),
    maxKw: z.number(),
    connectorType: connectorTypeSchema,
    address: z.string(),
    location: latLngSchema,
    area: z.string().nullable().describe("The neighbourhood drivers see before they book"),
    finish: chargerFinishSchema.nullable(),
    timezone: z.string(),
    acceptingBookings: z.boolean(),
    lastHeartbeatAt: z.iso
      .datetime()
      .nullable()
      .describe("When the charger last reported to the gateway; null before it first did"),
    pricePerHourCents: z.number().int().nullable(),
    netPerHourCents: z
      .number()
      .int()
      .nullable()
      .describe(
        "What the host receives for an hour's booking after the card fee passed on to them (and any platform fee); longer bookings spread the card fee's fixed part",
      ),
    currency: currencySchema,
    kwhCap: z.number().nullable(),
    instantBook: z.boolean(),
    availability: z.array(
      z.object({ weekday: z.number().int(), start: z.string(), end: z.string() }),
    ),
    maxSessionsPerDay: z.number().int(),
    cancellationCutoffMinutes: z
      .number()
      .int()
      .describe("Free cancellation until this many minutes before the start"),
    nightRateWindow: z.object({ start: z.string(), end: z.string() }).nullable(),
    publishBlockers: z.array(blockerSchema).describe("Unmet conditions for publishing"),
  })
  .meta({ id: "HostCharger" });
export type HostCharger = z.infer<typeof hostChargerSchema>;
