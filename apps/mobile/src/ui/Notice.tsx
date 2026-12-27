import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View, type ViewStyle } from "react-native";

import { color, pad, radius, smooth } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { T } from "./T.tsx";

const tones = {
  plain: { bg: color.card, edge: color.edge, icon: color.fg2, name: "info" },
  good: { bg: color.accentSoft, edge: "rgba(61,220,151,0.22)", icon: color.accent, name: "check" },
  warn: { bg: color.warnSoft, edge: "rgba(247,209,84,0.24)", icon: color.warn, name: "warn" },
  bad: { bg: color.badSoft, edge: "rgba(255,122,110,0.26)", icon: color.bad, name: "warn" },
} as const satisfies Record<string, { bg: string; edge: string; icon: string; name: IconName }>;

export type NoticeTone = keyof typeof tones;

/**
 * Something the person should know about where they are: the charger is silent,
 * the car starts by itself at 23:00, a review is waiting. The tone tints the
 * whole card, and the icon and the words say the same without the colour.
 */
export function Notice({
  tone = "plain",
  icon,
  title,
  children,
  action,
  onAction,
  busy = false,
  style,
  testID,
}: {
  readonly tone?: NoticeTone;
  readonly icon?: IconName;
  readonly title?: string;
  /** The words under the title: text, or anything else. */
  readonly children?: ReactNode;
  readonly action?: string;
  readonly onAction?: () => void;
  /** Something is happening: a spinner takes the icon's place. */
  readonly busy?: boolean;
  readonly style?: ViewStyle;
  readonly testID?: string;
}) {
  const t = tones[tone];
  return (
    <View
      testID={testID}
      style={[styles.notice, smooth, { backgroundColor: t.bg, borderColor: t.edge }, style]}
    >
      {busy ? (
        <ActivityIndicator color={color.fg} style={styles.icon} />
      ) : (
        <View style={styles.icon}>
          <Icon name={icon ?? t.name} size={22} color={t.icon} />
        </View>
      )}
      <View style={styles.body}>
        {title === undefined ? null : <T v="b">{title}</T>}
        {typeof children === "string" ? <T v="s">{children}</T> : children}
      </View>
      {action === undefined || onAction === undefined ? null : (
        <Button label={action} kind="fill" size="m" onPress={onAction} style={styles.action} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: "row",
    gap: 16,
    marginHorizontal: pad,
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderRadius: radius.l,
    borderWidth: 1,
  },
  icon: { width: 24, height: 23, alignItems: "center", justifyContent: "center" },
  body: { flex: 1, minWidth: 0, gap: 2, justifyContent: "center" },
  action: { alignSelf: "center" },
});
