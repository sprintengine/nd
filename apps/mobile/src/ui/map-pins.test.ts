import { describe, expect, it } from "vitest";

import { glyphXml, project, regionFor, selectedLast } from "./map-pins.ts";

describe("regionFor", () => {
  it("centres on the pins and you, with a margin around them", () => {
    const region = regionFor(
      [
        { lat: 53.32, lng: -6.26 },
        { lat: 53.34, lng: -6.24 },
      ],
      { lat: 53.33, lng: -6.28 },
    );
    expect(region.latitude).toBeCloseTo(53.33);
    expect(region.longitude).toBeCloseTo(-6.26);
    expect(region.latitudeDelta).toBeCloseTo(0.032);
    expect(region.longitudeDelta).toBeCloseTo(0.064);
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

describe("project", () => {
  const region = { latitude: 60, longitude: 0, latitudeDelta: 1, longitudeDelta: 2 };

  it("puts the region's centre in the middle of the space between the insets", () => {
    const at = project(region, { width: 300, height: 500 }, { top: 100, bottom: 0 });
    expect(at({ lat: 60, lng: 0 })).toEqual({ x: 150, y: 300 });
  });

  it("keeps the region's shape, narrowing longitude by the latitude", () => {
    // At 60° a degree of longitude is half a degree of latitude, so the region
    // is as wide as it is tall and fills the smaller side of the box.
    const at = project(region, { width: 300, height: 400 });
    const east = at({ lat: 60, lng: 1 });
    const north = at({ lat: 60.5, lng: 0 });
    expect(east.x).toBeCloseTo(300);
    expect(north.y).toBeCloseTo(50);
  });

  it("copes with insets that leave no room", () => {
    const at = project(region, { width: 300, height: 100 }, { top: 80, bottom: 80 });
    expect(Number.isFinite(at({ lat: 60.2, lng: 0.4 }).y)).toBe(true);
  });
});

describe("glyphXml", () => {
  it("draws each model's outline in the given colour", () => {
    expect(glyphXml("v2", "#fff")).toContain('stroke="#fff"');
    expect(glyphXml("glo", "#000")).toContain("<circle");
  });
});
