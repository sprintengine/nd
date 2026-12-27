import { type GeoJSONSource, Map as GlMap, type MapOptions } from "maplibre-gl";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type HostInstance, Pressable, StyleSheet, View, type ViewStyle } from "react-native";

import type { PulsePin } from "../lib/motion-map.ts";
import {
  GLOW_BEFORE,
  GLOW_LAYERS,
  GLOW_SOURCE,
  type GlowData,
  glowData,
  glowKey,
} from "./map/glow.ts";
import { ExactPin, MapCredit, PricePill, YouDot } from "./map/Marks.tsx";
import {
  type Bounds,
  boundsOf,
  EXACT_PADDING,
  EXACT_SPOT,
  type ExactMapProps,
  framePadding,
  type LatLng,
  NO_LIGHTS,
  type Padding,
  pinSetKey,
  type PriceMapProps,
  regionFor,
  selectedLast,
} from "./map/pins.ts";
import { type PulseEvents, usePinPulse } from "./map/pulse.ts";
import { MAP_LAND, mapStyle, TILE_HOST } from "./map/style.ts";

/**
 * The maps in the browser build: MapLibre GL JS drawing the same style and
 * tiles as the phones (Maps.tsx), so a screenshot of the web build shows the
 * real map. The labels are the app's own views, placed over the map at the
 * points that the map projects them to. Without WebGL, or when tiles fail,
 * the map stays a plain dark surface.
 */
const glStyle = (keepClear?: LatLng) =>
  mapStyle(TILE_HOST, keepClear) as NonNullable<MapOptions["style"]>;
const STYLE = glStyle();

/** Where to look: the pins' box with the overlays' room, or a centre and a zoom. */
type Frame =
  | { readonly bounds: Bounds; readonly inset: { readonly top: number; readonly bottom: number } }
  | { readonly bounds: Bounds; readonly padding: Padding }
  | { readonly center: LatLng; readonly zoom: number };

interface Size {
  readonly width: number;
  readonly height: number;
}

/** A point on the map in the view's own points. */
type Project = (point: LatLng) => { readonly x: number; readonly y: number };

/** A camera in MapLibre's terms: a box to fit with a margin, or a centre and a zoom. */
type Camera =
  | { readonly bounds: Bounds; readonly padding: Padding }
  | { readonly center: [number, number]; readonly zoom: number };

/** The camera for a frame in a map of this size. */
function cameraFor(frame: Frame, size: Size): Camera {
  if (!("bounds" in frame))
    return { center: [frame.center.lng, frame.center.lat], zoom: frame.zoom };
  return {
    bounds: frame.bounds,
    padding: "padding" in frame ? frame.padding : framePadding(size, frame.inset),
  };
}

/** The chargers' light on one map (map/glow.ts): its data, and the map that draws it. */
interface Glow {
  readonly data: GlowData;
  readonly pulse: PulseEvents;
  /** The map, once its style has loaded and it holds the glow's source. */
  readonly map: RefObject<GlMap | undefined>;
}

