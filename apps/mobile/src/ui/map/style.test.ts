import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";

import { attribution, MAP_LAND, mapStyle, OPENFREEMAP, tileHost } from "./style.ts";

interface Style {
  sources: Record<string, { url?: string }>;
  glyphs: string;
  layers: {
    id: string;
    "source-layer"?: string;
    filter?: unknown;
    layout?: { "text-font"?: string[] };
  }[];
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

  it("keeps the names of areas clear of the searcher's dot, and stays valid", () => {
    const you = { lat: 53.3256, lng: -6.2569 };
    const style = mapStyle(OPENFREEMAP, you) as Style;
    const names = style.layers.find((l) => l.id === "area-name");
    expect(JSON.stringify(names?.filter)).toContain('["!",["within",');
    expect(
      validateStyleMin(style as unknown as Parameters<typeof validateStyleMin>[0]).map(
        (e) => e.message,
      ),
    ).toEqual([]);
    const plain = (mapStyle(OPENFREEMAP) as Style).layers.find((l) => l.id === "area-name");
    expect(JSON.stringify(plain?.filter)).not.toContain("within");
  });

  it("names its land colour, which the map's own surface takes", () => {
    const style = mapStyle(OPENFREEMAP) as { layers: { id: string; paint?: unknown }[] };
    expect(style.layers.find((l) => l.id === "land")?.paint).toEqual({
      "background-color": MAP_LAND,
    });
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
