/**
 * Formatting for prices, times and durations, as the mock-ups write them:
 * "€2.40", "€2.40/h", "23:00–07:00", "Sun 29 Nov", "2 h 35 m", "6 min walk".
 * Times are shown in the charger's time zone (Europe/Dublin for Irish hosts).
 */
import type { Currency } from "@nd/domain";

export const DEFAULT_TIME_ZONE = "Europe/Dublin";

/** Holds a number and its unit, or a day and its month, on one line. */
const NB = "\u00a0";

const SYMBOL: Record<Currency, string> = { EUR: "€", GBP: "£" };

/** "€19.20"; negative amounts as "−€0.55" (a true minus sign). */
export function money(cents: number, currency: Currency = "EUR"): string {
  const sign = cents < 0 ? "−" : "";
  const abs = Math.abs(cents);
  return `${sign}${SYMBOL[currency]}${String(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, "0")}`;
}

/** "€2.40/h" */
export function perHour(cents: number, currency: Currency = "EUR"): string {
  return `${money(cents, currency)}/h`;
}

/** Walking minutes for a distance, at about 80 m a minute; never below 1. */
export function walkMinutes(metres: number): number {
  return Math.max(1, Math.round(metres / 80));
}

/** "8 h", "7 h 30 m", "45 m" from minutes. */
export function hoursLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${String(m)}${NB}m`;
  return m === 0
    ? `${String(h)}${NB}h`
    : `${String(h)}${NB}h${NB}${String(m).padStart(2, "0")}${NB}m`;
}

/** "2 h 35 m" from seconds; "0 m" for nothing. */
export function durationLabel(seconds: number): string {
  const minutes = Math.max(0, Math.floor(seconds / 60));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0
    ? `${String(m)}${NB}m`
    : `${String(h)}${NB}h${NB}${String(m).padStart(2, "0")}${NB}m`;
}

/** "1:52" countdown from seconds. */
export function clockLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, "0")}`;
}

/** "14 min ago", "just now", "2 h ago". */
export function agoLabel(then: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${String(minutes)}${NB}min ago`;
  return `${String(Math.floor(minutes / 60))}${NB}h ago`;
}

export interface WallClock {
  readonly year: number;
  /** 1–12 */
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  /** 0 = Sunday */
  readonly weekday: number;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const WEEKDAYS_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const formatters = new Map<string, Intl.DateTimeFormat>();

/** The wall-clock reading of an instant in a time zone. */
export function wallClock(date: Date, timeZone: string = DEFAULT_TIME_ZONE): WallClock {
  let f = formatters.get(timeZone);
  if (f === undefined) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    });
    formatters.set(timeZone, f);
  }
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(f.formatToParts(date).find((p) => p.type === type)?.value ?? "0");
  const year = get("year");
  const month = get("month");
  const day = get("day");
  return {
    year,
    month,
    day,
    hour: get("hour") % 24,
    minute: get("minute"),
    weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
  };
}

const two = (n: number) => String(n).padStart(2, "0");

/** "23:00" */
export function timeLabel(date: Date, timeZone?: string): string {
  const w = wallClock(date, timeZone);
  return `${two(w.hour)}:${two(w.minute)}`;
}

/** "23:00–07:00" */
export function rangeLabel(start: Date, end: Date, timeZone?: string): string {
  return `${timeLabel(start, timeZone)}–${timeLabel(end, timeZone)}`;
}

/** "Sun 29" */
export function dayShort(date: Date, timeZone?: string): string {
  const w = wallClock(date, timeZone);
  return `${WEEKDAYS[w.weekday] ?? ""} ${String(w.day)}`;
}

/** "Sun 29 Nov" */
export function dayLabel(date: Date, timeZone?: string): string {
  const w = wallClock(date, timeZone);
  return `${dayShort(date, timeZone)}${NB}${MONTHS[w.month - 1] ?? ""}`;
}

/** "Sunday" */
export function weekdayLong(date: Date, timeZone?: string): string {
  return WEEKDAYS_LONG[wallClock(date, timeZone).weekday] ?? "";
}

/** "13 Dec" */
export function dateLabel(date: Date, timeZone?: string): string {
  const w = wallClock(date, timeZone);
  return `${String(w.day)}${NB}${MONTHS[w.month - 1] ?? ""}`;
}

/** "March 2026" */
export function monthYear(date: Date, timeZone?: string): string {
  const w = wallClock(date, timeZone);
  return `${MONTHS_LONG[w.month - 1] ?? ""} ${String(w.year)}`;
}

/** "November" */
export function monthLong(date: Date, timeZone?: string): string {
  return MONTHS_LONG[wallClock(date, timeZone).month - 1] ?? "";
}

/** Same calendar day in the zone. */
export function sameDay(a: Date, b: Date, timeZone?: string): boolean {
  const x = wallClock(a, timeZone);
  const y = wallClock(b, timeZone);
  return x.year === y.year && x.month === y.month && x.day === y.day;
}

/** "Sat 28 – Sun 29 Nov" for a night slot. */
export function nightLabel(start: Date, end: Date, timeZone?: string): string {
  const s = wallClock(start, timeZone);
  const e = wallClock(end, timeZone);
  if (s.month === e.month) {
    return `${dayShort(start, timeZone)} – ${dayLabel(end, timeZone)}`;
  }
  return `${dayLabel(start, timeZone)} – ${dayLabel(end, timeZone)}`;
}

/**
 * The instant at a wall-clock time in a zone, e.g. 23:00 on 28 Nov in Dublin.
 * Day overflow is allowed (day 32 is the 1st of the next month).
 */
export function zonedTime(
  date: { readonly year: number; readonly month: number; readonly day: number },
  hour: number,
  minute = 0,
  timeZone: string = DEFAULT_TIME_ZONE,
): Date {
  const wanted = Date.UTC(date.year, date.month - 1, date.day, hour, minute);
  let guess = wanted;
  // Two passes settle the zone offset, including across a DST change.
  for (let i = 0; i < 2; i++) {
    const w = wallClock(new Date(guess), timeZone);
    const seen = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
    guess += wanted - seen;
  }
  return new Date(guess);
}

/** The calendar day `days` after the given instant's day in the zone. */
export function addDays(
  date: Date,
  days: number,
  timeZone: string = DEFAULT_TIME_ZONE,
): { readonly year: number; readonly month: number; readonly day: number } {
  const w = wallClock(date, timeZone);
  const d = new Date(Date.UTC(w.year, w.month - 1, w.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** "Near Ranelagh", or "Approximate location" for a charger whose host gave no area. */
export function nearLabel(area: string | null): string {
  return area === null ? "Approximate location" : `Near ${area}`;
}

/** A space as wide as one digit in tabular figures. */
const FIGURE_SPACE = " ";

/**
 * A figure that is still counting up, padded to the width of the figure that
 * it ends on, so that the text around it stays still. The padding goes after
 * any sign or currency symbol at the front, so the digits fill in from the
 * right. It needs tabular figures, in which every digit is as wide as the
 * padding.
 */
export function steadyFigure(text: string, final: string): string {
  const missing = final.length - text.length;
  if (missing <= 0) return text;
  const lead = /^[^0-9]*/.exec(text)?.[0] ?? "";
  return lead + FIGURE_SPACE.repeat(missing) + text.slice(lead.length);
}
