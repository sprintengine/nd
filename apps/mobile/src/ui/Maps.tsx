import {
  Camera,
  type CameraRef,
  Map,
  type MapProps,
  Marker,
} from "@maplibre/maplibre-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { ExactPin, MapCredit, PILL_SHADOW_ROOM, PricePill, YouDot } from "./map/Marks.tsx";
import {
  boundsOf,
  type ExactMapProps,
  framePadding,
  pinSetKey,
  type PriceMapProps,
  regionFor,
  selectedLast,
} from "./map/pins.ts";
import { mapStyle, TILE_HOST } from "./map/style.ts";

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

/** The map with each charger as a black rounded price label. */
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
  credit = true,
}: PriceMapProps) {
  // The margin around the pins depends on the map's size, so the map waits for it.
  const [size, setSize] = useState<{ width: number; height: number }>();
  const padding =
    size === undefined ? undefined : framePadding(size, { top: topInset, bottom: bottomInset });
  const bounds = boundsOf(region ?? regionFor(pins, you));
  const ordered = useMemo(() => selectedLast(pins, selectedId), [pins, selectedId]);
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
    if (padding === undefined || framed.current === key) return;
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
        <Map style={StyleSheet.absoluteFill} {...LOOK} mapStyle={look} {...(still ? STILL : {})}>
          <Camera ref={camera} initialViewState={{ bounds, padding }} />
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
                  <PricePill label={pin.label} model={pin.model} selected={sel} />
                </View>
              </Marker>
            );
          })}
        </Map>
      )}
      {credit ? <MapCredit style={{ bottom: bottomInset + 4 }} link={!still} /> : null}
    </View>
  );
}

/** A booked charger's exact spot: allowed once the booking is confirmed. */
export function ExactMap({ location, label, height = 170 }: ExactMapProps) {
  return (
    <View style={[styles.surface, { height }]} accessibilityLabel={`Map of ${label}`}>
      <Map style={StyleSheet.absoluteFill} {...LOOK} {...STILL}>
        <Camera initialViewState={{ center: [location.lng, location.lat], zoom: 16 }} />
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
  // The style's land colour, so the map never flashes white while it loads.
  surface: { backgroundColor: "#2b2c2f", overflow: "hidden" },
  room: { padding: PILL_SHADOW_ROOM },
});
