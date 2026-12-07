import { useId } from "react";
import { StyleSheet } from "react-native";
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
  return (
    <Svg
      // An explicit size: on the web an absolutely placed SVG otherwise takes
      // its height from the view box's shape and runs far past its parent.
      width="100%"
      height="100%"
      style={StyleSheet.absoluteFill}
      preserveAspectRatio="none"
      viewBox="0 0 1 100"
      pointerEvents="none"
    >
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          {stops.map(([offset, stopColor, opacity = 1]) => (
            <Stop key={offset} offset={offset} stopColor={stopColor} stopOpacity={opacity} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect width="1" height="100" fill={`url(#${id})`} />
    </Svg>
  );
}
