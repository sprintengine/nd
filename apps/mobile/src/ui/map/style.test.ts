import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";

import { attribution, mapStyle, OPENFREEMAP, tileHost } from "./style.ts";

interface Style {
  sources: Record<string, { url?: string }>;
  glyphs: string;
  layers: { id: string; "source-layer"?: string; layout?: { "text-font"?: string[] } }[];
}

describe("tileHost", () => {
  it("uses OpenFreeMap when the build sets no host", () => {
    expect(tileHost(undefined)).toBe(OPENFREEMAP);
    expect(tileHost("  ")).toBe(OPENFREEMAP);
  });

  it("takes the build's host without a trailing slash", () => {
    expect(tileHost(" https://tiles.example.com/ ")).toBe("https://tiles.example.com");
  });
});

describe("mapStyle", () => {
  it("points the tiles and the label fonts at the host", () => {
    const style = mapStyle("https://tiles.example.com") as Style;
    expect(style.sources.openmaptiles?.url).toBe("https://tiles.example.com/planet");
    expect(style.glyphs).toBe("https://tiles.example.com/fonts/{fontstack}/{range}.pbf");
    expect(JSON.stringify(style)).not.toContain(OPENFREEMAP);
  });

  it("is a valid MapLibre style, since a broken one leaves the map blank without a word", () => {
    const errors = validateStyleMin(
      mapStyle(OPENFREEMAP) as Parameters<typeof validateStyleMin>[0],
    );
    expect(errors.map((e) => e.message)).toEqual([]);
  });

  it("draws no points of interest and labels only in fonts the host serves", () => {
    const style = mapStyle(OPENFREEMAP) as Style;
    expect(style.layers.map((l) => l["source-layer"])).not.toContain("poi");
    const fonts = new Set(style.layers.flatMap((l) => l.layout?.["text-font"] ?? []));
    expect([...fonts].sort()).toEqual(["Noto Sans Italic", "Noto Sans Regular"]);
  });
});

describe("attribution", () => {
  it("credits OpenStreetMap and OpenMapTiles, and OpenFreeMap while it serves the tiles", () => {
    expect(attribution(OPENFREEMAP)).toBe("OpenFreeMap  © OpenMapTiles  © OpenStreetMap");
    expect(attribution("https://tiles.example.com")).toBe("© OpenMapTiles  © OpenStreetMap");
  });
});
