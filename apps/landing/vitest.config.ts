import { defineUnitConfig } from "@nd/config/vitest";

export default defineUnitConfig({
  coverageThresholds: { lines: 95, functions: 95, branches: 90, statements: 95 },
});
