import type { ViewStyle } from "react-native";

/**
 * What every version of the maps shares: the pins, the props, the framing and
 * the little charger glyph. The native maps (Maps.tsx), the web build
 * (Maps.web.tsx) and the plain maps (PlainMap.tsx) all draw from here.
 */

export interface LatLng {
  readonly lat: number;
  readonly lng: number;
}

/** A map region, the same shape as react-native-maps' Region. */
export interface Region {
  readonly latitude: number;
  readonly longitude: number;
  readonly latitudeDelta: number;
  readonly longitudeDelta: number;
}

/** A charger at its approximate position: the app never receives a home's exact spot before booking. */
export interface MapPin extends LatLng {
  readonly id: string;
  /** The host's first name, which names the pin for tests ("pin-Aoife"). */
  readonly name: string;
  /** "€2.40/h" */
  readonly label: string;
  readonly model: "v2" | "glo";
  readonly accessibilityLabel: string;
}

export interface PriceMapProps {
  readonly pins: readonly MapPin[];
  readonly selectedId?: string | undefined;
  readonly onSelect?: (id: string) => void;
  /** A picture, not a control: no panning or zooming (the home previews). */
  readonly still?: boolean;
  readonly you?: LatLng | undefined;
  readonly region?: Region;
  readonly style?: ViewStyle;
  /** Room taken by overlays at the top and bottom, so pins are framed between them. */
  readonly topInset?: number;
  readonly bottomInset?: number;
}

export interface ExactMapProps {
  /** The booked charger's exact spot, which the app receives only with a booking. */
  readonly location: LatLng;
  /** Whose charger it is, for the map's accessibility label. */
  readonly label: string;
  readonly height?: number;
}

const GLYPH = {
  v2: '<path d="M0 4.6A4.5 4.5 0 0 1 9 4.6V9.6L4.5 12L0 9.6Z"/><path d="M4.5 4.2v3"/>',
  glo: '<rect x="0.8" y="0" width="7.4" height="12" rx="3.7"/><circle cx="4.5" cy="7.6" r="1.6"/>',
} as const;

/** The tiny charger drawn at the start of a price label, 10 × 13. */
export function glyphXml(model: "v2" | "glo", stroke: string): string {
  return `<svg viewBox="-0.8 -0.8 10.6 13.6" fill="none" stroke="${stroke}" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">${GLYPH[model]}</svg>`;
}

/** The region that frames every pin, with a margin. */
export function regionFor(pins: readonly LatLng[], you?: LatLng): Region {
  const points = you === undefined ? [...pins] : [...pins, you];
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max((maxLat - minLat) * 1.6, 0.006),
    longitudeDelta: Math.max((maxLng - minLng) * 1.6, 0.006),
  };
}

/** The selected pin draws last, so it sits on top of the others. */
export function selectedLast<P extends { readonly id: string }>(
  pins: readonly P[],
  selectedId: string | undefined,
): P[] {
  return [...pins].sort((a, b) => Number(a.id === selectedId) - Number(b.id === selectedId));
}

/**
 * Places points in a box of `width` × `height` points so that the whole region
 * shows between the insets, the way a map view fits a region: the region is
 * centred and keeps its shape, with longitude narrowed by the latitude.
 */
export function project(
  region: Region,
  size: { readonly width: number; readonly height: number },
  inset: { readonly top: number; readonly bottom: number } = { top: 0, bottom: 0 },
): (point: LatLng) => { readonly x: number; readonly y: number } {
  const visible = Math.max(size.height - inset.top - inset.bottom, 1);
  const squash = Math.cos((region.latitude * Math.PI) / 180);
  const spanX = region.longitudeDelta * squash;
  const spanY = region.latitudeDelta;
  const scale = Math.min(size.width / spanX, visible / spanY);
  return (point) => ({
    x: size.width / 2 + (point.lng - region.longitude) * squash * scale,
    y: inset.top + visible / 2 - (point.lat - region.latitude) * scale,
  });
}
