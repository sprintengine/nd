import { type ServerMessage, serverMessageSchema } from "@nd/domain";

/** The parts of a WebSocket the client uses, so tests can pass a fake. */
export interface SocketLike {
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  onclose: ((event: { readonly code: number }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

/** Opens a socket with these request headers (React Native's WebSocket takes headers). */
export type SocketFactory = (url: string, headers: Readonly<Record<string, string>>) => SocketLike;

/** Whether the app is in the foreground; React Native's AppState in the app. */
export interface AppStateLike {
  current(): string;
  subscribe(listener: (state: string) => void): () => void;
}

export interface RealtimeOptions {
  /** The socket's URL: the API's `/ws`, over `wss:` (or `ws:` for a local API). */
  readonly url: string;
  /**
   * The Origin header to send. The API refuses an upgrade from an origin it
   * does not trust; it trusts its own, which is what React Native sends by
   * itself. The app sets it anyway, so the check never depends on the platform.
   */
  readonly origin: string;
  /** The session's Cookie header, or "" when signed out. */
  readonly cookie: () => Promise<string>;
  readonly connect: SocketFactory;
  readonly appState: AppStateLike;
  readonly onMessage: (message: ServerMessage) => void;
  /** Something on screen may be out of date: refetch it. */
  readonly onChange: () => void;
  /**
   * The sign-in may have ended: the API closed the socket because the session
   * ended, or several sockets in a row closed before they were ready, as an
   * upgrade refused with 401 does. The session asks the API who is signed in,
   * and stops the socket if nobody is.
   */
  readonly onAuthLost?: () => void;
  /** Milliseconds before the first reconnect; each later one waits twice as long. */
  readonly backoffMs?: number;
  readonly maxBackoffMs?: number;
}

export interface Realtime {
  /** Connects, and keeps reconnecting, while the app is in the foreground. */
  readonly start: () => void;
  /** Disconnects and stays disconnected, as when the person signs out. */
  readonly stop: () => void;
}

/** The ws: or wss: URL of the API's realtime socket. */
/** The API closes a socket with this code when its user's sign-in ends. */
const SESSION_ENDED_CLOSE_CODE = 4001;

/** How many sockets in a row may close before they are ready, before the sign-in is checked. */
const FAILURES_BEFORE_AUTH_CHECK = 3;

export function socketUrl(apiUrl: string, path: string): string {
  return `${apiUrl.replace(/^http/, "ws")}${path}`;
}

/** The origin (scheme, host and port) of an http or https URL. */
export function originOf(url: string): string {
  return /^https?:\/\/[^/?#]+/.exec(url)?.[0] ?? url;
}

function parse(data: unknown): ServerMessage | undefined {
  if (typeof data !== "string") return undefined;
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return undefined;
  }
  const parsed = serverMessageSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * The realtime socket at the API's `/ws`.
 *
 * - Every frame is parsed with `serverMessageSchema`; anything else is ignored.
 * - `session:update` goes to `onMessage`. `booking:update`, `charger:status`
 *   and `resync` go to `onMessage` and also call `onChange`.
 * - The client sends `ping` on the server's heartbeat interval. When a ping
 *   gets no answer before the next one is due, the socket is taken for dead
 *   and replaced.
 * - It reconnects with exponential backoff. It closes while the app is in the
 *   background and reconnects when the app returns.
 * - Each connection after the first calls `onChange` once it is ready, since
 *   messages sent while it was away are lost.
 * - It calls `onAuthLost` when the API ends the socket's session (code 4001),
 *   or when three sockets in a row close before they are ready.
 */
export function createRealtime(options: RealtimeOptions): Realtime {
  const backoffMs = options.backoffMs ?? 1_000;
  const maxBackoffMs = options.maxBackoffMs ?? 30_000;
  let wanted = false;
  let foreground = options.appState.current() !== "background";
  let socket: SocketLike | undefined;
  let generation = 0;
  let attempt = 0;
  let connectedBefore = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let pingTimer: ReturnType<typeof setInterval> | undefined;
  let awaitingPong = false;
  /** Whether the current socket has received `ready`. */
  let ready = false;
  /** Sockets in a row that closed before they were ready. */
  let failures = 0;

  const stopHeartbeat = () => {
    if (pingTimer !== undefined) clearInterval(pingTimer);
    pingTimer = undefined;
    awaitingPong = false;
  };

  const teardown = () => {
    generation++;
    stopHeartbeat();
    if (retryTimer !== undefined) clearTimeout(retryTimer);
    retryTimer = undefined;
    const open = socket;
    socket = undefined;
    open?.close(1000, "closing");
  };

  const schedule = () => {
    if (!wanted || !foreground || retryTimer !== undefined) return;
    const delay = Math.min(maxBackoffMs, backoffMs * 2 ** attempt);
    attempt++;
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      open();
    }, delay);
  };

  const closed = (closing: SocketLike, code?: number) => {
    if (closing !== socket) return;
    socket = undefined;
    stopHeartbeat();
    if (!ready) failures++;
    if (code === SESSION_ENDED_CLOSE_CODE || failures >= FAILURES_BEFORE_AUTH_CHECK) {
      failures = 0;
      options.onAuthLost?.();
    }
    schedule();
  };

  const startHeartbeat = (live: SocketLike, seconds: number) => {
    stopHeartbeat();
    pingTimer = setInterval(() => {
      if (awaitingPong) {
        // No answer since the last ping: the connection is gone without saying so.
        live.close(4000, "no pong");
        closed(live);
        return;
      }
      awaitingPong = true;
      live.send(JSON.stringify({ type: "ping" }));
    }, seconds * 1000);
  };

  const receive = (live: SocketLike, data: unknown) => {
    if (live !== socket) return;
    awaitingPong = false;
    const message = parse(data);
    if (message === undefined) return;
    switch (message.type) {
      case "ready":
        attempt = 0;
        ready = true;
        failures = 0;
        startHeartbeat(live, message.heartbeatSeconds);
        if (connectedBefore) options.onChange();
        connectedBefore = true;
        return;
      case "pong":
        return;
      case "session:update":
        options.onMessage(message);
        return;
      case "booking:update":
      case "charger:status":
      case "resync":
        options.onMessage(message);
        options.onChange();
        return;
    }
  };

  function open() {
    if (!wanted || !foreground || socket !== undefined || retryTimer !== undefined) return;
    const mine = ++generation;
    options.cookie().then(
      (cookie) => {
        if (mine !== generation || !wanted || !foreground) return;
        // Signed out: the session starts the socket again once someone signs in.
        if (cookie === "") return;
        let live: SocketLike;
        try {
          live = options.connect(options.url, { Cookie: cookie, Origin: options.origin });
        } catch {
          schedule();
          return;
        }
        socket = live;
        ready = false;
        live.onmessage = (event) => {
          receive(live, event.data);
        };
        live.onclose = (event) => {
          closed(live, event.code);
        };
        // A failed socket also closes; reconnecting happens there.
        live.onerror = () => undefined;
      },
      () => {
        if (mine === generation) schedule();
      },
    );
  }

  options.appState.subscribe((state) => {
    if (state === "background" && foreground) {
      foreground = false;
      teardown();
    } else if (state === "active" && !foreground) {
      foreground = true;
      attempt = 0;
      open();
    }
  });

  return {
    start() {
      wanted = true;
      open();
    },
    stop() {
      wanted = false;
      teardown();
    },
  };
}
