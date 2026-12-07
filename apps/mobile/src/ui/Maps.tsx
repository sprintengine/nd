import Constants from "expo-constants";
import { memo, useMemo } from "react";
import { Platform, StyleSheet, View } from "react-native";
import MapView, { type MapStyleElement, type MapViewProps, Marker } from "react-native-maps";

import { type ExactMapProps, type PriceMapProps, regionFor, selectedLast } from "./map-pins.ts";
import { ExactPin, PILL_SHADOW_ROOM, PricePill, YouDot } from "./MapMarks.tsx";
import { PlainExactMap, PlainMap } from "./PlainMap.tsx";

/**
 * Google Maps on Android needs an API key in the build (ND_ANDROID_MAPS_KEY,
 * see app.config.ts). Without one the map would draw blank tiles, so the app
 * shows the plain maps instead.
 */
const hasMap =
  Platform.OS !== "android" ||
  (Constants.expoConfig?.extra as { googleMaps?: boolean } | undefined)?.googleMaps === true;

/**
 * Google's map, styled to match Apple's muted dark map on iOS: grey streets,
 * no businesses or transit, quiet labels.
 */
const ANDROID_STYLE: MapStyleElement[] = [
  { elementType: "geometry", stylers: [{ color: "#2b2c2f" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#8d9096" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#1b1c1f" }] },
  { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ visibility: "on" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#2a312c" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#47494d" }] },
  { featureType: "road.arterial", elementType: "geometry", stylers: [{ color: "#55575c" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#55575c" }] },
  { featureType: "landscape.man_made", elementType: "geometry", stylers: [{ color: "#323337" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#1d2328" }] },
];

/** The map with each charger as a black rounded price label: Apple Maps on iOS, Google on Android. */
export const PriceMap = memo(function PriceMap(props: PriceMapProps) {
  if (!hasMap) return <PlainMap {...props} />;
  return <NativeMap {...props} />;
});

/** A booked charger's exact spot: allowed once the booking is confirmed. */
export function ExactMap(props: ExactMapProps) {
  if (!hasMap) return <PlainExactMap {...props} />;
  const { location, label, height = 170 } = props;
  return (
    <View style={{ height }} accessibilityLabel={`Map of ${label}`}>
      <MapView
        style={StyleSheet.absoluteFill}
        initialRegion={{
          latitude: location.lat,
          longitude: location.lng,
          latitudeDelta: 0.004,
          longitudeDelta: 0.004,
        }}
        {...MAP_LOOK}
        scrollEnabled={false}
        zoomEnabled={false}
        pointerEvents="none"
      >
        <Marker
          coordinate={{ latitude: location.lat, longitude: location.lng }}
          anchor={{ x: 0.5, y: 1 }}
          tracksViewChanges={false}
        >
          <View style={styles.room}>
            <ExactPin />
          </View>
        </Marker>
      </MapView>
    </View>
  );
}

/** How every map in the app looks: dark and muted, flat, nothing but streets. */
const MAP_LOOK = {
  userInterfaceStyle: "dark",
  mapType: Platform.OS === "ios" ? "mutedStandard" : "standard",
  ...(Platform.OS === "android" ? { customMapStyle: ANDROID_STYLE } : {}),
  showsPointsOfInterests: false,
  showsBuildings: false,
  showsCompass: false,
  showsScale: false,
  showsMyLocationButton: false,
  showsIndoors: false,
  pitchEnabled: false,
  rotateEnabled: false,
  toolbarEnabled: false,
} satisfies MapViewProps;

function NativeMap({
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
  const initial = useMemo(() => region ?? regionFor(pins, you), [region, pins, you]);
  const ordered = useMemo(() => selectedLast(pins, selectedId), [pins, selectedId]);
  return (
    <MapView
      style={[StyleSheet.absoluteFill, style]}
      initialRegion={initial}
      {...MAP_LOOK}
      scrollEnabled={!still}
      zoomEnabled={!still}
      moveOnMarkerPress={false}
      mapPadding={{ top: topInset, left: 0, right: 0, bottom: bottomInset }}
      pointerEvents={still ? "none" : "auto"}
    >
      {you === undefined ? null : (
        <Marker
          coordinate={{ latitude: you.lat, longitude: you.lng }}
          anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false}
        >
          <YouDot />
        </Marker>
      )}
      {ordered.map((pin) => {
        const sel = pin.id === selectedId;
        return (
          <Marker
            key={`${pin.id}-${sel ? "sel" : "off"}`}
            identifier={pin.id}
            coordinate={{ latitude: pin.lat, longitude: pin.lng }}
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={false}
            zIndex={sel ? 2 : 1}
            accessibilityLabel={pin.accessibilityLabel}
            testID={`pin-${pin.name}`}
            onPress={(e) => {
              e.stopPropagation();
              onSelect?.(pin.id);
            }}
          >
            <View style={styles.room}>
              <PricePill label={pin.label} model={pin.model} selected={sel} />
            </View>
          </Marker>
        );
      })}
    </MapView>
  );
}

const styles = StyleSheet.create({
  room: { padding: PILL_SHADOW_ROOM },
});
