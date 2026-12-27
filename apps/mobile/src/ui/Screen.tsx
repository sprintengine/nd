import { type ReactNode, useEffect, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { color, pad } from "../theme/tokens.ts";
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
 * the dock move up above it, and dragging the content puts it away. The dock
 * sits inside the part that shrinks, so it rides on top of the keyboard, and
 * it drops the room for the gesture bar while the keyboard covers that bar.
 */
export function Screen({ children, black = false, dock, fixed = false, testID }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const [dockHeight, setDockHeight] = useState(0);
  const keyboard = useKeyboardShown();
  const bg = black ? color.bg : color.bg2;
  return (
    <KeyboardAvoidingView
      behavior="padding"
      enabled={!fixed}
      style={[styles.root, { backgroundColor: bg }]}
      testID={testID}
    >
      <View style={styles.root}>
        {fixed ? (
          <View style={[styles.root, { paddingTop: insets.top }]}>{children}</View>
        ) : (
          <ScrollView
            style={styles.root}
            contentContainerStyle={{
              paddingTop: insets.top,
              paddingBottom: dock === undefined ? insets.bottom + 32 : dockHeight + 8,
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
            style={[styles.dock, { paddingBottom: (keyboard ? 0 : insets.bottom) + 14 }]}
            onLayout={(e) => {
              setDockHeight(e.nativeEvent.layout.height);
            }}
          >
            <Fade
              stops={[
                [0, bg, 0],
                [0.3, bg],
              ]}
            />
            {dock}
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

/** Whether the keyboard is up. iOS says so as it starts to rise; Android once it is up. */
function useKeyboardShown(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const subs = [
      Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () => {
        setShown(true);
      }),
      Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => {
        setShown(false);
      }),
    ];
    return () => {
      for (const sub of subs) sub.remove();
    };
  }, []);
  return shown;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  dock: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 36,
    paddingHorizontal: pad,
    gap: 10,
  },
});
