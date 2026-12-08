// Test doubles for the API client: a fake fetch, a fake WebSocket and a fake
// AppState. Only tests import this file.
import type { Fetch, FetchInit, FetchResponse } from "./http.ts";
import type { AppStateLike, SocketLike } from "./realtime.ts";

export interface SentRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly body: unknown;
}

export interface FakeReply {
  readonly status?: number;
  readonly body?: unknown;
  readonly headers?: Record<string, string>;
  /** Raw text, instead of `body` as JSON. */
  readonly text?: string;
}

export type FakeHandler = (
  request: SentRequest,
  init: FetchInit,
) => FakeReply | Error | "hang" | Promise<FakeReply | Error | "hang">;

/** A fetch that records each request and answers with `handler`. */
export function fakeFetch(handler: FakeHandler): { fetch: Fetch; sent: SentRequest[] } {
  const sent: SentRequest[] = [];
  const fetch: Fetch = async (url, init) => {
    const request: SentRequest = {
      url,
      method: init.method,
      headers: init.headers,
      body: init.body === undefined ? undefined : (JSON.parse(init.body) as unknown),
    };
    sent.push(request);
    const reply = await handler(request, init);
    if (reply === "hang") {
      return new Promise<FetchResponse>((_resolve, reject) => {
        init.signal.addEventListener("abort", () => {
          reject(new Error("aborted"));
        });
      });
    }
    if (reply instanceof Error) throw reply;
    const status = reply.status ?? 200;
    const text = reply.text ?? (reply.body === undefined ? "" : JSON.stringify(reply.body));
    const headers = new Map(
      Object.entries({
        "content-type": status >= 400 ? "application/problem+json" : "application/json",
        ...reply.headers,
      }).map(([key, value]) => [key.toLowerCase(), value]),
    );
    return {
      status,
      headers: { get: (name) => headers.get(name.toLowerCase()) ?? null },
      text: () => Promise.resolve(text),
    };
  };
  return { fetch, sent };
}

/** A problem document as the API sends it. */
export function problemBody(status: number, code: string, title: string, detail?: string) {
  return {
    type: `urn:nd:problem:${code}`,
    code,
    title,
    status,
    ...(detail === undefined ? {} : { detail }),
    instance: "/somewhere",
    requestId: "req-from-api",
  };
}

export class FakeSocket implements SocketLike {
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  readonly sent: unknown[] = [];
  closedWith: number | undefined;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;

  constructor(url: string, headers: Readonly<Record<string, string>>) {
    this.url = url;
    this.headers = headers;
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data) as unknown);
  }

  close(code = 1000): void {
    this.closedWith = code;
  }

  /** The server sends a frame. */
  receive(message: unknown): void {
    this.onmessage?.({ data: typeof message === "string" ? message : JSON.stringify(message) });
  }

  /** The connection drops. */
  drop(code = 1006): void {
    this.onclose?.({ code });
  }
}

export class FakeAppState implements AppStateLike {
  private state = "active";
  private readonly listeners = new Set<(state: string) => void>();

  current(): string {
    return this.state;
  }

  subscribe(listener: (state: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  set(state: string): void {
    this.state = state;
    for (const listener of this.listeners) listener(state);
  }
}
