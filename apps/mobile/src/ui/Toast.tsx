import { createContext, type ReactNode, use, useCallback, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { color, font, radius } from "../theme/tokens.ts";
import { T } from "./T.tsx";

const ToastContext = createContext<(text: string) => void>(() => undefined);

/** Shows a short message at the bottom, for things that leave the app in phase 2 (directions, calendar). */
export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [text, setText] = useState<string | undefined>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const insets = useSafeAreaInsets();
  const show = useCallback((next: string) => {
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setText(undefined);
    }, 2200);
  }, []);
  const value = useMemo(() => show, [show]);
  return (
    <ToastContext value={value}>
      {children}
      {text === undefined ? null : (
        <View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + 28 }]}>
          <View style={styles.toast} accessibilityRole="alert" testID="toast">
            <T style={styles.text}>{text}</T>
          </View>
        </View>
      )}
    </ToastContext>
  );
}

export function useToast(): (text: string) => void {
  return use(ToastContext);
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  toast: {
    maxWidth: 340,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: radius.s,
    backgroundColor: color.toast,
  },
  text: { fontFamily: font.medium, fontSize: 15, color: "#000000" },
});
