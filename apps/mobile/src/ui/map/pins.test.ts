import { describe, expect, it } from "vitest";

import {
  boundsKey,
  boundsOf,
  framePadding,
  fromBoundsKey,
  glyphXml,
  regionFor,
  selectedLast,
} from "./pins.ts";

describe("regionFor", () => {
  it("centres on the pins and you, and spans them all", () => {
    const region = regionFor(
      [
        { lat: 53.32, lng: -6.26 },
        { lat: 53.34, lng: -6.24 },
      ],
      { lat: 53.33, lng: -6.28 },
    );
    expect(region.latitude).toBeCloseTo(53.33);
    expect(region.longitude).toBeCloseTo(-6.26);
    expect(region.latitudeDelta).toBeCloseTo(0.02);
    expect(region.longitudeDelta).toBeCloseTo(0.04);
  });

  it("never zooms closer than a few streets, even for a single pin", () => {
    const region = regionFor([{ lat: 53.32, lng: -6.26 }]);
    expect(region.latitudeDelta).toBe(0.006);
    expect(region.longitudeDelta).toBe(0.006);
  });
});

describe("selectedLast", () => {
  it("moves the selected pin to the end and keeps the others in order", () => {
    const pins = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(selectedLast(pins, "a").map((p) => p.id)).toEqual(["b", "c", "a"]);
    expect(selectedLast(pins, undefined).map((p) => p.id)).toEqual(["a", "b", "c"]);
  });
});

describe("boundsOf", () => {
  it("gives the region's edges, west, south, east and north", () => {
    const [west, south, east, north] = boundsOf({
      latitude: 53.33,
      longitude: -6.26,
      latitudeDelta: 0.02,
      longitudeDelta: 0.04,
    });
    expect(west).toBeCloseTo(-6.28);
    expect(south).toBeCloseTo(53.32);
    expect(east).toBeCloseTo(-6.24);
    expect(north).toBeCloseTo(53.34);
  });
});

describe("boundsKey", () => {
  it("is the same for the same place, and turns back into its edges", () => {
    const region = { latitude: 53.33, longitude: -6.26, latitudeDelta: 0.02, longitudeDelta: 0.04 };
    expect(boundsKey(region)).toBe(boundsKey({ ...region }));
    expect(fromBoundsKey(boundsKey(region))).toEqual(boundsOf(region));
  });
});

describe("framePadding", () => {
  it("keeps room for a whole label around the pins on a big map", () => {
    expect(framePadding({ width: 390, height: 844 }, { top: 100, bottom: 300 })).toEqual({
      top: 136,
      bottom: 346,
      left: 64,
      right: 64,
    });
  });

  it("keeps a smaller margin on a small map", () => {
    const padding = framePadding({ width: 110, height: 80 }, { top: 0, bottom: 0 });
    expect(padding).toEqual({ top: 16, bottom: 26, left: 22, right: 22 });
  });
});

describe("glyphXml", () => {
  it("draws each model's outline in the given colour", () => {
    expect(glyphXml("v2", "#fff")).toContain('stroke="#fff"');
    expect(glyphXml("glo", "#000")).toContain("<circle");
  });
});
