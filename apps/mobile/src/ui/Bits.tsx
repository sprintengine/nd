import { StyleSheet, View } from "react-native";

import { color, pad, radius } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { T } from "./T.tsx";
import { Tap } from "./Tap.tsx";

/** A person: their initial in a grey circle, never a coloured status. */
export function Avatar({
  name,
  large = false,
}: {
  readonly name: string;
  readonly large?: boolean;
}) {
  const size = large ? 64 : 44;
  const initials = name
    .split(" ")
    .map((part) => part[0] ?? "")
    .join("")
    .slice(0, 2);
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <T v={large ? "l" : "b"} w="semibold">
        {initials}
      </T>
    </View>
  );
}

/** A rating, a star and one decimal, or "New" below three reviews. */
export function Rating({ rating }: { readonly rating: number | null }) {
  if (rating === null) return <Tag>New</Tag>;
  return (
    <View style={styles.rating} accessibilityLabel={`Rated ${rating.toFixed(1)}`}>
      <Icon name="star" size={13} strokeWidth={0} filled color={color.fg} />
      <T v="s" tone="fg" num>
        {rating.toFixed(1)}
      </T>
    </View>
  );
}

const tagTones = {
  plain: { bg: color.card2, fg: color.fg },
  good: { bg: color.accentSoft, fg: color.accent },
  warn: { bg: color.warnSoft, fg: color.warn },
  bad: { bg: color.badSoft, fg: color.bad },
} as const;

/** A small label on a tinted ground: "New", "Charging", "Released". Words say it; colour helps. */
export function Tag({
  children,
  tone = "plain",
  icon,
}: {
  readonly children: string;
  readonly tone?: keyof typeof tagTones;
  readonly icon?: IconName;
}) {
  const { bg, fg } = tagTones[tone];
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      {icon === undefined ? null : <Icon name={icon} size={13} strokeWidth={2.2} color={fg} />}
      <T v="tag" style={{ color: fg }}>
        {children}
      </T>
    </View>
  );
}

/** Five read-only stars. */
export function Stars({ value, size = 14 }: { readonly value: number; readonly size?: number }) {
  return (
    <View style={styles.stars} accessibilityLabel={`${String(value)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon
          key={n}
          name="star"
          size={size}
          strokeWidth={0}
          filled
          color={n <= Math.round(value) ? color.fg : color.outlineStrong}
        />
      ))}
    </View>
  );
}

/** A section heading, with an optional note or a quiet action on the right. */
export function SectionHeading({
  title,
  note,
  lit = false,
  action,
  onAction,
}: {
  readonly title: string;
  readonly note?: string;
  /** A lit note is green, for news that a charger is free. */
  readonly lit?: boolean;
  readonly action?: string;
  readonly onAction?: () => void;
}) {
  return (
    <View style={styles.hSec}>
      <T v="h" accessibilityRole="header" style={styles.flex}>
        {title}
      </T>
      {note === undefined ? null : (
        <T v="s" {...(lit ? { tone: "accent" as const } : {})}>
          {note}
        </T>
      )}
      {action === undefined ? null : (
        <Tap
          accessibilityRole="button"
          onPress={onAction}
          testID={action}
          hitSlop={12}
          style={styles.hAction}
        >
          <T v="s" w="medium" tone="fg">
            {action}
          </T>
          <Icon name="chevron" size={16} color={color.fg3} />
        </Tap>
      )}
    </View>
  );
}

/** The space between two groups on a page that need no heading. */
export function Gap({ size = 24 }: { readonly size?: number }) {
  return <View style={{ height: size }} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  avatar: { backgroundColor: color.card2, alignItems: "center", justifyContent: "center" },
  rating: { flexDirection: "row", alignItems: "center", gap: 4 },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    minHeight: 24,
    paddingHorizontal: 9,
    borderRadius: radius.full,
  },
  stars: { flexDirection: "row", gap: 2 },
  hSec: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 32,
    paddingBottom: 12,
    paddingHorizontal: pad,
  },
  hAction: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 26 },
});
