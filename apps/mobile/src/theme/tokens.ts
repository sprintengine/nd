import { space, type Weight } from "@nd/design";
import { Platform, type TextStyle, type ViewStyle } from "react-native";

/**
 * The app's side of the design system: the shared tokens (@nd/design) and what
 * only a phone needs, the font faces and the shape of a corner.
 */
export { color, radius } from "@nd/design";

/** The one margin at the sides of a screen: text, cards and buttons all start here. */
export const pad = space.gutter;

/** iOS draws rounded corners as one continuous curve, as its own cards and buttons do. */
export const smooth: ViewStyle = { borderCurve: "continuous" };

/** Font faces embedded by the expo-font config plugin, by PostScript name. */
export const font = {
  regular: "Inter-Regular",
  medium: "Inter-Medium",
  semibold: "Inter-SemiBold",
  bold: "Inter-Bold",
  /** Values to copy character by character (the charger's OCPP settings): each system's own monospace face. */
  mono: Platform.select({
    ios: "Menlo",
    android: "monospace",
    default: "ui-monospace, Menlo, monospace",
  }),
} as const;

/** The face for each weight of the type scale. */
export const faces = {
  regular: font.regular,
  medium: font.medium,
  semibold: font.semibold,
  bold: font.bold,
} as const satisfies Record<Weight, string>;

/**
 * Android pads each line for accents above and below, which pushes Inter off
 * centre in buttons and rows; the line heights already leave room, so the
 * padding goes.
 */
export const platformText: TextStyle =
  Platform.OS === "android" ? { includeFontPadding: false } : {};
