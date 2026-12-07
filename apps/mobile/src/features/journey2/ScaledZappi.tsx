import { View } from "react-native";

import { Zappi } from "../../ui/Zappi.tsx";
import { ZAPPI_BOX, type ZappiState } from "../../ui/zappi-art.ts";

/** The large charger drawing at another width (the arrive screen shows it at 184 × 240). */
export function ScaledZappi({
  model,
  finish,
  state,
  tethered,
  width,
}: {
  readonly model: "glo" | "v2";
  readonly finish: "white" | "black" | null;
  readonly state: ZappiState;
  readonly tethered: boolean;
  readonly width: number;
}) {
  const box = ZAPPI_BOX.lg;
  const scale = width / box.width;
  const height = box.height * scale;
  return (
    <View style={{ width, height }}>
      <View
        style={{
          position: "absolute",
          width: box.width,
          height: box.height,
          left: (width - box.width) / 2,
          top: (height - box.height) / 2,
          transform: [{ scale }],
        }}
      >
        <Zappi model={model} finish={finish} state={state} size="lg" tethered={tethered} />
      </View>
    </View>
  );
}
