import { z } from "zod";

/** The body of every error response the API sends (RFC 9457, `application/problem+json`). */
export const problemSchema = z
  .object({
    type: z.string().describe("URI naming the kind of problem: `urn:nd:problem:<code>`"),
    code: z.string().describe("Stable, machine-readable problem code"),
    title: z.string(),
    status: z.number().int(),
    detail: z.string().optional(),
    instance: z.string().describe("Path of the request that failed"),
    requestId: z.string(),
    errors: z
      .array(z.object({ path: z.string(), message: z.string() }))
      .optional()
      .describe("Each invalid input, for validation errors"),
    reasons: z
      .array(z.object({ code: z.string(), message: z.string() }))
      .optional()
      .describe("Each unmet condition, when an action is not allowed yet"),
  })
  .meta({ id: "Problem" });
export type Problem = z.infer<typeof problemSchema>;
