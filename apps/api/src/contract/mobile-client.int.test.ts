// The contract between the phone app and this API, checked from the app's
// side. The app's own REST client (apps/mobile/src/data/api) sends its
// requests through this app and parses the answers with the same schemas that
// it uses on a phone, so a route or a response that drifts from what the app
// sends or expects fails here.
//
// It covers the session and /me, search and listings, booking and
// cancelling, a host approving and declining requests, the night of a booking
// (arriving, starting, the live session and stopping), the receipt, reviews
// and reporting one, the host's settings and emergency stop, connecting a
// charger, and how problems and a 401 reach the app. The charger's side is
// written to the database as the OCPP gateway would write it.
//
// It does not cover how the session is stored on the phone (the keychain and
// Better Auth's Expo client), the headers that the realtime socket sends, or
// the socket itself; the app's unit tests and the API's realtime tests do.
import { randomInt, randomUUID } from "node:crypto";

import { bookings, chargers, hosts, sessions, users } from "@nd/db";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { type ApiClient, createApiClient } from "../../../mobile/src/data/api/client.ts";
import { ApiError } from "../../../mobile/src/data/api/errors.ts";
import { createHttp, type Fetch } from "../../../mobile/src/data/api/http.ts";
import {
  type AuthPort,
  createSession,
  SIGNED_IN_PATH,
  SignInError,
} from "../../../mobile/src/data/api/session.ts";
import { scriptedChargerControl } from "../../test/fakes.ts";
import { hours, insertListedCharger } from "../../test/fixtures.ts";
import { type Harness, startHarness } from "../../test/harness.ts";
import { magicLinkPath } from "../../test/http.ts";

/** The API's address as the app has it; requests go through `inject` instead. */
const API_URL = "https://api.example.com";

const HERE = { lat: 53.3256, lng: -6.2569 };
const MINUTE = 60_000;

/** A clock the tests move to the night of a booking; it starts at the real time. */
const clock = {
  current: new Date(),
  now() {
    return this.current;
  },
};

/** The charger answers every command with Accepted. */
const control = scriptedChargerControl();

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
  let kept = "";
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
    // As Better Auth's Expo client sends it: the app's scheme in expo-origin,
    // and a link on that scheme to come back to.
    async sendMagicLink(email, nonce) {
      const back = `nightdock://${SIGNED_IN_PATH}?n=${nonce}`;
      const response = await app.inject({
        method: "POST",
        url: "/auth/sign-in/magic-link",
        headers: { "expo-origin": "nightdock://" },
        payload: { email, callbackURL: back, errorCallbackURL: back },
      });
      if (response.statusCode !== 200) {
        return { data: null, error: { status: response.statusCode } };
      }
      return { data: response.json(), error: null };
    },
    newNonce: () => randomUUID(),
    keepNonce(nonce) {
      kept = nonce;
      return Promise.resolve();
    },
    keptNonce: () => Promise.resolve(kept),
    signOut: () => Promise.reject(new Error("not used by this test")),
    cookie: () => Promise.resolve(cookie),
    // The keychain, as far as this test needs it: the cookies' names and values.
    storeSetCookie(header) {
      cookie = header
        .split(/,(?=\s*[^;,=\s]+=)/)
        .map((one) => one.trim().split(";")[0] ?? "")
        .join("; ");
      return Promise.resolve();
    },
    forget: () => Promise.resolve(),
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

/** 22:00 UTC `days` days from now: inside the test charger's 20:00–08:00 window. */
function nightIn(days: number): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(22, 0, 0, 0);
  return date;
}

/** The charger starts the transaction that the API asked for, as the gateway records it. */
async function chargerStarts(bookingId: string, sessionId: string, transactionId: number) {
  await h.database.db
    .update(sessions)
    .set({
      status: "charging",
      ocppTransactionId: transactionId,
      meterStartWh: 10_000,
      startedAt: clock.now(),
    })
    .where(eq(sessions.id, sessionId));
  await h.database.db.update(bookings).set({ status: "active" }).where(eq(bookings.id, bookingId));
}

/** The charger reports the transaction stopped, as the gateway records it. */
async function chargerStops(bookingId: string, sessionId: string) {
  await h.database.db
    .update(sessions)
    .set({
      status: "stopped",
      meterStopWh: 12_500,
      kwh: 2.5,
      stoppedAt: clock.now(),
      stopReason: "Remote",
    })
    .where(eq(sessions.id, sessionId));
  await h.database.db
    .update(bookings)
    .set({ status: "completed" })
    .where(eq(bookings.id, bookingId));
}

/** Books four hours from `start` as the driver. */
function book(start: Date) {
  return driver.createBooking({
    chargerId,
    from: start.toISOString(),
    to: hours(start, 4).toISOString(),
    vehiclePlate: "251-d-1234",
  });
}

let h: Harness;
let driver: ApiClient;
let host: ApiClient;
let chargerId: string;

beforeAll(async () => {
  h = await startHarness({ clock, chargerControl: control.control });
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
    .set({
      userId: hostUser.id,
      stripeAccountId: "acct_host_1",
      taxDetailsComplete: true,
      // Room for every booking that these tests make on one night.
      maxSessionsPerDay: 10,
    })
    .where(eq(hosts.userId, listed.hostUserId));
});

