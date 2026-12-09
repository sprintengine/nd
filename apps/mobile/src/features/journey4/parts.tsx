import { type ReactNode, useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";

import { color, font, radius } from "../../theme/tokens.ts";
import { Icon } from "../../ui/Icon.tsx";
import type { IconName } from "../../ui/icons.ts";
import { T } from "../../ui/T.tsx";
import { Tap } from "../../ui/Tap.tsx";
import { back, IconButton } from "../../ui/TopBar.tsx";

/** A pushed screen's bar with a close (×) instead of a back arrow. */
export function CloseBar({
  title,
  fallback = "/",
}: {
  readonly title: string;
  readonly fallback?: string;
}) {
  return (
    <View style={styles.bar}>
      <View style={styles.side}>
        <IconButton
          icon="close"
          label="Close"
          onPress={() => {
            back(fallback);
          }}
        />
      </View>
      <T v="m" style={styles.barTitle} numberOfLines={1} accessibilityRole="header">
        {title}
      </T>
      <View style={styles.side} />
    </View>
  );
}

/** A row's grey second line, at the size the account and help groups use. */
export function Sub({
  children,
  tone,
}: {
  readonly children: ReactNode;
  readonly tone?: "accent" | "busy";
}) {
  return <T style={[styles.sub, tone === undefined ? null : { color: color[tone] }]}>{children}</T>;
}

/** A question that opens to show its answer. */
export function Question({ q, a }: { readonly q: string; readonly a: string }) {
  const [open, setOpen] = useState(false);
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(turn, { toValue: open ? 1 : 0, duration: 200, useNativeDriver: true }).start();
  }, [open, turn]);
  return (
    <View>
      <Tap
        spring={false}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        testID={q}
        onPress={() => {
          setOpen((o) => !o);
        }}
        style={({ pressed }) => [styles.summary, pressed && { backgroundColor: color.card2 }]}
      >
        <T style={styles.q}>{q}</T>
        <Animated.View
          style={{
            transform: [
              { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) },
            ],
          }}
        >
          <Icon name="chevronDown" size={20} color={color.fg3} />
        </Animated.View>
      </Tap>
      {open ? <T style={styles.a}>{a}</T> : null}
    </View>
  );
}

/** Questions in a card, with hairlines between them. */
export function Questions({ items }: { readonly items: readonly (readonly [string, string])[] }) {
  return (
    <View style={styles.qa}>
      {items.map(([q, a], i) => (
        <View key={q} style={i > 0 ? styles.divided : undefined}>
          <Question q={q} a={a} />
        </View>
      ))}
    </View>
  );
}

/** A tick, cross or note beside a requirement. */
export function Fact({ icon, children }: { readonly icon: IconName; readonly children: string }) {
  return (
    <View style={styles.fact}>
      <View style={styles.factIcon}>
        <Icon name={icon} size={18} color={color.fg3} />
      </View>
      <T style={styles.factText}>{children}</T>
    </View>
  );
}

/** Rings that pulse out from behind the charger while we wait for it. */
export function Pulse() {
  const [rings] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  useEffect(() => {
    const loops = rings.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 800),
          Animated.timing(v, {
            toValue: 1,
            duration: 2400,
            easing: Easing.bezier(0.2, 0.7, 0.2, 1),
            useNativeDriver: true,
          }),
          Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
          Animated.delay((2 - i) * 800),
        ]),
      ),
    );
    for (const loop of loops) loop.start();
    return () => {
      for (const loop of loops) loop.stop();
    };
  }, [rings]);
  return (
    <>
      {rings.map((v, i) => (
        <Animated.View
          key={i}
          style={[
            styles.ring,
            {
              opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
              transform: [
                { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.75] }) },
              ],
            },
          ]}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  side: { width: 52 },
  barTitle: {
    flex: 1,
    textAlign: "center",
    fontFamily: font.semibold,
    fontSize: 18,
    letterSpacing: -0.2,
  },
  sub: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: color.fg2, marginTop: 2 },
  qa: {
    marginHorizontal: 16,
    backgroundColor: color.card,
    borderRadius: radius.m,
    overflow: "hidden",
  },
  divided: { borderTopWidth: 1, borderTopColor: color.line },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 60,
    paddingVertical: 14,
    paddingLeft: 20,
    paddingRight: 16,
  },
  q: { flex: 1, fontFamily: font.medium, fontSize: 17, lineHeight: 22, color: color.fg },
  a: {
    paddingHorizontal: 20,
    paddingBottom: 18,
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 23,
    color: color.fg2,
  },
  fact: { flexDirection: "row", gap: 12 },
  factIcon: { marginTop: 1 },
  factText: { flex: 1, fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: color.fg2 },
  ring: {
    position: "absolute",
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    borderColor: color.fg3,
  },
});
