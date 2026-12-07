/**
 * Who is signed in. The session is Better Auth's cookie, which its Expo
 * client keeps in the device's keychain (expo-secure-store). REST requests
 * and the realtime socket send it as a Cookie header.
 *
 * `createSession` works against `AuthPort`, the few calls it needs of Better
 * Auth's client, so it can be tested without React Native; ./native.ts wires
 * the real client in.
 */

/** The signed-in person, as Better Auth knows them. */
export interface SessionUser {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly phoneVerified: boolean;
}

export type SessionState =
  | { readonly status: "unknown" }
  | { readonly status: "signed-out" }
  | { readonly status: "signed-in"; readonly user: SessionUser };

/** An answer from Better Auth's client: data, or an error with its status. */
export type AuthResult<T> =
  | { readonly data: T; readonly error: null }
  | {
      readonly data: null;
      readonly error: {
        readonly status: number;
        readonly message?: string | undefined;
        readonly code?: string | undefined;
      };
    };

export interface AuthSessionData {
  readonly user: {
    readonly id: string;
    readonly email: string;
    readonly name: string;
    readonly phoneNumberVerified?: boolean | null | undefined;
  };
}

export type SocialProvider = "apple" | "google";

/** What the session needs of Better Auth's client. */
export interface AuthPort {
  readonly getSession: () => Promise<AuthResult<AuthSessionData | null>>;
  /** Emails a magic link that opens `callbackURL` in the app once it has signed in. */
  readonly sendMagicLink: (email: string, callbackURL: string) => Promise<AuthResult<unknown>>;
  /** Signs in with the token from a magic link that the app opened itself. */
  readonly verifyMagicLink: (token: string) => Promise<AuthResult<unknown>>;
  /** Signs in with Apple or Google in the system browser, then returns to `callbackURL`. */
  readonly signInSocial: (
    provider: SocialProvider,
    callbackURL: string,
  ) => Promise<AuthResult<unknown>>;
  readonly sendPhoneCode: (phoneNumber: string) => Promise<AuthResult<unknown>>;
  readonly verifyPhone: (phoneNumber: string, code: string) => Promise<AuthResult<unknown>>;
  readonly signOut: () => Promise<AuthResult<unknown>>;
  /** The stored session cookie as a Cookie header, or "". */
  readonly cookie: () => Promise<string>;
  /** Stores the cookies of a Set-Cookie header, as the client does with its own responses. */
  readonly storeSetCookie: (header: string) => Promise<void>;
  /** Forgets the stored cookie. */
  readonly clearCookie: () => Promise<void>;
}

/** A sign-in step that Better Auth refused. */
export class SignInError extends Error {
  override readonly name = "SignInError";
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** The session as the app uses it. Sign-in screens (a later stage) build on these calls. */
export interface Session {
  state(): SessionState;
  /** Calls `listener` on every change of state; returns the unsubscribe. */
  subscribe(listener: (state: SessionState) => void): () => void;
  /** Asks the API who is signed in. */
  refresh(): Promise<SessionState>;
  /** The Cookie header for a request, or "" when signed out. */
  cookie(): Promise<string>;
  /** Keeps a cookie that the API renewed on an ordinary response. */
  absorbSetCookie(header: string): void;
  /** The API refused a request with 401, so the stored session is no longer valid. */
  expired(): void;

  /** Emails a magic link. The link opens `callbackURL` in the app, signed in. */
  sendMagicLink(email: string, callbackURL: string): Promise<void>;
  /**
   * Finishes a sign-in from a link into the app. The API's redirect carries
   * the session cookie (`cookie`), or a magic link carries its `token`.
   */
  completeSignIn(url: string): Promise<SessionState>;
  signInSocial(provider: SocialProvider, callbackURL: string): Promise<SessionState>;
  sendPhoneCode(phoneNumber: string): Promise<void>;
  verifyPhone(phoneNumber: string, code: string): Promise<SessionState>;
  /** Signs out on this device, and on the API when it can be reached. Never fails. */
  signOut(): Promise<void>;
}

function unwrap<T>(result: AuthResult<T>): T {
  if (result.error !== null) {
    const { status, code, message } = result.error;
    throw new SignInError(status, code ?? "auth-error", message ?? "That didn't work. Try again.");
  }
  return result.data;
}

/** The query parameters of a URL, without needing a full URL parser. */
function paramsOf(url: string): Map<string, string> {
  const query = url.split("#")[0]?.split("?")[1] ?? "";
  const params = new Map<string, string>();
  for (const pair of query.split("&")) {
    if (pair === "") continue;
    const at = pair.indexOf("=");
    const key = at === -1 ? pair : pair.slice(0, at);
    const value = at === -1 ? "" : pair.slice(at + 1);
    params.set(decodeURIComponent(key), decodeURIComponent(value.replaceAll("+", " ")));
  }
  return params;
}

function sameState(a: SessionState, b: SessionState): boolean {
  if (a.status !== "signed-in" || b.status !== "signed-in") return a.status === b.status;
  return JSON.stringify(a.user) === JSON.stringify(b.user);
}

export function createSession(auth: AuthPort): Session {
  let state: SessionState = { status: "unknown" };
  const listeners = new Set<(next: SessionState) => void>();

  const set = (next: SessionState) => {
    const changed = !sameState(state, next);
    state = next;
    if (changed) for (const listener of listeners) listener(next);
  };

  const refresh = async (): Promise<SessionState> => {
    const result = await auth.getSession();
    if (result.error !== null) {
      if (result.error.status === 401) {
        set({ status: "signed-out" });
        return state;
      }
      // The API could not say who is signed in: keep what is known.
      throw new SignInError(
        result.error.status,
        result.error.code ?? "auth-error",
        result.error.message ?? "Couldn't check who is signed in.",
      );
    }
    const user = result.data?.user;
    set(
      user === undefined
        ? { status: "signed-out" }
        : {
            status: "signed-in",
            user: {
              id: user.id,
              email: user.email,
              name: user.name,
              phoneVerified: user.phoneNumberVerified === true,
            },
          },
    );
    return state;
  };

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh,
    cookie: () => auth.cookie(),
    absorbSetCookie(header) {
      void auth.storeSetCookie(header).catch(() => undefined);
    },
    expired() {
      if (state.status === "signed-out") return;
      set({ status: "signed-out" });
      void auth.clearCookie().catch(() => undefined);
    },

    async sendMagicLink(email, callbackURL) {
      unwrap(await auth.sendMagicLink(email, callbackURL));
    },
    async completeSignIn(url) {
      const params = paramsOf(url);
      const cookie = params.get("cookie") ?? "";
      const token = params.get("token") ?? "";
      if (cookie !== "") await auth.storeSetCookie(cookie);
      else if (token !== "") unwrap(await auth.verifyMagicLink(token));
      else throw new SignInError(400, "no-session-in-link", "That link didn't sign you in.");
      return refresh();
    },
    async signInSocial(provider, callbackURL) {
      unwrap(await auth.signInSocial(provider, callbackURL));
      return refresh();
    },
    async sendPhoneCode(phoneNumber) {
      unwrap(await auth.sendPhoneCode(phoneNumber));
    },
    async verifyPhone(phoneNumber, code) {
      unwrap(await auth.verifyPhone(phoneNumber, code));
      return refresh();
    },
    async signOut() {
      // The cookie goes either way; if the API cannot be told, its session lapses on its own.
      await auth.signOut().catch(() => undefined);
      await auth.clearCookie().catch(() => undefined);
      set({ status: "signed-out" });
    },
  };
}
