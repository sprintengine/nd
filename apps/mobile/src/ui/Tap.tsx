import { useState } from "react";
import {
  type GestureResponderEvent,
  Platform,
  Pressable,
  type PressableAndroidRippleConfig,
  type PressableProps,
  StyleSheet,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { curve, ms } from "../theme/motion.ts";
import { useReducedMotion } from "./motion/clock.ts";

/** The ripple on dark surfaces: a soft white wash drawn over the content. */
export const RIPPLE_LIGHT: PressableAndroidRippleConfig = {
  color: "rgba(255,255,255,0.14)",
  foreground: true,
};

/** The ripple on light surfaces (the white and green buttons). */
export const RIPPLE_DARK: PressableAndroidRippleConfig = {
  color: "rgba(0,0,0,0.14)",
  foreground: true,
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** How far a control shrinks while it is held. */
const PRESSED_SCALE = 0.97;
const SPRING = Easing.bezier(...curve.spring);

export interface TapProps extends PressableProps {
  /**
   * Whether the control shrinks a little while it is held and springs back
   * when let go. Rows that run the width of the screen only change colour.
   */
  readonly spring?: boolean;
}

/**
 * Everything the app lets you tap. Buttons and other compact controls shrink
 * a little while held and spring back, unless the person has asked to reduce
 * motion. Android also draws its ripple; iOS and the web dim the control
 * while it is held, unless the caller styles the pressed state itself (a
 * `style` function).
 */
export function Tap({
  style,
  android_ripple,
  spring = true,
  onPressIn,
  onPressOut,
  ...rest
}: TapProps) {
  const reduced = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const scale = useSharedValue(1);
  const springs = spring && !reduced;
  const look = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const ripple = Platform.OS === "android" ? (android_ripple ?? RIPPLE_LIGHT) : undefined;
  const dims = Platform.OS !== "android" && typeof style !== "function";
  const own = typeof style === "function" ? style({ pressed }) : style;
  const press = (down: boolean, event: GestureResponderEvent) => {
    setPressed(down);
    if (springs)
      scale.set(withTiming(down ? PRESSED_SCALE : 1, { duration: ms.press, easing: SPRING }));
    (down ? onPressIn : onPressOut)?.(event);
  };
  return (
    <AnimatedPressable
      {...(ripple === undefined ? {} : { android_ripple: ripple })}
      style={[own, dims && pressed && styles.pressed, springs && look]}
      onPressIn={(event) => {
        press(true, event);
      }}
      onPressOut={(event) => {
        press(false, event);
      }}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.72 },
});
