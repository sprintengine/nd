import { SvgXml } from "react-native-svg";

import { LOCKUP_RATIO, LOCKUP_XML } from "./lockup.ts";

/** The NightDock lockup, sized by height. */
export function Logo({ height = 26 }: { readonly height?: number }) {
  return (
    <SvgXml
      xml={LOCKUP_XML}
      height={height}
      width={height * LOCKUP_RATIO}
      accessibilityRole="image"
      accessibilityLabel="NightDock"
    />
  );
}
