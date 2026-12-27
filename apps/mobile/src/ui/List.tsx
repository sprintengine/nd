import { Children, isValidElement, type ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";

import { color, pad, radius, smooth } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { T, type Tone } from "./T.tsx";
import { Tap } from "./Tap.tsx";

/** The surface that content sits on: one colour, one corner and one hairline edge everywhere. */
export function Card({
  children,
  style,
  padded = false,
  testID,
}: {
  readonly children: ReactNode;
  readonly style?: ViewStyle | undefined;
  /** Room inside, for content that is not rows. */
  readonly padded?: boolean;
  readonly testID?: string;
}) {
  return (
    <View style={[styles.card, smooth, padded && styles.padded, style]} testID={testID}>
      {children}
    </View>
  );
}

/** A card holding rows, with hairlines between them. */
export function Group({
  children,
  style,
}: {
  readonly children: ReactNode;
  readonly style?: ViewStyle;
}) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <Card style={style}>
      {rows.map((row, i) => (
        <View key={row.key ?? i}>
          {i > 0 ? <Hairline inset /> : null}
          {row}
        </View>
      ))}
    </Card>
  );
}

/** A line one pixel tall; `inset` starts it where a card's text starts. */
export function Hairline({ inset = false }: { readonly inset?: boolean }) {
  return <View style={[styles.hairline, inset && styles.inset]} />;
}

export interface RowProps {
  readonly label?: string;
  readonly sub?: ReactNode;
  readonly sub2?: ReactNode;
  readonly icon?: IconName;
  /** Anything before the text instead of an icon (an avatar, a charger). */
  readonly lead?: ReactNode;
  /** Right-hand side: a value, a price, a toggle. A string is grey text; use RowValue for figures. */
  readonly end?: ReactNode;
  readonly chevron?: boolean;
  readonly onPress?: () => void;
  /** `bad` for an action that takes something away. */
  readonly tone?: "bad";
  readonly children?: ReactNode;
  readonly testID?: string;
  readonly accessibilityLabel?: string;
}

/** A row in a Group: lead, label and sub lines, end and an optional chevron. */
export function Row({
  label,
  sub,
  sub2,
  icon,
  lead,
  end,
  chevron = false,
  onPress,
  tone,
  children,
  testID,
  accessibilityLabel,
}: RowProps) {
  const body = (
    <>
      {lead ??
        (icon === undefined ? null : (
          <Icon name={icon} color={tone === "bad" ? color.bad : color.fg2} />
        ))}
      <View style={styles.body}>
        {label === undefined ? null : (
          <T v="b" {...(tone === undefined ? {} : { tone })}>
            {label}
          </T>
        )}
        {typeof sub === "string" ? <T v="s">{sub}</T> : sub}
        {typeof sub2 === "string" ? <T v="s">{sub2}</T> : sub2}
        {children}
      </View>
      {typeof end === "string" ? <T v="s">{end}</T> : end}
      {chevron ? <Icon name="chevron" size={18} color={color.fg3} /> : null}
    </>
  );
  if (onPress === undefined) {
    return (
      <View style={styles.row} testID={testID}>
        {body}
      </View>
    );
  }
  return (
    <Tap
      spring={false}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      testID={testID ?? label}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {body}
    </Tap>
  );
}

/** A figure at the end of a row, with a caption under it: a price per hour, the energy so far. */
export function RowValue({
  value,
  caption,
  tone,
}: {
  readonly value: ReactNode;
  readonly caption?: string;
  readonly tone?: Tone;
}) {
  return (
    <View style={styles.value}>
      <T v="b" w="semibold" num {...(tone === undefined ? {} : { tone })}>
        {value}
      </T>
      {caption === undefined ? null : <T v="xs">{caption}</T>}
    </View>
  );
}

/**
 * A name and its value on one line, as on receipts, price breakdowns and
 * details. A `total` closes a breakdown: a hairline above it, and larger.
 */
export function KV({
  k,
  v,
  total = false,
  tone,
}: {
  readonly k: ReactNode;
  readonly v: ReactNode;
  readonly total?: boolean;
  readonly tone?: Tone;
}) {
  return (
    <>
      {total ? <View style={[styles.hairline, styles.sumLine]} /> : null}
      <View style={[styles.kv, total && styles.kvTotal]}>
        {typeof k === "string" ? (
          <T v={total ? "b" : "s"} style={styles.kvK}>
            {k}
          </T>
        ) : (
          k
        )}
        {typeof v === "string" ? (
          <T v={total ? "h" : "s"} num tone={tone ?? "fg"}>
            {v}
          </T>
        ) : (
          v
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: pad,
    backgroundColor: color.card,
    borderRadius: radius.l,
    borderWidth: 1,
    borderColor: color.edge,
    overflow: "hidden",
  },
  padded: { padding: 20 },
  hairline: { height: 1, backgroundColor: color.line },
  inset: { marginLeft: 20 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    minHeight: 60,
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  pressed: { backgroundColor: color.card2 },
  body: { flex: 1, minWidth: 0, gap: 2 },
  value: { alignItems: "flex-end" },
  kv: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    gap: 16,
  },
  // As much room under the line as over it.
  sumLine: { marginTop: 8 },
  kvTotal: { paddingTop: 16, paddingBottom: 0 },
  kvK: { flexShrink: 1 },
});
