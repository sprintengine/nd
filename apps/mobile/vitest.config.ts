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
        // It binds React Native's modules, which do not load in Node. The
        // tests cover each part that it wires together instead.
        exclude: ["src/data/api/native.ts"],
      },
    },
  },
);
