import { z } from "zod";

import { ratingSummaryFields } from "../reviews.ts";
import { hostPayoutStatusSchema } from "../status.ts";

/** A person's rating on one side: visible reviews only, no average below three. */
const ownRatingSchema = z.object(ratingSummaryFields);

/** `GET /me`: the signed-in user. */
export const meSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    emailVerified: z.boolean(),
    image: z.string().nullable(),
    phoneNumber: z.string().nullable(),
    phoneVerified: z.boolean().describe("Booking and hosting need a verified phone number"),
    isHost: z.boolean(),
    host: z
      .object({
        id: z.string(),
        payoutStatus: hostPayoutStatusSchema,
        payoutsEnabled: z.boolean(),
      })
      .nullable(),
    memberSince: z.iso.datetime().describe("When the account was created"),
    driverRating: ownRatingSchema.describe("What hosts said about the user as a driver"),
    hostRating: ownRatingSchema
      .nullable()
      .describe("What drivers said about the user as a host; null when not a host"),
  })
  .meta({ id: "Me" });
export type Me = z.infer<typeof meSchema>;
