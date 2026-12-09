import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { color, font, pad, radius } from "../theme/tokens.ts";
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
      <T style={{ fontFamily: font.semibold, fontSize: large ? 26 : 17, color: color.fg }}>
        {initials}
      </T>
    </View>
  );
}

/** A rating: "★ 4.9", or "New" below three reviews. */
export function Rating({
  rating,
  size = 15,
}: {
  readonly rating: number | null;
  readonly size?: number;
}) {
  if (rating === null) {
    return (
      <View style={styles.newTag}>
        <T style={styles.newText}>New</T>
      </View>
    );
  }
  return (
    <T num style={{ fontFamily: font.regular, fontSize: size, color: color.fg }}>
      ★ {rating.toFixed(1)}
    </T>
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
          color={n <= Math.round(value) ? color.fg : color.starOff}
        />
      ))}
    </View>
  );
}

/**
 * A big section heading on a long page, with an optional note on the right.
 * A lit note is green, for news that a charger is free.
 */
export function SectionHeading({
  title,
  note,
  lit = false,
}: {
  readonly title: string;
  readonly note?: string;
  readonly lit?: boolean;
}) {
  return (
    <View style={styles.hSec}>
      <T v="h" accessibilityRole="header">
        {title}
      </T>
      {note === undefined ? null : (
        <T v="s" {...(lit ? { tone: "accent" as const } : {})}>
          {note}
        </T>
      )}
    </View>
  );
}

/**
 * The space between two groups on a page. Groups are told apart by space and
 * order, not by small labels over them, so every page uses this one gap.
 */
export function Gap({ size = 32 }: { readonly size?: number }) {
  return <View style={{ height: size }} />;
}

/** A small grey label with a rule running to the right. */
export function SectionLabel({ title }: { readonly title: string }) {
  return (
    <View style={styles.sLabel}>
      <T v="s">{title}</T>
      <View style={styles.sRule} />
    </View>
  );
}

export function Pill({ children, dot }: { readonly children: ReactNode; readonly dot?: DotTone }) {
  return (
    <View style={styles.pill}>
      {dot === undefined ? null : <Dot tone={dot} />}
      {typeof children === "string" ? <T style={styles.pillText}>{children}</T> : children}
    </View>
  );
}

export type DotTone = "ok" | "off" | "warn" | "bad";

export function Dot({ tone = "ok" }: { readonly tone?: DotTone }) {
  const c = { ok: color.accent, off: color.fg3, warn: color.warn, bad: color.bad }[tone];
  return (
    <View
      style={[
        styles.dot,
        { backgroundColor: c },
        // boxShadow draws the glow on iOS, Android and the web alike.
        tone === "off" ? null : { boxShadow: `0 0 5px ${c}` },
      ]}
    />
  );
}

/** A gentle prompt card (a review is waiting) with one action. */
export function Prompt({
  icon,
  title,
  sub,
  action,
  onPress,
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly sub: string;
  readonly action: string;
  readonly onPress: () => void;
}) {
  return (
    <View style={styles.prompt}>
      <Icon name={icon} />
      <View style={styles.flex}>
        <T style={styles.promptT}>{title}</T>
        <T v="s" style={styles.promptS}>
          {sub}
        </T>
      </View>
      <Tap
        accessibilityRole="button"
        onPress={onPress}
        testID={action}
        style={({ pressed }) => [styles.promptGo, pressed && { opacity: 0.8 }]}
      >
        <T style={styles.promptGoText}>{action}</T>
      </Tap>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  avatar: { backgroundColor: color.card2, alignItems: "center", justifyContent: "center" },
  newTag: {
    alignSelf: "center",
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: color.card2,
  },
  newText: { fontFamily: font.semibold, fontSize: 12, letterSpacing: 0.2, color: color.fg },
  stars: { flexDirection: "row", gap: 2 },
  hSec: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 12,
    paddingTop: 36,
    paddingBottom: 12,
    paddingHorizontal: pad,
  },
  sLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingTop: 24,
    paddingBottom: 8,
    paddingHorizontal: pad,
  },
  sRule: { flex: 1, height: 1, backgroundColor: color.line },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 99,
    backgroundColor: color.card,
    alignSelf: "flex-start",
  },
  pillText: { fontFamily: font.medium, fontSize: 13, color: color.fg },
  dot: { width: 8, height: 8, borderRadius: 4 },
  prompt: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 12,
    marginHorizontal: 16,
    paddingVertical: 14,
    paddingLeft: 18,
    paddingRight: 8,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: "#0d0e0f",
  },
  promptT: { fontFamily: font.medium, fontSize: 16, color: color.fg },
  promptS: { fontSize: 14, marginTop: 2 },
  promptGo: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radius.s,
    backgroundColor: color.card,
    justifyContent: "center",
  },
  promptGoText: { fontFamily: font.semibold, fontSize: 15, color: color.fg },
});
