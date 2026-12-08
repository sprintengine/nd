import type { LatLng } from "./pins.ts";
import shipped from "./style.json";

/**
 * The map's look ships with the app (style.json); only the tiles and the label
 * fonts come over the network. They come from OpenFreeMap's public servers,
 * which need no key. That service makes no promises, so before launch the same
 * tiles are served from our own host: set EXPO_PUBLIC_ND_MAP_TILES to its
 * address, laid out like OpenFreeMap (`/planet` for the TileJSON and
 * `/fonts/{fontstack}/{range}.pbf` for the fonts).
 */
export const OPENFREEMAP = "https://tiles.openfreemap.org";

/** Where the tiles come from: the build's setting, or OpenFreeMap. */
export function tileHost(setting: string | undefined): string {
  const host = setting?.trim().replace(/\/+$/, "") ?? "";
  return host === "" ? OPENFREEMAP : host;
}

/**
 * The style's land colour. A map's own surface takes it, so that the map never
 * flashes another colour while it loads or when it cannot load.
 */
export const MAP_LAND = "#1a2230";

interface Layer {
  readonly id: string;
  filter?: unknown;
}

/**
 * The shipped style, pointed at a tile host. MapLibre Native and MapLibre GL JS
 * each have their own type for a style, so each map names its own.
 *
 * With `keepClear`, the names of areas leave out any area whose label point is
 * close to that spot. The searcher's dot sits there, and the name of the area
 * that they are searching in would otherwise sit on top of it.
 */
export function mapStyle(host: string, keepClear?: LatLng): unknown {
  const style = JSON.parse(JSON.stringify(shipped).replaceAll(OPENFREEMAP, host)) as {
    layers: Layer[];
  };
  const names = style.layers.find((l) => l.id === "area-name");
  if (keepClear !== undefined && names !== undefined)
    names.filter = ["all", names.filter, ["!", ["within", around(keepClear)]]];
  return style;
}

/**
 * A box about 500 metres wide and 450 metres tall around a spot. At the zoom of
 * the home card, an area's name spreads about that far around its point.
 */
function around({ lat, lng }: LatLng) {
  const dLat = 0.002;
  const dLng = 0.004;
  return {
    type: "Polygon",
    coordinates: [
      [
        [lng - dLng, lat - dLat],
        [lng + dLng, lat - dLat],
        [lng + dLng, lat + dLat],
        [lng - dLng, lat + dLat],
        [lng - dLng, lat - dLat],
      ],
    ],
  };
}

/**
 * The credit that the data's licences require: OpenStreetMap's data (ODbL) and
 * the OpenMapTiles schema (CC BY), plus OpenFreeMap while it serves the tiles.
 */
export function attribution(host: string): string {
  const credits = ["© OpenMapTiles", "© OpenStreetMap"];
  return (host === OPENFREEMAP ? ["OpenFreeMap", ...credits] : credits).join("  ");
}

/** Where the credit leads: OpenStreetMap's copyright and licence page. */
export const ATTRIBUTION_URL = "https://www.openstreetmap.org/copyright";

// Expo writes EXPO_PUBLIC_ settings into the bundle when it is built, but only
// where the code spells out process.env.EXPO_PUBLIC_<name> in full.
const setting: unknown = process.env.EXPO_PUBLIC_ND_MAP_TILES;

/** This build's tile host. */
export const TILE_HOST = tileHost(typeof setting === "string" ? setting : undefined);
