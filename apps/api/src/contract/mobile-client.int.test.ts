// The contract between the phone app and this API, checked from the app's
// side: the app's own REST client (apps/mobile/src/data/api) sends its
// requests through this app, and parses the answers with the same schemas it
// uses on a phone. A route or a response that drifts from what the app sends
// or expects fails here.
import { randomUUID } from "node:crypto";

import { hosts, users } from "@nd/db";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { type ApiClient, createApiClient } from "../../../mobile/src/data/api/client.ts";
import { ApiError } from "../../../mobile/src/data/api/errors.ts";
import { createHttp, type Fetch } from "../../../mobile/src/data/api/http.ts";
import { type AuthPort, createSession } from "../../../mobile/src/data/api/session.ts";
import { hours, insertListedCharger } from "../../test/fixtures.ts";
import { type Harness, startHarness } from "../../test/harness.ts";

/** The API's address as the app has it; requests go through `inject` instead. */
const API_URL = "https://api.example.com";

const HERE = { lat: 53.3256, lng: -6.2569 };

/** `fetch` for the app's client, answered by `app.inject`. */
function injectFetch(app: FastifyInstance): Fetch {
  return async (url, init) => {
    const { pathname, search } = new URL(url);
    const response = await app.inject({
      method: init.method as "GET" | "POST" | "PATCH",
      url: `${pathname}${search}`,
      headers: init.headers,
      ...(init.body === undefined ? {} : { payload: init.body }),
    });
    return {
      status: response.statusCode,
      headers: {
        get(name) {
          const value = response.headers[name.toLowerCase()];
          if (value === undefined) return null;
          return Array.isArray(value) ? value.join(", ") : String(value);
        },
      },
      text: () => Promise.resolve(response.body),
    };
  };
}

/** Better Auth's client as far as the session reads it: who is signed in, by cookie. */
function authOver(app: FastifyInstance, cookie: string): AuthPort {
  const notUsed = () => Promise.reject(new Error("not used by this test"));
  return {
    async getSession() {
      const response = await app.inject({
        method: "GET",
        url: "/auth/get-session",
        headers: cookie === "" ? {} : { cookie },
      });
      if (response.statusCode !== 200) {
        return { data: null, error: { status: response.statusCode } };
      }
      return { data: response.json(), error: null };
    },
    sendMagicLink: notUsed,
    verifyMagicLink: notUsed,
    signInSocial: notUsed,
    sendPhoneCode: notUsed,
    verifyPhone: notUsed,
    signOut: notUsed,
    cookie: () => Promise.resolve(cookie),
    storeSetCookie: () => Promise.resolve(),
    clearCookie: () => Promise.resolve(),
  };
}

/** The app's client, signed in with `cookie` ("" for nobody). */
function appClient(app: FastifyInstance, cookie: string): ApiClient {
  const session = createSession(authOver(app, cookie));
  return createApiClient({
    session,
    http: createHttp({
      baseUrl: API_URL,
      fetch: injectFetch(app),
      cookie: () => session.cookie(),
      onUnauthorized: () => {
        session.expired();
      },
      retries: 0,
    }),
    realtime: () => ({ start: () => undefined, stop: () => undefined }),
  });
}

/** 22:00 UTC two nights from now: inside the test charger's 20:00–08:00 window. */
function nightAfterNext(): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 2);
  date.setUTCHours(22, 0, 0, 0);
  return date;
}

let h: Harness;
let driver: ApiClient;
let host: ApiClient;
let chargerId: string;

beforeAll(async () => {
  h = await startHarness();
  const driverCookie = await h.user("orla@example.com", "+353861230201");
  const hostCookie = await h.user("dara.quinn@example.com", "+353861230202");
  driver = appClient(h.app, driverCookie);
  host = appClient(h.app, hostCookie);

  // The driver has saved a card (in the app, Stripe's SDK confirms the SetupIntent).
  const setup = await h.app.inject({
    method: "POST",
    url: "/me/payment-methods/setup-intent",
    headers: { cookie: driverCookie },
    payload: {},
  });
  expect(setup.statusCode, setup.body).toBe(200);
  const [withCustomer] = await h.database.db
    .select({ customerId: users.stripeCustomerId })
    .from(users)
    .where(eq(users.email, "orla@example.com"));
  h.stripeMock.saveCard(withCustomer?.customerId ?? "", "pm_card_orla");

  // A listed charger, moved to the signed-in host, who can take payments.
  const listed = await insertListedCharger(h.database.db, { lat: 53.326, lng: -6.257 });
  chargerId = listed.chargerId;
  const [hostUser] = await h.database.db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, "dara.quinn@example.com"));
  if (hostUser === undefined) throw new Error("no host user");
  await h.database.db.update(users).set({ name: "Dara Quinn" }).where(eq(users.id, hostUser.id));
  await h.database.db
    .update(hosts)
    .set({ userId: hostUser.id, stripeAccountId: "acct_host_1", taxDetailsComplete: true })
    .where(eq(hosts.userId, listed.hostUserId));
});

