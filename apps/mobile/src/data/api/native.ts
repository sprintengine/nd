/**
 * Wires the API client to the device: Better Auth's Expo client with the
 * session in the keychain, React Native's fetch and WebSocket, and AppState.
 * It needs React Native to run, so unit tests cover what it wires together
 * (./http.ts, ./session.ts, ./realtime.ts, ./client.ts) instead of this file.
 */
import { expoClient, getSetCookie, storageAdapter } from "@better-auth/expo/client";
import { REALTIME_PATH } from "@nd/domain";
import { createAuthClient } from "better-auth/client";
import { magicLinkClient, phoneNumberClient } from "better-auth/client/plugins";
import * as SecureStore from "expo-secure-store";
import { AppState } from "react-native";

import { type ApiClient, createApiClient } from "./client.ts";
import { createHttp } from "./http.ts";
import { createRealtime, originOf, type SocketFactory, socketUrl } from "./realtime.ts";
import { type AuthPort, createSession } from "./session.ts";

/** The app's URL scheme (app.config.ts); the API trusts it as `APP_SCHEME`. */
const SCHEME = "nightdock";

/** Better Auth's client keeps its cookie in the keychain under `<prefix>_cookie`. */
const STORAGE_PREFIX = "nightdock";
const COOKIE_KEY = `${STORAGE_PREFIX}_cookie`;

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
      phoneNumberClient(),
    ],
  });
  // The same store object as the client's, so writes to the cookie are serialised.
  const storage = storageAdapter(SecureStore);
  return {
    getSession: () => client.getSession(),
    sendMagicLink: (email, callbackURL) => client.signIn.magicLink({ email, callbackURL }),
    verifyMagicLink: (token) => client.magicLink.verify({ query: { token } }),
    signInSocial: (provider, callbackURL) => client.signIn.social({ provider, callbackURL }),
    sendPhoneCode: (phoneNumber) => client.phoneNumber.sendOtp({ phoneNumber }),
    verifyPhone: (phoneNumber, code) =>
      client.phoneNumber.verify({ phoneNumber, code, updatePhoneNumber: true }),
    signOut: () => client.signOut(),
    cookie: () => client.getCookie(),
    async storeSetCookie(header) {
      const previous = (await storage.getItemAsync(COOKIE_KEY)) ?? undefined;
      await storage.setItemAsync(COOKIE_KEY, getSetCookie(header, previous));
    },
    clearCookie: () => storage.setItemAsync(COOKIE_KEY, "{}"),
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
