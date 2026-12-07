# Architecture decision records

Short records of decisions that shape the system: the context, what was decided and what follows from it. Add a new numbered file for a new decision; to change one, add a record that supersedes it and update the old record's status.

| ADR                                                | Decision                                                                     | Status                     |
| -------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------- |
| [0001](0001-stack.md)                              | TypeScript on Node.js 26 with Fastify, Drizzle, Zod and Postgres             | Accepted                   |
| [0002](0002-single-gateway-and-postgres-notify.md) | Two deployables, a single OCPP gateway, Postgres NOTIFY                      | Accepted                   |
| [0003](0003-payments-flow.md)                      | Stripe Connect Express with separate charges and transfers                   | Superseded by 0005         |
| [0004](0004-hosting-portability.md)                | Docker images and env config; reference deployment on a VM behind Cloudflare | Accepted                   |
| [0005](0005-pay-upfront.md)                        | Pay upfront with destination charges; card fee passed on to the host         | Superseded in part by 0006 |
| [0006](0006-hold-then-charge.md)                   | Hold the price at booking, charge it after the session                       | Accepted                   |
| [0007](0007-two-way-reviews.md)                    | Two-way, double-blind reviews; ratings shown from three reviews              | Accepted                   |
| [0008](0008-one-expo-app.md)                       | One cross-platform Expo app for drivers and hosts                            | Superseded in part by 0009 |
| [0009](0009-maplibre-maps.md)                      | MapLibre with open vector tiles on iOS, Android and the web                  | Accepted                   |
