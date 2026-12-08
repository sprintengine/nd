import type {
  CircleLayerSpecification,
  LineLayerSpecification,
} from "@maplibre/maplibre-gl-style-spec";

import type { PulsePin } from "../../lib/motion-map.ts";
import { light } from "../../theme/motion.ts";
import type { LatLng } from "./pins.ts";

/**
 * The light that chargers give off on the map, drawn by MapLibre itself on
 * both platforms, under the price labels: a soft halo under every charger
 * that is free tonight, green for one that books at once and amber for one
 * that waits for the host's approval; a ring that pulses around the selected
 * charger; and a halo that breathes around the searcher's dot.
 *
 * The way to a booked charger is a dotted line of the same light.
 *
 * The halos are circle layers over one GeoJSON source. The pulses (pulse.ts)
 * change each feature's state at 15 frames a second, on at most eight chargers
 * in view, and stop while the map moves, while its screen is behind another,
 * while the app is in the background and under reduced motion.
 */

export const GLOW_SOURCE = "nd-glow";
/** The glow goes under this layer, so that street and area names stay on top. */
export const GLOW_BEFORE = "water-name";
/** The searcher's feature id; the chargers take 0, 1, 2… in the order of the pins. */
export const YOU_ID = 100_000;
const ROUTE_ID = 100_001;

type Position = [lng: number, lat: number];

interface GlowFeature {
  readonly type: "Feature";
  readonly id: number;
  readonly geometry:
    | { readonly type: "Point"; readonly coordinates: Position }
    | { readonly type: "LineString"; readonly coordinates: Position[] };
  readonly properties: {
    readonly kind: "pin" | "you" | "route";
    readonly light?: "free" | "request";
    readonly sel?: boolean;
  };
}

export interface GlowData {
  readonly type: "FeatureCollection";
  readonly features: GlowFeature[];
}

/**
 * The glow's features: one for each charger, one for the searcher, and with
 * `route` a straight line from the searcher to that spot.
 */
export function glowData(
  pins: readonly PulsePin[],
  selectedId: string | undefined,
  you: LatLng | undefined,
  route?: LatLng,
): GlowData {
  const at = (p: LatLng): Position => [p.lng, p.lat];
  const features: GlowFeature[] = pins.map((p, i) => ({
    type: "Feature",
    id: i,
    geometry: { type: "Point", coordinates: at(p) },
    properties: { kind: "pin", light: p.light, sel: p.id === selectedId },
  }));
  if (you !== undefined) {
    features.push({
      type: "Feature",
      id: YOU_ID,
      geometry: { type: "Point", coordinates: at(you) },
      properties: { kind: "you" },
    });
    if (route !== undefined)
      features.push({
        type: "Feature",
        id: ROUTE_ID,
        geometry: { type: "LineString", coordinates: [at(you), at(route)] },
        properties: { kind: "route" },
      });
  }
  return { type: "FeatureCollection", features };
}

type GlowLayer = Omit<CircleLayerSpecification, "source"> | Omit<LineLayerSpecification, "source">;

const state = (key: string, otherwise: number) => ["coalesce", ["feature-state", key], otherwise];
const selected = ["boolean", ["get", "sel"], false];
const kind = (which: string) => ["==", ["get", "kind"], which];

/** The glow's layers, from the bottom up. */
export const GLOW_LAYERS = [
  {
    id: "nd-you-halo",
    type: "circle",
    filter: kind("you"),
    paint: {
      "circle-color": "#ffffff",
      "circle-radius": ["*", 13, state("s", 1)],
      "circle-opacity": ["*", 0.16, state("o", 0.7)],
    },
  },
  {
    id: "nd-halo",
    type: "circle",
    filter: kind("pin"),
    paint: {
      "circle-color": ["match", ["get", "light"], "request", light.amber.hex, light.green.hex],
      // The selected charger's halo widens; a pulse swells a halo by a quarter.
      "circle-radius": ["*", ["case", selected, 84, 52], ["+", 1, ["*", 0.25, state("pulse", 0)]]],
      "circle-opacity": [
        "*",
        ["case", selected, 0.65, 0.5],
        ["+", 1, ["*", 0.6, state("pulse", 0)]],
      ],
      "circle-blur": 1,
    },
  },
  {
    // The way to a booked charger: round dots of the charger's light, in a straight line.
    id: "nd-route",
    type: "line",
    filter: kind("route"),
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": light.green.hex,
      "line-width": 4,
      "line-opacity": 0.9,
      "line-dasharray": [0, 2.2],
    },
  },
  {
    id: "nd-ring",
    type: "circle",
    filter: ["all", kind("pin"), selected],
    paint: {
      // Until the pulses say otherwise the ring rests half way out and half seen.
      "circle-radius": ["*", 24, state("s", 1.6)],
      "circle-opacity": 0,
      "circle-stroke-width": 2,
      "circle-stroke-color": "#ffffff",
      "circle-stroke-opacity": ["*", 0.8, state("o", 0.5)],
    },
  },
] as unknown as readonly GlowLayer[];

/**
 * Names the glow's data: the same text for the same lights in the same places,
 * so a map hands MapLibre new data only when something changed.
 */
export function glowKey(
  pins: readonly PulsePin[],
  selectedId: string | undefined,
  you: LatLng | undefined,
  route?: LatLng,
): string {
  const at = (p: LatLng | undefined) =>
    p === undefined ? "" : `${String(p.lat)},${String(p.lng)}`;
  return [
    ...pins.map((p) => `${p.id}:${p.light}:${at(p)}`),
    selectedId ?? "",
    at(you),
    at(route),
  ].join("|");
}
