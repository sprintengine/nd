import type { ServerMessage } from "@nd/domain";
import { describe, expect, it, vi } from "vitest";

import { createMockClient } from "../mock/client.ts";
import { HOST_CHARGER } from "../mock/fixtures.ts";
import { type ApiClientDeps, createApiClient } from "./client.ts";
import { ApiError } from "./errors.ts";
import { fakeFetch, type FakeReply, type SentRequest } from "./fake.ts";
import { createHttp } from "./http.ts";
import type { Realtime } from "./realtime.ts";
import { type AuthPort, createSession } from "./session.ts";

const BASE = "https://api.example.com";

// Real contract objects, from the mock client, for the fake API to answer with.
const mock = createMockClient({ scenario: "booked" });
const ME = await mock.me();
const BOOKINGS = await mock.myBookings();
const BOOKING = BOOKINGS[0];
if (BOOKING === undefined) throw new Error("the booked scenario has a booking");
const SESSION = await mock.session(BOOKING.id);
const LISTING = await mock.charger(BOOKING.chargerId);
const host = createMockClient({ scenario: "host" });
const HOST_VIEW = await host.hostCharger(HOST_CHARGER.id);
const DASHBOARD = await host.hostDashboard();

type Route = (request: SentRequest) => FakeReply;

function setup(routes: Record<string, Route | FakeReply>) {
  const fake = fakeFetch((request) => {
    const path = request.url.slice(BASE.length).split("?")[0] ?? "";
    const route = routes[`${request.method} ${path}`];
    if (route === undefined) return { status: 599, text: `no route ${request.method} ${path}` };
    return typeof route === "function" ? route(request) : route;
  });
  const auth: AuthPort = {
    getSession: () =>
      Promise.resolve({
        data: { user: { id: "u", email: "a@example.com", name: "Aoife" } },
        error: null,
      }),
    sendMagicLink: () => Promise.resolve({ data: {}, error: null }),
    newNonce: () => "nonce",
    keepNonce: () => Promise.resolve(),
    keptNonce: () => Promise.resolve(""),
    signOut: vi.fn(() => Promise.resolve({ data: {}, error: null })),
    cookie: () => Promise.resolve("better-auth.session_token=abc"),
    storeSetCookie: () => Promise.resolve(),
    forget: vi.fn(() => Promise.resolve()),
  };
  const session = createSession(auth);
  const realtime: Realtime = { start: vi.fn(), stop: vi.fn() };
  let handlers: Parameters<ApiClientDeps["realtime"]>[0] | undefined;
  const client = createApiClient({
    session,
    http: createHttp({
      baseUrl: BASE,
      fetch: fake.fetch,
      cookie: () => session.cookie(),
      onUnauthorized: () => {
        session.expired();
      },
      retries: 0,
    }),
    realtime: (given) => {
      handlers = given;
      return realtime;
    },
    now: () => new Date("2027-01-11T12:00:00.000Z"),
  });
  if (handlers === undefined) throw new Error("realtime not created");
  return { client, sent: fake.sent, session, auth, realtime, socket: handlers };
}

