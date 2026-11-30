import { z } from "zod";

import { checkTin, normalizeCompanyNumber, taxCountrySchema, taxEntityTypeSchema } from "../tax.ts";

const text = (max: number) => z.string().trim().min(1).max(max);
const countryCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, "must be an ISO 3166-1 alpha-2 country code");

const addressSchema = z.object({
  line1: text(200),
  line2: text(200).nullish(),
  city: text(100),
  region: text(100).nullish().describe("County, state or region"),
  postalCode: text(20).nullish().describe("Eircode or postcode"),
  country: countryCode,
});

const taxIdentity = {
  address: addressSchema.describe("Primary address"),
  taxCountry: taxCountrySchema.describe("Country of tax residence"),
  tin: text(32).describe(
    "Tax identification number: a PPSN or tax reference for Ireland, a UTR or National Insurance number for the UK",
  ),
};

/** `PUT /hosts/me/tax-details` body: an individual's or a business's tax identity. */
export const taxDetailsBodySchema = z
  .discriminatedUnion("type", [
    z.object({
      type: z.literal("individual"),
      legalName: text(200).describe("Full legal name"),
      dateOfBirth: z.iso.date().describe("YYYY-MM-DD"),
      ...taxIdentity,
    }),
    z.object({
      type: z.literal("business"),
      companyName: text(200).describe("Registered company name"),
      companyNumber: text(20).describe(
        "Companies Registration Office number (IE) or Companies House number (UK)",
      ),
      ...taxIdentity,
    }),
  ])
  .superRefine((body, context) => {
    const tin = checkTin(body.taxCountry, body.tin);
    if (!tin.valid) context.addIssue({ code: "custom", path: ["tin"], message: tin.message });
    if (
      body.type === "business" &&
      normalizeCompanyNumber(body.taxCountry, body.companyNumber) === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["companyNumber"],
        message:
          body.taxCountry === "IE"
            ? "must be a Companies Registration Office number: up to 6 digits"
            : "must be a Companies House number: 8 digits, or 2 letters and 6 digits",
      });
    }
  });
export type TaxDetailsBody = z.input<typeof taxDetailsBodySchema>;

/** `GET` and `PUT /hosts/me/tax-details`: the TIN masked, the date of birth never returned. */
export const taxDetailsSchema = z
  .object({
    type: taxEntityTypeSchema,
    legalName: z.string().nullable(),
    dateOfBirthOnFile: z
      .boolean()
      .describe("Whether a date of birth is stored; it is never returned"),
    companyName: z.string().nullable(),
    companyNumber: z.string().nullable(),
    address: z.object({
      line1: z.string(),
      line2: z.string().nullable(),
      city: z.string(),
      region: z.string().nullable(),
      postalCode: z.string().nullable(),
      country: z.string(),
    }),
    taxCountry: taxCountrySchema,
    tinMasked: z.string().describe("The TIN with all but its last three characters masked"),
    complete: z.boolean().describe("Payouts can be released once this is true"),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: "TaxDetails" });
export type TaxDetails = z.infer<typeof taxDetailsSchema>;
