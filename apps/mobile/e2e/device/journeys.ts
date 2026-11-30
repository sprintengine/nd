/**
 * The four journeys of the design walkthrough, as steps the device harness
 * runs. Elements are found by accessibility id: a screen's `screen-<name>`
 * testID, or a control's testID (buttons, rows and chips default to their
 * label). Each journey starts from a demo person through a deep link.
 */
export type Step =
  /** Open a deep link (nightdock://…). */
  | { readonly open: string }
  /** Wait for a screen. */
  | { readonly screen: string }
  /** Scroll until a control is on screen, then tap it. */
  | { readonly tap: string }
  /** Tap the top bar's back arrow. */
  | { readonly back: true }
  /** Scroll back to the top of the screen. */
  | { readonly top: true }
  /** Wait a fixed time (for a demo charger to answer). */
  | { readonly wait: number }
  /** Save a screenshot. */
  | { readonly shot: string; readonly settle?: number };

export interface Journey {
  readonly name: string;
  readonly title: string;
  readonly steps: readonly Step[];
}

const demo = (scenario: "new" | "booked" | "host"): Step => ({
  open: `nightdock://demo/${scenario}`,
});

export const JOURNEYS: readonly Journey[] = [
  {
    name: "driver",
    title: "Driver, first time: finding and booking a charger",
    steps: [
      demo("new"),
      { screen: "screen-home-new" },
      { shot: "home-new", settle: 2500 },
      { tap: "See all on the map" },
      { screen: "screen-nearby" },
      { shot: "nearby", settle: 3000 },
      { tap: "charger-Aoife" },
      { shot: "nearby-selected", settle: 1500 },
      { tap: "View charger" },
      { screen: "screen-charger" },
      { shot: "charger", settle: 2000 },
      { tap: "See all reviews" },
      { screen: "screen-reviews" },
      { shot: "reviews" },
      { tap: "Report Ciara" },
      { shot: "report-review" },
      { tap: "Cancel" },
      { back: true },
      { screen: "screen-charger" },
      { tap: "Book" },
      { screen: "screen-book" },
      { shot: "book" },
      { tap: "Host approves each booking" },
      { top: true },
      { shot: "book-request" },
      { tap: "Instant book" },
      { tap: "Book and hold" },
      { screen: "screen-confirmed" },
      { shot: "confirmed", settle: 2000 },
      { tap: "Cancel booking" },
      { shot: "cancel-booking" },
      { tap: "Keep it" },
    ],
  },
  {
    name: "night",
    title: "Driver, on the night: arriving, charging, paying, rating",
    steps: [
      demo("booked"),
      { screen: "screen-home-driver" },
      { shot: "home-driver", settle: 2500 },
      { tap: "I'm here" },
      { screen: "screen-arrive" },
      { shot: "arrive" },
      { tap: "Start charging" },
      { shot: "arrive-scheduled" },
      { tap: "Starting" },
      { top: true },
      { shot: "arrive-starting" },
      { tap: "No response" },
      { top: true },
      { shot: "arrive-no-response" },
      { tap: "Scheduled" },
      { tap: "See the session" },
      { screen: "screen-session" },
      { tap: "Charging" },
      { top: true },
      { shot: "session-charging" },
      { tap: "Car paused" },
      { top: true },
      { shot: "session-car-paused" },
      { tap: "Failed" },
      { top: true },
      { shot: "session-failed" },
      { tap: "Not heard from" },
      { top: true },
      { shot: "session-not-heard-from" },
      { tap: "Charging" },
      { tap: "Stop charging" },
      { shot: "stop-sheet" },
      { tap: "Confirm stop" },
      { screen: "screen-receipt" },
      { shot: "receipt", settle: 1500 },
      { tap: "Charger failed" },
      { top: true },
      { shot: "receipt-released" },
      { tap: "Completed" },
      { tap: "Rate your stay" },
      { screen: "screen-rate-host" },
      { tap: "5 stars" },
      { shot: "rate-host" },
      { tap: "Send review" },
      { shot: "rate-host-thanks" },
      { tap: "Done" },
    ],
  },
  {
    name: "host",
    title: "Host: running a charger that others book",
    steps: [
      demo("host"),
      { screen: "screen-host-home" },
      { shot: "host-home", settle: 2500 },
      { tap: "Switch charger" },
      { shot: "host-chargers" },
      { tap: "Close sheet" },
      { tap: "request-Siobhán" },
      { screen: "screen-request" },
      { shot: "request" },
      { tap: "Decline" },
      { shot: "decline-sheet" },
      { tap: "Keep it" },
      { tap: "Approve" },
      { shot: "request-approved" },
      { tap: "Done" },
      { screen: "screen-host-home" },
      { tap: "action-Tonight" },
      { screen: "screen-tonight" },
      { shot: "tonight" },
      { tap: "Emergency stop" },
      { shot: "emergency-stop-sheet" },
      { tap: "Keep charging" },
      { back: true },
      { screen: "screen-host-home" },
      { tap: "Bookings" },
      { screen: "screen-bookings" },
      { shot: "bookings-host" },
      { tap: "I've booked" },
      { shot: "bookings-driver" },
      { tap: "On my charger" },
      { tap: "Rate Ruairí" },
      { screen: "screen-rate-driver" },
      { tap: "4 stars" },
      { shot: "rate-driver" },
      { tap: "Send review" },
      { shot: "rate-driver-thanks" },
      { tap: "Done" },
      { open: "nightdock://host/earnings" },
      { screen: "screen-earnings" },
      { shot: "earnings" },
      { open: "nightdock://host/settings" },
      { screen: "screen-settings" },
      { shot: "settings" },
      { tap: "Connection details" },
      { shot: "connection-details" },
      { tap: "Done" },
    ],
  },
  {
    name: "setup",
    title: "Setup and account: listing a Zappi, and the rest",
    steps: [
      demo("new"),
      { screen: "screen-home-new" },
      { tap: "Share your charger" },
      { screen: "screen-connect" },
      { shot: "connect" },
      { tap: "I've entered them" },
      { shot: "connect-waiting" },
      { wait: 4000 },
      { shot: "connect-connected" },
      { tap: "Already used elsewhere" },
      { tap: "Check the values again" },
      { tap: "I've entered them" },
      { wait: 4000 },
      { shot: "connect-taken" },
      demo("host"),
      { screen: "screen-host-home" },
      { tap: "Account" },
      { screen: "screen-account" },
      { shot: "account" },
      { tap: "Delete account" },
      { shot: "delete-account" },
      { tap: "Keep it" },
      { tap: "Help" },
      { screen: "screen-help" },
      { shot: "help" },
    ],
  },
];
