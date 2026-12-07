import { memo, type ReactNode, useMemo, useState } from "react";
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";

import {
  type ExactMapProps,
  type PriceMapProps,
  project,
  regionFor,
  selectedLast,
} from "./map-pins.ts";
import { ExactPin, PricePill, YouDot } from "./MapMarks.tsx";

/**
 * Plain dark maps: a quiet, made-up street grid with the app's own marks on
 * top. They stand in for the real map in the web build, which is a
 * development tool, and on Android builds without a Google Maps key.
 */

/** Blocks of the street grid: widths and heights repeat in a loose rhythm. */
const COLS = [58, 72, 136, 44, 96, 64];
const ROWS = [108, 78, 56, 136, 92];
const GAP = 14;

/** The grid's blocks as one path of rounded rectangles. */
function blocks(width: number, height: number): string {
  const out: string[] = [];
  let y = -GAP;
  for (let row = 0; y < height; row++) {
    const h = ROWS[row % ROWS.length] ?? 80;
    let x = -GAP - (row % 2) * 22;
    for (let col = 0; x < width; col++) {
      const w = COLS[(col + row) % COLS.length] ?? 60;
      out.push(roundedRect(x, y, w, h));
      x += w + GAP;
    }
    y += h + GAP;
  }
  return out.join("");
}

/** SVG path data for a rectangle with 4 pt corners. */
function roundedRect(x: number, y: number, w: number, h: number): string {
  const arc = (dx: number, dy: number) => `a4 4 0 0 1 ${String(dx)} ${String(dy)}`;
  return (
    `M${String(x + 4)} ${String(y)}h${String(w - 8)}${arc(4, 4)}v${String(h - 8)}${arc(-4, 4)}` +
    `h${String(8 - w)}${arc(-4, -4)}v${String(8 - h)}${arc(4, -4)}z`
  );
}

interface Size {
  readonly width: number;
  readonly height: number;
}

/** The grid, filling its parent; `marks` draws on top once the size is known. */
function StreetGrid({
  style,
  still,
  marks,
}: {
  readonly style?: ViewStyle | undefined;
  readonly still: boolean;
  readonly marks: (size: Size) => ReactNode;
}) {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const grid = useMemo(() => blocks(size.width, size.height), [size]);
  return (
    <View
      style={[StyleSheet.absoluteFill, styles.map, style]}
      pointerEvents={still ? "none" : "box-none"}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize({ width, height });
      }}
    >
      {size.width > 0 ? (
        <>
          <Svg width={size.width} height={size.height} style={StyleSheet.absoluteFill}>
            <Path d={grid} fill="#323337" />
          </Svg>
          {marks(size)}
        </>
      ) : null}
    </View>
  );
}

/** The chargers as price labels at their approximate positions. */
export const PlainMap = memo(function PlainMap({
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
  const frame = useMemo(() => region ?? regionFor(pins, you), [region, pins, you]);
  const ordered = useMemo(() => selectedLast(pins, selectedId), [pins, selectedId]);
  return (
    <StreetGrid
      style={style}
      still={still}
      marks={(size) => {
        const at = project(frame, size, { top: topInset, bottom: bottomInset });
        const youAt = you === undefined ? undefined : at(you);
        return (
          <>
            {youAt === undefined ? null : (
              <View style={[styles.mark, { left: youAt.x - 11, top: youAt.y - 11 }]}>
                <YouDot />
              </View>
            )}
            {ordered.map((pin) => {
              const p = at(pin);
              const sel = pin.id === selectedId;
              const pill = <PricePill label={pin.label} model={pin.model} selected={sel} />;
              const place = { left: p.x - SLOT / 2, top: p.y - 22 };
              return still || onSelect === undefined ? (
                <View key={pin.id} style={[styles.slot, place]} testID={`pin-${pin.name}`}>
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
        );
      }}
    />
  );
});

/** A booked charger's exact spot, with the pin in the middle. */
export function PlainExactMap({ label, height = 170 }: ExactMapProps) {
  return (
    <View style={{ height }} accessibilityLabel={`Map of ${label}`}>
      <StreetGrid
        still
        marks={(size) => (
          <View style={[styles.mark, { left: size.width / 2 - 13, top: size.height / 2 - 30 }]}>
            <ExactPin />
          </View>
        )}
      />
    </View>
  );
}

/** A pin's box: wide enough for any price label and 44 points tall to tap. */
const SLOT = 120;

const styles = StyleSheet.create({
  map: { backgroundColor: "#2b2c2f", overflow: "hidden" },
  mark: { position: "absolute" },
  slot: {
    position: "absolute",
    width: SLOT,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
