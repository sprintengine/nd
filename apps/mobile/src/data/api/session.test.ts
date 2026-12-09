import { describe, expect, it, vi } from "vitest";

import {
  type AuthPort,
  type AuthResult,
  type AuthSessionData,
  createSession,
  type SessionState,
  SignInError,
} from "./session.ts";

const ok = <T>(data: T): AuthResult<T> => ({ data, error: null });
const refused = (status: number, code?: string, message?: string): AuthResult<never> => ({
  data: null,
  error: { status, code, message },
});

const AOIFE: AuthSessionData = {
  user: {
    id: "user-1",
    email: "aoife@example.com",
    name: "Aoife Byrne",
    phoneNumberVerified: true,
  },
};

/** A Better Auth client with a cookie jar in memory. */
function fakeAuth(overrides: Partial<AuthPort> = {}) {
  let jar = "";
  let nonce = "";
  let signedIn: AuthSessionData | null = null;
  const port: AuthPort = {
    getSession: vi.fn(() => Promise.resolve(ok(signedIn))),
    sendMagicLink: vi.fn(() => Promise.resolve(ok({}))),
    newNonce: () => "nonce-1",
    keepNonce: vi.fn((value: string) => {
      nonce = value;
      return Promise.resolve();
    }),
    keptNonce: () => Promise.resolve(nonce),
    signOut: vi.fn(() => Promise.resolve(ok({}))),
    cookie: () => Promise.resolve(jar),
    storeSetCookie: vi.fn((header: string) => {
      jar = header.split(";")[0] ?? "";
      signedIn = AOIFE;
      return Promise.resolve();
    }),
    forget: vi.fn(() => {
      jar = "";
      signedIn = null;
      return Promise.resolve();
    }),
    ...overrides,
  };
  return { port, setSignedIn: (data: AuthSessionData | null) => (signedIn = data) };
}

describe("createSession", () => {
  it("starts unknown, then asks the API who is signed in", async () => {
    const { port, setSignedIn } = fakeAuth();
    const session = createSession(port);
    expect(session.state()).toEqual({ status: "unknown" });
    await expect(session.refresh()).resolves.toEqual({ status: "signed-out" });
    setSignedIn(AOIFE);
    await expect(session.refresh()).resolves.toEqual({
      status: "signed-in",
      user: { id: "user-1", email: "aoife@example.com", name: "Aoife Byrne", phoneVerified: true },
    });
  });

  it("tells its listeners about each change, once", async () => {
    const { port, setSignedIn } = fakeAuth();
    const session = createSession(port);
    const seen: SessionState["status"][] = [];
    const stop = session.subscribe((state) => seen.push(state.status));
    await session.refresh();
    await session.refresh();
    setSignedIn(AOIFE);
    await session.refresh();
    await session.refresh();
    stop();
    await session.signOut();
    expect(seen).toEqual(["signed-out", "signed-in"]);
  });

  it("is signed out when the API answers 401, and keeps what it knew on other failures", async () => {
    const getSession = vi
      .fn<AuthPort["getSession"]>()
      .mockResolvedValueOnce(ok(AOIFE))
      .mockResolvedValueOnce(refused(503))
      .mockResolvedValueOnce(refused(401));
    const session = createSession(fakeAuth({ getSession }).port);
    await session.refresh();
    await expect(session.refresh()).rejects.toBeInstanceOf(SignInError);
    expect(session.state().status).toBe("signed-in");
    await expect(session.refresh()).resolves.toEqual({ status: "signed-out" });
  });

  it("keeps a renewed cookie, and forgets the session when the API says it expired", async () => {
    const { port } = fakeAuth();
    const session = createSession(port);
    session.absorbSetCookie("better-auth.session_token=renewed; Max-Age=60");
    await session.refresh();
    expect(session.state().status).toBe("signed-in");
    session.expired();
    session.expired();
    expect(session.state()).toEqual({ status: "signed-out" });
    expect(port.forget).toHaveBeenCalledOnce();
  });

  it("signs out on the device even when the API cannot be told", async () => {
    const { port } = fakeAuth({ signOut: () => Promise.reject(new Error("offline")) });
    const session = createSession(port);
    session.absorbSetCookie("better-auth.session_token=abc");
    await session.refresh();
    await session.signOut();
    expect(session.state()).toEqual({ status: "signed-out" });
    await expect(session.cookie()).resolves.toBe("");
  });

  it("ignores a cookie that cannot be stored", async () => {
    const session = createSession(
      fakeAuth({ storeSetCookie: () => Promise.reject(new Error("keychain locked")) }).port,
    );
    session.absorbSetCookie("x=y");
    await expect(session.refresh()).resolves.toEqual({ status: "signed-out" });
  });
});

