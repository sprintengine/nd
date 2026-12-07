import { type ReactNode, useEffect, useState } from "react";
import { Animated, Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { color, pad, radius } from "../theme/tokens.ts";
import { T } from "./T.tsx";

export interface SheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title?: string;
  readonly text?: string;
  readonly children?: ReactNode;
  readonly testID?: string;
}

/** A bottom sheet over a scrim, for quick details and confirmations. */
export function Sheet({ open, onClose, title, text, children, testID }: SheetProps) {
  const insets = useSafeAreaInsets();
  const [y] = useState(() => new Animated.Value(400));
  useEffect(() => {
    if (open) {
      y.setValue(400);
      Animated.spring(y, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 14 }).start();
    }
  }, [open, y]);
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
          style={[
            styles.sheet,
            { paddingBottom: insets.bottom + 20, transform: [{ translateY: y }] },
          ]}
        >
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
