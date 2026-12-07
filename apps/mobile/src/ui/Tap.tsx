import {
  Platform,
  Pressable,
  type PressableAndroidRippleConfig,
  type PressableProps,
  StyleSheet,
} from "react-native";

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

/**
 * Everything the app lets you tap. Android draws its ripple; iOS and the web
 * dim the control while it is held, unless the caller styles the pressed
 * state itself (a `style` function).
 */
export function Tap({ style, android_ripple, ...rest }: PressableProps) {
  const ripple = Platform.OS === "android" ? (android_ripple ?? RIPPLE_LIGHT) : undefined;
  const dims = Platform.OS !== "android" && typeof style !== "function";
  return (
    <Pressable
      {...(ripple === undefined ? {} : { android_ripple: ripple })}
      style={dims ? ({ pressed }) => [style, pressed && styles.pressed] : style}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.72 },
});
