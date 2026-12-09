import { Platform } from "react-native";

import { light } from "./motion.ts";

/**
 * Design tokens, from the approved mock-ups: near-black, quiet, big plain white
 * type and one green accent (the charger's status light).
 */
export const color = {
  /** Home screens with a product render. */
  bg: "#000000",
  /** Most screens. */
  bg2: "#141517",
  sheet: "#1b1c1f",
  card: "#242528",
  card2: "#2e2f33",
  line: "#2f3034",
  outline: "#3a3c41",
  outlineStrong: "#4a4c51",
  fg: "#f4f5f6",
  fg2: "#a4a7ad",
  /** The faintest text. It still reads at 4.5 to 1 on a card, the WCAG AA level for body text. */
  fg3: "#8b8f96",
  accent: light.green.hex,
  accentInk: "#04170e",
  accentSoft: "rgba(61,220,151,0.14)",
  warn: "#f2b84b",
  busy: light.amber.hex,
  bad: "#ff6b5e",
  starOff: "#4a4c51",
  toast: "#f4f5f6",
} as const;

export const radius = { s: 8, m: 12, l: 20 } as const;

/** Horizontal page padding. */
export const pad = 24;

/** Font faces embedded by the expo-font config plugin, by PostScript name. */
export const font = {
  regular: "Inter-Regular",
  medium: "Inter-Medium",
  semibold: "Inter-SemiBold",
  bold: "Inter-Bold",
  /** Headings only: Young Serif has one weight and no italic. */
  serif: "YoungSerif-Regular",
  /** Values to copy character by character (the charger's OCPP settings): each system's own monospace face. */
  mono: Platform.select({
    ios: "Menlo",
    android: "monospace",
    default: "ui-monospace, Menlo, monospace",
  }),
} as const;
