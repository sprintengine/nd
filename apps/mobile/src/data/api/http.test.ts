import { meSchema } from "@nd/domain";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createMockClient } from "../mock/client.ts";
import { ApiError, failureText } from "./errors.ts";
import { fakeFetch, type FakeHandler, problemBody } from "./fake.ts";
import { createHttp, type HttpOptions } from "./http.ts";

const BASE = "https://api.example.com";
const ME = await createMockClient().me();

function http(handler: FakeHandler, options: Partial<HttpOptions> = {}) {
  const fake = fakeFetch(handler);
  const sleeps: number[] = [];
  const client = createHttp({
    baseUrl: BASE,
    fetch: fake.fetch,
    cookie: () => Promise.resolve("better-auth.session_token=abc"),
    sleep: (ms) => {
      sleeps.push(ms);
      return Promise.resolve();
    },
    newRequestId: () => "req-1",
    ...options,
  });
  return { client, sent: fake.sent, sleeps };
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error: unknown = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof ApiError)) throw new Error(`expected an ApiError, got ${String(error)}`);
  return error;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("createHttp", () => {
  it("sends the session cookie, a request id and JSON, and parses with the schema", async () => {
    const { client, sent } = http(() => ({ body: ME }));
    await expect(client.request("GET", "/me", { schema: meSchema })).resolves.toEqual(ME);
    expect(sent).toEqual([
      {
        url: `${BASE}/me`,
        method: "GET",
        headers: {
          accept: "application/json",
          "x-request-id": "req-1",
          cookie: "better-auth.session_token=abc",
        },
        body: undefined,
      },
    ]);
  });

  it("never uses the platform's cookie jar, and sends no cookie when signed out", async () => {
    const seen: string[] = [];
    const { client, sent } = http(
      (_request, init) => {
        seen.push(init.credentials);
        return { body: ME };
      },
      { cookie: () => Promise.resolve("") },
    );
    await client.request("GET", "/me", { schema: meSchema });
    expect(seen).toEqual(["omit"]);
    expect(sent[0]?.headers).not.toHaveProperty("cookie");
  });

  it("encodes the query and leaves out values that are not set", async () => {
    const { client, sent } = http(() => ({ body: ME }));
    await client.request("GET", "/x", {
      query: { from: "2027-01-11T23:00:00.000Z", radius: undefined, limit: 200, flag: true },
      schema: meSchema,
    });
    expect(sent[0]?.url).toBe(`${BASE}/x?from=2027-01-11T23%3A00%3A00.000Z&limit=200&flag=true`);
  });

  it("always sends a JSON body with POST and PATCH, `{}` when there is nothing to say", async () => {
    const { client, sent } = http(() => ({ body: ME }));
    await client.request("POST", "/a", { schema: meSchema });
    await client.request("PATCH", "/b", { body: { instantBook: true }, schema: meSchema });
    expect(sent.map((request) => [request.body, request.headers["content-type"]])).toEqual([
      [{}, "application/json"],
      [{ instantBook: true }, "application/json"],
    ]);
  });

  it("turns a problem document into an ApiError with its code, message and request id", async () => {
    const { client } = http(() => ({
      status: 409,
      body: problemBody(
        409,
        "slot-taken",
        "This slot is already booked",
        "Another booking holds part of this time. Pick another slot.",
      ),
    }));
    const error = await failure(client.request("POST", "/bookings", { schema: meSchema }));
    expect(error).toMatchObject({
      kind: "problem",
      code: "slot-taken",
      status: 409,
      requestId: "req-from-api",
      message: "Another booking holds part of this time. Pick another slot.",
    });
    expect(failureText(error, "fallback")).toBe(error.message);
  });

  it("uses the problem's title when it has no detail", async () => {
    const { client } = http(() => ({
      status: 404,
      body: problemBody(404, "booking-not-found", "No such booking"),
    }));
    const error = await failure(client.request("GET", "/bookings/x", { schema: meSchema }));
    expect(error.message).toBe("No such booking");
  });

  it("tells the session on a 401", async () => {
    const onUnauthorized = vi.fn();
    const { client } = http(
      () => ({ status: 401, body: problemBody(401, "unauthenticated", "Sign in to continue") }),
      { onUnauthorized },
    );
    const error = await failure(client.request("GET", "/me", { schema: meSchema }));
    expect(error.code).toBe("unauthenticated");
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it("passes a renewed session cookie on", async () => {
    const onSetCookie = vi.fn();
    const { client } = http(
      () => ({ body: ME, headers: { "set-cookie": "better-auth.session_token=new; Max-Age=60" } }),
      { onSetCookie },
    );
    await client.request("GET", "/me", { schema: meSchema });
    expect(onSetCookie).toHaveBeenCalledWith("better-auth.session_token=new; Max-Age=60");
  });

  it("rejects a response that is not in the contract", async () => {
    const { client } = http(() => ({ body: { ...ME, isHost: "yes" } }), { retries: 0 });
    const error = await failure(client.request("GET", "/me", { schema: meSchema }));
    expect(error).toMatchObject({
      kind: "invalid-response",
      code: "invalid-response",
      status: 200,
    });
  });

  it("rejects a body that is not JSON, and an error without a problem document", async () => {
    const { client } = http(() => ({ text: "<html>" }));
    expect((await failure(client.request("GET", "/me", { schema: meSchema }))).kind).toBe(
      "invalid-response",
    );
    const { client: proxied } = http(() => ({ status: 413, text: "Too large" }));
    const error = await failure(proxied.request("POST", "/me", { schema: meSchema }));
    expect(error).toMatchObject({ kind: "invalid-response", status: 413, requestId: "req-1" });
    const { client: other } = http(() => ({ status: 418, body: { nope: true } }));
    expect((await failure(other.request("POST", "/me", { schema: meSchema }))).status).toBe(418);
  });

  it("retries a GET on a network failure and on 503, waiting longer each time", async () => {
    let calls = 0;
    const { client, sleeps, sent } = http(() => {
      calls++;
      if (calls === 1) return new Error("offline");
      if (calls === 2) return { status: 503, text: "" };
      return { body: ME };
    });
    await expect(client.request("GET", "/me", { schema: meSchema })).resolves.toEqual(ME);
    expect(sent).toHaveLength(3);
    expect(sleeps).toEqual([500, 1000]);
  });

  it("gives up on a GET after its retries, with a network error", async () => {
    const { client, sent } = http(() => new Error("offline"));
    const error = await failure(client.request("GET", "/me", { schema: meSchema }));
    expect(error).toMatchObject({ kind: "network", code: "network", requestId: "req-1" });
    expect(sent).toHaveLength(3);
  });

  it("returns the last 503 of a GET as it is", async () => {
    const { client, sent } = http(() => ({
      status: 503,
      body: problemBody(503, "unavailable", "Try again"),
    }));
    expect((await failure(client.request("GET", "/me", { schema: meSchema }))).code).toBe(
      "unavailable",
    );
    expect(sent).toHaveLength(3);
  });

  it("never retries a request that is not a GET", async () => {
    const { client, sent } = http(() => new Error("offline"));
    expect((await failure(client.request("POST", "/bookings", { schema: meSchema }))).kind).toBe(
      "network",
    );
    const { client: busy, sent: busySent } = http(() => ({ status: 503, text: "" }));
    await failure(busy.request("POST", "/bookings", { schema: meSchema }));
    expect([sent.length, busySent.length]).toEqual([1, 1]);
  });

  it("gives up on a request that takes too long", async () => {
    vi.useFakeTimers();
    const { client } = http(() => "hang", { timeoutMs: 1000, retries: 0 });
    const pending = failure(client.request("GET", "/me", { schema: meSchema }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toMatchObject({ kind: "timeout", code: "timeout" });
  });

  it("lets one request wait longer than the default", async () => {
    vi.useFakeTimers();
    const { client } = http(() => "hang", { timeoutMs: 1000, retries: 0 });
    let settled = false;
    const pending = failure(
      client.request("GET", "/slow", { schema: meSchema, timeoutMs: 5000 }),
    ).finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(4000);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect((await pending).kind).toBe("timeout");
  });

  it("waits with real timers and makes its own request ids by default", async () => {
    let calls = 0;
    const fake = fakeFetch(() => (++calls === 1 ? new Error("offline") : { body: ME }));
    const client = createHttp({
      baseUrl: BASE,
      fetch: fake.fetch,
      cookie: () => Promise.resolve(""),
      retryDelayMs: 1,
    });
    await client.request("GET", "/me", { schema: meSchema });
    expect(fake.sent[0]?.headers["x-request-id"]).toMatch(/^app-[a-z0-9]+-[a-z0-9]+$/);
  });

  it("reports a body that cannot be read as a network failure", async () => {
    const client = createHttp({
      baseUrl: BASE,
      fetch: () =>
        Promise.resolve({
          status: 200,
          headers: { get: () => null },
          text: () => Promise.reject(new Error("reset")),
        }),
      cookie: () => Promise.resolve(""),
      newRequestId: () => "req-2",
    });
    expect(await failure(client.request("POST", "/me", { schema: meSchema }))).toMatchObject({
      kind: "network",
      requestId: "req-2",
    });
  });
});

describe("failureText", () => {
  it("uses the screen's own words for anything that is not an ApiError", () => {
    expect(failureText(new Error("TypeError: x is undefined"), "Try again")).toBe("Try again");
    expect(failureText(ApiError.notAvailableYet("card-authentication"), "Try again")).toMatch(
      /^Your bank wants to confirm this payment/,
    );
  });
});
