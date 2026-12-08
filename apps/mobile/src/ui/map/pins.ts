import type { ViewStyle } from "react-native";

/**
 * What the native map (Maps.tsx) and the browser's map (Maps.web.tsx) share:
 * the pins, the props, the framing and the little charger glyph.
 */

export interface LatLng {
  readonly lat: number;
  readonly lng: number;
}

/** A map region: its centre and how many degrees it spans each way. */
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
  /**
   * The light that the charger gives off on the map: green for one that books
   * at once, amber for one that waits for the host's approval.
   */
  readonly light: "free" | "request";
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
  /** False when the map is too small for its credit and the screen shows it beside the map. */
  readonly credit?: boolean;
}

export interface ExactMapProps {
  /** The booked charger's exact spot, which the app receives only with a booking. */
  readonly location: LatLng;
  /** Whose charger it is, for the map's accessibility label. */
  readonly label: string;
  readonly height?: number;
  /**
   * Where the driver sets out from. With it the map holds both ends and draws
   * a dotted line of light between them, as the crow flies.
   */
  readonly from?: LatLng | undefined;
}

const GLYPH = {
  v2: '<path d="M0 4.6A4.5 4.5 0 0 1 9 4.6V9.6L4.5 12L0 9.6Z"/><path d="M4.5 4.2v3"/>',
  glo: '<rect x="0.8" y="0" width="7.4" height="12" rx="3.7"/><circle cx="4.5" cy="7.6" r="1.6"/>',
} as const;

/** The tiny charger drawn at the start of a price label, 10 × 13. */
export function glyphXml(model: "v2" | "glo", stroke: string): string {
  return `<svg viewBox="-0.8 -0.8 10.6 13.6" fill="none" stroke="${stroke}" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">${GLYPH[model]}</svg>`;
}

/** The region that holds every pin; the map adds the margin (framePadding). */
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
    latitudeDelta: Math.max(maxLat - minLat, 0.006),
    longitudeDelta: Math.max(maxLng - minLng, 0.006),
  };
}

/** The selected pin draws last, so it sits on top of the others. */
export function selectedLast<P extends { readonly id: string }>(
  pins: readonly P[],
  selectedId: string | undefined,
): P[] {
  return [...pins].sort((a, b) => Number(a.id === selectedId) - Number(b.id === selectedId));
}

/** A region's edges as MapLibre takes them: west, south, east, north. */
export type Bounds = [west: number, south: number, east: number, north: number];

/** A region's edges as MapLibre takes them: west, south, east, north. */
export function boundsOf(region: Region): Bounds {
  const halfLat = region.latitudeDelta / 2;
  const halfLng = region.longitudeDelta / 2;
  return [
    region.longitude - halfLng,
    region.latitude - halfLat,
    region.longitude + halfLng,
    region.latitude + halfLat,
  ];
}

/**
 * Names the set of pins: the same text for the same chargers, whatever their
 * order. A map frames its pins again only when this changes.
 */
export function pinSetKey(pins: readonly { readonly id: string }[]): string {
  return pins
    .map((p) => p.id)
    .sort()
    .join(",");
}

export interface Padding {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/**
 * The margin that a map of this size keeps around its pins, so that a whole
 * price label fits at the edge with room to spare, and clear of the credit at
 * the bottom. Overlays at the top and bottom, such as the sheet over the full
 * map, add their height. Small maps keep a smaller margin.
 */
export function framePadding(
  size: { readonly width: number; readonly height: number },
  inset: { readonly top: number; readonly bottom: number },
): Padding {
  const x = Math.min(64, size.width / 5);
  const y = Math.min(36, Math.max(size.height - inset.top - inset.bottom, 0) / 5);
  return { top: inset.top + y, bottom: inset.bottom + y + CREDIT_ROOM, left: x, right: x };
}

/** The height of the credit's line at the foot of a map. */
const CREDIT_ROOM = 10;

/** The booked charger's spot as a light on the map: green, with the selected charger's ring. */
export const EXACT_SPOT = { id: "spot", light: "free" } as const;

/**
 * The margin that the booked charger's map keeps around the two ends of the
 * way there. The pin stands above its spot, so the top keeps more.
 */
export const EXACT_PADDING: Padding = { top: 48, bottom: 30, left: 44, right: 44 };
