import type { ServerMessage } from "@nd/domain";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FakeAppState, FakeSocket } from "./fake.ts";
import { createRealtime, originOf, type RealtimeOptions, socketUrl } from "./realtime.ts";

const BOOKING = "0b5d6f3e-8a3c-4d55-9a57-3f4e8f6b9c01";
const CHARGER = "5c1f7a2b-1d2e-4f3a-8b9c-0d1e2f3a4b5c";
const AT = "2027-01-11T23:00:00.000Z";

const SESSION_UPDATE = {
  type: "session:update",
  bookingId: BOOKING,
  sessionId: null,
  status: "charging",
  kwh: 3.2,
  kw: 7.1,
  elapsed: 1200,
  lastSeenAt: AT,
  startAt: AT,
  stoppedAt: null,
  stopReason: null,
  failure: null,
} as const;

function setup(options: Partial<RealtimeOptions> = {}) {
  const sockets: FakeSocket[] = [];
  const appState = new FakeAppState();
  const messages: ServerMessage[] = [];
  const onChange = vi.fn();
  let cookie = "better-auth.session_token=abc";
  const realtime = createRealtime({
    url: "wss://api.example.com/ws",
    origin: "https://api.example.com",
    cookie: () => Promise.resolve(cookie),
    connect: (url, headers) => {
      const socket = new FakeSocket(url, headers);
      sockets.push(socket);
      return socket;
    },
    appState,
    onMessage: (message) => messages.push(message),
    onChange,
    ...options,
  });
  const last = () => {
    const socket = sockets.at(-1);
    if (socket === undefined) throw new Error("no socket");
    return socket;
  };
  return {
    realtime,
    sockets,
    appState,
    messages,
    onChange,
    last,
    signOut: () => (cookie = ""),
  };
}

