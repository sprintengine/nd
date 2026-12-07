import { View } from "react-native";
import type { SharedValue } from "react-native-reanimated";

import { Lamp, lightOf } from "../../ui/Lamp.tsx";
import { Zappi } from "../../ui/Zappi.tsx";
import { ZAPPI_BOX, type ZappiState } from "../../ui/zappi-art.ts";

/**
 * The large charger drawing at another width (the arrive screen shows it at
 * 184 × 240). With a `lamp`, its light glows on the wall behind it at that
 * strength, scaled with the drawing.
 */
export function ScaledZappi({
  model,
  finish,
  state,
  tethered,
  width,
  lamp,
}: {
  readonly model: "glo" | "v2";
  readonly finish: "white" | "black" | null;
  readonly state: ZappiState;
  readonly tethered?: boolean;
  readonly width: number;
  readonly lamp?: SharedValue<number>;
}) {
  const box = ZAPPI_BOX.lg;
  const scale = width / box.width;
  const height = box.height * scale;
  const light = lightOf(state);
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
        {lamp === undefined || light === undefined ? null : (
          <Lamp model={model} light={light} strength={lamp} />
        )}
        <Zappi
          model={model}
          finish={finish}
          state={state}
          size="lg"
          {...(tethered === undefined ? {} : { tethered })}
        />
      </View>
    </View>
  );
}