afterAll(async () => {
  await h.close();
});

describe("the phone app's client against the API", () => {
  it("knows who is signed in, from the session cookie", async () => {
    await expect(driver.auth.refresh()).resolves.toMatchObject({
      status: "signed-in",
      user: { email: "orla@example.com", phoneVerified: true },
    });
    const me = await driver.me();
    expect(me).toMatchObject({ email: "orla@example.com", isHost: false, phoneVerified: true });
    expect(Date.parse(me.memberSince)).toBeLessThanOrEqual(Date.now());
    expect((await driver.savedCards()).cards.map((card) => card.id)).toEqual(["pm_card_orla"]);
    await expect(driver.pendingReviews()).resolves.toEqual({ pending: [] });
  });

  it("searches, reads a listing, books, and follows the booking", async () => {
    const start = nightAfterNext();
    const end = hours(start, 4);

    const results = await driver.searchChargers({
      ...HERE,
      from: start.toISOString(),
      to: end.toISOString(),
    });
    const found = results.find((result) => result.id === chargerId);
    expect(found).toMatchObject({ hostFirstName: "Dara", area: "Ranelagh", finish: "white" });
    // Before a booking, nothing names the host's street or surname.
    expect(JSON.stringify(found)).not.toMatch(/Quinn|Test Lane/);

    const listing = await driver.charger(chargerId);
    expect(listing).toMatchObject({ id: chargerId, addressVisible: false, address: null });
    expect(listing.host.ratingCounts).toEqual([0, 0, 0, 0, 0]);
    expect(listing.slots.length).toBeGreaterThan(0);
    await expect(driver.chargerReviews(chargerId)).resolves.toMatchObject({ reviews: [] });

    const created = await driver.createBooking({
      chargerId,
      from: start.toISOString(),
      to: end.toISOString(),
      vehiclePlate: "251-d-1234",
    });
    expect(created).toMatchObject({
      status: "confirmed",
      role: "driver",
      hostFirstName: "Dara",
      paymentAction: null,
      arrivedAt: null,
      kwh: null,
    });

    await expect(driver.booking(created.id)).resolves.toMatchObject({ id: created.id });
    expect((await driver.myBookings()).map((booking) => booking.id)).toContain(created.id);
    await expect(driver.session(created.id)).resolves.toMatchObject({
      bookingId: created.id,
      sessionId: null,
      kwh: null,
    });
    // Booked: now the address shows.
    await expect(driver.charger(chargerId)).resolves.toMatchObject({
      addressVisible: true,
      address: "1 Test Lane, Dublin",
    });

    // The host sees it on their side.
    expect((await host.hostBookings()).map((booking) => booking.id)).toContain(created.id);
    const dashboard = await host.hostDashboard();
    expect(dashboard.chargers.map((charger) => charger.id)).toContain(chargerId);
    await expect(host.hostCharger(chargerId)).resolves.toMatchObject({
      id: chargerId,
      area: "Ranelagh",
      cancellationCutoffMinutes: expect.any(Number) as unknown,
    });
    await expect(
      host.updateCharger(chargerId, { cancellationCutoffMinutes: 60, finish: "black" }),
    ).resolves.toMatchObject({ cancellationCutoffMinutes: 60, finish: "black" });

    const cancelled = await driver.cancelBooking(created.id);
    expect(cancelled).toMatchObject({ id: created.id, status: "cancelled" });
  });

  it("turns the API's problems into ApiErrors with their codes and request ids", async () => {
    const error: unknown = await driver.booking(randomUUID()).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      kind: "problem",
      code: "booking-not-found",
      status: 404,
      requestId: expect.stringMatching(/^app-/) as unknown,
    });

    const nobody = appClient(h.app, "");
    await expect(nobody.auth.refresh()).resolves.toEqual({ status: "signed-out" });
    await expect(nobody.me()).rejects.toMatchObject({ code: "unauthenticated", status: 401 });
  });
});
