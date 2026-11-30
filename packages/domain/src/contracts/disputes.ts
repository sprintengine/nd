import { z } from "zod";

/** `POST /bookings/:id/dispute` body. */
export const disputeBodySchema = z.object({
  reason: z.string().trim().min(1).max(200),
  details: z.string().trim().min(1).max(2000).optional(),
});
export type DisputeBody = z.input<typeof disputeBodySchema>;

/** `POST /bookings/:id/dispute` (201). */
export const disputeCreatedSchema = z.object({ bookingId: z.uuid(), disputeId: z.uuid() });
export type DisputeCreated = z.infer<typeof disputeCreatedSchema>;
