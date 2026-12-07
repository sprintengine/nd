import { meSchema, summarizeRating } from "@nd/domain";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";

import { requireUser, sessionOf } from "../auth/session.ts";
import { visibleRatings } from "../data/reviews.ts";
import { findUserWithHost } from "../data/users.ts";
import type { AppDeps } from "../deps.ts";
import { HttpProblem, problemResponses } from "../http/problem.ts";

export function registerMeRoutes(app: FastifyInstance, { database, clock }: AppDeps): void {
  app.withTypeProvider<ZodTypeProvider>().get(
    "/me",
    {
      onRequest: requireUser,
      schema: {
        summary: "The signed-in user",
        tags: ["account"],
        response: { 200: meSchema, ...problemResponses(401) },
      },
    },
    async (request) => {
      const { userId } = sessionOf(request);
      const found = await findUserWithHost(database.db, userId);
      if (found === undefined) throw new HttpProblem(401, "unauthenticated", "Sign in to continue");
      const { user, host } = found;
      const now = clock.now();
      const [asDriver, asHost] = await Promise.all([
        visibleRatings(database.db, [userId], "driver", now),
        host === null ? undefined : visibleRatings(database.db, [userId], "host", now),
      ]);
      const summary = (ratings: typeof asDriver) => {
        const mine = ratings.get(userId);
        return summarizeRating(mine?.average ?? null, mine?.count ?? 0);
      };
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        image: user.image,
        phoneNumber: user.phone,
        phoneVerified: user.phoneVerified,
        isHost: host !== null,
        host:
          host === null
            ? null
            : {
                id: host.id,
                payoutStatus: host.payoutStatus,
                payoutsEnabled: host.payoutStatus === "enabled",
              },
        memberSince: user.createdAt.toISOString(),
        driverRating: summary(asDriver),
        hostRating: asHost === undefined ? null : summary(asHost),
      };
    },
  );
}