/** The glow for these lights, with pulses that set each feature's state on the map. */
function useGlow(
  pins: readonly PulsePin[],
  selectedId: string | undefined,
  you: LatLng | undefined,
  route?: LatLng,
  still = false,
): Glow {
  const map = useRef<GlMap>(undefined);
  const pulse = usePinPulse(
    pins,
    selectedId,
    you !== undefined,
    (id, values) => {
      try {
        map.current?.setFeatureState({ source: GLOW_SOURCE, id }, values);
      } catch {
        // The map has gone, or has lost its style; there is nothing to light.
      }
    },
    still,
  );
  const key = glowKey(pins, selectedId, you, route);
  const data = useMemo(
    () => glowData(pins, selectedId, you, route),
    // The key names everything that the data is made from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return useMemo(() => ({ data, pulse, map }), [data, pulse]);
}

function GlView({
  frame,
  frameKey,
  keepClear,
  interactive,
  glow,
  marks,
  creditStyle,
  creditLink,
  style,
}: {
  readonly frame: Frame;
  /** The map frames itself again only when this changes; see Maps.tsx. */
  readonly frameKey: string;
  /** The searcher's dot, which the names of areas keep clear of; see mapStyle. */
  readonly keepClear?: LatLng | undefined;
  readonly interactive: boolean;
  readonly glow: Glow;
  readonly marks: (at: Project) => ReactNode;
  /** Where the credit sits, when not in the corner. */
  readonly creditStyle?: ViewStyle;
  /** Whether the credit is a link; see MapCredit. */
  readonly creditLink: boolean;
  readonly style?: ViewStyle | undefined;
}) {
  // The margin around the pins depends on the map's size, so the map waits for it.
  const [size, setSize] = useState<Size>();
  const latest = useRef<{ frame: Frame; glow: Glow; size?: Size }>({ frame, glow });
  const framed = useRef(frameKey);
  // A map keeps the style that it starts with.
  const look = useRef(keepClear === undefined ? STYLE : glStyle(keepClear));
  const [map, setMap] = useState<GlMap>();
  // Whether the map has drawn everything it can, which the screenshot walk waits for.
  const [settled, setSettled] = useState(false);
  // Bumped on every camera move, so the labels follow the map.
  const [, setMoves] = useState(0);

  // React Native Web renders a View as a DOM element, which is what MapLibre
  // draws into. The map lives as long as that element.
  const attach = useCallback(
    (element: HostInstance | null) => {
      const { frame: start, size: at } = latest.current;
      if (element === null || at === undefined) return;
      const camera = cameraFor(start, at);
      let gl: GlMap;
      try {
        gl = new GlMap({
          container: element,
          style: look.current,
          interactive,
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          renderWorldCopies: false,
          ...("bounds" in camera
            ? { bounds: camera.bounds, fitBoundsOptions: { padding: camera.padding } }
            : camera),
        });
      } catch {
        // No WebGL: the plain surface and the credit stay, without labels.
        setSettled(true);
        return;
      }
      gl.touchZoomRotate.disableRotation();
      // Tiles that fail to load leave the plain surface; there is nothing to tell the person.
      gl.on("error", () => undefined);
      gl.on("move", () => {
        setMoves((n) => n + 1);
      });
      // The chargers' light goes under the map's names, once there is a style to put it in.
      gl.on("load", () => {
        const { data, pulse, map: lit } = latest.current.glow;
        gl.addSource(GLOW_SOURCE, { type: "geojson", data: data as unknown as GeoJSON.GeoJSON });
        const before = gl.getLayer(GLOW_BEFORE) === undefined ? undefined : GLOW_BEFORE;
        for (const layer of GLOW_LAYERS) gl.addLayer({ ...layer, source: GLOW_SOURCE }, before);
        lit.current = gl;
        pulse.loaded();
      });
      gl.on("movestart", () => {
        latest.current.glow.pulse.moveStart();
      });
      gl.on("moveend", () => {
        const b = gl.getBounds();
        latest.current.glow.pulse.moveEnd([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
      });
      gl.on("idle", () => {
        setSettled(true);
      });
      setMap(gl);
      return () => {
        latest.current.glow.map.current = undefined;
        gl.remove();
      };
    },
    [interactive],
  );

  useEffect(() => {
    latest.current.frame = frame;
    latest.current.glow = glow;
  });

  // New lights, a new selection or a new place to set out from.
  const lights = glow.data;
  const lit = glow.map;
  useEffect(() => {
    const source = lit.current?.getSource<GeoJSONSource>(GLOW_SOURCE);
    source?.setData(lights);
  }, [lights, lit]);

  // Frame again only when the set of pins changes, so that choosing a pin or
  // the sheet changing height never undoes the person's panning and zooming.
  useEffect(() => {
    const at = latest.current.size;
    if (map === undefined || at === undefined || frameKey === "") return;
    if (framed.current === frameKey) return;
    framed.current = frameKey;
    const camera = cameraFor(latest.current.frame, at);
    if ("bounds" in camera)
      map.fitBounds(camera.bounds, { padding: camera.padding, duration: 300 });
    else map.jumpTo(camera);
  }, [map, frameKey]);

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.surface, style]}
      testID={settled ? "map-settled" : "map-loading"}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        latest.current.size = { width, height };
        setSize((old) => (old?.width === width && old.height === height ? old : { width, height }));
      }}
    >
      {size === undefined ? null : <View ref={attach} style={StyleSheet.absoluteFill} />}
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        {map === undefined
          ? null
          : marks((p) => {
              const { x, y } = map.project([p.lng, p.lat]);
              return { x, y };
            })}
      </View>
      <MapCredit link={creditLink} {...(creditStyle === undefined ? {} : { style: creditStyle })} />
    </View>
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
  const frame = {
    bounds: boundsOf(region ?? regionFor(pins, you)),
    inset: { top: topInset, bottom: bottomInset },
  };
  const ordered = useMemo(() => selectedLast(pins, selectedId), [pins, selectedId]);
  const glow = useGlow(pins, selectedId, you, undefined, still);
  return (
    <GlView
      glow={glow}
      frame={frame}
      frameKey={pinSetKey(pins)}
      keepClear={you}
      interactive={!still}
      style={style}
      creditStyle={{ bottom: bottomInset + 4 }}
      creditLink={!still}
      marks={(at) => (
        <>
          {you === undefined ? null : (
            <View style={[styles.mark, centred(at(you), 22, 22)]}>
              <YouDot />
            </View>
          )}
          {ordered.map((pin) => {
            const sel = pin.id === selectedId;
            const pill = <PricePill label={pin.label} light={pin.light} selected={sel} />;
            const place = centred(at(pin), SLOT, 44);
            return still || onSelect === undefined ? (
              <View
                key={pin.id}
                style={[styles.slot, place]}
                pointerEvents="none"
                testID={`pin-${pin.name}`}
              >
                {pill}
              </View>
            ) : (
              <Pressable
                key={pin.id}
                accessibilityRole="button"
                accessibilityLabel={pin.accessibilityLabel}
                accessibilityState={{ selected: sel }}
                testID={`pin-${pin.name}`}
                onPress={() => {
                  onSelect(pin.id);
                }}
                style={[styles.slot, place]}
              >
                {pill}
              </Pressable>
            );
          })}
        </>
      )}
    />
  );
}

