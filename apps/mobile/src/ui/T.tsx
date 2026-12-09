import type { ReactNode } from "react";
import { Platform, StyleSheet, Text, type TextProps, type TextStyle } from "react-native";

import { color, font } from "../theme/tokens.ts";

const variants = StyleSheet.create({
  /** Page title. */
  xl: {
    fontFamily: font.semibold,
    fontSize: 32,
    lineHeight: 37,
    letterSpacing: -0.9,
    color: color.fg,
  },
  /** Screen title on pushed screens and big headings. */
  l: {
    fontFamily: font.semibold,
    fontSize: 25,
    lineHeight: 31,
    letterSpacing: -0.5,
    color: color.fg,
  },
  /** Section heading. */
  h: {
    fontFamily: font.semibold,
    fontSize: 21,
    lineHeight: 27,
    letterSpacing: -0.3,
    color: color.fg,
  },
  m: {
    fontFamily: font.semibold,
    fontSize: 20,
    lineHeight: 25,
    letterSpacing: -0.2,
    color: color.fg,
  },
  b: { fontFamily: font.medium, fontSize: 17, lineHeight: 23, color: color.fg },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 22, color: color.fg },
  s: { fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: color.fg2 },
  xs: { fontFamily: font.regular, fontSize: 13, lineHeight: 17.5, color: color.fg2 },
  big: {
    fontFamily: font.semibold,
    fontSize: 56,
    lineHeight: 60,
    letterSpacing: -1.7,
    color: color.fg,
  },
});

/**
 * Android pads each line for accents above and below, which pushes Inter off
 * centre in buttons and rows; the line heights already leave
 * room, so the padding goes.
 */
const platformText: TextStyle = Platform.OS === "android" ? { includeFontPadding: false } : {};

export type TextVariant = keyof typeof variants;

const tones = {
  fg: color.fg,
  fg2: color.fg2,
  fg3: color.fg3,
  accent: color.accent,
  warn: color.warn,
  busy: color.busy,
  bad: color.bad,
  ink: "#000000",
} as const;

export type Tone = keyof typeof tones;

const weights = {
  regular: font.regular,
  medium: font.medium,
  semibold: font.semibold,
  bold: font.bold,
} as const;

export interface TProps extends TextProps {
  readonly v?: TextVariant;
  readonly tone?: Tone;
  /** Inter weight; ignored for the heading variants, which are always semibold. */
  readonly w?: keyof typeof weights;
  /** Tabular figures, for numbers that change or line up. */
  readonly num?: boolean;
  readonly size?: number;
  readonly center?: boolean;
  readonly children?: ReactNode;
}

const HEADINGS: readonly TextVariant[] = ["xl", "l", "h"];

/** Text in the app's type scale: Inter throughout, with semibold headings (xl, l, h) set tight. */
export function T({ v = "body", tone, w, num, size, center, style, ...rest }: TProps) {
  const extra: TextStyle = {
    ...(tone === undefined ? {} : { color: tones[tone] }),
    ...(w === undefined || HEADINGS.includes(v) ? {} : { fontFamily: weights[w] }),
    ...(num === true ? { fontVariant: ["tabular-nums" as const] } : {}),
    ...(size === undefined ? {} : { fontSize: size, lineHeight: Math.round(size * 1.3) }),
    ...(center === true ? { textAlign: "center" as const } : {}),
  };
  // A style that sets its own size without a line height would keep the
  // variant's, which is shorter than a big figure: iOS then cuts the top off
  // the glyphs. Give such text a line that fits it.
  const own = StyleSheet.flatten(style) as TextStyle | undefined;
  const fit: TextStyle =
    own?.fontSize !== undefined &&
    own.lineHeight === undefined &&
    own.fontSize * 1.2 > variants[v].lineHeight
      ? { lineHeight: Math.round(own.fontSize * 1.25) }
      : {};
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      style={[platformText, variants[v], extra, style, fit]}
      {...rest}
    />
  );
}