beforeEach(() => {
  clock.current = new Date();
  control.reset();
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

  it("signs in with the link in an email, and refuses the same link a second time", async () => {
    const email = "ciara@example.com";
    const client = appClient(h.app, "");
    await expect(client.auth.refresh()).resolves.toEqual({ status: "signed-out" });
    await client.auth.sendLink(email);

    // Opening the emailed link sends the browser into the app, with the session on the link.
    const link = magicLinkPath(h.mail.emails, email);
    const opened = await h.app.inject({ method: "GET", url: link });
    expect(opened.statusCode).toBe(302);
    const state = await client.auth.openedLink(String(opened.headers.location));
    expect(state).toMatchObject({ status: "signed-in", user: { email } });
    await expect(client.me()).resolves.toMatchObject({ email });

    // The link works once: a second sign-in with a fresh nonce still cannot reuse it.
    const again = await h.app.inject({ method: "GET", url: link });
    await expect(client.auth.openedLink(String(again.headers.location))).rejects.toBeInstanceOf(
      SignInError,
    );

    // A link that another phone asked for is refused, although the API signed it in.
    const other = appClient(h.app, "");
    await other.auth.sendLink(email);
    const theirs = await h.app.inject({ method: "GET", url: magicLinkPath(h.mail.emails, email) });
    await expect(client.auth.openedLink(String(theirs.headers.location))).rejects.toMatchObject({
      code: "link-not-asked-for",
    });
  });

  it("searches, reads a listing, books, and follows the booking", async () => {
    const start = nightIn(2);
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

  it("lets the host approve one request and decline another", async () => {
    await host.updateCharger(chargerId, { instantBook: false });
    try {
      // Nights that no other booking in this file holds.
      const approved = await book(nightIn(3));
      const declined = await book(nightIn(2));
      expect(approved).toMatchObject({ status: "requested", paymentAction: null });
      const waiting = (await host.hostBookings()).filter((b) => b.status === "requested");
      expect(waiting.map((b) => b.id)).toEqual(expect.arrayContaining([approved.id, declined.id]));

      await expect(host.approve(approved.id)).resolves.toMatchObject({
        id: approved.id,
        role: "host",
        status: "confirmed",
      });
      await expect(host.decline(declined.id)).resolves.toMatchObject({
        id: declined.id,
        status: "cancelled",
        cancelledBy: "host",
      });
      await expect(driver.booking(declined.id)).resolves.toMatchObject({
        status: "cancelled",
        payment: { status: "cancelled" },
      });
    } finally {
      await host.updateCharger(chargerId, { instantBook: true });
    }
  });

  it("arrives, starts, follows the session, stops, and reads the receipt; both sides review", async () => {
    const start = nightIn(1);
    const booked = await book(start);
    // Ten minutes into the slot.
    clock.current = new Date(start.getTime() + 10 * MINUTE);

    const arrival = await driver.arrive(booked.id);
    expect(arrival.booking).toMatchObject({ id: booked.id, status: "arrived" });
    const starting = await driver.startCharging(booked.id);
    expect(starting).toMatchObject({ bookingId: booked.id, status: "starting" });
    expect(control.callsTo("remoteStart")).toHaveLength(1);

    const sessionId = starting.sessionId ?? "";
    await chargerStarts(booked.id, sessionId, randomInt(1_000, 1_000_000));
    await expect(driver.session(booked.id)).resolves.toMatchObject({
      sessionId,
      status: "charging",
    });
    await expect(host.session(booked.id)).resolves.toMatchObject({ status: "charging" });

    await expect(driver.stopCharging(booked.id)).resolves.toMatchObject({ bookingId: booked.id });
    expect(control.callsTo("remoteStop")).toHaveLength(1);
    await chargerStops(booked.id, sessionId);

    const receipt = await driver.receipt(booked.id);
    expect(receipt).toMatchObject({ bookingId: booked.id, role: "driver", canReview: true });
    await expect(host.receipt(booked.id)).resolves.toMatchObject({ role: "host" });

    const aboutHost = await driver.review(booked.id, { rating: 5, comment: "Easy to find" });
    expect(aboutHost).toMatchObject({ side: "driver", rating: 5, comment: "Easy to find" });
    await expect(host.review(booked.id, { rating: 4 })).resolves.toMatchObject({
      side: "host",
      rating: 4,
    });
    // Both have reviewed, so the host sees the review of them and may report it.
    await expect(
      host.reportReview(aboutHost.id, { reason: "not_about_this_booking" }),
    ).resolves.toBeUndefined();
  });

  it("lets the host stop a booking that is charging on their charger", async () => {
    const start = nightIn(4);
    const booked = await book(start);
    clock.current = new Date(start.getTime() + 10 * MINUTE);
    await driver.arrive(booked.id);
    const starting = await driver.startCharging(booked.id);
    await chargerStarts(booked.id, starting.sessionId ?? "", randomInt(1_000, 1_000_000));

    await expect(host.emergencyStop(chargerId)).resolves.toEqual({
      chargerId,
      bookingId: booked.id,
    });
    expect(control.callsTo("remoteStop")).toHaveLength(1);
  });

  it("connects a charger: its credentials, then whether it has connected", async () => {
    const credentials = await host.createCharger({
      serial: `2${String(randomInt(1_000_000, 10_000_000))}`,
      connectorType: "tethered",
      address: "9 Test Lane, Dublin",
      location: { lat: 53.327, lng: -6.258 },
      area: "Ranelagh",
    });
    expect(credentials.wssUrl).toMatch(/^wss:\/\//);
    expect(credentials.secret).not.toBe("");
    await expect(host.chargerOnboarding(credentials.chargerId, 0)).resolves.toMatchObject({
      chargerId: credentials.chargerId,
      status: "onboarding",
      connected: false,
    });

    // The charger's first BootNotification, as the gateway records it.
    await h.database.db
      .update(chargers)
      .set({ status: "online", firmware: "5.794" })
      .where(eq(chargers.id, credentials.chargerId));
    await expect(host.chargerOnboarding(credentials.chargerId, 0)).resolves.toMatchObject({
      connected: true,
      firmwareSupported: true,
    });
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
