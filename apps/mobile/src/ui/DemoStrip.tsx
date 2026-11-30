import { StyleSheet, View } from "react-native";

import type { DemoControls } from "../data/client.ts";
import { useClient } from "../data/DataProvider.tsx";
import { color, font, pad } from "../theme/tokens.ts";
import { Chip } from "./Controls.tsx";
import { T } from "./T.tsx";

export interface DemoOption {
  readonly label: string;
  readonly active: boolean;
  readonly onPress: (demo: DemoControls) => void;
}

/**
 * The mock-ups' preview strip: switches between states of a screen. It is not
 * part of the app; it shows only on the phase 1 mock data, so every state can
 * be reached and screenshotted.
 */
export function DemoStrip({
  caption,
  options,
}: {
  readonly caption: string;
  readonly options: readonly DemoOption[];
}) {
  const { demo } = useClient();
  if (demo === undefined) return null;
  return (
    <View style={styles.wrap} testID="demo-strip">
      <T style={styles.cap}>Demo only, not part of the app: {caption}</T>
      <View style={styles.chips}>
        {options.map((o) => (
          <Chip
            key={o.label}
            label={o.label}
            pressed={o.active}
            onPress={() => {
              o.onPress(demo);
            }}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 32,
    paddingTop: 16,
    paddingBottom: 8,
    paddingHorizontal: pad,
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderTopColor: "#34363b",
  },
  cap: {
    fontFamily: font.medium,
    fontSize: 12,
    letterSpacing: 0.7,
    textTransform: "uppercase",
    color: color.fg3,
    marginBottom: 10,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
});
