import { describe, expect, it } from "vitest";

import { mapPulse, ms } from "../theme/motion.ts";
import {
  choosePulsing,
  pinPulse,
  PULSE_FRAME_MS,
  pulseDelays,
  ringAt,
  type View,
  youBreath,
} from "./motion-map.ts";

const pin = (id: string, lng: number, lat: number, light: "free" | "request" = "free") => ({
  id,
  lng,
  lat,
  light,
});

describe("choosePulsing", () => {
  const view: View = [-1, -1, 1, 1];

  it("pulses only chargers that book at once, are in view and are not selected", () => {
    const pins = [
      pin("a", 0, 0),
      pin("b", 0.5, 0.5, "request"),
      pin("c", 2, 0),
      pin("d", 0.2, 0.1),
    ];
    expect(choosePulsing(pins, view, "d")).toEqual(["a"]);
  });

  it("takes at most eight, nearest the middle of the view first", () => {
    const pins = Array.from({ length: 12 }, (_, i) => pin(`p${String(i)}`, i / 20, 0));
    const chosen = choosePulsing(pins, view, undefined);
    expect(chosen).toHaveLength(mapPulse.most);
    expect(chosen[0]).toBe("p0");
    expect(chosen).not.toContain("p11");
  });

  it("counts every charger as in view before the map has said what it shows", () => {
    const pins = [pin("a", 10, 10), pin("b", 10.1, 10), pin("c", 10.4, 10)];
    expect(choosePulsing(pins, undefined, undefined, 2)).toEqual(["b", "a"]);
    expect(choosePulsing([], undefined, undefined)).toEqual([]);
  });
});

describe("pulseDelays", () => {
  it("gives each charger its own beat, whatever order they come in", () => {
    const ids = ["f", "b", "e", "a", "d", "c", "h", "g"];
    const delays = pulseDelays(ids);
    expect(delays.get("a")).toBe(0);
    expect(pulseDelays([...ids].reverse())).toEqual(delays);
    const beats = [...delays.values()].sort((x, y) => x - y);
    for (let i = 1; i < beats.length; i++)
      expect((beats[i] ?? 0) - (beats[i - 1] ?? 0)).toBeGreaterThan(ms.pinPulse / 20);
    for (const d of beats) expect(d).toBeLessThan(ms.pinPulse);
  });
});

describe("pinPulse", () => {
  it("rests, swells quickly to full, settles and rests again", () => {
    expect(pinPulse(0, 0)).toBe(0);
    expect(pinPulse(ms.pinPulse * 0.15, 0)).toBeCloseTo(1);
    const settling = pinPulse(ms.pinPulse * 0.45, 0);
    expect(settling).toBeGreaterThan(0);
    expect(settling).toBeLessThan(1);
    expect(pinPulse(ms.pinPulse * 0.8, 0)).toBe(0);
  });

  it("is shifted by its delay and repeats every cycle", () => {
    expect(pinPulse(1000 + ms.pinPulse * 0.15, 1000)).toBeCloseTo(1);
    expect(pinPulse(ms.pinPulse * 2.15, 0)).toBeCloseTo(1);
    expect(pinPulse(100, 500)).toBe(pinPulse(100 + ms.pinPulse, 500));
  });
});

describe("ringAt", () => {
  it("widens to 2.6 times its size as it fades, then waits", () => {
    expect(ringAt(0, false)).toEqual({ scale: 1, opacity: 0.9 });
    const late = ringAt(ms.ringPulse * 0.74, false);
    expect(late.scale).toBeGreaterThan(2.5);
    expect(late.opacity).toBeLessThan(0.05);
    expect(ringAt(ms.ringPulse * 0.9, false).opacity).toBe(0);
  });

  it("holds still half way out under reduced motion", () => {
    expect(ringAt(777, true)).toEqual({ scale: 1.6, opacity: 0.5 });
  });
});

describe("youBreath", () => {
  it("grows and fades over three seconds, and holds still under reduced motion", () => {
    expect(youBreath(0, false).scale).toBeCloseTo(0.8);
    expect(youBreath(1500, false).scale).toBeCloseTo(1.35);
    expect(youBreath(1500, false).opacity).toBeCloseTo(0.35);
    expect(youBreath(1500, true)).toEqual({ scale: 1, opacity: 0.7 });
  });
});

describe("the frame rate", () => {
  it("draws the pulses fifteen times a second", () => {
    expect(PULSE_FRAME_MS).toBeCloseTo(66.7, 1);
  });
});
