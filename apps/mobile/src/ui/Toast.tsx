import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AccessibilityInfo, Animated, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { color, radius, smooth } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { useReducedMotion } from "./motion/clock.ts";
import { T } from "./T.tsx";

interface Message {
  readonly text: string;
  readonly icon: IconName;
}

const ToastContext = createContext<(text: string, icon?: IconName) => void>(() => undefined);

/** How long a message stays: long enough to read, and longer for more words. */
const stay = (text: string) => Math.max(2400, 1200 + text.length * 45);

/**
 * Shows a short message under the top of the screen, clear of the buttons and
 * the tab bar at the bottom. It slides down, stays while it is read and goes.
 */
export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [message, setMessage] = useState<Message | undefined>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [y] = useState(() => new Animated.Value(0));
  const show = useCallback(
    (text: string, icon: IconName = "info") => {
      setMessage({ text, icon });
      AccessibilityInfo.announceForAccessibility(text);
      clearTimeout(timer.current);
      Animated.spring(y, { toValue: 1, useNativeDriver: true, speed: 16, bounciness: 4 }).start();
      timer.current = setTimeout(() => {
        Animated.timing(y, { toValue: 0, duration: 180, useNativeDriver: true }).start(
          // A new message stops this one's way out, and must stay.
          ({ finished }) => {
            if (finished) setMessage(undefined);
          },
        );
      }, stay(text));
    },
    [y],
  );
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  const value = useMemo(() => show, [show]);
  return (
    <ToastContext value={value}>
      {children}
      {message === undefined ? null : (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.wrap,
            { top: insets.top + 10, opacity: y },
            reduced
              ? null
              : {
                  transform: [
                    { translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-40, 0] }) },
                  ],
                },
          ]}
        >
          <Animated.View style={[styles.toast, smooth]} accessibilityRole="alert" testID="toast">
            <Icon name={message.icon} size={20} color={color.fg2} />
            <T v="s" w="medium" tone="fg" style={styles.text}>
              {message.text}
            </T>
          </Animated.View>
        </Animated.View>
      )}
    </ToastContext>
  );
}

/** `toast("Copied", "check")`. The icon is a plain note when left out. */
export function useToast(): (text: string, icon?: IconName) => void {
  return use(ToastContext);
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 16, right: 16, alignItems: "center" },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    maxWidth: 400,
    minHeight: 52,
    paddingVertical: 14,
    paddingLeft: 16,
    paddingRight: 20,
    borderRadius: radius.l,
    borderWidth: 1,
    borderColor: color.outline,
    backgroundColor: color.card2,
    boxShadow: "0 12px 32px rgba(0,0,0,0.5)",
  },
  text: { flexShrink: 1 },
});
