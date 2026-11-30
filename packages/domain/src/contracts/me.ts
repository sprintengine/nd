import { z } from "zod";

import { hostPayoutStatusSchema } from "../status.ts";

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
  })
  .meta({ id: "Me" });
export type Me = z.infer<typeof meSchema>;