/**
 * A booked charger's exact spot, with the pin's tip on it and the charger's
 * light under it. With `from`, the map holds both ends and a dotted line of
 * light joins them.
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
  const at = (p: LatLng | undefined) =>
    p === undefined ? "" : `${String(p.lat)},${String(p.lng)}`;
  return (
    <View style={{ height }} accessibilityLabel={`Map of ${label}`}>
      <GlView
        glow={glow}
        frame={
          from === undefined
            ? { center: location, zoom: 16 }
            : { bounds: boundsOf(regionFor(spot, from)), padding: EXACT_PADDING }
        }
        frameKey={`${at(location)};${at(from)}`}
        keepClear={from}
        interactive={false}
        creditLink
        marks={(project) => {
          const p = project(location);
          // The drop is a turned square; its tip sits about 31 points below its top.
          return (
            <>
              {from === undefined ? null : (
                <View style={[styles.mark, centred(project(from), 22, 22)]}>
                  <YouDot />
                </View>
              )}
              <View style={[styles.mark, { left: p.x - 13, top: p.y - 31 }]}>
                <ExactPin />
              </View>
            </>
          );
        }}
      />
    </View>
  );
}

/** A box of `width` × `height` with its centre on the point. */
function centred(p: { readonly x: number; readonly y: number }, width: number, height: number) {
  return { left: p.x - width / 2, top: p.y - height / 2 };
}

/** A label's box: wide enough for any price and 44 points tall to tap. */
const SLOT = 120;

const styles = StyleSheet.create({
  surface: { backgroundColor: MAP_LAND, overflow: "hidden" },
  mark: { position: "absolute" },
  slot: {
    position: "absolute",
    width: SLOT,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
