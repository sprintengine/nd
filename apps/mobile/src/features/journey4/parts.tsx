import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";

import { color, radius } from "../../theme/tokens.ts";
import { Icon } from "../../ui/Icon.tsx";
import { Group } from "../../ui/List.tsx";
import { useReducedMotion } from "../../ui/motion/clock.ts";
import { T } from "../../ui/T.tsx";
import { Tap } from "../../ui/Tap.tsx";

/** A question that opens to show its answer. */
function Question({ q, a }: { readonly q: string; readonly a: string }) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(turn, {
      toValue: open ? 1 : 0,
      duration: reduced ? 0 : 200,
      useNativeDriver: true,
    }).start();
  }, [open, reduced, turn]);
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
        style={({ pressed }) => [styles.question, pressed && styles.pressed]}
      >
        <T v="b" style={styles.flex}>
          {q}
        </T>
        <Animated.View
          style={{
            transform: [
              { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) },
            ],
          }}
        >
          <Icon name="chevronDown" size={20} color={open ? color.fg : color.fg3} />
        </Animated.View>
      </Tap>
      {open ? (
        <T tone="fg2" style={styles.answer}>
          {a}
        </T>
      ) : null}
    </View>
  );
}

/** Questions in a card, with hairlines between them. */
export function Questions({ items }: { readonly items: readonly (readonly [string, string])[] }) {
  return (
    <Group>
      {items.map(([q, a]) => (
        <Question key={q} q={q} a={a} />
      ))}
    </Group>
  );
}

/** Rings that spread around the charger, never across it, while we wait for it. */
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
              opacity: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.45, 0] }),
              transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.4] }) }],
            },
          ]}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  question: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    minHeight: 60,
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  pressed: { backgroundColor: color.card2 },
  answer: { paddingHorizontal: 20, paddingBottom: 20 },
  ring: {
    position: "absolute",
    width: 172,
    height: 172,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: color.fg,
  },
});