describe("createApiClient", () => {
  it("is the API client, on the device's own clock unless told otherwise", () => {
    const { client } = setup({});
    expect(client.kind).toBe("api");
    expect(client.now().toISOString()).toBe("2027-01-11T12:00:00.000Z");
    const plain = createApiClient({
      session: createSession({} as AuthPort),
      http: { request: vi.fn() },
      realtime: () => ({ start: vi.fn(), stop: vi.fn() }),
    });
    expect(Math.abs(plain.now().getTime() - Date.now())).toBeLessThan(1000);
  });

  it("reads the person, their cards and their reviews to write", async () => {
    const { client, sent } = setup({
      "GET /me": { body: ME },
      "GET /me/payment-methods": { body: await mock.savedCards() },
      "GET /me/reviews/pending": { body: await mock.pendingReviews() },
    });
    await expect(client.me()).resolves.toEqual(ME);
    await client.savedCards();
    await client.pendingReviews();
    expect(sent.map((request) => request.url)).toEqual([
      `${BASE}/me`,
      `${BASE}/me/payment-methods`,
      `${BASE}/me/reviews/pending`,
    ]);
  });

  it("searches with the query, and returns the results", async () => {
    const results = await mock.searchChargers({
      lat: 53.3,
      lng: -6.2,
      from: BOOKING.start,
      to: BOOKING.end,
    });
    const { client, sent } = setup({ "GET /chargers": { body: { results } } });
    await expect(
      client.searchChargers({ lat: 53.3256, lng: -6.2569, from: BOOKING.start, to: BOOKING.end }),
    ).resolves.toEqual(results);
    const url = new URL(sent[0]?.url ?? "");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      lat: "53.3256",
      lng: "-6.2569",
      from: BOOKING.start,
      to: BOOKING.end,
    });
  });

  it("reads a listing and its reviews, and reports a review", async () => {
    const { client, sent } = setup({
      [`GET /chargers/${LISTING.id}`]: { body: LISTING },
      [`GET /chargers/${LISTING.id}/reviews`]: { body: await mock.chargerReviews(LISTING.id) },
      "POST /reviews/r-1/report": {
        status: 201,
        body: { reportId: "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d" },
      },
    });
    await expect(client.charger(LISTING.id)).resolves.toEqual(LISTING);
    await client.chargerReviews(LISTING.id);
    await expect(client.reportReview("r-1", { reason: "offensive" })).resolves.toBeUndefined();
    expect(sent[2]?.body).toEqual({ reason: "offensive" });
  });

  it("books, and announces the change", async () => {
    const { client, sent } = setup({
      "POST /bookings": { status: 201, body: { ...BOOKING, paymentAction: null } },
    });
    const changed = vi.fn();
    client.onChange(changed);
    const body = {
      chargerId: BOOKING.chargerId,
      from: BOOKING.start,
      to: BOOKING.end,
      vehiclePlate: "231-D-12345",
    };
    await expect(client.createBooking(body)).resolves.toMatchObject({ id: BOOKING.id });
    expect(sent[0]?.body).toEqual(body);
    expect(changed).toHaveBeenCalledOnce();
  });

  it("fails plainly when the bank wants the driver to confirm the payment", async () => {
    const { client } = setup({
      "POST /bookings": {
        status: 201,
        body: { ...BOOKING, paymentAction: { clientSecret: "pi_secret" } },
      },
    });
    const error: unknown = await client
      .createBooking({
        chargerId: BOOKING.chargerId,
        from: BOOKING.start,
        to: BOOKING.end,
        vehiclePlate: "231-D-12345",
      })
      .catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      kind: "not-available-yet",
      code: "not-available-yet:card-authentication",
    });
  });

  it("lists the driver's and the host's bookings, soonest first", async () => {
    const later = {
      ...BOOKING,
      id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
      start: "2027-02-01T23:00:00.000Z",
    };
    const sooner = {
      ...BOOKING,
      id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
      start: "2027-01-12T23:00:00.000Z",
    };
    const { client, sent } = setup({
      "GET /bookings": { body: { bookings: [later, sooner] } },
      "GET /hosts/bookings": { body: { bookings: [later, sooner] } },
    });
    expect((await client.myBookings()).map((b) => b.id)).toEqual([sooner.id, later.id]);
    expect((await client.hostBookings()).map((b) => b.id)).toEqual([sooner.id, later.id]);
    expect(sent.map((request) => request.url)).toEqual([
      `${BASE}/bookings?limit=200`,
      `${BASE}/hosts/bookings?limit=200`,
    ]);
  });

  it("sends each step of a booking to its route", async () => {
    const id = BOOKING.id;
    const { client, sent } = setup({
      [`GET /bookings/${id}`]: { body: BOOKING },
      [`POST /bookings/${id}/cancel`]: { body: BOOKING },
      [`POST /bookings/${id}/arrive`]: {
        body: {
          booking: BOOKING,
          arrival: { arrivedAt: BOOKING.start, distanceM: null, nearCharger: null },
        },
      },
      [`POST /bookings/${id}/start`]: { body: SESSION },
      [`POST /bookings/${id}/stop`]: { body: SESSION },
      [`GET /bookings/${id}/session`]: { body: SESSION },
      [`POST /bookings/${id}/approve`]: { body: BOOKING },
      [`POST /bookings/${id}/decline`]: { body: BOOKING },
    });
    await client.booking(id);
    await client.cancelBooking(id);
    await client.arrive(id);
    await client.arrive(id, { lat: 53.3, lng: -6.2 });
    await client.startCharging(id);
    await client.startCharging(id, { startAt: BOOKING.start });
    await client.stopCharging(id);
    await expect(client.session(id)).resolves.toEqual(SESSION);
    await client.approve(id);
    await client.decline(id);
    expect(
      sent.map((request) => [request.method, request.url.slice(BASE.length), request.body]),
    ).toEqual([
      ["GET", `/bookings/${id}`, undefined],
      ["POST", `/bookings/${id}/cancel`, {}],
      ["POST", `/bookings/${id}/arrive`, {}],
      ["POST", `/bookings/${id}/arrive`, { lat: 53.3, lng: -6.2 }],
      ["POST", `/bookings/${id}/start`, {}],
      ["POST", `/bookings/${id}/start`, { startAt: BOOKING.start }],
      ["POST", `/bookings/${id}/stop`, {}],
      ["GET", `/bookings/${id}/session`, undefined],
      ["POST", `/bookings/${id}/approve`, {}],
      ["POST", `/bookings/${id}/decline`, {}],
    ]);
  });

  it("reads a receipt, and sends a review and a dispute", async () => {
    const done = createMockClient({ scenario: "booked" });
    const finished = (await done.myBookings()).find((b) => b.status === "completed");
    if (finished === undefined) throw new Error("the booked scenario has a finished booking");
    const id = BOOKING.id;
    const long = "The charger stopped after ten minutes. ".repeat(10);
    const { client, sent } = setup({
      [`GET /bookings/${id}/receipt`]: {
        body: await done.receipt(finished.id),
      },
      [`POST /bookings/${id}/review`]: {
        status: 201,
        body: await done.review(finished.id, { rating: 5 }),
      },
      [`POST /bookings/${id}/dispute`]: {
        status: 201,
        body: { bookingId: id, disputeId: "7b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e" },
      },
    });
    await client.receipt(id);
    await client.review(id, { rating: 5 });
    await client.dispute(id, "  Charged twice  ");
    await client.dispute(id, long);
    expect(sent[1]?.body).toEqual({ rating: 5 });
    expect(sent[2]?.body).toEqual({ reason: "Charged twice" });
    const longBody = sent[3]?.body as { reason: string; details: string };
    expect(longBody.reason.length).toBeLessThanOrEqual(200);
    expect(longBody.reason.endsWith("…")).toBe(true);
    expect(longBody.details).toBe(long.trim());
  });

  it("sends the host's calls to their routes", async () => {
    const id = HOST_CHARGER.id;
    const credentials = await host.createCharger({
      serial: "21048731",
      model: "zappi",
      connectorType: "untethered",
      maxKw: 7.4,
      address: "1 Example Road",
      location: { lat: 53.3, lng: -6.2 },
    });
    const onboarding = await host.chargerOnboarding(id, 0);
    const { client, sent } = setup({
      "GET /hosts/dashboard": { body: DASHBOARD },
      [`GET /hosts/chargers/${id}`]: { body: HOST_VIEW },
      [`PATCH /hosts/chargers/${id}`]: { body: HOST_VIEW },
      [`POST /hosts/chargers/${id}/stop`]: {
        status: 202,
        body: { chargerId: id, bookingId: BOOKING.id },
      },
      "POST /hosts/chargers": { status: 201, body: credentials },
      [`GET /hosts/chargers/${id}/onboarding`]: { body: onboarding },
    });
    await client.hostDashboard();
    await client.hostCharger(id);
    await client.updateCharger(id, { instantBook: false });
    await client.emergencyStop(id);
    await client.createCharger({
      serial: "21048731",
      model: "zappi",
      connectorType: "untethered",
      maxKw: 7.4,
      address: "1 Example Road",
      location: { lat: 53.3, lng: -6.2 },
    });
    await client.chargerOnboarding(id, 25);
    expect(sent.map((request) => `${request.method} ${request.url.slice(BASE.length)}`)).toEqual([
      "GET /hosts/dashboard",
      `GET /hosts/chargers/${id}`,
      `PATCH /hosts/chargers/${id}`,
      `POST /hosts/chargers/${id}/stop`,
      "POST /hosts/chargers",
      `GET /hosts/chargers/${id}/onboarding?wait=25`,
    ]);
    expect(sent[2]?.body).toEqual({ instantBook: false });
  });

  it("deletes the account and signs out on the device", async () => {
    const { client, sent, session, auth } = setup({
      "POST /me/delete": {
        status: 202,
        body: { deleteAt: "2027-01-18T12:00:00.000Z", undoUntil: "2027-01-18T12:00:00.000Z" },
      },
    });
    await session.refresh();
    await client.deleteAccount().catch(() => undefined);
    expect(sent[0]?.url).toBe(`${BASE}/me/delete`);
    await client.signOut();
    expect(auth.forget).toHaveBeenCalled();
    expect(session.state()).toEqual({ status: "signed-out" });
  });

  it("opens the socket while signed in, and refetches when the session changes", async () => {
    const { session, realtime, client } = setup({});
    const changed = vi.fn();
    const stop = client.onChange(changed);
    await session.refresh();
    expect(realtime.start).toHaveBeenCalledOnce();
    await session.signOut();
    expect(realtime.stop).toHaveBeenCalledOnce();
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
  });

  it("asks who is signed in when the socket loses its sign-in, and stops it once nobody is", async () => {
    const { session, auth, realtime, socket } = setup({});
    await session.refresh();
    const getSession = vi
      .spyOn(auth, "getSession")
      .mockResolvedValueOnce({ data: null, error: { status: 503 } })
      .mockResolvedValueOnce({ data: null, error: { status: 401 } });
    // The API could not answer: the device stays signed in.
    socket.onAuthLost();
    await vi.waitFor(() => {
      expect(getSession).toHaveBeenCalledOnce();
    });
    expect(session.state().status).toBe("signed-in");
    socket.onAuthLost();
    await vi.waitFor(() => {
      expect(session.state()).toEqual({ status: "signed-out" });
    });
    expect(realtime.stop).toHaveBeenCalledOnce();
  });

  it("passes realtime messages and changes on to the screens", () => {
    const { client, socket } = setup({});
    const messages: ServerMessage[] = [];
    const changed = vi.fn();
    const stopMessages = client.onMessage((message) => messages.push(message));
    client.onChange(changed);
    socket.onMessage({ type: "resync" });
    socket.onChange();
    stopMessages();
    socket.onMessage({ type: "resync" });
    expect(messages).toEqual([{ type: "resync" }]);
    expect(changed).toHaveBeenCalledOnce();
  });

  it("is signed out when the API refuses a request with 401", async () => {
    const { client, session } = setup({
      "GET /me": {
        status: 401,
        body: {
          type: "urn:nd:problem:unauthenticated",
          code: "unauthenticated",
          title: "Sign in to continue",
          status: 401,
          instance: "/me",
          requestId: "r",
        },
      },
    });
    await session.refresh();
    await expect(client.me()).rejects.toMatchObject({ code: "unauthenticated" });
    expect(session.state()).toEqual({ status: "signed-out" });
  });

  it("starts the socket at once for a session that is already signed in", async () => {
    const session = createSession({
      getSession: () =>
        Promise.resolve({
          data: { user: { id: "u", email: "a@example.com", name: "A" } },
          error: null,
        }),
    } as AuthPort);
    await session.refresh();
    const start = vi.fn();
    createApiClient({
      session,
      http: { request: vi.fn() },
      realtime: () => ({ start, stop: vi.fn() }),
    });
    expect(start).toHaveBeenCalledOnce();
  });

  it("opens the socket again when someone else signs in, and not for a change to the same person", async () => {
    let user = { id: "u", email: "a@example.com", name: "A", phoneNumberVerified: false };
    const session = createSession({
      getSession: () => Promise.resolve({ data: { user }, error: null }),
    } as AuthPort);
    const start = vi.fn();
    const stop = vi.fn();
    createApiClient({
      session,
      http: { request: vi.fn() },
      realtime: () => ({ start, stop }),
    });
    await session.refresh();
    expect(start).toHaveBeenCalledOnce();
    user = { ...user, phoneNumberVerified: true };
    await session.refresh();
    expect(stop).not.toHaveBeenCalled();
    user = { id: "v", email: "b@example.com", name: "B", phoneNumberVerified: false };
    await session.refresh();
    expect(stop).toHaveBeenCalledOnce();
    expect(start).toHaveBeenCalledTimes(2);
    expect(stop.mock.invocationCallOrder[0]).toBeLessThan(start.mock.invocationCallOrder[1] ?? 0);
  });
});
