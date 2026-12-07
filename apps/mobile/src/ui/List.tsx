import { Children, isValidElement, type ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";

import { color, pad, radius } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import type { IconName } from "./icons.ts";
import { T } from "./T.tsx";
import { Tap } from "./Tap.tsx";

/** A rounded card holding rows, with hairlines between them. */
export function Group({
  children,
  style,
}: {
  readonly children: ReactNode;
  readonly style?: ViewStyle;
}) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[styles.group, style]}>
      {rows.map((row, i) => (
        <View key={row.key ?? i} style={i > 0 ? styles.divided : undefined}>
          {row}
        </View>
      ))}
    </View>
  );
}

export interface RowProps {
  readonly label?: string;
  readonly sub?: ReactNode;
  readonly sub2?: ReactNode;
  readonly icon?: IconName;
  /** Anything before the text instead of an icon (an avatar, a charger). */
  readonly lead?: ReactNode;
  /** Right-hand side: a value, a price, a toggle. */
  readonly end?: ReactNode;
  readonly chevron?: boolean;
  readonly onPress?: () => void;
  /** Rows straight on the page rather than in a card. */
  readonly plain?: boolean;
  readonly quiet?: boolean;
  readonly labelSize?: number;
  readonly children?: ReactNode;
  readonly testID?: string;
  readonly accessibilityLabel?: string;
}

/** A list row: lead, label and sub lines, end and an optional chevron. */
export function Row({
  label,
  sub,
  sub2,
  icon,
  lead,
  end,
  chevron = false,
  onPress,
  plain = false,
  quiet = false,
  labelSize,
  children,
  testID,
  accessibilityLabel,
}: RowProps) {
  const body = (
    <>
      {lead ?? (icon === undefined ? null : <Icon name={icon} color={color.fg2} />)}
      <View style={styles.body}>
        {label === undefined ? null : (
          <T
            style={[
              plain ? styles.labelPlain : styles.label,
              quiet && styles.quiet,
              labelSize === undefined ? null : { fontSize: labelSize, lineHeight: labelSize * 1.3 },
            ]}
          >
            {label}
          </T>
        )}
        {typeof sub === "string" ? <T style={styles.sub}>{sub}</T> : sub}
        {typeof sub2 === "string" ? <T style={styles.sub}>{sub2}</T> : sub2}
        {children}
      </View>
      {typeof end === "string" ? <T style={styles.end}>{end}</T> : end}
      {chevron ? <Icon name="chevron" size={20} color={color.fg3} /> : null}
    </>
  );
  const style = [styles.row, plain ? styles.rowPlain : styles.rowGroup];
  if (onPress === undefined) {
    return (
      <View style={style} testID={testID}>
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
      style={({ pressed }) => [...style, pressed && styles.pressed]}
    >
      {body}
    </Tap>
  );
}

/** Two-column key and value, as on receipts and price breakdowns. */
export function KV({
  k,
  v,
  strong = false,
  large = false,
  tone,
}: {
  readonly k: ReactNode;
  readonly v: ReactNode;
  readonly strong?: boolean;
  /** 17 pt rows, for a short price breakdown that stands on its own. */
  readonly large?: boolean;
  readonly tone?: "accent" | "bad" | "fg2";
}) {
  const vColor = tone === undefined ? color.fg : color[tone];
  return (
    <View style={[styles.kv, large && styles.kvLarge]}>
      {typeof k === "string" ? (
        <T style={[styles.kvK, large && styles.kvLargeText, strong && styles.kvStrongK]}>{k}</T>
      ) : (
        k
      )}
      {typeof v === "string" ? (
        <T
          num
          style={[
            styles.kvV,
            large && styles.kvLargeText,
            { color: vColor },
            strong && styles.kvStrongV,
          ]}
        >
          {v}
        </T>
      ) : (
        v
      )}
    </View>
  );
}

export function Hr({ m = 20 }: { readonly m?: number }) {
  return <View style={[styles.hr, { marginVertical: m }]} />;
}

const styles = StyleSheet.create({
  group: {
    marginHorizontal: 16,
    backgroundColor: color.card,
    borderRadius: radius.m,
    overflow: "hidden",
  },
  divided: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: color.line },
  row: { flexDirection: "row", alignItems: "center", minHeight: 72 },
  rowGroup: { gap: 16, paddingVertical: 18, paddingHorizontal: 20 },
  rowPlain: { gap: 20, paddingVertical: 16, paddingHorizontal: pad, minHeight: 68 },
  pressed: { backgroundColor: color.card2 },
  body: { flex: 1, minWidth: 0 },
  label: {
    fontFamily: "Inter-Medium",
    fontSize: 18,
    lineHeight: 23,
    letterSpacing: -0.15,
    color: color.fg,
  },
  labelPlain: {
    fontFamily: "Inter-Medium",
    fontSize: 20,
    lineHeight: 25,
    letterSpacing: -0.2,
    color: color.fg,
  },
  quiet: { fontSize: 17, lineHeight: 22, color: color.fg2 },
  sub: {
    fontFamily: "Inter-Regular",
    fontSize: 15,
    lineHeight: 20,
    color: color.fg2,
    marginTop: 2,
  },
  end: { fontFamily: "Inter-Regular", fontSize: 15, color: color.fg2, textAlign: "right" },
  kv: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6, gap: 12 },
  kvK: {
    fontFamily: "Inter-Regular",
    fontSize: 15,
    lineHeight: 21,
    color: color.fg2,
    flexShrink: 1,
  },
  kvV: { fontFamily: "Inter-Regular", fontSize: 15, lineHeight: 21, color: color.fg },
  kvLarge: { paddingVertical: 7 },
  kvLargeText: { fontSize: 17, lineHeight: 23 },
  kvStrongK: { color: color.fg, fontFamily: "Inter-SemiBold", fontSize: 17 },
  kvStrongV: { fontFamily: "Inter-SemiBold", fontSize: 17 },
  hr: { height: StyleSheet.hairlineWidth * 2, backgroundColor: color.line },
});
