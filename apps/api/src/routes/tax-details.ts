import {
  checkTin,
  maskTin,
  normalizeCompanyNumber,
  taxCountrySchema,
  taxDetailsBodySchema,
  taxDetailsSchema,
} from "@nd/domain";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";

import { requireVerifiedPhone, sessionOf } from "../auth/session.ts";
import { findHost } from "../data/hosts.ts";
import { findTaxDetails, saveTaxDetails, type StoredTaxDetails } from "../data/tax-details.ts";
import type { AppDeps } from "../deps.ts";
import { HttpProblem, problemResponses } from "../http/problem.ts";

/** Hosts must be adults; anything older than this is a typo. */
const MIN_AGE_YEARS = 18;
const MAX_AGE_YEARS = 120;

function ageOn(dateOfBirth: string, today: Date): number | undefined {
  const [year, month, day] = dateOfBirth.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return undefined;
  const birth = new Date(Date.UTC(year, month - 1, day));
  if (birth.getUTCMonth() !== month - 1 || birth.getUTCDate() !== day) return undefined;
  let age = today.getUTCFullYear() - year;
  const birthdayPassed =
    today.getUTCMonth() > month - 1 ||
    (today.getUTCMonth() === month - 1 && today.getUTCDate() >= day);
  if (!birthdayPassed) age -= 1;
  return age;
}

function view(row: StoredTaxDetails) {
  return {
    type: row.entityType,
    legalName: row.legalName,
    dateOfBirthOnFile: row.entityType === "individual",
    companyName: row.companyName,
    companyNumber: row.companyNumber,
    address: {
      line1: row.addressLine1,
      line2: row.addressLine2,
      city: row.city,
      region: row.region,
      postalCode: row.postalCode,
      country: row.addressCountry,
    },
    taxCountry: taxCountrySchema.parse(row.taxCountry),
    tinMasked: row.tinMasked,
    complete: true,
    updatedAt: row.updatedAt.toISOString(),
  };
}

const notFound = () =>
  new HttpProblem(
    404,
    "tax-details-not-found",
    "No tax details yet",
    "Add them with PUT /hosts/me/tax-details before you publish a listing.",
  );

export function registerTaxDetailRoutes(app: FastifyInstance, deps: AppDeps): void {
  const { database, config, clock } = deps;
  const db = database.db;
  const typed = app.withTypeProvider<ZodTypeProvider>();

  const hostOf = async (userId: string) => {
    const host = await findHost(db, userId);
    if (host === undefined) {
      throw new HttpProblem(403, "host-required", "Become a host first", "Call POST /hosts first.");
    }
    return host;
  };

  typed.get(
    "/hosts/me/tax-details",
    {
      onRequest: requireVerifiedPhone,
      schema: {
        summary: "Your tax details",
        description:
          "The tax details platform reporting needs. The TIN is masked to its last three characters and the date of birth is never returned.",
        tags: ["hosts"],
        response: { 200: taxDetailsSchema, ...problemResponses(401, 403, 404) },
      },
    },
    async (request, reply) => {
      const host = await hostOf(sessionOf(request).userId);
      const row = await findTaxDetails(db, host.id);
      if (row === undefined) throw notFound();
      void reply.header("cache-control", "no-store");
      return view(row);
    },
  );

  typed.put(
    "/hosts/me/tax-details",
    {
      onRequest: requireVerifiedPhone,
      schema: {
        summary: "Set your tax details",
        description:
          "Stores the legal identity and tax identification number that EU (DAC7) and UK platform reporting need, and marks the host's tax details complete: a listing cannot be published without them. The TIN is checked against its country's format (a PPSN with its check letter for Ireland; a 10-digit UTR or a National Insurance number for the UK). The TIN and date of birth are encrypted at rest. Replaces any earlier details.",
        tags: ["hosts"],
        body: taxDetailsBodySchema,
        response: { 200: taxDetailsSchema, ...problemResponses(400, 401, 403, 503) },
      },
    },
    async (request, reply) => {
      const host = await hostOf(sessionOf(request).userId);
      const keyring = config.taxKeys;
      if (keyring === undefined) {
        throw new HttpProblem(
          503,
          "tax-details-unavailable",
          "Tax details cannot be saved right now",
          "The server has no encryption key for tax details.",
        );
      }
      const body = request.body;
      if (body.type === "individual") {
        const age = ageOn(body.dateOfBirth, clock.now());
        if (age === undefined || age < MIN_AGE_YEARS || age > MAX_AGE_YEARS) {
          throw new HttpProblem(400, "invalid-request", "The request is not valid", undefined, {
            errors: [
              {
                path: "body.dateOfBirth",
                message: `must be a real date; hosts must be at least ${String(MIN_AGE_YEARS)}`,
              },
            ],
          });
        }
      }
      // The schema has checked both; normalize for storage.
      const tin = checkTin(body.taxCountry, body.tin);
      const normalizedTin = tin.valid ? tin.normalized : body.tin;
      await saveTaxDetails(db, keyring, host.id, {
        entityType: body.type,
        legalName: body.type === "individual" ? body.legalName : null,
        dateOfBirth: body.type === "individual" ? body.dateOfBirth : null,
        companyName: body.type === "business" ? body.companyName : null,
        companyNumber:
          body.type === "business"
            ? (normalizeCompanyNumber(body.taxCountry, body.companyNumber) ?? body.companyNumber)
            : null,
        addressLine1: body.address.line1,
        addressLine2: body.address.line2 ?? null,
        city: body.address.city,
        region: body.address.region ?? null,
        postalCode: body.address.postalCode ?? null,
        addressCountry: body.address.country,
        taxCountry: body.taxCountry,
        tin: normalizedTin,
        tinMasked: maskTin(normalizedTin),
      });
      const row = await findTaxDetails(db, host.id);
      if (row === undefined) throw notFound();
      void reply.header("cache-control", "no-store");
      return view(row);
    },
  );
}
