import { receiptSchema } from "@nd/domain";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";

import { requireUser, sessionOf } from "../auth/session.ts";
import { problemResponses } from "../http/problem.ts";
import type { Services } from "../services.ts";
import { loadReceipt } from "../settlement/receipt.ts";

const bookingParams = z.object({ id: z.uuid() });

export function registerReceiptRoutes(app: FastifyInstance, services: Services): void {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    "/bookings/:id/receipt",
    {
      onRequest: requireUser,
      schema: {
        summary: "A booking's receipt",
        description:
          "For the driver or the host, once a booking whose price was held has finished or its session has stopped (409 before). The price of the booked hours was held on the card at booking, then charged after the session (or after a late cancellation or no-show) or released; the receipt shows both (`paymentSummary`, e.g. “Held €12.00 at booking · Charged €12.00 after your session”), any refunds, and the session as evidence of what the charger did: start and stop, kWh delivered (meter start to stop), meter readings and power samples. Nothing is billed by energy or by minutes used. The driver sees their card; the host sees the card fee passed on to them and what they keep.",
        tags: ["bookings"],
        params: bookingParams,
        response: { 200: receiptSchema, ...problemResponses(400, 401, 404, 409) },
      },
    },
    (request) => loadReceipt(services, request.params.id, sessionOf(request).userId),
  );
}
