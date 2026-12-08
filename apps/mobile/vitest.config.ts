import { defineUnitConfig } from "@nd/config/vitest";
import { mergeConfig } from "vitest/config";

// Unit tests cover the screen-independent code: the data layer and formatting.
// Screens and components run on the device (see e2e/device).
export default mergeConfig(
  defineUnitConfig({
    coverageThresholds: { lines: 85, functions: 85, branches: 75, statements: 84 },
  }),
  {
    test: {
      coverage: {
        include: ["src/data/**/*.ts", "src/lib/**/*.ts"],
        // These bind React Native's and Expo's native modules, which do not
        // load in Node. The tests cover each part that native.ts wires
        // together instead, haptics.ts only passes each moment to Expo, and
        // pulse.ts is a React hook that draws what src/lib/motion-map.ts works out.
        exclude: ["src/data/api/native.ts", "src/ui/haptics.ts", "src/ui/map/pulse.ts"],
      },
    },
  },
);
