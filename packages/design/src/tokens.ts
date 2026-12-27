/**
 * The design system's tokens, defined once for the app (apps/mobile) and the
 * website (apps/landing). The app reads them as numbers and strings; the
 * website gets them as CSS custom properties from `cssVariables`.
 *
 * The look: near-black surfaces told apart by a small step in lightness and a
 * hairline edge, big plain white type, and one green, the light that a free
 * charger gives off. Amber is the same light while a car charges.
 */

/** The charger's two lights, as hex and as red, green and blue for gradients. */
export const light = {
  green: { hex: "#3ddc97", rgb: [61, 220, 151] },
  amber: { hex: "#f2a33a", rgb: [242, 163, 58] },
} as const;

export const color = {
  /** Screens with a charger as their hero, so that its light falls into black. */
  bg: "#000000",
  /** Every other screen. */
  bg2: "#0e0f11",
  /** A sheet or a bar over a screen. */
  sheet: "#18191c",
  /** A card on a screen. */
  card: "#191a1d",
  /** A control or a lifted surface on a card, and a card while it is pressed. */
  card2: "#26282c",
  /** A control on a card while it is pressed. */
  card3: "#31343a",
  /** A hairline between rows. */
  line: "#282a2e",
  /** The hairline around a card, which gives it an edge on black. */
  edge: "rgba(255,255,255,0.07)",
  /** The border of a control that has no fill. */
  outline: "#3d4046",
  outlineStrong: "#565960",
  fg: "#f5f6f7",
  /** Supporting text. */
  fg2: "#a9adb4",
  /** The faintest text. It still reads at 4.5 to 1 on a card, the WCAG AA level for body text. */
  fg3: "#8b8f96",
  /** Text on white. */
  ink: "#0b0c0e",
  accent: light.green.hex,
  accentInk: "#04170e",
  accentSoft: "rgba(61,220,151,0.13)",
  busy: light.amber.hex,
  /** Something needs a look: the charger is silent, a cable is missing. */
  warn: "#f7d154",
  warnSoft: "rgba(247,209,84,0.13)",
  bad: "#ff7a6e",
  /** The ground of a button that takes something away, under white text. */
  badFill: "#cc3532",
  badSoft: "rgba(255,122,110,0.13)",
} as const;

/** The website's light sections, which the app does not have. */
export const paper = {
  bg: "#ffffff",
  bg2: "#f4f5f6",
  line: "#e3e5e8",
  ink: color.ink,
  ink2: "#3c4047",
  ink3: "#5f646c",
  /** The green, dark enough for text on white. */
  accent: "#0a7449",
} as const;

/** Corners: a control, a card, and a sheet or a large panel. Round controls use `full`. */
export const radius = { s: 8, m: 14, l: 20, xl: 30, full: 999 } as const;

/** Space in steps of four. `gutter` is the one margin at the sides of a phone screen. */
export const space = { xs: 4, s: 8, m: 12, l: 16, gutter: 20, xl: 24, xxl: 32, xxxl: 48 } as const;

export type Weight = "regular" | "medium" | "semibold" | "bold";

export interface TypeStyle {
  readonly size: number;
  readonly line: number;
  readonly weight: Weight;
  readonly tracking: number;
}

/** The type scale. Every text in the app is one of these. */
export const type = {
  /** The one figure a screen is about: a total, the energy so far. */
  display: { size: 56, line: 68, weight: "semibold", tracking: -1.8 },
  /** The title of a screen. */
  xl: { size: 32, line: 38, weight: "semibold", tracking: -0.9 },
  /** A sheet's title, or a figure that shares a row with others. */
  l: { size: 26, line: 32, weight: "semibold", tracking: -0.6 },
  /** A section heading, a price in a list, the title in a top bar. */
  h: { size: 20, line: 26, weight: "semibold", tracking: -0.3 },
  /** A label: a row, a button, a field. */
  b: { size: 17, line: 23, weight: "medium", tracking: -0.15 },
  /** Running text. */
  body: { size: 16, line: 23, weight: "regular", tracking: 0 },
  /** Supporting text under a label. */
  s: { size: 15, line: 21, weight: "regular", tracking: 0 },
  /** Captions, units and fine print. */
  xs: { size: 13, line: 18, weight: "regular", tracking: 0 },
  /** The labels in the tab bar and in small tags. */
  tag: { size: 12, line: 15, weight: "medium", tracking: 0.1 },
} as const satisfies Record<string, TypeStyle>;

export type TypeVariant = keyof typeof type;
