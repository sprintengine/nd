import { approximateLocation, searchChargers } from "@nd/db";
import {
  chargerListingSchema,
  chargerSearchQuerySchema,
  chargerSearchResultsSchema,
  firstNameOf,
} from "@nd/domain";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";

import { freeSlots, SLOT_HORIZON_DAYS } from "../chargers/slots.ts";
import {
  chargerRating,
  chargerRules,
  findListingCharger,
  hasSlotHoldingBooking,
  heldSlots,
  hostRating,
  hostRatingCounts,
} from "../data/listing.ts";
import type { AppDeps } from "../deps.ts";
import { HttpProblem, problemResponses } from "../http/problem.ts";

const HOUR_MS = 60 * 60 * 1000;

export function registerChargerRoutes(app: FastifyInstance, deps: AppDeps): void {
  const { database, clock, config } = deps;
  const db = database.db;
  const rateLimit = { max: config.searchRateLimitPerMinute, timeWindow: "1 minute" };
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/chargers",
    {
      config: { rateLimit },
      schema: {
        summary: "Search bookable chargers near a point for a window",
        description:
          "Online chargers accepting bookings, with an availability window covering the whole slot and no booking overlapping it, nearest first. Positions are approximate. Each carries its host's rating from drivers' visible reviews, with no average below 3 reviews (`isNew`).",
        tags: ["chargers"],
        querystring: chargerSearchQuerySchema,
        response: { 200: chargerSearchResultsSchema, ...problemResponses(400, 429) },
      },
    },
    async (request) => {
      const { lat, lng, radius, from, to } = request.query;
      const window = { start: new Date(from), end: new Date(to) };
      if (window.end.getTime() <= clock.now().getTime()) {
        throw new HttpProblem(400, "window-in-past", "The window has already ended");
      }
      const results = await searchChargers(db, {
        point: { lat, lng },
        radiusM: radius,
        window,
        now: clock.now(),
      });
      return { results };
    },
  );

  typed.get(
    "/chargers/:id",
    {
      config: { rateLimit },
      schema: {
        summary: "A charger's listing",
        description:
          "Listing, host summary, ratings and free slots for the next 7 days. Ratings count only reviews visible to everyone (double-blind until both sides have reviewed or 14 days have passed) and show no average below 3 reviews (`isNew`). The address and exact position are included only for a driver with a confirmed, arrived or active booking at this charger.",
        tags: ["chargers"],
        params: z.object({ id: z.uuid() }),
        response: { 200: chargerListingSchema, ...problemResponses(400, 404, 429) },
      },
    },
    async (request) => {
      const { id } = request.params;
      const now = clock.now();
      const row = await findListingCharger(db, id);
      const viewer = request.session?.userId;
      const hasBooking =
        row !== undefined && viewer !== undefined && (await hasSlotHoldingBooking(db, id, viewer));
      const listed = row?.status === "online" && row.acceptingBookings;
      if (row === undefined || (!listed && !hasBooking)) {
        throw new HttpProblem(404, "charger-not-found", "No such charger");
      }

      const horizon = {
        start: now,
        end: new Date(now.getTime() + SLOT_HORIZON_DAYS * 24 * HOUR_MS),
      };
      const [rules, taken, forCharger, forHost, counts] = await Promise.all([
        chargerRules(db, id),
        listed ? heldSlots(db, id, horizon) : Promise.resolve([]),
        chargerRating(db, id, row.hostUserId, now),
        hostRating(db, row.hostUserId, now),
        hostRatingCounts(db, row.hostUserId, now),
      ]);

      const slots = listed ? freeSlots({ rules, taken, timeZone: row.timezone, now }) : [];
      const cheapest = rules.reduce<(typeof rules)[number] | undefined>(
        (best, rule) =>
          best === undefined || rule.pricePerHourCents < best.pricePerHourCents ? rule : best,
        undefined,
      );

      return {
        id: row.id,
        brand: row.brand,
        model: row.model,
        connectorType: row.connectorType,
        maxKw: row.maxKw,
        timezone: row.timezone,
        approximateLocation: approximateLocation(row.location),
        area: row.area,
        finish: row.finish,
        pricePerHourCents: cheapest?.pricePerHourCents ?? null,
        currency: cheapest?.currency ?? null,
        instantBook: rules.some((rule) => rule.instantBook),
        ...forCharger,
        host: {
          firstName: firstNameOf(row.hostName),
          memberSince: row.hostSince.toISOString(),
          ...forHost,
          ratingCounts: counts,
        },
        slots: slots.map((slot) => ({
          ...slot,
          start: slot.start.toISOString(),
          end: slot.end.toISOString(),
        })),
        cancellationCutoffMinutes: row.cancellationCutoffMinutes,
        addressVisible: hasBooking,
        address: hasBooking ? row.address : null,
        location: hasBooking ? row.location : null,
      };
    },
  );
}
