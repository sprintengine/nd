import {
  accountDeletionScheduledSchema,
  arrivalSchema,
  bookingListSchema,
  bookingSchema,
  chargerCredentialsSchema,
  chargerListingSchema,
  chargerOnboardingSchema,
  chargerSearchResultsSchema,
  createdBookingSchema,
  disputeCreatedSchema,
  emergencyStopSchema,
  hostChargerSchema,
  hostDashboardSchema,
  meSchema,
  ownReviewSchema,
  pendingReviewsSchema,
  receiptSchema,
  reviewPageSchema,
  reviewReportCreatedSchema,
  savedCardsSchema,
  type ServerMessage,
  sessionStateSchema,
} from "@nd/domain";

import type { NdClient } from "../client.ts";
import { ApiError } from "./errors.ts";
import type { Http } from "./http.ts";
import type { Realtime } from "./realtime.ts";
import type { Session } from "./session.ts";

/** Lists ask for this many bookings, the most the API gives in one page. */
const LIST_LIMIT = 200;

/** The longest dispute reason the API takes; longer text goes in `details`. */
const REASON_MAX = 200;

/** The NdClient that talks to the API, with the session it signs in with. */
export interface ApiClient extends NdClient {
  readonly kind: "api";
  /** Who is signed in; the screens' `DataProvider` waits for it. */
  readonly auth: Session;
}

export interface ApiClientDeps {
  readonly http: Http;
  readonly session: Session;
  /** Opens the realtime socket, which reports to these handlers. */
  readonly realtime: (handlers: {
    readonly onMessage: (message: ServerMessage) => void;
    readonly onChange: () => void;
    readonly onAuthLost: () => void;
  }) => Realtime;
  readonly now?: () => Date;
}

const byStart = (a: { start: string }, b: { start: string }) =>
  Date.parse(a.start) - Date.parse(b.start);

const at = (id: string) => encodeURIComponent(id);

/** A query value that the contract types loosely (it coerces), as text. */
const text = (value: unknown) =>
  typeof value === "number" || typeof value === "string" ? String(value) : undefined;

/**
 * One method per route of the API. Responses are parsed with the API's own
 * schemas from `@nd/domain`, and every failure is an `ApiError` (./errors.ts).
 * A change that a method makes is announced on `onChange`, as are changes
 * that the realtime socket reports.
 */
