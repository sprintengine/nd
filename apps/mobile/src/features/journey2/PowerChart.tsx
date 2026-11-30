import { useState } from "react";
import { type GestureResponderEvent, StyleSheet, View } from "react-native";
import Svg, { Line, Path, Text as SvgText } from "react-native-svg";

import { timeLabel } from "../../lib/format.ts";
import { color, font } from "../../theme/tokens.ts";
import { T } from "../../ui/T.tsx";

export interface PowerSample {
  readonly at: string;
  readonly kw: number | null;
}

const W = 320;
const H = 150;
const X0 = 22;
const X1 = 300;
const Y0 = 120;
const Y1 = 12;
const KW_MAX = 8;

/** Power over the booked slot, from the charger's meter readings: evidence it worked. */
export function PowerChart({
  samples,
  start,
  end,
  timeZone,
}: {
  readonly samples: readonly PowerSample[];
  readonly start: Date;
  readonly end: Date;
  readonly timeZone: string;
}) {
  const [width, setWidth] = useState(0);
  const [cursor, setCursor] = useState<number | undefined>(undefined);
  const span = end.getTime() - start.getTime();
  const x = (ms: number) => X0 + ((X1 - X0) * (ms - start.getTime())) / span;
  const y = (kw: number) => Y0 - ((Y0 - Y1) * kw) / KW_MAX;
  const pts = samples.map((s) => [x(Date.parse(s.at)), y(s.kw ?? 0)] as const);
  const line = pts
    .map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)} ${py.toFixed(1)}`)
    .join("");
  const first = pts[0];
  const last = pts[pts.length - 1];
  const area =
    first === undefined || last === undefined
      ? ""
      : `${line}L${last[0].toFixed(1)} ${String(Y0)}L${first[0].toFixed(1)} ${String(Y0)}Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
    f,
    label: timeLabel(new Date(start.getTime() + f * span), timeZone),
  }));

  const height = width === 0 ? 0 : (width * H) / W;
  const move = (e: GestureResponderEvent) => {
    if (width === 0 || samples.length === 0) return;
    const vx = (e.nativeEvent.locationX / width) * W;
    const ms = start.getTime() + ((Math.min(X1, Math.max(X0, vx)) - X0) / (X1 - X0)) * span;
    let best = 0;
    samples.forEach((s, i) => {
      const cur = samples[best];
      if (cur !== undefined && Math.abs(Date.parse(s.at) - ms) < Math.abs(Date.parse(cur.at) - ms))
        best = i;
    });
    setCursor(best);
  };
  const sel = cursor === undefined ? undefined : samples[cursor];

  return (
    <View
      style={styles.wrap}
      onLayout={(e) => {
        setWidth(e.nativeEvent.layout.width);
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={move}
      onResponderMove={move}
      onResponderRelease={() => {
        setCursor(undefined);
      }}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Power over the night, in kilowatts"
      testID="power-chart"
    >
      {sel === undefined ? null : (
        <View style={styles.tip} pointerEvents="none">
          <T num style={styles.tipText}>
            {timeLabel(new Date(sel.at), timeZone)} · {(sel.kw ?? 0).toFixed(1)} kW
          </T>
        </View>
      )}
      {width === 0 ? null : (
        <Svg width={width} height={height} viewBox={`0 0 ${String(W)} ${String(H)}`}>
          {[0, 4, 8].map((k) => (
            <Line
              key={`g${String(k)}`}
              x1={X0}
              x2={X1}
              y1={y(k)}
              y2={y(k)}
              stroke="#34363b"
              strokeWidth={1}
            />
          ))}
          {[0, 4, 8].map((k) => (
            <SvgText
              key={`k${String(k)}`}
              transform={`translate(${String(X0 - 6)} ${String(y(k) + 3)})`}
              textAnchor="end"
              fontSize={11.5}
              fontFamily={font.regular}
              fill={color.fg2}
            >
              {String(k)}
            </SvgText>
          ))}
          {ticks.map((t, i) => (
            <SvgText
              key={t.label + String(i)}
              transform={`translate(${String(X0 + (X1 - X0) * t.f)} 140)`}
              textAnchor={i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle"}
              fontSize={11.5}
              fontFamily={font.regular}
              fill={color.fg2}
            >
              {t.label}
            </SvgText>
          ))}
          <Path d={area} fill={color.accent} fillOpacity={0.12} />
          <Path d={line} fill="none" stroke={color.accent} strokeWidth={2} strokeLinejoin="round" />
          {sel === undefined ? null : (
            <Line
              x1={x(Date.parse(sel.at))}
              x2={x(Date.parse(sel.at))}
              y1={8}
              y2={122}
              stroke={color.fg2}
              strokeWidth={1}
              strokeDasharray="2 3"
            />
          )}
        </Svg>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 8, minHeight: 60 },
  tip: {
    position: "absolute",
    top: -28,
    right: 0,
    zIndex: 1,
    backgroundColor: "#000000",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  tipText: { fontFamily: font.regular, fontSize: 13, color: color.fg },
});
