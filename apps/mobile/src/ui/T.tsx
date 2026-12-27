import { type, type TypeVariant, type Weight } from "@nd/design";
import type { ReactNode } from "react";
import { StyleSheet, Text, type TextProps, type TextStyle } from "react-native";

import { color, faces, font, platformText } from "../theme/tokens.ts";

const styleOf = (variant: TypeVariant): TextStyle => {
  const { size, line, weight, tracking } = type[variant];
  return {
    fontFamily: faces[weight],
    fontSize: size,
    lineHeight: line,
    letterSpacing: tracking,
    // Supporting text is grey unless it is given a tone.
    color: variant === "s" || variant === "xs" ? color.fg2 : color.fg,
  };
};

const variants = StyleSheet.create({
  display: styleOf("display"),
  xl: styleOf("xl"),
  l: styleOf("l"),
  h: styleOf("h"),
  b: styleOf("b"),
  body: styleOf("body"),
  s: styleOf("s"),
  xs: styleOf("xs"),
  tag: styleOf("tag"),
});

export type { TypeVariant } from "@nd/design";

const tones = {
  fg: color.fg,
  fg2: color.fg2,
  fg3: color.fg3,
  accent: color.accent,
  warn: color.warn,
  busy: color.busy,
  bad: color.bad,
  ink: color.ink,
} as const;

export type Tone = keyof typeof tones;

export interface TProps extends TextProps {
  /** The step of the type scale (@nd/design); running text when left out. */
  readonly v?: TypeVariant;
  readonly tone?: Tone;
  /** A heavier or lighter face than the variant's own. */
  readonly w?: Weight;
  /** Tabular figures, for numbers that change or line up. */
  readonly num?: boolean;
  /** The system's monospace face, for a value to copy character by character. */
  readonly mono?: boolean;
  readonly center?: boolean;
  readonly children?: ReactNode;
}

/**
 * Text in the app's type scale, Inter throughout. Screens choose a variant and
 * never set a font size or face of their own (the linter refuses it), so the
 * app has nine sizes and no more.
 */
export function T({ v = "body", tone, w, num, mono, center, style, ...rest }: TProps) {
  const extra: TextStyle = {
    ...(tone === undefined ? {} : { color: tones[tone] }),
    ...(w === undefined ? {} : { fontFamily: faces[w] }),
    ...(num === true ? { fontVariant: ["tabular-nums" as const] } : {}),
    ...(mono === true ? { fontFamily: font.mono } : {}),
    ...(center === true ? { textAlign: "center" as const } : {}),
  };
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      // No last line of a single word.
      lineBreakStrategyIOS="push-out"
      textBreakStrategy="balanced"
      style={[platformText, variants[v], extra, style]}
      {...rest}
    />
  );
}

/** Text inside other text: it keeps the size around it and changes only tone or weight. */
export function Span({ tone, w, num, children }: Pick<TProps, "tone" | "w" | "num" | "children">) {
  return (
    <Text
      style={[
        tone === undefined ? null : { color: tones[tone] },
        w === undefined ? null : { fontFamily: faces[w] },
        num === true ? styles.num : null,
      ]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({ num: { fontVariant: ["tabular-nums"] } });
