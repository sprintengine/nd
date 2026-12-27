import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  type GeoJSONSourceRef,
  Layer,
  type LayerProps,
  Map,
  type MapProps,
  Marker,
} from "@maplibre/maplibre-react-native";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import type { PulsePin } from "../lib/motion-map.ts";
import { GLOW_BEFORE, GLOW_LAYERS, GLOW_SOURCE, glowData, glowKey } from "./map/glow.ts";
import { ExactPin, MapCredit, PILL_SHADOW_ROOM, PricePill, YouDot } from "./map/Marks.tsx";
import {
  boundsOf,
  EXACT_PADDING,
  EXACT_SPOT,
  type ExactMapProps,
  framePadding,
  type LatLng,
  NO_LIGHTS,
  pinSetKey,
  type PriceMapProps,
  regionFor,
  selectedLast,
} from "./map/pins.ts";
import { type PulseEvents, usePinPulse } from "./map/pulse.ts";
import { MAP_LAND, mapStyle, TILE_HOST } from "./map/style.ts";

/**
 * The maps on iOS and Android: MapLibre Native drawing our own dark style
 * (map/style.json) over open vector tiles. The browser build draws the same
 * style with MapLibre GL JS (Maps.web.tsx). If the tiles cannot load, the map
 * stays a plain dark surface with the labels still in place, and never shows
 * an error.
 */
const STYLE = mapStyle(TILE_HOST) as MapProps["mapStyle"];

/** The props that every map shares: no ornaments, no tilting or turning. */
const LOOK = {
  mapStyle: STYLE,
  attribution: false,
  logo: false,
  compass: false,
  scaleBar: false,
  touchRotate: false,
  touchPitch: false,
} as const;

/**
 * A map that is a picture, not a control. pointerEvents alone does not stop
 * MapLibre's own gestures on Android, so they are turned off too. Android's
 * default surface view ignores a parent's rounded corners; a texture view is
 * clipped by them, which the small maps in cards need.
 */
const STILL = {
  dragPan: false,
  touchZoom: false,
  doubleTapZoom: false,
  doubleTapHoldZoom: false,
  androidView: "texture",
  pointerEvents: "none",
} as const;

/**
 * The chargers' light (map/glow.ts): the source that holds it, the layers that
 * draw it under the map's names, and what the map must report for the pulses.
 */
function useGlow(
  pins: readonly PulsePin[],
  selectedId: string | undefined,
  you: LatLng | undefined,
  route?: LatLng,
  still = false,
): {
  readonly source: RefObject<GeoJSONSourceRef | null>;
  readonly data: GeoJSON.FeatureCollection;
  readonly events: Pick<
    MapProps,
    "onDidFinishLoadingMap" | "onDidFinishLoadingStyle" | "onRegionWillChange" | "onRegionDidChange"
  >;
} {
  const source = useRef<GeoJSONSourceRef>(null);
  const pulse: PulseEvents = usePinPulse(
    pins,
    selectedId,
    you !== undefined,
    (id, values) => {
      // The source is not there before the style loads or after the map has gone.
      source.current?.setFeatureState({ id }, values).catch(() => undefined);
    },
    still,
  );
  const key = glowKey(pins, selectedId, you, route);
  const data = useMemo(
    () => glowData(pins, selectedId, you, route) as unknown as GeoJSON.FeatureCollection,
    // The key names everything that the data is made from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  const events = useMemo(
    () => ({
      // The style loads before the tiles do, and loads again when it changes.
      onDidFinishLoadingStyle: pulse.loaded,
      onDidFinishLoadingMap: pulse.loaded,
      onRegionWillChange: pulse.moveStart,
      onRegionDidChange: (e: { nativeEvent: { bounds: [number, number, number, number] } }) => {
        pulse.moveEnd(e.nativeEvent.bounds);
      },
    }),
    [pulse],
  );
  return { source, data, events };
}

/** The glow's source and layers, as children of a map. */
function Glow({
  source,
  data,
}: {
  readonly source: RefObject<GeoJSONSourceRef | null>;
  readonly data: GeoJSON.FeatureCollection;
}) {
  return (
    <GeoJSONSource id={GLOW_SOURCE} ref={source} data={data}>
      {GLOW_LAYERS.map((layer) => (
        <Layer key={layer.id} {...(layer as LayerProps)} beforeId={GLOW_BEFORE} />
      ))}
    </GeoJSONSource>
  );
}

