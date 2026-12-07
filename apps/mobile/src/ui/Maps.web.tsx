import { Map as GlMap, type MapOptions } from "maplibre-gl";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type HostInstance, Pressable, StyleSheet, View, type ViewStyle } from "react-native";

import { ExactPin, MapCredit, PricePill, YouDot } from "./map/Marks.tsx";
import {
  type Bounds,
  boundsOf,
  type ExactMapProps,
  framePadding,
  type LatLng,
  type Padding,
  pinSetKey,
  type PriceMapProps,
  regionFor,
  selectedLast,
} from "./map/pins.ts";
import { mapStyle, TILE_HOST } from "./map/style.ts";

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
  return "bounds" in frame
    ? { bounds: frame.bounds, padding: framePadding(size, frame.inset) }
    : { center: [frame.center.lng, frame.center.lat], zoom: frame.zoom };
}

function GlView({
  frame,
  frameKey,
  keepClear,
  interactive,
  marks,
  credit,
  creditLink,
  style,
}: {
  readonly frame: Frame;
  /** The map frames itself again only when this changes; see Maps.tsx. */
  readonly frameKey: string;
  /** The searcher's dot, which the names of areas keep clear of; see mapStyle. */
  readonly keepClear?: LatLng | undefined;
  readonly interactive: boolean;
  readonly marks: (at: Project) => ReactNode;
  /** Where the credit sits, or false when the screen shows it beside the map. */
  readonly credit: ViewStyle | boolean;
  /** Whether the credit is a link; see MapCredit. */
  readonly creditLink: boolean;
  readonly style?: ViewStyle | undefined;
}) {
  // The margin around the pins depends on the map's size, so the map waits for it.
  const [size, setSize] = useState<Size>();
  const latest = useRef<{ frame: Frame; size?: Size }>({ frame });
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
      gl.on("idle", () => {
        setSettled(true);
      });
      setMap(gl);
      return () => {
        gl.remove();
      };
    },
    [interactive],
  );

  useEffect(() => {
    latest.current.frame = frame;
  });

  // Frame again only when the set of pins changes, so that choosing a pin or
  // the sheet changing height never undoes the person's panning and zooming.
  useEffect(() => {
    const at = latest.current.size;
    if (map === undefined || at === undefined || framed.current === frameKey) return;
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
      {credit === false ? null : (
        <MapCredit link={creditLink} {...(credit === true ? {} : { style: credit })} />
      )}
    </View>
  );
}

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
  const frame = {
    bounds: boundsOf(region ?? regionFor(pins, you)),
    inset: { top: topInset, bottom: bottomInset },
  };
  const ordered = useMemo(() => selectedLast(pins, selectedId), [pins, selectedId]);
  return (
    <GlView
      frame={frame}
      frameKey={pinSetKey(pins)}
      keepClear={you}
      interactive={!still}
      style={style}
      credit={credit ? { bottom: bottomInset + 4 } : false}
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
            const pill = <PricePill label={pin.label} model={pin.model} selected={sel} />;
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

/** A booked charger's exact spot, with the pin's tip on it. */
export function ExactMap({ location, label, height = 170 }: ExactMapProps) {
  return (
    <View style={{ height }} accessibilityLabel={`Map of ${label}`}>
      <GlView
        frame={{ center: location, zoom: 16 }}
        frameKey={`${String(location.lat)},${String(location.lng)}`}
        interactive={false}
        credit
        creditLink
        marks={(at) => {
          const p = at(location);
          // The drop is a turned square; its tip sits about 31 points below its top.
          return (
            <View style={[styles.mark, { left: p.x - 13, top: p.y - 31 }]}>
              <ExactPin />
            </View>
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
  // The style's land colour, so the map never flashes white while it loads.
  surface: { backgroundColor: "#2b2c2f", overflow: "hidden" },
  mark: { position: "absolute" },
  slot: {
    position: "absolute",
    width: SLOT,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
