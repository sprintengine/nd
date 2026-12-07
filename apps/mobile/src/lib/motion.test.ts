import { describe, expect, it } from "vitest";

import { breath, curve, ms } from "../theme/motion.ts";
import {
  breathe,
  clamp01,
  countUp,
  ease,
  easeOutCubic,
  lerp,
  progress,
  rise,
  sheetRise,
  shimmer,
} from "./motion.ts";

describe("progress", () => {
  it("runs from 0 to 1 across its span and holds at either end", () => {
    expect(progress(-50, 0, 100)).toBe(0);
    expect(progress(50, 0, 100)).toBe(0.5);
    expect(progress(500, 0, 100)).toBe(1);
    expect(progress(10, 10, 0)).toBe(1);
    expect(progress(9, 10, 0)).toBe(0);
  });

  it("clamps and interpolates", () => {
    expect(clamp01(2)).toBe(1);
    expect(clamp01(-1)).toBe(0);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
  });
});

describe("ease", () => {
  it("starts at 0 and ends at 1 on every curve", () => {
    for (const c of Object.values(curve)) {
      expect(ease(c, 0)).toBe(0);
      expect(ease(c, 1)).toBe(1);
    }
  });

  it("follows a straight line for the linear curve", () => {
    expect(ease([0.25, 0.25, 0.75, 0.75], 0.3)).toBeCloseTo(0.3, 4);
  });

  it("overshoots on the spring, which is what makes a press land", () => {
    const peak = Math.max(...Array.from({ length: 50 }, (_, i) => ease(curve.spring, i / 50)));
    expect(peak).toBeGreaterThan(1.02);
  });

  it("is quick out of the gate on the out curve", () => {
    expect(ease(curve.out, 0.2)).toBeGreaterThan(0.6);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875);
  });
});

describe("breathe", () => {
  it("is full at the start of each breath and lowest halfway", () => {
    expect(breathe(0, breath.deep, false)).toBeCloseTo(1);
    expect(breathe(ms.breathe / 2, breath.deep, false)).toBeCloseTo(breath.deep);
    expect(breathe(ms.breathe, breath.gentle, false)).toBeCloseTo(1);
    expect(breathe((ms.breathe * 3) / 2, breath.gentle, false)).toBeCloseTo(breath.gentle);
  });

  it("holds still under reduced motion, with the light still on", () => {
    expect(breathe(1234, breath.deep, true)).toBe(breath.still);
    expect(breath.still).toBeGreaterThan(0.5);
  });
});

describe("countUp", () => {
  it("waits for its delay, then counts up to the figure and stays", () => {
    expect(countUp(100, 19.2, { delay: 150, span: 1000 }, false)).toBe(0);
    const middle = countUp(650, 19.2, { delay: 150, span: 1000 }, false);
    expect(middle).toBeGreaterThan(9.6);
    expect(middle).toBeLessThan(19.2);
    expect(countUp(5000, 19.2, { delay: 150, span: 1000 }, false)).toBe(19.2);
  });

  it("can count from a figure other than zero", () => {
    expect(countUp(0, 10, { from: 4 }, false)).toBe(4);
  });

  it("is the figure at once under reduced motion", () => {
    expect(countUp(0, 160.27, { delay: 300 }, true)).toBe(160.27);
  });
});

describe("rise", () => {
  it("is hidden and low before its delay, and in place after", () => {
    expect(rise(0, 300, false)).toEqual({ opacity: 0, y: 14 });
    const done = rise(300 + ms.rise, 300, false);
    expect(done.opacity).toBe(1);
    expect(done.y).toBeCloseTo(0);
  });

  it("only fades, without its delay, under reduced motion", () => {
    expect(rise(ms.fade / 2, 900, true)).toEqual({ opacity: 0.5, y: 0 });
    expect(rise(ms.fade, 900, true)).toEqual({ opacity: 1, y: 0 });
  });
});

describe("shimmer", () => {
  it("crosses once a period and stays off the skeleton under reduced motion", () => {
    expect(shimmer(0, false)).toBe(0);
    expect(shimmer(ms.shimmer / 4, false)).toBeCloseTo(0.25);
    expect(shimmer(ms.shimmer * 2 + 10, false)).toBeCloseTo(10 / ms.shimmer);
    expect(shimmer(500, true)).toBe(-1);
  });
});

describe("sheetRise", () => {
  it("starts below, overshoots its resting place a little, and rests", () => {
    expect(sheetRise(0, false)).toBe(420);
    const lows = Array.from({ length: 50 }, (_, i) => sheetRise((i / 50) * ms.sheet, false));
    expect(Math.min(...lows)).toBeLessThan(0);
    expect(sheetRise(ms.sheet, false)).toBe(0);
    expect(sheetRise(0, true)).toBe(0);
  });
});
