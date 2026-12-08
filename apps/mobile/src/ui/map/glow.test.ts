import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";

import { GLOW_BEFORE, GLOW_LAYERS, GLOW_SOURCE, glowData, glowKey, YOU_ID } from "./glow.ts";
import { mapStyle, OPENFREEMAP } from "./style.ts";

const pins = [
  { id: "a", lat: 53.32, lng: -6.26, light: "free" },
  { id: "b", lat: 53.33, lng: -6.25, light: "request" },
] as const;
const you = { lat: 53.3256, lng: -6.2569 };

describe("glowData", () => {
  it("gives every charger a light, and marks only the selected one", () => {
    const { features } = glowData(pins, "b", undefined);
    expect(features.map((f) => [f.id, f.properties.light, f.properties.sel])).toEqual([
      [0, "free", false],
      [1, "request", true],
    ]);
    expect(features[0]?.geometry.coordinates).toEqual([-6.26, 53.32]);
  });

  it("adds the searcher, and the way to a spot only when there is a searcher", () => {
    const withYou = glowData(pins, undefined, you);
    expect(withYou.features.at(-1)).toMatchObject({ id: YOU_ID, properties: { kind: "you" } });
    const route = glowData([pins[0]], "a", you, pins[0]).features.at(-1);
    expect(route?.properties.kind).toBe("route");
    expect(route?.geometry).toEqual({
      type: "LineString",
      coordinates: [
        [you.lng, you.lat],
        [-6.26, 53.32],
      ],
    });
    expect(glowData(pins, undefined, undefined, pins[0]).features).toHaveLength(2);
  });
});

describe("glowKey", () => {
  it("is the same for the same lights, and changes with any of them", () => {
    const key = glowKey(pins, "a", you);
    expect(glowKey([...pins], "a", { ...you })).toBe(key);
    expect(glowKey(pins, "b", you)).not.toBe(key);
    expect(glowKey(pins, "a", undefined)).not.toBe(key);
    expect(glowKey(pins, "a", you, pins[0])).not.toBe(key);
    expect(glowKey([{ ...pins[0], light: "request" }, pins[1]], "a", you)).not.toBe(key);
  });
});

describe("the glow's layers", () => {
  it("are valid in the map's style, under a layer that the style has", () => {
    const style = mapStyle(OPENFREEMAP) as {
      sources: Record<string, unknown>;
      layers: { id: string }[];
    };
    expect(style.layers.map((l) => l.id)).toContain(GLOW_BEFORE);
    style.sources[GLOW_SOURCE] = { type: "geojson", data: glowData(pins, "a", you, pins[0]) };
    style.layers.push(...GLOW_LAYERS.map((l) => ({ ...l, source: GLOW_SOURCE })));
    expect(
      validateStyleMin(style as unknown as Parameters<typeof validateStyleMin>[0]).map(
        (e) => e.message,
      ),
    ).toEqual([]);
  });

  it("ring only the selected charger", () => {
    const rings = GLOW_LAYERS.filter((l) => JSON.stringify(l.paint).includes("stroke"));
    expect(rings.map((l) => l.id)).toEqual(["nd-ring"]);
    expect(JSON.stringify(rings[0]?.filter)).toContain('"sel"');
  });
});
