import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { sheetRise } from "../lib/motion.ts";
import { ms } from "../theme/motion.ts";
import { color, pad, radius, smooth } from "../theme/tokens.ts";
import { useClock, useReducedMotion } from "./motion/clock.ts";
import { T } from "./T.tsx";

export interface SheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title?: string;
  readonly text?: string;
  readonly children?: ReactNode;
  readonly testID?: string;
}

/**
 * A bottom sheet over a scrim, for quick details and confirmations. It springs
 * up with a slight overshoot each time it opens; under reduced motion it
 * simply fades in with the scrim. Dragging it down by its top puts it away, and
 * what does not fit on a small screen scrolls inside it.
 */
export function Sheet({ open, onClose, title, text, children, testID }: SheetProps) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  // The sheet springs up each time it opens. Closing leaves it where it rests,
  // so that it fades out with the scrim.
  const [seen, setSeen] = useState({ open, opens: 0 });
  if (seen.open !== open) {
    // Adjusting state while rendering, as React recommends for a value that follows a prop.
    setSeen({ open, opens: seen.opens + (open ? 1 : 0) });
  }
  const clock = useClock(open && !reduced, ms.sheet, seen.opens);
  const drag = useSharedValue(0);
  useEffect(() => {
    if (open) drag.set(0);
  }, [open, drag]);
  // Kept in a ref, so that a screen which redraws every second does not break a drag.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const pan = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs -- read when a drag ends, never while rendering
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 4 && g.dy > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          drag.set(Math.max(0, g.dy));
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 90 || g.vy > 0.8) close.current();
          else drag.set(withTiming(0, { duration: ms.press }));
        },
        onPanResponderTerminate: () => {
          drag.set(withTiming(0, { duration: ms.press }));
        },
      }),
    [drag],
  );
  const rise = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetRise(clock.value, reduced) + drag.value }],
  }));
  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      // Android draws the modal edge to edge like the app, so the sheet runs
      // under the gesture bar and pads itself with the bottom inset.
      statusBarTranslucent
      navigationBarTranslucent
    >
      <KeyboardAvoidingView behavior="padding" style={styles.scrim}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close"
          testID="Close sheet"
        />
        <Animated.View testID={testID} style={[styles.sheet, smooth, rise]}>
          {/* Fills the gap under the sheet while it overshoots. */}
          <View style={styles.under} />
          <View {...pan.panHandlers} style={styles.handle}>
            <View style={styles.grabber} />
          </View>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
          >
            {title === undefined ? null : (
              <T v="l" accessibilityRole="header">
                {title}
              </T>
            )}
            {text === undefined ? null : (
              <T tone="fg2" style={styles.text}>
                {text}
              </T>
            )}
            {children === undefined ? null : <View style={styles.content}>{children}</View>}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.62)" },
  sheet: {
    backgroundColor: color.sheet,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: color.edge,
    paddingHorizontal: pad,
    maxHeight: "88%",
  },
  under: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "100%",
    height: 80,
    backgroundColor: color.sheet,
  },
  handle: { alignItems: "center", paddingTop: 10, paddingBottom: 18 },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: color.outlineStrong },
  text: { marginTop: 8 },
  content: { marginTop: 20, gap: 10 },
});
