import { describe, expect, it } from "vitest";

import {
  addDays,
  agoLabel,
  clockLabel,
  dateLabel,
  dayLabel,
  dayShort,
  durationLabel,
  hoursLabel,
  money,
  monthLong,
  monthYear,
  nearLabel,
  nightLabel,
  perHour,
  rangeLabel,
  sameDay,
  steadyFigure,
  timeLabel,
  walkMinutes,
  wallClock,
  weekdayLong,
  zonedTime,
} from "./format.ts";

describe("money", () => {
  it("writes euro and sterling amounts", () => {
    expect(money(1920)).toBe("€19.20");
    expect(money(5)).toBe("€0.05");
    expect(money(0)).toBe("€0.00");
    expect(money(240, "GBP")).toBe("£2.40");
    expect(money(-55)).toBe("−€0.55");
    expect(perHour(240)).toBe("€2.40/h");
  });
});

describe("durations", () => {
  it("rounds walks to whole minutes, at least one", () => {
    expect(walkMinutes(480)).toBe(6);
    expect(walkMinutes(10)).toBe(1);
  });

  it("labels hours, durations and countdowns", () => {
    expect(hoursLabel(480)).toBe("8\u00a0h");
    expect(hoursLabel(450)).toBe("7\u00a0h\u00a030\u00a0m");
    expect(hoursLabel(45)).toBe("45\u00a0m");
    expect(durationLabel(9300)).toBe("2\u00a0h\u00a035\u00a0m");
    expect(durationLabel(300)).toBe("5\u00a0m");
    expect(durationLabel(-5)).toBe("0\u00a0m");
    expect(clockLabel(112)).toBe("1:52");
    expect(clockLabel(-3)).toBe("0:00");
  });

  it("says how long ago", () => {
    const now = new Date("2026-11-29T01:37:00Z");
    expect(agoLabel(new Date("2026-11-29T01:36:30Z"), now)).toBe("just now");
    expect(agoLabel(new Date("2026-11-29T01:23:00Z"), now)).toBe("14\u00a0min ago");
    expect(agoLabel(new Date("2026-11-28T23:00:00Z"), now)).toBe("2\u00a0h ago");
  });
});

describe("dates in the charger's zone", () => {
  // 23:00 in Dublin in winter is 23:00 UTC; in summer it is 22:00 UTC.
  const start = new Date("2026-11-28T23:00:00Z");
  const end = new Date("2026-11-29T07:00:00Z");

  it("reads the wall clock", () => {
    expect(wallClock(start)).toEqual({
      year: 2026,
      month: 11,
      day: 28,
      hour: 23,
      minute: 0,
      weekday: 6,
    });
    expect(timeLabel(new Date("2026-07-01T22:00:00Z"))).toBe("23:00");
    expect(timeLabel(start, "Europe/London")).toBe("23:00");
  });

  it("labels days and ranges", () => {
    expect(rangeLabel(start, end)).toBe("23:00–07:00");
    expect(dayShort(end)).toBe("Sun 29");
    expect(dayLabel(start)).toBe("Sat 28\u00a0Nov");
    expect(weekdayLong(end)).toBe("Sunday");
    expect(dateLabel(end)).toBe("29\u00a0Nov");
    expect(monthYear(end)).toBe("November 2026");
    expect(monthLong(end)).toBe("November");
    expect(nightLabel(start, end)).toBe("Sat 28 – Sun 29\u00a0Nov");
    expect(nightLabel(new Date("2026-11-30T23:00:00Z"), new Date("2026-12-01T07:00:00Z"))).toBe(
      "Mon 30\u00a0Nov – Tue 1\u00a0Dec",
    );
    expect(sameDay(start, new Date("2026-11-28T08:00:00Z"))).toBe(true);
    expect(sameDay(start, end)).toBe(false);
  });
});

describe("zonedTime", () => {
  it("finds the instant of a wall-clock time in winter and summer", () => {
    expect(zonedTime({ year: 2026, month: 11, day: 28 }, 23).toISOString()).toBe(
      "2026-11-28T23:00:00.000Z",
    );
    expect(zonedTime({ year: 2026, month: 7, day: 1 }, 23, 30).toISOString()).toBe(
      "2026-07-01T22:30:00.000Z",
    );
    expect(zonedTime({ year: 2026, month: 11, day: 32 }, 7).toISOString()).toBe(
      "2026-12-02T07:00:00.000Z",
    );
  });

  it("moves by calendar days in the zone", () => {
    expect(addDays(new Date("2026-11-28T23:30:00Z"), 1)).toEqual({
      year: 2026,
      month: 11,
      day: 29,
    });
    expect(addDays(new Date("2026-11-30T12:00:00Z"), 2)).toEqual({ year: 2026, month: 12, day: 2 });
  });
});

describe("nearLabel", () => {
  it("names the area the host gave, or says the position is approximate", () => {
    expect(nearLabel("Ranelagh")).toBe("Near Ranelagh");
    expect(nearLabel(null)).toBe("Approximate location");
  });
});

describe("steadyFigure", () => {
  it("pads a figure in flight to the width of the final one, after its symbol", () => {
    expect(steadyFigure("€9.41", "€160.27")).toBe("€\u2007\u20079.41");
    expect(steadyFigure("3.2 kWh", "31.4 kWh")).toBe("\u20073.2 kWh");
  });

  it("leaves a figure that is already as wide alone", () => {
    expect(steadyFigure("€160.27", "€160.27")).toBe("€160.27");
    expect(steadyFigure("€99.00", "€9.00")).toBe("€99.00");
  });
});
