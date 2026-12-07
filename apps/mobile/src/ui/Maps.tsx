import { Camera, Map, type MapProps, Marker } from "@maplibre/maplibre-react-native";
import { memo, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import { ExactPin, MapCredit, PILL_SHADOW_ROOM, PricePill, YouDot } from "./map/Marks.tsx";
import {
  boundsKey,
  type ExactMapProps,
  framePadding,
  fromBoundsKey,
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

/** The map with each charger as a black rounded price label. */
export const PriceMap = memo(function PriceMap({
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
  const key = boundsKey(region ?? regionFor(pins, you));
  const bounds = useMemo(() => fromBoundsKey(key), [key]);
  // The margin around the pins depends on the map's size, so the map waits for it.
  const [size, setSize] = useState<{ width: number; height: number }>();
  const padding = useMemo(
    () =>
      size === undefined ? undefined : framePadding(size, { top: topInset, bottom: bottomInset }),
    [size, topInset, bottomInset],
  );
  const ordered = useMemo(() => selectedLast(pins, selectedId), [pins, selectedId]);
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
          dragPan={!still}
          touchZoom={!still}
          doubleTapZoom={!still}
          doubleTapHoldZoom={!still}
          pointerEvents={still ? "none" : "auto"}
        >
          {/* The frame follows the overlays when they change size, such as the sheet below. */}
          <Camera
            initialViewState={{ bounds, padding }}
            bounds={bounds}
            padding={padding}
            duration={300}
            easing="ease"
          />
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
                accessibilityRole={still ? "image" : "button"}
                accessibilityLabel={pin.accessibilityLabel}
                accessibilityState={{ selected: sel }}
                testID={`pin-${pin.name}`}
                {...(still || onSelect === undefined
                  ? {}
                  : {
                      onPress: () => {
                        onSelect(pin.id);
                      },
                    })}
              >
                <View style={styles.room}>
                  <PricePill label={pin.label} model={pin.model} selected={sel} />
                </View>
              </Marker>
            );
          })}
        </Map>
      )}
      {credit ? <MapCredit style={{ bottom: bottomInset + 4 }} /> : null}
    </View>
  );
});

/** A booked charger's exact spot: allowed once the booking is confirmed. */
export function ExactMap({ location, label, height = 170 }: ExactMapProps) {
  return (
    <View style={[styles.surface, { height }]} accessibilityLabel={`Map of ${label}`}>
      <Map style={StyleSheet.absoluteFill} {...LOOK} pointerEvents="none">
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
