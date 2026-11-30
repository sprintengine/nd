import { defineNdConfig } from "@nd/config/eslint";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";

export default defineConfig(
  globalIgnores(["ios/", "android/", ".expo/"]),
  defineNdConfig({ tsconfigRootDir: import.meta.dirname }),
  reactHooks.configs.flat["recommended-latest"],
  {
    // Metro loads its config with require().
    files: ["metro.config.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // SVG geometry: path data built from numbers, as in the mock-ups' drawing.
    files: ["src/ui/zappi-art.ts"],
    rules: { "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }] },
  },
);
