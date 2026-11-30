import { z } from "zod";

/** `POST /me/delete` (202): when the account will be anonymised. */
export const accountDeletionScheduledSchema = z
  .object({
    deletionDueAt: z.iso
      .datetime()
      .describe("When the account is anonymised, unless the deletion is undone first"),
  })
  .meta({ id: "AccountDeletionScheduled" });
export type AccountDeletionScheduled = z.infer<typeof accountDeletionScheduledSchema>;

/** `POST /me/delete/cancel` body: the token from the undo link in the deletion email. */
export const cancelAccountDeletionBodySchema = z.object({
  token: z.string().min(20).max(200).describe("The token from the undo link in the deletion email"),
});
export type CancelAccountDeletionBody = z.input<typeof cancelAccountDeletionBodySchema>;
