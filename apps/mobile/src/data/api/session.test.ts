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
  let signedIn: AuthSessionData | null = null;
  const port: AuthPort = {
    getSession: vi.fn(() => Promise.resolve(ok(signedIn))),
    sendMagicLink: vi.fn(() => Promise.resolve(ok({ status: true }))),
    verifyMagicLink: vi.fn(() => {
      signedIn = AOIFE;
      return Promise.resolve(ok({}));
    }),
    signInSocial: vi.fn(() => {
      signedIn = AOIFE;
      return Promise.resolve(ok({}));
    }),
    sendPhoneCode: vi.fn(() => Promise.resolve(ok({}))),
    verifyPhone: vi.fn(() => Promise.resolve(ok({}))),
    signOut: vi.fn(() => Promise.resolve(ok({}))),
    cookie: () => Promise.resolve(jar),
    storeSetCookie: vi.fn((header: string) => {
      jar = header.split(";")[0] ?? "";
      signedIn = AOIFE;
      return Promise.resolve();
    }),
    clearCookie: vi.fn(() => {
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

  it("finishes a sign-in from the API's redirect into the app, which carries the cookie", async () => {
    const { port } = fakeAuth();
    const session = createSession(port);
    const cookie = encodeURIComponent("better-auth.session_token=xyz; Max-Age=2592000; Path=/");
    await expect(
      session.completeSignIn(`nightdock://signed-in?cookie=${cookie}`),
    ).resolves.toMatchObject({ status: "signed-in" });
    expect(port.storeSetCookie).toHaveBeenCalledWith(
      "better-auth.session_token=xyz; Max-Age=2592000; Path=/",
    );
    await expect(session.cookie()).resolves.toBe("better-auth.session_token=xyz");
  });

  it("finishes a sign-in from a magic link's token", async () => {
    const { port } = fakeAuth();
    const session = createSession(port);
    await session.completeSignIn("nightdock://signed-in?token=t0k3n&x");
    expect(port.verifyMagicLink).toHaveBeenCalledWith("t0k3n");
    expect(session.state().status).toBe("signed-in");
  });

  it("refuses a link without a session, and a token that Better Auth refuses", async () => {
    const session = createSession(
      fakeAuth({
        verifyMagicLink: () => Promise.resolve(refused(400, "INVALID_TOKEN", "Invalid token")),
      }).port,
    );
    await expect(session.completeSignIn("nightdock://signed-in")).rejects.toMatchObject({
      code: "no-session-in-link",
    });
    await expect(
      session.completeSignIn("nightdock://signed-in?token=bad#top"),
    ).rejects.toMatchObject({ status: 400, code: "INVALID_TOKEN", message: "Invalid token" });
    await expect(
      createSession(
        fakeAuth({ sendMagicLink: () => Promise.resolve(refused(429)) }).port,
      ).sendMagicLink("a@example.com", "nightdock://signed-in"),
    ).rejects.toMatchObject({ code: "auth-error", message: "That didn't work. Try again." });
  });

  it("passes the other sign-in steps to Better Auth", async () => {
    const { port } = fakeAuth();
    const session = createSession(port);
    await session.sendMagicLink("aoife@example.com", "nightdock://signed-in");
    expect(port.sendMagicLink).toHaveBeenCalledWith("aoife@example.com", "nightdock://signed-in");
    await expect(session.signInSocial("apple", "nightdock://signed-in")).resolves.toMatchObject({
      status: "signed-in",
    });
    await session.sendPhoneCode("+353861234567");
    await session.verifyPhone("+353861234567", "123456");
    expect(port.verifyPhone).toHaveBeenCalledWith("+353861234567", "123456");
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
    expect(port.clearCookie).toHaveBeenCalledOnce();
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
