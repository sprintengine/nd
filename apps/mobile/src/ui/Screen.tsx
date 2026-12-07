import { type ReactNode, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { color } from "../theme/tokens.ts";
import { Fade } from "./Fade.tsx";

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

/**
 * One phone screen: safe areas, background and an optional sticky dock.
 *
 * The app draws edge to edge on both platforms, so the window does not shrink
 * for the keyboard. Screens that scroll avoid it themselves: the content and
 * the dock move up above it, and dragging the content puts it away.
 */
export function Screen({ children, black = false, dock, fixed = false, testID }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const [dockHeight, setDockHeight] = useState(0);
  const bg = black ? color.bg : color.bg2;
  return (
    <KeyboardAvoidingView
      behavior="padding"
      enabled={!fixed}
      style={[styles.root, { backgroundColor: bg }]}
      testID={testID}
    >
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
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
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
          <Fade
            stops={[
              [0, bg, 0],
              [0.26, bg],
            ]}
          />
          {dock}
        </View>
      )}
    </KeyboardAvoidingView>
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