export function createApiClient(deps: ApiClientDeps): ApiClient {
  const { http, session } = deps;
  const changeListeners = new Set<() => void>();
  const messageListeners = new Set<(message: ServerMessage) => void>();
  const changed = () => {
    for (const listener of changeListeners) listener();
  };
  const realtime = deps.realtime({
    onMessage(message) {
      for (const listener of messageListeners) listener(message);
    },
    onChange: changed,
    // A session that ended signs the device out; a failed check changes nothing.
    onAuthLost() {
      void session.refresh().catch(() => undefined);
    },
  });

  // The socket is opened with one person's cookie, so it belongs to that
  // person. When someone else signs in, it is closed and opened again.
  const initial = session.state();
  let socketUser = initial.status === "signed-in" ? initial.user.id : undefined;
  session.subscribe((state) => {
    const user = state.status === "signed-in" ? state.user.id : undefined;
    if (user !== socketUser) {
      if (socketUser !== undefined) realtime.stop();
      if (user !== undefined) realtime.start();
      socketUser = user;
    }
    changed();
  });
  if (socketUser !== undefined) realtime.start();

  /** Runs a request that changes something, then tells the screens. */
  async function change<T>(request: Promise<T>): Promise<T> {
    const result = await request;
    changed();
    return result;
  }

  return {
    kind: "api",
    auth: session,
    now: deps.now ?? (() => new Date()),

    me: () => http.request("GET", "/me", { schema: meSchema }),
    savedCards: () => http.request("GET", "/me/payment-methods", { schema: savedCardsSchema }),
    pendingReviews: () =>
      http.request("GET", "/me/reviews/pending", { schema: pendingReviewsSchema }),

    async searchChargers(query) {
      const { results } = await http.request("GET", "/chargers", {
        query: {
          lat: text(query.lat),
          lng: text(query.lng),
          radius: text(query.radius),
          from: query.from,
          to: query.to,
        },
        schema: chargerSearchResultsSchema,
      });
      return results;
    },
    charger: (id) => http.request("GET", `/chargers/${at(id)}`, { schema: chargerListingSchema }),
    chargerReviews: (id) =>
      http.request("GET", `/chargers/${at(id)}/reviews`, { schema: reviewPageSchema }),
    async reportReview(reviewId, body) {
      await http.request("POST", `/reviews/${at(reviewId)}/report`, {
        body,
        schema: reviewReportCreatedSchema,
      });
    },

    async createBooking(body) {
      const created = await change(
        http.request("POST", "/bookings", { body, schema: createdBookingSchema }),
      );
      // The bank wants the driver to confirm the hold (3-D Secure) in Stripe's
      // SDK, which a later stage adds. The booking lapses unless it is confirmed.
      if (created.paymentAction !== null) throw ApiError.notAvailableYet("card-authentication");
      return created;
    },
    async myBookings() {
      const { bookings } = await http.request("GET", "/bookings", {
        query: { limit: LIST_LIMIT },
        schema: bookingListSchema,
      });
      return [...bookings].sort(byStart);
    },
    booking: (id) => http.request("GET", `/bookings/${at(id)}`, { schema: bookingSchema }),
    cancelBooking: (id) =>
      change(http.request("POST", `/bookings/${at(id)}/cancel`, { schema: bookingSchema })),
    arrive: (id, body) =>
      change(
        http.request("POST", `/bookings/${at(id)}/arrive`, {
          body: body ?? {},
          schema: arrivalSchema,
        }),
      ),
    startCharging: (id, body) =>
      change(
        http.request("POST", `/bookings/${at(id)}/start`, {
          body: body ?? {},
          schema: sessionStateSchema,
        }),
      ),
    stopCharging: (id) =>
      change(http.request("POST", `/bookings/${at(id)}/stop`, { schema: sessionStateSchema })),
    session: (id) =>
      http.request("GET", `/bookings/${at(id)}/session`, { schema: sessionStateSchema }),
    receipt: (id) => http.request("GET", `/bookings/${at(id)}/receipt`, { schema: receiptSchema }),
    review: (bookingId, input) =>
      change(
        http.request("POST", `/bookings/${at(bookingId)}/review`, {
          body: input,
          schema: ownReviewSchema,
        }),
      ),
    async dispute(bookingId, text) {
      const reason = text.trim();
      const body =
        reason.length <= REASON_MAX
          ? { reason }
          : { reason: `${reason.slice(0, REASON_MAX - 1).trimEnd()}…`, details: reason };
      await change(
        http.request("POST", `/bookings/${at(bookingId)}/dispute`, {
          body,
          schema: disputeCreatedSchema,
        }),
      );
    },

    hostDashboard: () => http.request("GET", "/hosts/dashboard", { schema: hostDashboardSchema }),
    async hostBookings() {
      const { bookings } = await http.request("GET", "/hosts/bookings", {
        query: { limit: LIST_LIMIT },
        schema: bookingListSchema,
      });
      return [...bookings].sort(byStart);
    },
    approve: (bookingId) =>
      change(http.request("POST", `/bookings/${at(bookingId)}/approve`, { schema: bookingSchema })),
    decline: (bookingId) =>
      change(http.request("POST", `/bookings/${at(bookingId)}/decline`, { schema: bookingSchema })),
    hostCharger: (id) =>
      http.request("GET", `/hosts/chargers/${at(id)}`, { schema: hostChargerSchema }),
    updateCharger: (id, patch) =>
      change(
        http.request("PATCH", `/hosts/chargers/${at(id)}`, {
          body: patch,
          schema: hostChargerSchema,
        }),
      ),
    emergencyStop: (chargerId) =>
      change(
        http.request("POST", `/hosts/chargers/${at(chargerId)}/stop`, {
          schema: emergencyStopSchema,
        }),
      ),
    createCharger: (body) =>
      change(http.request("POST", "/hosts/chargers", { body, schema: chargerCredentialsSchema })),
    chargerOnboarding: (id, waitSeconds) =>
      http.request("GET", `/hosts/chargers/${at(id)}/onboarding`, {
        query: { wait: waitSeconds },
        schema: chargerOnboardingSchema,
        // The API holds the request open while it waits for the charger.
        timeoutMs: waitSeconds * 1000 + 15_000,
      }),

    async deleteAccount() {
      await http.request("POST", "/me/delete", { schema: accountDeletionScheduledSchema });
      // The API has signed the account out everywhere; forget the session here too.
      await session.signOut();
    },
    signOut: () => session.signOut(),

    onMessage(listener) {
      messageListeners.add(listener);
      return () => messageListeners.delete(listener);
    },
    onChange(listener) {
      changeListeners.add(listener);
      return () => changeListeners.delete(listener);
    },
  };
}
