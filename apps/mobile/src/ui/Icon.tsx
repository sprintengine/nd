import { memo, useMemo } from "react";
import { SvgXml } from "react-native-svg";

import { color as palette } from "../theme/tokens.ts";
import { type IconName, iconXml } from "./icons.ts";

export interface IconProps {
  readonly name: IconName;
  readonly size?: number;
  readonly color?: string;
  readonly strokeWidth?: number;
  /** Fill the shape too (stars that are on). */
  readonly filled?: boolean;
}

export const Icon = memo(function Icon({
  name,
  size = 24,
  color = palette.fg,
  strokeWidth = 1.75,
  filled = false,
}: IconProps) {
  const xml = useMemo(() => iconXml(name, strokeWidth, filled), [name, strokeWidth, filled]);
  return <SvgXml xml={xml} width={size} height={size} color={color} />;
});
