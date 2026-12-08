import { describe, expect, it } from "vitest";

import { booked, ms } from "../theme/motion.ts";
import {
  bookedEnd,
  bookedRise,
  burst,
  flash,
  flight,
  riseDelay,
  SETTLED,
  spark,
  sparkIsWhite,
  tickDrawn,
  tickGlow,
} from "./motion-booked.ts";

describe("flight", () => {
  const middle = { y: 350, size: 104 };
  const slot = { y: 100, size: 72 };

  it("lands in the middle, growing with a small overshoot", () => {
    const first = flight(0, middle, slot);
    expect(first).toEqual({ y: 350, scale: 0.4, opacity: 0 });
    const scales = Array.from(
      { length: 30 },
      (_, i) => flight((i / 30) * booked.land, middle, slot).scale,
    );
    expect(Math.max(...scales)).toBeGreaterThan(1);
    expect(flight(booked.settleAt, middle, slot)).toEqual({ y: 350, scale: 1, opacity: 1 });
  });

  it("settles at its place at the top, then hands over to the page's badge", () => {
    const end = flight(SETTLED - 1, middle, slot);
    expect(end.y).toBeCloseTo(100, 0);
    expect(end.scale).toBeCloseTo(72 / 104, 2);
    expect(flight(SETTLED, middle, slot).opacity).toBe(0);
  });
});

describe("the tick", () => {
  it("draws itself after it has landed", () => {
    expect(tickDrawn(booked.tickAt)).toBe(0);
    expect(tickDrawn(booked.tickAt + booked.tick)).toBe(1);
  });

  it("glows, swelling to full and settling at three quarters", () => {
    expect(tickGlow(0)).toBe(0);
    expect(tickGlow(booked.glowAt + booked.glow / 2)).toBeCloseTo(1);
    expect(tickGlow(booked.glowAt + booked.glow)).toBeCloseTo(0.75);
  });
});

describe("burst", () => {
  it("is hidden until it bursts, then widens and fades out once", () => {
    expect(burst(0).opacity).toBe(0);
    const start = burst(booked.burstAt);
    expect(start).toEqual({ scale: 0.9, opacity: 0.95, width: 6 });
    const end = burst(booked.burstAt + booked.burst);
    expect(end.scale).toBeCloseTo(3.4);
    expect(end.opacity).toBeCloseTo(0);
    expect(end.width).toBeCloseTo(1);
    expect(burst(10_000).opacity).toBe(0);
  });
});

describe("flash", () => {
  it("swells in, then fades out as it keeps growing", () => {
    expect(flash(0).opacity).toBe(0);
    const peak = flash(booked.flashAt + booked.flash * 0.3);
    expect(peak.opacity).toBeCloseTo(1);
    expect(peak.scale).toBeCloseTo(1);
    const end = flash(booked.flashAt + booked.flash);
    expect(end.opacity).toBeCloseTo(0);
    expect(end.scale).toBeCloseTo(1.3);
    expect(flash(booked.flashAt + booked.flash * 0.15).scale).toBeCloseTo(0.75);
  });
});

describe("spark", () => {
  it("flies out from the middle, comes into view, then falls and fades", () => {
    expect(spark(0, 0).opacity).toBe(0);
    const out = Array.from({ length: 40 }, (_, k) =>
      spark(0, booked.sparksAt + (k / 40) * booked.sparks),
    );
    expect(Math.max(...out.map((s) => s.opacity))).toBeGreaterThan(0.9);
    const end = spark(0, booked.sparksAt + booked.sparks);
    expect(end.opacity).toBe(0);
    expect(end.x).toBeCloseTo(96);
    expect(end.y).toBeCloseTo(34);
    expect(end.scale).toBeCloseTo(0.7);
  });

  it("starts each spark a little after the one before, four at a time", () => {
    expect(spark(1, booked.sparksAt).opacity).toBe(0);
    expect(spark(1, booked.sparksAt + booked.sparkStep).opacity).toBe(0);
    expect(spark(4, booked.sparksAt + 1).opacity).toBeGreaterThan(0);
  });

  it("makes every third spark a white dot", () => {
    const whites = Array.from({ length: booked.sparkCount }, (_, i) => i).filter(sparkIsWhite);
    expect(whites).toEqual([1, 4, 7, 10, 13]);
  });
});

describe("the page rising", () => {
  it("rises one piece after another once the tick has landed", () => {
    expect(riseDelay(0)).toBe(booked.riseAt);
    expect(riseDelay(2)).toBe(booked.riseAt + 2 * booked.riseStep);
    expect(bookedRise(booked.riseAt, 1, false).opacity).toBe(0);
    expect(bookedRise(riseDelay(1) + ms.rise, 1, false).opacity).toBe(1);
  });

  it("only fades in, without waiting, under reduced motion", () => {
    expect(bookedRise(ms.fade, 4, true)).toEqual({ opacity: 1, y: 0 });
  });

  it("is over once the last piece has risen", () => {
    expect(bookedEnd(5)).toBe(riseDelay(4) + ms.rise);
    expect(bookedEnd(1)).toBeGreaterThanOrEqual(SETTLED);
  });
});
