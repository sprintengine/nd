/**
 * Phase 1 demo data: the people, chargers and numbers of the approved
 * mock-ups, placed around Ranelagh, Dublin 6 (the same centre as the API's
 * seed data). All names, addresses, plates and identifiers are invented.
 */
import type { RatingCounts } from "@nd/domain";

import type { ChargerFinish } from "../client.ts";

/** A fixed, valid v4-shaped UUID for demo record `n`. */
export function demoId(kind: number, n: number): string {
  return `00000000-0000-4000-8${String(kind).padStart(3, "0")}-${String(n).padStart(12, "0")}`;
}

export const ID = {
  me: demoId(1, 1),
  hostCharger: demoId(2, 100),
  card: "pm_demo4821",
} as const;

export interface DemoCharger {
  readonly id: string;
  readonly slug: string;
  readonly hostFirstName: string;
  readonly hostSinceDaysAgo: number;
  readonly model: "glo" | "v2";
  readonly finish: ChargerFinish;
  readonly connectorType: "tethered" | "untethered";
  readonly maxKw: number;
  readonly pricePerHourCents: number;
  readonly rating: number | null;
  readonly reviewCount: number;
  readonly ratingCounts: RatingCounts;
  readonly instantBook: boolean;
  readonly area: string;
  readonly address: string;
  /** The exact spot, only ever sent after booking. */
  readonly location: { readonly lat: number; readonly lng: number };
  /** Snapped about 150 m away: what search and the listing send. */
  readonly approximate: { readonly lat: number; readonly lng: number };
  readonly distanceM: number;
  /** Nightly hours offered, as wall-clock hours in Dublin. */
  readonly fromHour: number;
  readonly toHour: number;
}

export const CHARGERS: readonly DemoCharger[] = [
  {
    id: demoId(2, 1),
    slug: "aoife",
    hostFirstName: "Aoife",
    hostSinceDaysAgo: 170,
    model: "glo",
    finish: "black",
    connectorType: "tethered",
    maxKw: 7.4,
    pricePerHourCents: 240,
    rating: 4.9,
    reviewCount: 38,
    ratingCounts: [35, 2, 1, 0, 0],
    instantBook: true,
    area: "Ranelagh",
    address: "3 Fern Court, Ranelagh, Dublin 6",
    location: { lat: 53.32905, lng: -6.25386 },
    approximate: { lat: 53.3296, lng: -6.2551 },
    distanceM: 500,
    fromHour: 23,
    toHour: 7,
  },
  {
    id: demoId(2, 2),
    slug: "declan",
    hostFirstName: "Declan",
    hostSinceDaysAgo: 300,
    model: "v2",
    finish: "white",
    connectorType: "tethered",
    maxKw: 7.4,
    pricePerHourCents: 220,
    rating: 4.8,
    reviewCount: 21,
    ratingCounts: [17, 4, 0, 0, 0],
    instantBook: false,
    area: "Rathmines",
    address: "11 Millrace Road, Rathmines, Dublin 6",
    location: { lat: 53.32314, lng: -6.26391 },
    approximate: { lat: 53.3226, lng: -6.2646 },
    distanceM: 600,
    fromHour: 23,
    toHour: 7,
  },
  {
    id: demoId(2, 3),
    slug: "padraig",
    hostFirstName: "Pádraig",
    hostSinceDaysAgo: 120,
    model: "glo",
    finish: "black",
    connectorType: "tethered",
    maxKw: 7.4,
    pricePerHourCents: 280,
    rating: 4.7,
    reviewCount: 15,
    ratingCounts: [11, 3, 1, 0, 0],
    instantBook: true,
    area: "Milltown",
    address: "6 Hazel Close, Milltown, Dublin 6",
    location: { lat: 53.31934, lng: -6.25205 },
    approximate: { lat: 53.3199, lng: -6.2508 },
    distanceM: 700,
    fromHour: 23,
    toHour: 7,
  },
  {
    id: demoId(2, 4),
    slug: "sinead",
    hostFirstName: "Sinéad",
    hostSinceDaysAgo: 90,
    model: "v2",
    finish: "black",
    connectorType: "untethered",
    maxKw: 7.4,
    pricePerHourCents: 200,
    rating: 5.0,
    reviewCount: 9,
    ratingCounts: [9, 0, 0, 0, 0],
    instantBook: true,
    area: "Sandford",
    address: "21 Hazel Close, Sandford, Dublin 6",
    location: { lat: 53.32204, lng: -6.24572 },
    approximate: { lat: 53.3214, lng: -6.2449 },
    distanceM: 800,
    fromHour: 23,
    toHour: 7,
  },
  {
    id: demoId(2, 5),
    slug: "orla",
    hostFirstName: "Orla",
    hostSinceDaysAgo: 40,
    model: "v2",
    finish: "white",
    connectorType: "untethered",
    maxKw: 7.4,
    pricePerHourCents: 230,
    rating: null,
    reviewCount: 2,
    ratingCounts: [2, 0, 0, 0, 0],
    instantBook: false,
    area: "Rathgar",
    address: "2 Kenilworth Park, Rathgar, Dublin 6",
    location: { lat: 53.31879, lng: -6.26801 },
    approximate: { lat: 53.3181, lng: -6.2672 },
    distanceM: 800,
    fromHour: 23,
    toHour: 7,
  },
  {
    id: demoId(2, 6),
    slug: "ciaran",
    hostFirstName: "Ciarán",
    hostSinceDaysAgo: 210,
    model: "glo",
    finish: "black",
    connectorType: "tethered",
    maxKw: 7.4,
    pricePerHourCents: 260,
    rating: 4.6,
    reviewCount: 12,
    ratingCounts: [8, 3, 1, 0, 0],
    instantBook: true,
    area: "Portobello",
    address: "8 Canal View, Portobello, Dublin 8",
    location: { lat: 53.33187, lng: -6.26482 },
    approximate: { lat: 53.3325, lng: -6.2638 },
    distanceM: 1000,
    fromHour: 23,
    toHour: 7,
  },
];