/** The map with each charger as its price on a black pill. */
export function PriceMap({
  pins,
  selectedId,
  onSelect,
  still = false,
  you,
  region,
  style,
  topInset = 0,
  bottomInset = 0,
}: PriceMapProps) {
  // The margin around the pins depends on the map's size, so the map waits for it.
  const [size, setSize] = useState<{ width: number; height: number }>();
  const padding =
    size === undefined ? undefined : framePadding(size, { top: topInset, bottom: bottomInset });
  const bounds = boundsOf(region ?? regionFor(pins, you));
  const ordered = useMemo(() => selectedLast(pins, selectedId), [pins, selectedId]);
  const glow = useGlow(pins, selectedId, you, undefined, still);
  // A new style reloads the whole map, so it changes only when the dot moves.
  const [lat, lng] = [you?.lat, you?.lng];
  const look = useMemo(
    () =>
      lat === undefined || lng === undefined
        ? STYLE
        : (mapStyle(TILE_HOST, { lat, lng }) as MapProps["mapStyle"]),
    [lat, lng],
  );

  // The map frames the pins once. It frames them again only when the set of
  // pins changes, such as after a filter, so choosing a pin or the sheet
  // changing height never undoes the person's own panning and zooming.
  const camera = useRef<CameraRef>(null);
  const key = pinSetKey(pins);
  const framed = useRef(key);
  useEffect(() => {
    if (padding === undefined || key === "" || framed.current === key) return;
    framed.current = key;
    camera.current?.fitBounds(bounds, { padding, duration: 300, easing: "ease" });
  }, [key, bounds, padding]);

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.surface, style]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize((old) => (old?.width === width && old.height === height ? old : { width, height }));
      }}
    >
      {padding === undefined ? null : (
        <Map
          style={StyleSheet.absoluteFill}
          {...LOOK}
          mapStyle={look}
          {...(still ? STILL : {})}
          {...glow.events}
        >
          <Camera ref={camera} initialViewState={{ bounds, padding }} />
          <Glow source={glow.source} data={glow.data} />
          {you === undefined ? null : (
            <Marker lngLat={[you.lng, you.lat]} anchor="center">
              <YouDot />
            </Marker>
          )}
          {ordered.map((pin) => {
            const sel = pin.id === selectedId;
            return (
              <Marker
                key={pin.id}
                id={pin.id}
                lngLat={[pin.lng, pin.lat]}
                anchor="center"
                // iOS stacks markers by latitude unless told otherwise.
                style={{ zIndex: sel ? 2 : 1 }}
                {...(still || onSelect === undefined
                  ? {}
                  : {
                      onPress: () => {
                        onSelect(pin.id);
                      },
                    })}
              >
                {/* The marker's own view is not what lands on the map, so its child carries the name. */}
                <View
                  style={styles.room}
                  accessible
                  accessibilityRole={still ? "image" : "button"}
                  accessibilityLabel={pin.accessibilityLabel}
                  accessibilityState={{ selected: sel }}
                  testID={`pin-${pin.name}`}
                >
                  <PricePill label={pin.label} light={pin.light} selected={sel} />
                </View>
              </Marker>
            );
          })}
        </Map>
      )}
      <MapCredit style={{ bottom: bottomInset + 4 }} link={!still} />
    </View>
  );
}

/**
 * A booked charger's exact spot: allowed once the booking is confirmed. The
 * spot gives off the charger's light with a ring that pulses, and with `from`
 * the map holds both ends and a dotted line of light joins them.
 */
export function ExactMap({ location, label, height = 170, from }: ExactMapProps) {
  const spot = useMemo(
    () => [{ ...EXACT_SPOT, lat: location.lat, lng: location.lng }],
    [location.lat, location.lng],
  );
  // On its own the pin says enough, and a light would hide the street that it stands in.
  const glow = useGlow(
    from === undefined ? NO_LIGHTS : spot,
    EXACT_SPOT.id,
    from,
    from === undefined ? undefined : location,
    true,
  );
  // The names of areas keep clear of the dot that the driver sets out from.
  const [lat, lng] = [from?.lat, from?.lng];
  const look = useMemo(
    () =>
      lat === undefined || lng === undefined
        ? STYLE
        : (mapStyle(TILE_HOST, { lat, lng }) as MapProps["mapStyle"]),
    [lat, lng],
  );
  return (
    <View style={[styles.surface, { height }]} accessibilityLabel={`Map of ${label}`}>
      <Map style={StyleSheet.absoluteFill} {...LOOK} mapStyle={look} {...STILL} {...glow.events}>
        <Camera
          initialViewState={
            from === undefined
              ? { center: [location.lng, location.lat], zoom: 16 }
              : { bounds: boundsOf(regionFor(spot, from)), padding: EXACT_PADDING }
          }
        />
        <Glow source={glow.source} data={glow.data} />
        {from === undefined ? null : (
          <Marker lngLat={[from.lng, from.lat]} anchor="center">
            <YouDot />
          </Marker>
        )}
        {/* The drop's tip pokes 5 points below its box, and the shadow room adds to the box. */}
        <Marker
          lngLat={[location.lng, location.lat]}
          anchor="bottom"
          offset={[0, PILL_SHADOW_ROOM - 5]}
        >
          <View style={styles.room}>
            <ExactPin />
          </View>
        </Marker>
      </Map>
      <MapCredit />
    </View>
  );
}

const styles = StyleSheet.create({
  surface: { backgroundColor: MAP_LAND, overflow: "hidden" },
  room: { padding: PILL_SHADOW_ROOM },
});
