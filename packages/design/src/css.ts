import { color, light, paper, radius, space } from "./tokens.ts";

const kebab = (name: string) => name.replace(/[A-Z0-9]+/g, (part) => `-${part.toLowerCase()}`);

/** The tokens as CSS custom properties on `:root`: `--color-bg-2`, `--radius-m`, `--space-l`. */
export function cssVariables(): string {
  const lines = [
    ...Object.entries(color).map(([name, value]) => `--color-${kebab(name)}: ${value};`),
    ...Object.entries(paper).map(([name, value]) => `--paper-${kebab(name)}: ${value};`),
    ...Object.entries(light).map(
      ([name, { rgb }]) => `--light-${name}: ${rgb.map(String).join(", ")};`,
    ),
    ...Object.entries(radius).map(([name, value]) => `--radius-${name}: ${String(value)}px;`),
    ...Object.entries(space).map(([name, value]) => `--space-${name}: ${String(value)}px;`),
  ];
  return `:root {\n${lines.map((line) => `  ${line}`).join("\n")}\n}`;
}