/** Lets the cookie promise settle. */
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("createRealtime", () => {
  it("connects to /ws with the session cookie and the API's own origin", async () => {
    const { realtime, sockets } = setup();
    realtime.start();
    await settle();
    expect(sockets).toHaveLength(1);
    expect(sockets[0]?.url).toBe("wss://api.example.com/ws");
    expect(sockets[0]?.headers).toEqual({
      Cookie: "better-auth.session_token=abc",
      Origin: "https://api.example.com",
    });
  });

  it("does not connect while signed out", async () => {
    const { realtime, sockets, signOut } = setup();
    signOut();
    realtime.start();
    await settle();
    expect(sockets).toHaveLength(0);
  });

  it("passes session updates on, and asks for a refetch on the others", async () => {
    const { realtime, last, messages, onChange } = setup();
    realtime.start();
    await settle();
    const socket = last();
    socket.receive({ type: "ready", heartbeatSeconds: 30 });
    socket.receive(SESSION_UPDATE);
    expect(onChange).not.toHaveBeenCalled();
    socket.receive({ type: "booking:update", bookingId: BOOKING, status: "confirmed", at: AT });
    socket.receive({
      type: "charger:status",
      chargerId: CHARGER,
      status: "online",
      connectorStatus: "Available",
      errorCode: "NoError",
      at: AT,
    });
    socket.receive({ type: "resync" });
    expect(messages.map((message) => message.type)).toEqual([
      "session:update",
      "booking:update",
      "charger:status",
      "resync",
    ]);
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("ignores frames that are not in the contract", async () => {
    const { realtime, last, messages, onChange } = setup();
    realtime.start();
    await settle();
    last().receive("not json");
    last().receive({ type: "booking:update", bookingId: "nope" });
    last().onmessage?.({ data: new Uint8Array([1]) });
    expect([messages.length, onChange.mock.calls.length]).toEqual([0, 0]);
  });

  it("pings on the server's heartbeat, and replaces a socket that stops answering", async () => {
    const { realtime, sockets, last } = setup();
    realtime.start();
    await settle();
    const first = last();
    first.receive({ type: "ready", heartbeatSeconds: 10 });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(first.sent).toEqual([{ type: "ping" }]);
    first.receive({ type: "pong" });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(first.sent).toHaveLength(2);
    // No pong this time: at the next beat the socket is taken for dead.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(first.closedWith).toBe(4000);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(2);
    first.drop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(2);
  });

  it("reconnects with backoff, and refetches once the new socket is ready", async () => {
    const { realtime, sockets, last, onChange } = setup({ backoffMs: 1000, maxBackoffMs: 4000 });
    realtime.start();
    await settle();
    last().receive({ type: "ready", heartbeatSeconds: 30 });
    expect(onChange).not.toHaveBeenCalled();
    last().drop();
    await vi.advanceTimersByTimeAsync(999);
    expect(sockets).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sockets).toHaveLength(2);
    last().drop();
    await vi.advanceTimersByTimeAsync(2000);
    expect(sockets).toHaveLength(3);
    last().drop();
    await vi.advanceTimersByTimeAsync(4000);
    last().drop();
    await vi.advanceTimersByTimeAsync(4000);
    expect(sockets).toHaveLength(5);
    last().receive({ type: "ready", heartbeatSeconds: 30 });
    expect(onChange).toHaveBeenCalledOnce();
    // Once a socket is ready, the backoff starts again from the beginning.
    last().drop();
    await vi.advanceTimersByTimeAsync(1000);
    expect(sockets).toHaveLength(6);
  });

  it("asks for the sign-in to be checked when the API ends the socket's session", async () => {
    const onAuthLost = vi.fn();
    const { realtime, sockets, last } = setup({ onAuthLost });
    realtime.start();
    await settle();
    last().receive({ type: "ready", heartbeatSeconds: 30 });
    last().drop(1006);
    expect(onAuthLost).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    last().receive({ type: "ready", heartbeatSeconds: 30 });
    last().drop(4001);
    expect(onAuthLost).toHaveBeenCalledOnce();
    // It keeps trying until the session stops it.
    await vi.advanceTimersByTimeAsync(1000);
    expect(sockets).toHaveLength(3);
  });

  it("asks for the sign-in to be checked after three sockets in a row close before they are ready", async () => {
    const onAuthLost = vi.fn();
    const { realtime, last } = setup({ onAuthLost, backoffMs: 1000, maxBackoffMs: 1000 });
    realtime.start();
    await settle();
    // An upgrade refused with 401 closes the socket before any frame arrives.
    last().drop();
    await vi.advanceTimersByTimeAsync(1000);
    last().drop();
    await vi.advanceTimersByTimeAsync(1000);
    expect(onAuthLost).not.toHaveBeenCalled();
    last().drop();
    expect(onAuthLost).toHaveBeenCalledOnce();
    // A ready socket starts the count again.
    await vi.advanceTimersByTimeAsync(1000);
    last().receive({ type: "ready", heartbeatSeconds: 30 });
    last().drop();
    await vi.advanceTimersByTimeAsync(1000);
    last().drop();
    await vi.advanceTimersByTimeAsync(1000);
    last().drop();
    expect(onAuthLost).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1000);
    last().drop();
    expect(onAuthLost).toHaveBeenCalledTimes(2);
  });

  it("retries when the socket cannot even be created, or the cookie cannot be read", async () => {
    let fail = true;
    const sockets: FakeSocket[] = [];
    const { realtime } = setup({
      connect: (url, headers) => {
        if (fail) throw new Error("bad url");
        const socket = new FakeSocket(url, headers);
        sockets.push(socket);
        return socket;
      },
    });
    realtime.start();
    await settle();
    fail = false;
    await vi.advanceTimersByTimeAsync(1000);
    expect(sockets).toHaveLength(1);

    const { realtime: locked, sockets: none } = setup({
      cookie: () => Promise.reject(new Error("keychain locked")),
    });
    locked.start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(none).toHaveLength(0);
  });

  it("closes in the background, and reconnects and refetches when the app returns", async () => {
    const { realtime, sockets, last, appState, onChange } = setup();
    realtime.start();
    await settle();
    const first = last();
    first.receive({ type: "ready", heartbeatSeconds: 30 });
    appState.set("inactive");
    expect(first.closedWith).toBeUndefined();
    appState.set("background");
    expect(first.closedWith).toBe(1000);
    first.drop(1000);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(1);
    appState.set("active");
    await settle();
    expect(sockets).toHaveLength(2);
    last().receive({ type: "ready", heartbeatSeconds: 30 });
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("does not connect while it starts in the background", async () => {
    const appState = new FakeAppState();
    appState.set("background");
    const { realtime, sockets } = setup({ appState });
    realtime.start();
    await settle();
    expect(sockets).toHaveLength(0);
    appState.set("active");
    await settle();
    expect(sockets).toHaveLength(1);
  });

  it("stays closed once stopped", async () => {
    const { realtime, sockets, last } = setup();
    realtime.start();
    realtime.stop();
    await settle();
    expect(sockets).toHaveLength(0);
    realtime.start();
    await settle();
    const socket = last();
    realtime.stop();
    expect(socket.closedWith).toBe(1000);
    socket.drop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(1);
  });
});

describe("socket URLs", () => {
  it("swaps http for ws and keeps the API's origin", () => {
    expect(socketUrl("https://api.example.com", "/ws")).toBe("wss://api.example.com/ws");
    expect(socketUrl("http://localhost:3000", "/ws")).toBe("ws://localhost:3000/ws");
    expect(originOf("https://api.example.com/v1")).toBe("https://api.example.com");
    expect(originOf("not a url")).toBe("not a url");
  });
});
