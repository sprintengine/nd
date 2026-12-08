import { problemSchema } from "@nd/domain";

import { ApiError } from "./errors.ts";

/** The parts of `fetch` the client uses, so tests can pass a fake. */
export type Fetch = (url: string, init: FetchInit) => Promise<FetchResponse>;

export interface FetchInit {
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly body?: string;
  readonly signal: AbortSignal;
  /** Never the platform's cookie jar: the session's cookie is sent by hand. */
  readonly credentials: "omit";
}

export interface FetchResponse {
  readonly status: number;
  readonly headers: { get(name: string): string | null };
  text(): Promise<string>;
}

export interface HttpOptions {
  /** The API's origin and any path before its routes, without a trailing slash. */
  readonly baseUrl: string;
  readonly fetch: Fetch;
  /** The session's Cookie header, or "" when nobody is signed in. */
  readonly cookie: () => Promise<string>;
  /** A Set-Cookie header the API sent, such as a renewed session. */
  readonly onSetCookie?: (header: string) => void;
  /** The API refused a request with 401: nobody is signed in any more. */
  readonly onUnauthorized?: () => void;
  /** Milliseconds before a request is given up; 15 seconds unless set. */
  readonly timeoutMs?: number;
  /** How many more times a failed GET is tried; 2 unless set. Other methods are never retried. */
  readonly retries?: number;
  /** Milliseconds before the first retry; each later one waits twice as long. */
  readonly retryDelayMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly newRequestId?: () => string;
}

export type Query = Record<string, string | number | boolean | undefined>;

/** What the client needs of a contract schema from `@nd/domain`. */
export interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false; error: unknown };
}

export interface RequestOptions<T> {
  readonly query?: Query;
  /** A JSON body. POST and PATCH always send one, `{}` when there is nothing to say. */
  readonly body?: unknown;
  /** The schema of a successful response's body. */
  readonly schema: Schema<T>;
  /** Milliseconds before this request is given up, when it needs longer than usual. */
  readonly timeoutMs?: number;
}

export type Method = "GET" | "POST" | "PATCH";

/** Statuses after which a GET is worth trying again: the API or its proxy was briefly unavailable. */
const RETRY_STATUSES = new Set([502, 503, 504]);

const DEFAULT_TIMEOUT_MS = 15_000;

/** A request id the API accepts (`x-request-id`), so a failure can be found in its logs. */
function randomRequestId(): string {
  const random = Math.random().toString(36).slice(2, 12);
  return `app-${Date.now().toString(36)}-${random}`;
}

function urlOf(baseUrl: string, path: string, query: Query | undefined): string {
  const search = Object.entries(query ?? {})
    .filter((entry): entry is [string, string | number | boolean] => entry[1] !== undefined)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join("&");
  return `${baseUrl}${path}${search === "" ? "" : `?${search}`}`;
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false; error: unknown } {
  try {
    return { ok: true, value: text === "" ? undefined : JSON.parse(text) };
  } catch (error) {
    return { ok: false, error };
  }
}

export interface Http {
  request<T>(method: Method, path: string, options: RequestOptions<T>): Promise<T>;
}

/**
 * JSON over HTTP to the API, with the session's cookie. Every failure becomes
 * an `ApiError`. Each attempt has a timeout. Only GET is retried (on no
 * answer, a timeout or 502, 503 or 504), since only GET is safe to send twice.
 */
export function createHttp(options: HttpOptions): Http {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = options.retries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 500;
  const sleep =
    options.sleep ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }));
  const newRequestId = options.newRequestId ?? randomRequestId;

  async function attempt(
    method: Method,
    url: string,
    body: string | undefined,
    requestId: string,
    limitMs: number,
  ): Promise<FetchResponse> {
    const cookie = await options.cookie();
    const headers: Record<string, string> = {
      accept: "application/json",
      "x-request-id": requestId,
      ...(cookie === "" ? {} : { cookie }),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    };
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, limitMs);
    try {
      return await options.fetch(url, {
        method,
        headers,
        ...(body === undefined ? {} : { body }),
        signal: controller.signal,
        credentials: "omit",
      });
    } catch (error) {
      // Only the timer aborts a request.
      throw controller.signal.aborted
        ? ApiError.timeout(requestId)
        : ApiError.network(requestId, error);
    } finally {
      clearTimeout(timer);
    }
  }

  async function settle<T>(response: FetchResponse, schema: Schema<T>, sentId: string): Promise<T> {
    const requestId = response.headers.get("x-request-id") ?? sentId;
    const setCookie = response.headers.get("set-cookie");
    if (setCookie !== null && setCookie !== "") options.onSetCookie?.(setCookie);
    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      throw ApiError.network(requestId, error);
    }
    const json = parseJson(text);
    if (response.status >= 200 && response.status < 300) {
      if (!json.ok) throw ApiError.invalidResponse(response.status, requestId, json.error);
      const parsed = schema.safeParse(json.value);
      if (!parsed.success) throw ApiError.invalidResponse(response.status, requestId, parsed.error);
      return parsed.data;
    }
    if (response.status === 401) options.onUnauthorized?.();
    const problem = json.ok ? problemSchema.safeParse(json.value) : undefined;
    if (problem?.success === true) throw ApiError.fromProblem(problem.data);
    throw ApiError.invalidResponse(response.status, requestId, json.ok ? undefined : json.error);
  }

  return {
    async request(method, path, request) {
      const url = urlOf(options.baseUrl, path, request.query);
      const body =
        request.body !== undefined || method !== "GET"
          ? JSON.stringify(request.body ?? {})
          : undefined;
      const limitMs = request.timeoutMs ?? timeoutMs;
      const tries = method === "GET" ? retries + 1 : 1;
      const requestId = newRequestId();
      for (let n = 1; ; n++) {
        let response: FetchResponse;
        try {
          response = await attempt(method, url, body, requestId, limitMs);
        } catch (error) {
          if (n >= tries) throw error;
          await sleep(retryDelayMs * 2 ** (n - 1));
          continue;
        }
        if (n < tries && RETRY_STATUSES.has(response.status)) {
          await sleep(retryDelayMs * 2 ** (n - 1));
          continue;
        }
        return settle(response, request.schema, requestId);
      }
    },
  };
}