/** The demo user: hosts Larch Grove and books other people's chargers. */
export const ME = {
  id: ID.me,
  name: "Cathal Byrne",
  email: "cathal@example.com",
  phone: "+353 87 ••• 4412",
  area: "Ranelagh",
  memberSinceDaysAgo: 270,
  plate: "26-D-10421",
  card: { brand: "visa", last4: "4821", expMonth: 9, expYear: 2028 },
} as const;

/** The demo user's own charger, as its host sees it. */
export const HOST_CHARGER = {
  id: ID.hostCharger,
  name: "Larch Grove",
  address: "14 Larch Grove, Ranelagh, Dublin 6",
  location: { lat: 53.3247, lng: -6.2531 },
  area: "Ranelagh",
  chargeboxId: "ND-7Q4K2M",
  serial: "21048731",
  model: "Zappi v2.1",
  finish: "white" as ChargerFinish,
  firmware: "5.812",
  maxKw: 7.4,
  connectorType: "tethered",
  pricePerHourCents: 250,
  /** Every night except Friday (ISO weekday 5), 23:00–07:00. */
  nights: [1, 2, 3, 4, 6, 7] as readonly number[],
  from: "23:00",
  to: "07:00",
  instantBook: false,
  cancellationCutoffMinutes: 120,
  credentials: {
    wssUrl: "wss://ocpp.example.com/ocpp/",
    secret: "tR8m-Qe4v-29Lx",
  },
} as const;

/** Drivers who book the demo host's charger, with their standing among hosts. */
export const DRIVERS: Readonly<
  Record<
    string,
    { readonly rating: number | null; readonly reviews: number; readonly completed: number }
  >
> = {
  Conor: { rating: 4.9, reviews: 20, completed: 22 },
  Siobhán: { rating: 4.9, reviews: 12, completed: 14 },
  Niamh: { rating: 4.8, reviews: 8, completed: 9 },
  Ruairí: { rating: 4.7, reviews: 10, completed: 11 },
  Eoin: { rating: 5.0, reviews: 5, completed: 6 },
  Darragh: { rating: null, reviews: 2, completed: 2 },
  Ruth: { rating: 4.8, reviews: 15, completed: 17 },
  Tomás: { rating: null, reviews: 1, completed: 1 },
  Ciara: { rating: 4.9, reviews: 28, completed: 30 },
};

/** Drivers' reviews of Aoife's charger, newest first: [name, days ago, stars, comment]. */
export const AOIFE_REVIEWS: readonly (readonly [string, number, number, string])[] = [
  [
    "Ciara",
    7,
    5,
    "Easy to find, plenty of room in the driveway and the cable reached my charge port without any fuss.",
  ],
  ["Eoin", 12, 5, "Full by morning. Quiet street, felt safe leaving the car."],
  ["Niamh", 17, 5, ""],
  [
    "Darragh",
    25,
    4,
    "Worked perfectly. The drive is a bit tight if you have a big car, so reverse in.",
  ],
  ["Conor", 31, 5, "Third time here. Aoife leaves the porch light on, which helps at 23:00."],
  [
    "Ruth",
    39,
    3,
    "Charging was fine, but a van was parked across half the drive when I arrived and I had to squeeze in.",
  ],
  ["Siobhán", 45, 5, "Straightforward. Unlocked first time."],
];

/** Other chargers get two short reviews each. */
export const GENERIC_REVIEWS: readonly (readonly [string, number, number, string])[] = [
  ["Eoin", 9, 5, "Easy to find and charged overnight without any fuss."],
  ["Ciara", 20, 5, "Quiet street. The host left clear notes on where to park."],
];

/**
 * The demo host's past bookings: [days ago, driver, hours, kWh, outcome].
 * The same nights as the mock-ups' earnings page, counted back from today.
 */
export const HOST_HISTORY: readonly (readonly [
  number,
  string,
  number,
  number,
  "ok" | "noshow" | "failed",
])[] = [
  [2, "Ruairí", 8, 26.3, "ok"],
  [4, "Conor", 8, 29.1, "ok"],
  [7, "Eoin", 6, 24.0, "ok"],
  [9, "Darragh", 6, 33.8, "ok"],
  [10, "Ruth", 8, 0, "failed"],
  [12, "Tomás", 7, 0, "noshow"],
  [13, "Ciara", 8, 30.0, "ok"],
  [17, "Siobhán", 7, 24.6, "ok"],
  [21, "Ciara", 8, 38.2, "ok"],
  [25, "Conor", 8, 31.4, "ok"],
  [28, "Ciara", 8, 36.0, "ok"],
  [31, "Conor", 8, 30.8, "ok"],
  [37, "Darragh", 6, 27.3, "ok"],
  [39, "Conor", 8, 31.1, "ok"],
  [41, "Eoin", 6, 22.4, "ok"],
  [45, "Conor", 8, 28.0, "ok"],
  [50, "Ciara", 8, 35.5, "ok"],
  [53, "Conor", 8, 30.2, "ok"],
];

/** The demo user's past bookings as a driver: [days ago, charger slug, hours, kWh, outcome]. */
export const DRIVER_HISTORY: readonly (readonly [
  number,
  string,
  number,
  number,
  "ok" | "failed",
])[] = [
  [7, "declan", 8, 27.5, "ok"],
  [14, "sinead", 8, 0, "failed"],
  [20, "aoife", 6, 22.4, "ok"],
];
