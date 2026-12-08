import { type Executor, hashChargerSecret } from "@nd/db";
import {
  becomeHostBodySchema,
  chargerCredentialsSchema,
  chargerOnboardingQuerySchema,
  chargerOnboardingSchema,
  chargerSettingsPatchSchema,
  chargeSplit,
  createChargerBodySchema,
  currencyForCountry,
  type FeeSettings,
  type HostCharger,
  hostChargerSchema,
  hostOnboardingLinkSchema,
} from "@nd/domain";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";

import { requireVerifiedPhone, sessionOf } from "../auth/session.ts";
import {
  chargersWithSerial,
  ensureHost,
  findHost,
  findHostChargerView,
  findOwnedCharger,
  insertCharger,
  inTransaction,
  replaceRules,
  rulesOf,
  saveStripeAccount,
  setAcceptingBookings,
  updateChargerDetails,
  updateChargerLooks,
  updateHostSettings,
  updateRuleTerms,
} from "../data/hosts.ts";
import type { AppDeps } from "../deps.ts";
import { waitForCharger } from "../events/charger-events.ts";
import {
  eligibilityProblem,
  firmwareAtLeast,
  MIN_FIRMWARE,
  newChargeboxId,
  newChargerSecret,
  publishBlockers,
  storedModel,
} from "../hosts/rules.ts";
import { HttpProblem, problemResponses } from "../http/problem.ts";

const chargerParams = z.object({ id: z.uuid() });

const hhmm = (time: string) => time.slice(0, 5);

const chargerNotFound = () => new HttpProblem(404, "charger-not-found", "No such charger");

async function hostOf(db: Executor, userId: string) {
  const host = await findHost(db, userId);
  if (host === undefined) {
    throw new HttpProblem(403, "host-required", "Become a host first", "Call POST /hosts first.");
  }
  return host;
}

/** The charger, if the user's host owns it; otherwise 404, so others cannot probe ids. */
async function ownedCharger(db: Executor, userId: string, chargerId: string, lock = false) {
  const charger = await findOwnedCharger(db, userId, chargerId, { lock });
  if (charger === undefined) throw chargerNotFound();
  return charger;
}

async function hostChargerView(
  db: Executor,
  chargerId: string,
  fees: FeeSettings,
): Promise<HostCharger> {
  const [row, rules] = await Promise.all([
    findHostChargerView(db, chargerId),
    rulesOf(db, chargerId),
  ]);
  if (row === undefined) throw chargerNotFound();
  const first = rules[0];
  return {
    id: row.id,
    chargeboxId: row.chargeboxId,
    serial: row.serial,
    model: row.model,
    status: row.status,
    firmware: row.firmware,
    maxKw: row.maxKw,
    connectorType: row.connectorType,
    address: row.address,
    location: row.location,
    area: row.area,
    finish: row.finish,
    timezone: row.timezone,
    acceptingBookings: row.acceptingBookings,
    lastHeartbeatAt: row.lastHeartbeatAt?.toISOString() ?? null,
    pricePerHourCents: first?.pricePerHourCents ?? null,
    netPerHourCents:
      first === undefined ? null : chargeSplit(first.pricePerHourCents, fees).hostNetCents,
    currency: first?.currency ?? row.currency,
    kwhCap: first?.kwhCap ?? null,
    instantBook: first?.instantBook ?? false,
    availability: rules.map((rule) => ({
      weekday: rule.weekday,
      start: hhmm(rule.startTime),
      end: hhmm(rule.endTime),
    })),
    maxSessionsPerDay: row.maxSessionsPerDay,
    cancellationCutoffMinutes: row.cancellationCutoffMinutes,
    nightRateWindow:
      row.nightRateStart === null || row.nightRateEnd === null
        ? null
        : { start: hhmm(row.nightRateStart), end: hhmm(row.nightRateEnd) },
    publishBlockers: publishBlockers({
      status: row.status,
      firmware: row.firmware,
      payoutStatus: row.payoutStatus,
      taxDetailsComplete: row.taxDetailsComplete,
      availabilityCount: rules.length,
    }),
  };
}

