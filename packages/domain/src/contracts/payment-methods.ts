import { z } from "zod";

/** `POST /me/payment-methods/setup-intent`: a SetupIntent to save a card with. */
export const cardSetupSchema = z
  .object({
    setupIntentId: z.string(),
    clientSecret: z
      .string()
      .describe("Confirm it with Stripe's SDK in the app; the card never reaches this API"),
  })
  .meta({ id: "CardSetup" });
export type CardSetup = z.infer<typeof cardSetupSchema>;

/** A saved card: brand, last four digits and expiry only. */
export const savedCardSchema = z
  .object({
    id: z.string().describe("Stripe payment method id (pm_…)"),
    brand: z.string(),
    last4: z.string(),
    expMonth: z.number().int(),
    expYear: z.number().int(),
    isDefault: z.boolean(),
  })
  .meta({ id: "SavedCard" });
export type SavedCard = z.infer<typeof savedCardSchema>;

/** `GET /me/payment-methods` and `POST /me/payment-methods/default`. */
export const savedCardsSchema = z
  .object({ cards: z.array(savedCardSchema), defaultPaymentMethodId: z.string().nullable() })
  .meta({ id: "SavedCards" });
export type SavedCards = z.infer<typeof savedCardsSchema>;

/** `POST /me/payment-methods/default` body. */
export const defaultCardBodySchema = z.object({
  paymentMethodId: z.string().regex(/^pm_[A-Za-z0-9_]+$/),
});
export type DefaultCardBody = z.input<typeof defaultCardBodySchema>;
