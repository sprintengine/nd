import type { Problem } from "@nd/domain";

/**
 * How a request to the API failed.
 *
 * - `problem`: the API answered with a problem document (`application/problem+json`).
 * - `network`: the request never got an answer, because the device is offline or the
 *   API cannot be reached.
 * - `timeout`: the API did not answer in time.
 * - `invalid-response`: the API answered with something that is not in its contract.
 * - `not-available-yet`: the app cannot do this yet (a later stage builds it).
 */
export type ApiErrorKind =
  "problem" | "network" | "timeout" | "invalid-response" | "not-available-yet";

/** Parts of the app that later stages build, behind a seam that fails with `not-available-yet`. */
export type LaterFeature =
  "card-authentication" | "charger-details" | "device-location" | "vehicle-plate";

const MESSAGES = {
  network: "No connection. Check your signal and try again.",
  timeout: "NightDock is taking too long to answer. Try again in a moment.",
  "invalid-response": "Something went wrong on our side. Try again in a moment.",
} as const;

const LATER: Record<LaterFeature, string> = {
  "card-authentication":
    "Your bank wants to confirm this payment, and the app can't ask you to do that yet. The booking will lapse on its own.",
  "charger-details": "The app can't take your charger's details yet.",
  "device-location": "The app can't use your location yet.",
  "vehicle-plate": "The app can't ask for your number plate yet, so it can't book for you.",
};

/**
 * The one error that every request to the API fails with. `code` is stable:
 * the problem's own code, or the kind for failures that have no problem
 * document. `message` is written to be shown as it is. `requestId` names the
 * request in the API's logs, when there was a request.
 */
export class ApiError extends Error {
  override readonly name = "ApiError";
  readonly kind: ApiErrorKind;
  readonly code: string;
  readonly status: number | null;
  readonly requestId: string | null;
  readonly problem: Problem | null;

  private constructor(
    kind: ApiErrorKind,
    code: string,
    message: string,
    status: number | null,
    requestId: string | null,
    problem: Problem | null,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.kind = kind;
    this.code = code;
    this.status = status;
    this.requestId = requestId;
    this.problem = problem;
  }

  /** The API refused the request and said why. */
  static fromProblem(problem: Problem): ApiError {
    return new ApiError(
      "problem",
      problem.code,
      problem.detail ?? problem.title,
      problem.status,
      problem.requestId,
      problem,
    );
  }

  static network(requestId: string, cause?: unknown): ApiError {
    return new ApiError("network", "network", MESSAGES.network, null, requestId, null, { cause });
  }

  static timeout(requestId: string): ApiError {
    return new ApiError("timeout", "timeout", MESSAGES.timeout, null, requestId, null);
  }

  static invalidResponse(status: number, requestId: string, cause?: unknown): ApiError {
    return new ApiError(
      "invalid-response",
      "invalid-response",
      MESSAGES["invalid-response"],
      status,
      requestId,
      null,
      { cause },
    );
  }

  /** A seam that a later stage fills in. It never pretends to succeed. */
  static notAvailableYet(feature: LaterFeature): ApiError {
    return new ApiError(
      "not-available-yet",
      `not-available-yet:${feature}`,
      LATER[feature],
      null,
      null,
      null,
    );
  }
}

/**
 * What a screen shows when something fails: the API's own words for an
 * `ApiError`, and the screen's `fallback` for anything else.
 */
export function failureText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}
