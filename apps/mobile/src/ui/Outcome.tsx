import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { color, pad, radius } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { T } from "./T.tsx";

const tones = {
  good: { bg: color.accentSoft, fg: color.accent },
  wait: { bg: "rgba(242,163,58,0.14)", fg: color.busy },
  warn: { bg: color.warnSoft, fg: color.warn },
  bad: { bg: color.badSoft, fg: color.bad },
  plain: { bg: color.card2, fg: color.fg },
} as const;

/** A round mark with an icon, on top of an outcome, an empty list or an error. */
export function Mark({
  icon,
  tone = "plain",
}: {
  readonly icon: IconName;
  readonly tone?: keyof typeof tones;
}) {
  const { bg, fg } = tones[tone];
  return (
    <View style={[styles.mark, { backgroundColor: bg }]}>
      <Icon name={icon} size={30} strokeWidth={2} color={fg} />
    </View>
  );
}

/**
 * How something ended, or that there is nothing here yet: a mark, a title and
 * a sentence, centred, with whatever belongs to it underneath. The way on is
 * the screen's dock.
 */
export function Outcome({
  icon = "check",
  art,
  tone,
  title,
  text,
  children,
  testID,
}: {
  readonly icon?: IconName;
  /** A drawing in place of the mark, such as the charger that this is about. */
  readonly art?: ReactNode;
  readonly tone?: keyof typeof tones;
  readonly title: string;
  readonly text?: string;
  readonly children?: ReactNode;
  readonly testID?: string;
}) {
  return (
    <View testID={testID}>
      <View style={styles.head}>
        {art ?? <Mark icon={icon} {...(tone === undefined ? {} : { tone })} />}
        <T v="l" center accessibilityRole="header" style={styles.title}>
          {title}
        </T>
        {text === undefined ? null : (
          <T center tone="fg2" style={styles.text}>
            {text}
          </T>
        )}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: "center", paddingTop: 40, paddingBottom: 28, paddingHorizontal: pad + 12 },
  mark: {
    width: 72,
    height: 72,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { marginTop: 22 },
  text: { marginTop: 8, maxWidth: 330 },
});
