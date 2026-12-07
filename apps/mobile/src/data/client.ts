/**
 * What the screens need from the back end. Every request and response type is
 * the API's own contract from `@nd/domain` (the Zod schemas that the API
 * validates with), so the mock and the API client are interchangeable.
 *
 * `createMockClient()` (./mock/client.ts) is the demo back end. The API client
 * (./api/client.ts) talks to the API over REST with the Better Auth session,
 * and to `/ws` for `onMessage`.
 */
import type {
  Arrival,
  ArriveBody,
  Booking,
  ChargerCredentials,
  ChargerListing,
  ChargerOnboarding,
  ChargerSearchQuery,
  ChargerSearchResult,
  ChargerSettingsPatch,
  CreateBookingBody,
  CreateChargerBody,
  CreatedBooking,
  EmergencyStop,
  HostCharger,
  HostDashboard,
  Me,
  OwnReview,
  PendingReviews,
  Receipt,
  ReviewInput,
  ReviewPage,
  ReviewReportBody,
  SavedCards,
  ServerMessage,
  SessionState,
  StartChargingBody,
} from "@nd/domain";

/** A slot as the driver books it. */
export interface Night {
  readonly start: Date;
  readonly end: Date;
}

/** Everything the app can ask of the back end. */
export interface NdClient {
  /** "mock" for the demo back end, "api" for the API. Screens show demo controls only on the mock. */
  readonly kind: "mock" | "api";
  /** The current time as the back end sees it (the mock runs a demo clock). */
  now(): Date;

  me(): Promise<Me>;
  savedCards(): Promise<SavedCards>;
  pendingReviews(): Promise<PendingReviews>;

  searchChargers(query: ChargerSearchQuery): Promise<readonly ChargerSearchResult[]>;
  charger(id: string): Promise<ChargerListing>;
  chargerReviews(id: string): Promise<ReviewPage>;
  reportReview(reviewId: string, body: ReviewReportBody): Promise<void>;

  createBooking(body: CreateBookingBody): Promise<CreatedBooking>;
  /** The caller's bookings as a driver, soonest first. */
  myBookings(): Promise<readonly Booking[]>;
  booking(id: string): Promise<Booking>;
  cancelBooking(id: string): Promise<Booking>;
  arrive(id: string, body?: ArriveBody): Promise<Arrival>;
  startCharging(id: string, body?: StartChargingBody): Promise<SessionState>;
  stopCharging(id: string): Promise<SessionState>;
  session(id: string): Promise<SessionState>;
  receipt(id: string): Promise<Receipt>;
  review(bookingId: string, input: ReviewInput): Promise<OwnReview>;
  dispute(bookingId: string, reason: string): Promise<void>;

  hostDashboard(): Promise<HostDashboard>;
  /** The host's bookings on their chargers, by start. */
  hostBookings(): Promise<readonly Booking[]>;
  approve(bookingId: string): Promise<Booking>;
  decline(bookingId: string): Promise<Booking>;
  hostCharger(id: string): Promise<HostCharger>;
  updateCharger(id: string, patch: ChargerSettingsPatch): Promise<HostCharger>;
  emergencyStop(chargerId: string): Promise<EmergencyStop>;
  createCharger(body: CreateChargerBody): Promise<ChargerCredentials>;
  chargerOnboarding(id: string, waitSeconds: number): Promise<ChargerOnboarding>;

  deleteAccount(): Promise<void>;
  signOut(): Promise<void>;

  /** Realtime messages (the API's `/ws`), parsed with `serverMessageSchema`. */
  onMessage(listener: (message: ServerMessage) => void): () => void;
  /** Something the screens show has changed: refetch what is on screen. */
  onChange(listener: () => void): () => void;

  /** Demo controls; only the mock has them. */
  readonly demo?: DemoControls;
}

/** Which home a demo starts on: the three people in the mock-ups. */
export const SCENARIOS = ["new", "booked", "host"] as const;
export type Scenario = (typeof SCENARIOS)[number];

/** How a remote start ends in the demo. */
export type StartOutcome = "charging" | "no_response";

/** States the mock-ups' preview strips switch between. Not part of the app. */
export interface DemoControls {
  readonly scenario: Scenario;
  setScenario(scenario: Scenario): void;
  /** Whether the next booking is instant (true) or a request the host approves. */
  readonly instantBook: boolean;
  setInstantBook(instant: boolean): void;
  readonly startOutcome: StartOutcome;
  setStartOutcome(outcome: StartOutcome): void;
  /** Put a booking's session in a state, as the session screen's preview strip does. */
  setSession(bookingId: string, state: DemoSessionState): void;
  /** Whether a finished booking was charged or released, as the receipt's preview strip does. */
  setReceiptOutcome(bookingId: string, outcome: "charged" | "released"): void;
  /** How the connect screen's charger answers. */
  readonly onboardingOutcome: "connects" | "taken";
  setOnboardingOutcome(outcome: "connects" | "taken"): void;
}

export const DEMO_SESSION_STATES = [
  "scheduled",
  "starting",
  "charging",
  "suspended_ev",
  "suspended_evse",
  "failed",
  "stale",
  "stopped",
] as const;
export type DemoSessionState = (typeof DEMO_SESSION_STATES)[number];
