/**
 * Wires the API client to the device: Better Auth's Expo client with the
 * session in the keychain, React Native's fetch and WebSocket, and AppState.
 * It needs React Native to run, so unit tests cover what it wires together
 * (./http.ts, ./session.ts, ./realtime.ts, ./client.ts) instead of this file.
 */
import { expoClient, getSetCookie, storageAdapter } from "@better-auth/expo/client";
import { REALTIME_PATH } from "@nd/domain";
import { createAuthClient } from "better-auth/client";
import { magicLinkClient } from "better-auth/client/plugins";
import { uuid } from "expo";
import * as SecureStore from "expo-secure-store";
import { AppState } from "react-native";

import { type ApiClient, createApiClient } from "./client.ts";
import { createHttp } from "./http.ts";
import { createRealtime, originOf, type SocketFactory, socketUrl } from "./realtime.ts";
import { type AuthPort, createSession, SIGNED_IN_PATH } from "./session.ts";

/** The app's URL scheme (app.config.ts); the API trusts it as `APP_SCHEME`. */
const SCHEME = "nightdock";

/** Better Auth's client keeps its cookie in the keychain under `<prefix>_cookie`. */
const STORAGE_PREFIX = "nightdock";
const COOKIE_KEY = `${STORAGE_PREFIX}_cookie`;
/** It caches the signed-in user beside it, under `<prefix>_session_data`. */
const SESSION_CACHE_KEY = `${STORAGE_PREFIX}_session_data`;
/** The nonce of the sign-in link that this device last asked for. */
const NONCE_KEY = `${STORAGE_PREFIX}_sign_in_nonce`;

/** Better Auth is mounted under /auth on the API. */
const AUTH_PATH = "/auth";

type NativeSocketConstructor = new (
  url: string,
  protocols: string | string[] | undefined,
  options: { headers: Record<string, string> },
) => ReturnType<SocketFactory>;

function authPort(apiUrl: string): AuthPort {
  const client = createAuthClient({
    baseURL: `${apiUrl}${AUTH_PATH}`,
    plugins: [
      expoClient({ scheme: SCHEME, storagePrefix: STORAGE_PREFIX, storage: SecureStore }),
      magicLinkClient(),
    ],
  });
  // Over the same keychain as the client's. The adapter queues each single
  // read and each single write per key, and that queue is shared with the
  // client's own writes.
  const storage = storageAdapter(SecureStore);
  // Our own changes to the cookie run one at a time: each reads the cookie and
  // writes it back before the next begins, so two responses that renew it, or
  // a renewal and a sign-out, cannot undo each other. The client's own update
  // after an /auth response is not in this chain and could land between our
  // read and our write. The cost is at most one lost renewal of the cookie's
  // expiry; the token in it stays the same.
  let changes: Promise<void> = Promise.resolve();
  const change = (run: () => Promise<void>): Promise<void> => {
    const next = changes.then(run);
    changes = next.catch(() => undefined);
    return next;
  };
  return {
    getSession: () => client.getSession(),
    // The API sends the browser to this link into the app once the emailed
    // link is opened, with the session cookie on a good link and an error on
    // a bad one. The nonce rides along as `n`.
    sendMagicLink: (email, nonce) => {
      const back = `${SCHEME}://${SIGNED_IN_PATH}?n=${encodeURIComponent(nonce)}`;
      return client.signIn.magicLink({ email, callbackURL: back, errorCallbackURL: back });
    },
    // The phone's own random identifier, from the system's secure source.
    newNonce: () => uuid.v4(),
    keepNonce: (nonce) => storage.setItemAsync(NONCE_KEY, nonce).then(() => undefined),
    keptNonce: async () => (await storage.getItemAsync(NONCE_KEY)) ?? "",
    signOut: () => client.signOut(),
    cookie: () => client.getCookie(),
    storeSetCookie: (header) =>
      change(async () => {
        const previous = (await storage.getItemAsync(COOKIE_KEY)) ?? undefined;
        await storage.setItemAsync(COOKIE_KEY, getSetCookie(header, previous));
      }),
    forget: () =>
      change(async () => {
        await storage.setItemAsync(COOKIE_KEY, "{}");
        await storage.setItemAsync(SESSION_CACHE_KEY, "{}");
      }),
  };
}

/** The API client for the API at `apiUrl` (`EXPO_PUBLIC_ND_API_URL`). */
export function createNativeApiClient(apiUrl: string): ApiClient {
  const base = apiUrl.replace(/\/+$/, "");
  const session = createSession(authPort(base));
  const NativeSocket = globalThis.WebSocket as unknown as NativeSocketConstructor;
  const client = createApiClient({
    session,
    http: createHttp({
      baseUrl: base,
      fetch,
      cookie: () => session.cookie(),
      onSetCookie: (header) => {
        session.absorbSetCookie(header);
      },
      onUnauthorized: () => {
        session.expired();
      },
    }),
    realtime: (handlers) =>
      createRealtime({
        url: socketUrl(base, REALTIME_PATH),
        origin: originOf(base),
        cookie: () => session.cookie(),
        connect: (url, headers) => new NativeSocket(url, undefined, { headers: { ...headers } }),
        appState: {
          current: () => AppState.currentState ?? "active",
          subscribe(listener) {
            const subscription = AppState.addEventListener("change", listener);
            return () => {
              subscription.remove();
            };
          },
        },
        ...handlers,
      }),
  });
  return client;
}
