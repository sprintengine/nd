import { z } from "zod";

import { ratingSummaryFields } from "../reviews.ts";
import { chargerFinishSchema, connectorTypeSchema, currencySchema } from "../status.ts";

const HOUR_MS = 60 * 60 * 1000;

/** Largest search radius accepted, in metres. */
export const MAX_SEARCH_RADIUS_M = 50_000;

/** Default search radius, in metres. */
export const DEFAULT_SEARCH_RADIUS_M = 5_000;

/** Longest window one search may ask for. */
export const MAX_SEARCH_WINDOW_HOURS = 24;

/** The neighbourhood a host gives for their charger; shown before anyone books. */
export const chargerAreaSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .describe('A neighbourhood or town, such as "Ranelagh"; never the street or the address');

/** What the app needs to name and draw a charger before anyone books. */
const publicLooks = {
  area: z
    .string()
    .nullable()
    .describe("The neighbourhood the host gives, shown with the approximate position"),
  finish: chargerFinishSchema.nullable().describe("The colour of the charger's case"),
};

/** A position. */
export const latLngSchema = z.object({ lat: z.number(), lng: z.number() }).meta({ id: "LatLng" });

const dateTime = z.iso.datetime({ offset: true }).describe("ISO 8601 date-time with offset");

/** Query of `GET /chargers`: a point, a radius and the wanted slot. */
export const chargerSearchQuerySchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    radius: z.coerce
      .number()
      .positive()
      .max(MAX_SEARCH_RADIUS_M)
      .default(DEFAULT_SEARCH_RADIUS_M)
      .describe("Metres around the point"),
    from: dateTime.describe("Start of the wanted slot"),
    to: dateTime.describe("End of the wanted slot (exclusive)"),
  })
  .refine((query) => Date.parse(query.to) > Date.parse(query.from), {
    path: ["to"],
    error: "must be after from",
  })
  .refine(
    (query) => Date.parse(query.to) - Date.parse(query.from) <= MAX_SEARCH_WINDOW_HOURS * HOUR_MS,
    { path: ["to"], error: `the window may be at most ${String(MAX_SEARCH_WINDOW_HOURS)} hours` },
  );
export type ChargerSearchQuery = z.input<typeof chargerSearchQuerySchema>;

/** One charger in the search results; its position is approximate. */
export const chargerSearchResultSchema = z
  .object({
    id: z.uuid(),
    brand: z.string(),
    model: z.string(),
    connectorType: connectorTypeSchema,
    maxKw: z.number(),
    approximateLocation: latLngSchema.describe("Snapped to a grid of about 150 m; never exact"),
    approximateDistanceM: z.number().describe("Rounded to 100 m"),
    pricePerHourCents: z.number().int(),
    currency: currencySchema,
    kwhCap: z.number().nullable(),
    instantBook: z.boolean(),
    hostFirstName: z.string().describe("The host's first name only, never their surname"),
    ...publicLooks,
    ...ratingSummaryFields,
  })
  .describe("The rating is the host's, from drivers' reviews of all their chargers")
  .meta({ id: "ChargerSearchResult" });
export type ChargerSearchResult = z.infer<typeof chargerSearchResultSchema>;

/** `GET /chargers`: nearest first. */
export const chargerSearchResultsSchema = z.object({ results: z.array(chargerSearchResultSchema) });
export type ChargerSearchResults = z.infer<typeof chargerSearchResultsSchema>;

/** A free slot on a listing, with the terms of the window it falls in. */
export const slotSchema = z
  .object({
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    pricePerHourCents: z.number().int(),
    currency: currencySchema,
    kwhCap: z.number().nullable(),
    instantBook: z.boolean(),
  })
  .meta({ id: "Slot" });
export type Slot = z.infer<typeof slotSchema>;

/** Visible reviews by star, from 5 stars down to 1. */
export const ratingCountsSchema = z
  .tuple([z.int(), z.int(), z.int(), z.int(), z.int()])
  .describe("Visible reviews with 5, 4, 3, 2 and 1 stars, in that order");
export type RatingCounts = z.infer<typeof ratingCountsSchema>;

/** `GET /chargers/:id`: a charger's listing. */
export const chargerListingSchema = z
  .object({
    id: z.uuid(),
    brand: z.string(),
    model: z.string(),
    connectorType: connectorTypeSchema,
    maxKw: z.number(),
    timezone: z.string(),
    approximateLocation: latLngSchema.describe("Snapped to a grid of about 150 m"),
    ...publicLooks,
    pricePerHourCents: z.number().int().nullable().describe("Lowest price of any window"),
    currency: currencySchema.nullable(),
    instantBook: z.boolean().describe("Whether any window can be booked without approval"),
    ...ratingSummaryFields,
    host: z
      .object({
        firstName: z.string(),
        memberSince: z.iso.datetime(),
        ...ratingSummaryFields,
        ratingCounts: ratingCountsSchema.describe(
          "The host's visible reviews from drivers by star, the same reviews as `GET /chargers/:id/reviews`",
        ),
      })
      .describe("The host's rating from drivers' reviews of all their chargers"),
    slots: z.array(slotSchema).describe("Free slots over the next 7 days"),
    cancellationCutoffMinutes: z
      .int()
      .describe(
        "A driver who cancels this many minutes or more before the start has the hold released; later, it is charged in full",
      ),
    addressVisible: z
      .boolean()
      .describe("True only for a driver with a confirmed, arrived or active booking here"),
    address: z.string().nullable(),
    location: latLngSchema.nullable().describe("Exact position, with the address only"),
  })
  .meta({ id: "ChargerListing" });
export type ChargerListing = z.infer<typeof chargerListingSchema>;
