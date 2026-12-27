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
    // Screens use the design system: a text variant from T, a colour from the
    // tokens. A size, a face or a colour of a screen's own is how an app drifts.
    files: ["src/app/**/*.tsx", "src/features/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Property[key.name=/^(fontSize|fontFamily|fontWeight|letterSpacing)$/]",
          message: "Choose a text variant (T's `v` and `w`) instead of styling text here.",
        },
        {
          selector: "Literal[value=/^#[0-9a-fA-F]{3,8}$/]",
          message: "Take the colour from the design tokens (theme/tokens.ts).",
        },
      ],
    },
  },
  {
    // SVG geometry: path data built from numbers, as in the mock-ups' drawing.
    files: ["src/ui/zappi-art.ts"],
    rules: { "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }] },
  },
);
