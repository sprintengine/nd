/**
 * What the screens need from the back end. Every request and response type is
 * the API's own contract from `@nd/domain` (the Zod schemas the API validates
 * with), so phase 2 can put the real HTTP and WebSocket client behind this
 * interface without touching a screen.
 *
 * Phase 1 runs on `createMockClient()` (./mock/client.ts). Phase 2 adds an
 * implementation over REST with the Better Auth session, `/ws` for `onMessage`,
 * and Stripe's React Native SDK for the card hold (`CreatedBooking.paymentAction`).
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
  RatingSummary,
  Receipt,
  ReviewInput,
  ReviewPage,
  ReviewReportBody,
  SavedCards,
  ServerMessage,
  SessionState,
  StartChargingBody,
} from "@nd/domain";

/* ------------------------------------------------------------------------- *
 * API gaps. The mock-ups show a few things the API does not send yet. Each is
 * an explicit extension of a contract type, so phase 2 either adds the field
 * to the contract in @nd/domain (and the API) or drops it from the screen.
 * ------------------------------------------------------------------------- */

/** How the charger looks, for the drawing; the API knows the model, not the colour. */
export type ChargerFinish = "white" | "black";

/** A neighbourhood to show next to an approximate position ("Ranelagh"). */
interface AreaExtras {
  /** Gap: a coarse area name for the approximate position. */
  readonly area: string;
  /** Gap: the unit's colour, for the drawing. */
  readonly finish: ChargerFinish;
}

/** A search result as the nearby list shows it. */
export type NearbyCharger = ChargerSearchResult &
  AreaExtras & {
    /** Gap: search results carry the host's rating but not their first name. */
    readonly hostFirstName: string;
  };

/** A listing as the charger screen shows it. */
export type ChargerDetail = ChargerListing &
  AreaExtras & {
    /** Gap: the host's free-cancellation cutoff before the start, in minutes. */
    readonly cancellationCutoffMinutes: number;
    /** Gap: visible reviews per star, 5 down to 1, for the bar chart on Reviews. */
    readonly ratingCounts: readonly [number, number, number, number, number];
  };

/** A booking in a list, with what the session delivered. */
export type BookingWithEnergy = Booking & {
  /** Gap: energy delivered, for the host's and driver's past bookings (receipt has it per booking). */
  readonly kwh: number | null;
  /** Gap: the host's first name, for the driver's bookings ("Aoife's charger"). */
  readonly hostFirstName: string;
  /** Gap: when the driver checked in, once arrived. */
  readonly arrivedAt: string | null;
};

/** The signed-in person as Account shows them. */
export type Profile = Me & {
  /** Gap: the area they live in, as they gave it. */
  readonly area: string;
  /** Gap: when they joined. */
  readonly memberSince: string;
  /** Gap: their own ratings, as a driver and (for hosts) as a host. */
  readonly driverRating: RatingSummary;
  readonly hostRating: RatingSummary | null;
};

/** A host's charger with its live connection state, for the host screens. */
export type HostChargerDetail = HostCharger &
  AreaExtras & {
    /** Gap: the charger's label ("Larch Grove"); the API has only the address. */
    readonly name: string;
    readonly lastHeartbeatAt: string | null;
    /** Gap: the free-cancellation cutoff, in minutes; not yet a charger setting. */
    readonly cancellationCutoffMinutes: number;
  };

/** A slot as the driver books it. */
export interface Night {
  readonly start: Date;
  readonly end: Date;
}

/** Everything the app can ask of the back end. */
export interface NdClient {
  /** "mock" in phase 1; screens show demo controls only for the mock. */
  readonly kind: "mock" | "api";
  /** The current time as the back end sees it (the mock runs a demo clock). */
  now(): Date;

  me(): Promise<Profile>;
  savedCards(): Promise<SavedCards>;
  pendingReviews(): Promise<PendingReviews>;

  searchChargers(query: ChargerSearchQuery): Promise<readonly NearbyCharger[]>;
  charger(id: string): Promise<ChargerDetail>;
  chargerReviews(id: string): Promise<ReviewPage>;
  reportReview(reviewId: string, body: ReviewReportBody): Promise<void>;

  createBooking(body: CreateBookingBody): Promise<CreatedBooking>;
  /** The caller's bookings as a driver, soonest first. */
  myBookings(): Promise<readonly BookingWithEnergy[]>;
  booking(id: string): Promise<BookingWithEnergy>;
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
  hostBookings(): Promise<readonly BookingWithEnergy[]>;
  approve(bookingId: string): Promise<Booking>;
  decline(bookingId: string): Promise<Booking>;
  hostCharger(id: string): Promise<HostChargerDetail>;
  updateCharger(id: string, patch: ChargerSettingsPatch): Promise<HostChargerDetail>;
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

/** Which home a phase 1 demo starts on: the three persons in the mock-ups. */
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
