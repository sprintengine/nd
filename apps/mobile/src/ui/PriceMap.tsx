import { memo, useMemo } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import MapView, { Marker, type Region } from "react-native-maps";
import { SvgXml } from "react-native-svg";

import { color, font } from "../theme/tokens.ts";
import { T } from "./T.tsx";

export interface MapPin {
  readonly id: string;
  /** Approximate position: the app never receives a home's exact spot before booking. */
  readonly lat: number;
  readonly lng: number;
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
  readonly you?: { readonly lat: number; readonly lng: number } | undefined;
  readonly region?: Region;
  readonly style?: ViewStyle;
  /** Room taken by overlays at the bottom, so pins are framed above them. */
  readonly bottomInset?: number;
}

const GLYPH = {
  v2: '<path d="M0 4.6A4.5 4.5 0 0 1 9 4.6V9.6L4.5 12L0 9.6Z"/><path d="M4.5 4.2v3"/>',
  glo: '<rect x="0.8" y="0" width="7.4" height="12" rx="3.7"/><circle cx="4.5" cy="7.6" r="1.6"/>',
} as const;

function glyphXml(model: "v2" | "glo", stroke: string): string {
  return `<svg viewBox="-0.8 -0.8 10.6 13.6" fill="none" stroke="${stroke}" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">${GLYPH[model]}</svg>`;
}

/** The region that frames every pin, with a margin. */
export function regionFor(
  pins: readonly { readonly lat: number; readonly lng: number }[],
  you?: { readonly lat: number; readonly lng: number },
): Region {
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

/** Apple Maps (dark) with each charger as a black rounded price label. */
export const PriceMap = memo(function PriceMap({
  pins,
  selectedId,
  onSelect,
  still = false,
  you,
  region,
  style,
  bottomInset = 0,
}: PriceMapProps) {
  const initial = useMemo(() => region ?? regionFor(pins, you), [region, pins, you]);
  // The selected label draws last so it sits on top.
  const ordered = useMemo(
    () => [...pins].sort((a, b) => Number(a.id === selectedId) - Number(b.id === selectedId)),
    [pins, selectedId],
  );
  return (
    <MapView
      style={[StyleSheet.absoluteFill, style]}
      initialRegion={initial}
      userInterfaceStyle="dark"
      mapType="mutedStandard"
      showsPointsOfInterests={false}
      showsBuildings={false}
      showsCompass={false}
      showsScale={false}
      pitchEnabled={false}
      rotateEnabled={false}
      scrollEnabled={!still}
      zoomEnabled={!still}
      toolbarEnabled={false}
      mapPadding={{ top: 0, left: 0, right: 0, bottom: bottomInset }}
      pointerEvents={still ? "none" : "auto"}
    >
      {you === undefined ? null : (
        <Marker
          coordinate={{ latitude: you.lat, longitude: you.lng }}
          anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false}
        >
          <View style={styles.youHalo}>
            <View style={styles.you} />
          </View>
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
            testID={`pin-${pin.id}`}
            onPress={(e) => {
              e.stopPropagation();
              onSelect?.(pin.id);
            }}
          >
            <View style={[styles.pill, sel && styles.pillSel]}>
              <SvgXml xml={glyphXml(pin.model, sel ? "#000" : color.fg)} width={10} height={13} />
              <T num style={[styles.label, sel && styles.labelSel]}>
                {pin.label}
              </T>
            </View>
          </Marker>
        );
      })}
    </MapView>
  );
});

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 28,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: "#000000",
    shadowColor: "#000000",
    shadowOpacity: 0.45,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  pillSel: { backgroundColor: "#ffffff" },
  label: { fontFamily: font.semibold, fontSize: 13, color: color.fg },
  labelSel: { color: "#000000" },
  youHalo: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  you: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: "#ffffff",
    borderWidth: 2,
    borderColor: "#000000",
  },
});
