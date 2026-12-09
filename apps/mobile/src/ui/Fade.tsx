import { useId, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

/**
 * A top-to-bottom gradient that fills its parent, behind the content: the
 * fade under a sticky dock, or a black hero that melts into the page.
 */
export function Fade({
  stops,
}: {
  /** Offsets from 0 (top) to 1 (bottom), each with a colour and an opacity. */
  readonly stops: readonly (readonly [offset: number, color: string, opacity?: number])[];
}) {
  const id = `fade${useId().replace(/\W/g, "")}`;
  // The drawing is sized in points from the parent's own layout. A size of
  // "100%" is not enough: on iOS the drawing keeps the height that the parent
  // had when it was first laid out, and a dock that then grows is left with a
  // clear strip that the page shows through.
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize({ width, height });
      }}
    >
      {size.height === 0 ? null : (
        <Svg width={size.width} height={size.height} preserveAspectRatio="none" viewBox="0 0 1 100">
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              {stops.map(([offset, stopColor, opacity = 1]) => (
                <Stop key={offset} offset={offset} stopColor={stopColor} stopOpacity={opacity} />
              ))}
            </LinearGradient>
          </Defs>
          <Rect width="1" height="100" fill={`url(#${id})`} />
        </Svg>
      )}
    </View>
  );
}