export function registerHostRoutes(app: FastifyInstance, deps: AppDeps): void {
  const { database, stripe, config } = deps;
  const db = database.db;
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.post(
    "/hosts",
    {
      onRequest: requireVerifiedPhone,
      schema: {
        summary: "Become a host",
        description:
          "Creates the host profile (once) and a Stripe Express account for payouts, and returns a fresh link to Stripe's onboarding.",
        tags: ["hosts"],
        body: becomeHostBodySchema,
        response: { 200: hostOnboardingLinkSchema, ...problemResponses(400, 401, 403, 503) },
      },
    },
    async (request) => {
      const { userId, email } = sessionOf(request);
      const host = await ensureHost(db, userId);
      let accountId = host.stripeAccountId;
      let payoutStatus = host.payoutStatus;
      if (accountId === null) {
        const country = request.body?.country ?? "IE";
        const account = await stripe.createExpressAccount({ hostId: host.id, email, country });
        accountId = account.id;
        if (payoutStatus === "not_started") payoutStatus = "pending";
        await inTransaction(db, (tx) =>
          saveStripeAccount(tx, host.id, {
            stripeAccountId: account.id,
            payoutStatus,
            currency: currencyForCountry(country),
          }),
        );
      }
      const link = await stripe.createAccountLink({
        accountId,
        refreshUrl: `${config.publicAppUrl}/host/payouts?stripe=refresh`,
        returnUrl: `${config.publicAppUrl}/host/payouts?stripe=return`,
      });
      return {
        hostId: host.id,
        payoutStatus,
        onboardingUrl: link.url,
        onboardingUrlExpiresAt: link.expiresAt.toISOString(),
      };
    },
  );

  typed.post(
    "/hosts/chargers",
    {
      onRequest: requireVerifiedPhone,
      schema: {
        summary: "Start connecting a charger",
        description:
          "Checks the charger can connect (Zappi v2.1, serial starting with 2, or Zappi GLO) and returns the OCPP URL, ChargeboxID and password to enter in the charger's account. The password is shown once and stored only as an argon2 hash. Asking again for a charger still connecting replaces its password.",
        tags: ["hosts"],
        body: createChargerBodySchema,
        response: {
          201: chargerCredentialsSchema,
          ...problemResponses(400, 401, 403, 409, 422),
        },
      },
    },
    async (request, reply) => {
      const { userId } = sessionOf(request);
      const host = await hostOf(db, userId);
      const body = request.body;
      const problem = eligibilityProblem(body.serial, body.model);
      if (problem !== undefined) {
        throw new HttpProblem(422, "charger-not-eligible", "This charger cannot connect", problem);
      }
      const existing = await chargersWithSerial(db, body.serial);
      if (existing.some((charger) => charger.hostId !== host.id)) {
        throw new HttpProblem(
          409,
          "charger-registered",
          "This charger is registered to another account",
          "Ask the other account holder to remove it, or contact support.",
        );
      }
      const mine = existing.find((charger) => charger.hostId === host.id);
      if (mine !== undefined && mine.status !== "onboarding") {
        throw new HttpProblem(409, "charger-connected", "This charger is already connected");
      }
      const secret = newChargerSecret();
      const details = {
        model: storedModel(body.model),
        connectorType: body.connectorType,
        maxKw: body.maxKw,
        address: body.address,
        location: body.location,
        timezone: body.timezone,
        ocppAuthHash: await hashChargerSecret(secret),
        area: body.area ?? null,
        finish: body.finish ?? null,
      };
      let chargerId: string;
      let chargeboxId: string;
      if (mine === undefined) {
        chargeboxId = newChargeboxId();
        chargerId = await insertCharger(db, {
          hostId: host.id,
          serial: body.serial,
          chargeboxId,
          ...details,
        });
      } else {
        await updateChargerDetails(db, mine.id, details);
        chargerId = mine.id;
        chargeboxId = mine.chargeboxId;
      }
      void reply.header("cache-control", "no-store").code(201);
      return { chargerId, chargeboxId, wssUrl: config.ocppWssUrl, secret };
    },
  );

  typed.get(
    "/hosts/chargers/:id/onboarding",
    {
      onRequest: requireVerifiedPhone,
      schema: {
        summary: "Wait for a charger to connect",
        description:
          "Long-polls until the charger sends its first BootNotification, or `wait` seconds pass (capped by the server), then returns its state. Poll again while `connected` is false.",
        tags: ["hosts"],
        params: chargerParams,
        querystring: chargerOnboardingQuerySchema,
        response: { 200: chargerOnboardingSchema, ...problemResponses(400, 401, 403, 404) },
      },
    },
    async (request) => {
      const { userId } = sessionOf(request);
      const chargerId = request.params.id;
      const read = () => ownedCharger(db, userId, chargerId);
      let charger = await read();
      const waitSeconds = Math.min(
        request.query.wait ?? config.onboardingWaitMaxSeconds,
        config.onboardingWaitMaxSeconds,
      );
      if (charger.status === "onboarding" && waitSeconds > 0) {
        const abort = new AbortController();
        request.raw.once("close", () => {
          abort.abort();
        });
        charger =
          (await waitForCharger(
            deps.chargerEvents,
            chargerId,
            async () => {
              const current = await read();
              return current.status === "onboarding" ? undefined : current;
            },
            { timeoutMs: waitSeconds * 1000, abort: abort.signal },
          )) ?? charger;
      }
      const connected = charger.status !== "onboarding";
      const firmwareSupported = connected ? firmwareAtLeast(charger.firmware) : null;
      return {
        chargerId,
        status: charger.status,
        connected,
        firmware: charger.firmware,
        firmwareSupported,
        maxKw: charger.maxKw,
        notice:
          firmwareSupported === false
            ? `Connected, but the firmware is too old to list. Update it to ${MIN_FIRMWARE} or later.`
            : null,
      };
    },
  );

  typed.get(
    "/hosts/chargers/:id",
    {
      onRequest: requireVerifiedPhone,
      schema: {
        summary: "One of the host's chargers",
        description:
          "The charger as its host manages it: its terms, availability, connection state and what still stops it being listed. Any charger the host does not own is 404.",
        tags: ["hosts"],
        params: chargerParams,
        response: { 200: hostChargerSchema, ...problemResponses(400, 401, 403, 404) },
      },
    },
    async (request) => {
      const { userId } = sessionOf(request);
      await ownedCharger(db, userId, request.params.id);
      return hostChargerView(db, request.params.id, config.fees);
    },
  );

  typed.patch(
    "/hosts/chargers/:id",
    {
      onRequest: requireVerifiedPhone,
      schema: {
        summary: "Set a charger's price, availability and listing",
        description:
          "Changes only the fields sent. `availability` replaces every window; price, kWh cap and instant book apply to every window. Publishing (`acceptingBookings: true`) needs the charger online on firmware 5.794 or later, payouts enabled, tax details given and at least one window, otherwise 409 lists what is missing.",
        tags: ["hosts"],
        params: chargerParams,
        body: chargerSettingsPatchSchema,
        response: { 200: hostChargerSchema, ...problemResponses(400, 401, 403, 404, 409, 422) },
      },
    },
    async (request) => {
      const { userId } = sessionOf(request);
      const chargerId = request.params.id;
      const patch = request.body;
      await inTransaction(db, async (tx) => {
        const charger = await ownedCharger(tx, userId, chargerId, true);
        const rules = await rulesOf(tx, chargerId);
        const current = rules[0];

        let availabilityCount = rules.length;
        if (patch.availability !== undefined) {
          const price = patch.pricePerHourCents ?? current?.pricePerHourCents;
          if (price === undefined && patch.availability.length > 0) {
            throw new HttpProblem(
              422,
              "price-required",
              "Set a price",
              "Send pricePerHourCents with the first availability windows.",
            );
          }
          const kwhCap = patch.kwhCap === undefined ? (current?.kwhCap ?? null) : patch.kwhCap;
          const instantBook = patch.instantBook ?? current?.instantBook ?? false;
          await replaceRules(
            tx,
            chargerId,
            charger.currency,
            patch.availability.map((window) => ({
              weekday: window.weekday,
              startTime: window.start,
              endTime: window.end,
              pricePerHourCents: price ?? 0,
              kwhCap,
              instantBook,
            })),
          );
          availabilityCount = patch.availability.length;
        } else {
          const terms = {
            ...(patch.pricePerHourCents === undefined
              ? {}
              : { pricePerHourCents: patch.pricePerHourCents }),
            ...(patch.kwhCap === undefined ? {} : { kwhCap: patch.kwhCap }),
            ...(patch.instantBook === undefined ? {} : { instantBook: patch.instantBook }),
          };
          if (Object.keys(terms).length > 0 && rules.length > 0) {
            await updateRuleTerms(tx, chargerId, terms);
          }
        }

        const accepting = patch.acceptingBookings ?? charger.acceptingBookings;
        if (accepting && (patch.acceptingBookings === true || patch.availability !== undefined)) {
          const blockers = publishBlockers({
            status: charger.status,
            firmware: charger.firmware,
            payoutStatus: charger.payoutStatus,
            taxDetailsComplete: charger.taxDetailsComplete,
            availabilityCount,
          });
          if (blockers.length > 0) {
            throw new HttpProblem(
              409,
              "cannot-publish",
              "This charger cannot be listed yet",
              blockers.map((blocker) => blocker.message).join(" "),
              { reasons: blockers },
            );
          }
        }
        if (patch.acceptingBookings !== undefined) {
          await setAcceptingBookings(tx, chargerId, patch.acceptingBookings);
        }
        if (patch.area !== undefined || patch.finish !== undefined) {
          await updateChargerLooks(tx, chargerId, {
            ...(patch.area === undefined ? {} : { area: patch.area }),
            ...(patch.finish === undefined ? {} : { finish: patch.finish }),
          });
        }

        const settings = {
          ...(patch.maxSessionsPerDay === undefined
            ? {}
            : { maxSessionsPerDay: patch.maxSessionsPerDay }),
          ...(patch.cancellationCutoffMinutes === undefined
            ? {}
            : { cancellationCutoffMinutes: patch.cancellationCutoffMinutes }),
          ...(patch.nightRateWindow === undefined
            ? {}
            : {
                nightRateStart: patch.nightRateWindow?.start ?? null,
                nightRateEnd: patch.nightRateWindow?.end ?? null,
              }),
        };
        if (Object.keys(settings).length > 0) {
          await updateHostSettings(tx, charger.hostId, settings);
        }
      });
      return hostChargerView(db, chargerId, config.fees);
    },
  );
}
