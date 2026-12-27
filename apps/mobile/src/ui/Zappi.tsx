import { memo, useId, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { SvgXml } from "react-native-svg";

import { color, radius } from "../theme/tokens.ts";
import {
  ZAPPI_BOX,
  type ZappiFinish,
  type ZappiModel,
  type ZappiSize,
  type ZappiState,
  zappiXml,
} from "./zappi-art.ts";

export interface ZappiProps {
  readonly model: ZappiModel;
  /** The colour of the case; a charger whose host has not said is drawn black. */
  readonly finish?: ZappiFinish | null;
  readonly state?: ZappiState;
  readonly size?: ZappiSize;
  readonly tethered?: boolean;
}

/** The host's charger, drawn: the product hero on homes and a small glyph in lists. */
export const Zappi = memo(function Zappi({
  model,
  finish: given,
  state = "available",
  size = "md",
  tethered = true,
}: ZappiProps) {
  const finish = given ?? "black";
  const raw = useId();
  const id = `z${raw.replaceAll(/[^a-zA-Z0-9]/g, "")}_`;
  const xml = useMemo(
    () => zappiXml({ model, finish, state, size, tethered: model === "glo" || tethered, id }),
    [model, finish, state, size, tethered, id],
  );
  const box = ZAPPI_BOX[size];
  const label = `Zappi ${model === "glo" ? "GLO" : "v2.1"} charger, ${state}`;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[box, size === "sm" && styles.tile]}
    >
      <SvgXml xml={xml} width={box.width} height={box.height} />
    </View>
  );
});

const styles = StyleSheet.create({
  // A black charger would vanish into a dark row, so the small drawing stands on a lighter ground.
  tile: { borderRadius: radius.m, backgroundColor: color.card3, overflow: "hidden" },
});
