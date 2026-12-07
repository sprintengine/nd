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
 * The shipped style, pointed at a tile host. MapLibre Native and MapLibre GL JS
 * each have their own type for a style, so each map names its own.
 */
export function mapStyle(host: string): unknown {
  return JSON.parse(JSON.stringify(shipped).replaceAll(OPENFREEMAP, host));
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
