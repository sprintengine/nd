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

/**
 * What the session needs of Better Auth's client. Signing in is not here yet:
 * the sign-in stage adds it together with its screens (see the README).
 */
export interface AuthPort {
  readonly getSession: () => Promise<AuthResult<AuthSessionData | null>>;
  readonly signOut: () => Promise<AuthResult<unknown>>;
  /** The stored session cookie as a Cookie header, or "". */
  readonly cookie: () => Promise<string>;
  /** Stores the cookies of a Set-Cookie header, as the client does with its own responses. */
  readonly storeSetCookie: (header: string) => Promise<void>;
  /**
   * Forgets the session on this device: the stored cookie and the user that
   * Better Auth's client caches beside it, as its own sign-out does.
   */
  readonly forget: () => Promise<void>;
}

/** Better Auth could not say who is signed in. */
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

/** The session as the app uses it. */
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
  /** Signs out on this device, and on the API when it can be reached. Never fails. */
  signOut(): Promise<void>;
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
      void auth.forget().catch(() => undefined);
    },
    async signOut() {
      // The cookie goes either way; if the API cannot be told, its session lapses on its own.
      await auth.signOut().catch(() => undefined);
      await auth.forget().catch(() => undefined);
      set({ status: "signed-out" });
    },
  };
}