describe("signing in with an emailed link", () => {
  it("asks Better Auth to email the link", async () => {
    const { port } = fakeAuth();
    await createSession(port).sendLink("aoife@example.com");
    expect(port.sendMagicLink).toHaveBeenCalledWith("aoife@example.com", "nonce-1");
  });

  it("says why the email could not be sent", async () => {
    const { port } = fakeAuth({
      sendMagicLink: () => Promise.resolve(refused(429, "TOO_MANY", "Too many requests.")),
    });
    await expect(createSession(port).sendLink("aoife@example.com")).rejects.toMatchObject({
      name: "SignInError",
      status: 429,
      message: "Too many requests.",
    });
  });

  it("keeps the session that a good link carries and says who is signed in", async () => {
    const { port } = fakeAuth();
    const session = createSession(port);
    await session.sendLink("aoife@example.com");
    const seen: SessionState[] = [];
    session.subscribe((state) => seen.push(state));
    const cookie = "better-auth.session_token=abc; Max-Age=2592000; Path=/; HttpOnly";
    const link = `nightdock://signed-in?n=nonce-1&cookie=${encodeURIComponent(cookie)}`;
    const state = await session.openedLink(link);
    expect(port.storeSetCookie).toHaveBeenCalledWith(cookie);
    expect(state).toMatchObject({ status: "signed-in", user: { id: "user-1" } });
    expect(seen).toHaveLength(1);
    await expect(session.cookie()).resolves.toBe("better-auth.session_token=abc");
    // The nonce is spent, so the same link does nothing a second time.
    await expect(session.openedLink(link)).rejects.toMatchObject({ code: "link-not-asked-for" });
  });

  it("refuses a link that this phone did not ask for", async () => {
    const { port } = fakeAuth();
    const session = createSession(port);
    await expect(session.openedLink("nightdock://signed-in?cookie=a%3Db")).rejects.toMatchObject({
      code: "link-not-asked-for",
    });
    await session.sendLink("aoife@example.com");
    await expect(
      session.openedLink("nightdock://signed-in?n=someone-elses&cookie=a%3Db"),
    ).rejects.toMatchObject({ code: "link-not-asked-for" });
    expect(port.storeSetCookie).not.toHaveBeenCalled();
  });

  it("reads the link in the form that a development build opens", async () => {
    const { port } = fakeAuth();
    const session = createSession(port);
    await session.sendLink("aoife@example.com");
    const state = await session.openedLink(
      "exp+nightdock://expo-development-client/--/signed-in?n=nonce-1&cookie=a%3Db",
    );
    expect(state).toMatchObject({ status: "signed-in" });
  });

  it("refuses a link that has expired or was used before", async () => {
    const { port } = fakeAuth();
    const session = createSession(port);
    await session.sendLink("aoife@example.com");
    const link = "nightdock://signed-in?n=nonce-1&error=INVALID_TOKEN";
    await expect(session.openedLink(link)).rejects.toThrow(SignInError);
    await expect(session.openedLink(link)).rejects.toMatchObject({ code: "INVALID_TOKEN" });
    expect(port.storeSetCookie).not.toHaveBeenCalled();
  });

  it("leaves any other link alone", async () => {
    const { port } = fakeAuth();
    const session = createSession(port);
    await expect(session.openedLink("nightdock://demo/host")).resolves.toBeUndefined();
    await expect(session.openedLink("nightdock://")).resolves.toBeUndefined();
    await expect(session.openedLink("nightdock://charger/1?cookie=x")).resolves.toBeUndefined();
    expect(port.getSession).not.toHaveBeenCalled();
  });
});
