import { type ReactNode, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { color } from "../theme/tokens.ts";

export interface ScreenProps {
  readonly children: ReactNode;
  /** Black for homes with a product render; the default dark grey elsewhere. */
  readonly black?: boolean;
  /** A sticky action bar at the bottom, over a fade. */
  readonly dock?: ReactNode;
  /** Content that should not scroll (a full-screen map). */
  readonly fixed?: boolean;
  readonly testID?: string;
}

/** One phone screen: safe areas, background and an optional sticky dock. */
export function Screen({ children, black = false, dock, fixed = false, testID }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const [dockHeight, setDockHeight] = useState(0);
  const bg = black ? color.bg : color.bg2;
  return (
    <View style={[styles.root, { backgroundColor: bg }]} testID={testID}>
      {fixed ? (
        <View style={[styles.root, { paddingTop: insets.top }]}>{children}</View>
      ) : (
        <ScrollView
          style={styles.root}
          contentContainerStyle={{
            paddingTop: insets.top,
            paddingBottom: dock === undefined ? insets.bottom + 24 : dockHeight + 8,
          }}
          contentInsetAdjustmentBehavior="never"
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      )}
      {dock === undefined ? null : (
        <View
          style={[styles.dock, { paddingBottom: insets.bottom + 14 }]}
          onLayout={(e) => {
            setDockHeight(e.nativeEvent.layout.height);
          }}
        >
          <Fade to={bg} />
          {dock}
        </View>
      )}
    </View>
  );
}

function Fade({ to }: { readonly to: string }) {
  return (
    <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 1 100">
      <Defs>
        <LinearGradient id="dockfade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={to} stopOpacity={0} />
          <Stop offset="0.26" stopColor={to} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Rect width="1" height="100" fill="url(#dockfade)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  dock: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 20,
    paddingHorizontal: 16,
  },
});
