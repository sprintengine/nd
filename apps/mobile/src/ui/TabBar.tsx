import type { TabTriggerSlotProps } from "expo-router/ui";
import { StyleSheet, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { color } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { T } from "./T.tsx";
import { Tap } from "./Tap.tsx";

/** The look of the bar at the bottom of the app's main places, clear of the phone's own bar. */
export function useTabBarStyle(): ViewStyle {
  const insets = useSafeAreaInsets();
  return { ...styles.bar, paddingBottom: Math.max(insets.bottom, 8) };
}

/** One place on the bar. The open one is white and drawn heavier. The router passes the rest. */
export function TabButton({
  label,
  icon,
  shown = true,
  isFocused = false,
  onPress,
  onLongPress,
}: TabTriggerSlotProps & {
  readonly label: string;
  readonly icon: IconName;
  /** False for a place that this person does not have. */
  readonly shown?: boolean;
}) {
  // A link can still open it, and then the bar says where the person is.
  if (!shown && !isFocused) return null;
  return (
    <Tap
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: isFocused }}
      testID={`tab-${label}`}
      onPress={onPress}
      onLongPress={onLongPress}
      style={styles.tab}
    >
      <Icon
        name={icon}
        strokeWidth={isFocused ? 2.2 : 1.75}
        color={isFocused ? color.fg : color.fg3}
      />
      <T v="tag" w={isFocused ? "semibold" : "medium"} tone={isFocused ? "fg" : "fg3"}>
        {label}
      </T>
    </Tap>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    paddingTop: 8,
    paddingHorizontal: 8,
    backgroundColor: color.bg2,
    borderTopWidth: 1,
    borderTopColor: color.edge,
  },
  tab: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", gap: 4 },
});
