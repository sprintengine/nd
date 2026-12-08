import { type ReactNode, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { sheetRise } from "../lib/motion.ts";
import { ms } from "../theme/motion.ts";
import { color, pad, radius } from "../theme/tokens.ts";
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
 * simply fades in with the scrim.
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
  const rise = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetRise(clock.value, reduced) }],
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
      <View style={styles.scrim}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close"
          testID="Close sheet"
        />
        <Animated.View
          testID={testID}
          style={[styles.sheet, { paddingBottom: insets.bottom + 20 }, rise]}
        >
          {/* Fills the gap under the sheet while it overshoots. */}
          <View style={styles.under} />
          <View style={styles.grabber} />
          {title === undefined ? null : (
            <T v="l" style={styles.title} accessibilityRole="header">
              {title}
            </T>
          )}
          {text === undefined ? null : <T style={styles.text}>{text}</T>}
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.62)" },
  sheet: {
    backgroundColor: color.sheet,
    borderTopLeftRadius: radius.l,
    borderTopRightRadius: radius.l,
    paddingTop: 14,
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
  grabber: {
    width: 64,
    height: 5,
    borderRadius: 3,
    backgroundColor: color.outlineStrong,
    alignSelf: "center",
    marginBottom: 18,
  },
  title: { fontSize: 24, lineHeight: 29, marginBottom: 8 },
  text: {
    fontFamily: "Inter-Regular",
    fontSize: 16,
    lineHeight: 24,
    color: color.fg2,
    marginBottom: 20,
  },
});
