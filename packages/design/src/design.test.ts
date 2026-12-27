import { describe, expect, it } from "vitest";

import { cssVariables } from "./css.ts";
import { color, paper, type } from "./tokens.ts";

/** WCAG relative luminance of a "#rrggbb" colour. */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe("contrast", () => {
  const surfaces = [color.bg, color.bg2, color.sheet, color.card];

  it.each(["fg", "fg2", "fg3", "accent", "busy", "warn", "bad"] as const)(
    "%s reads at AA on every surface that carries text",
    (name) => {
      for (const surface of surfaces)
        expect(contrast(color[name], surface)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("keeps labels readable on filled buttons", () => {
    expect(contrast(color.ink, color.fg)).toBeGreaterThanOrEqual(7);
    expect(contrast(color.accentInk, color.accent)).toBeGreaterThanOrEqual(7);
    expect(contrast(color.fg, color.badFill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color.fg, color.card2)).toBeGreaterThanOrEqual(7);
  });

  it.each(["ink", "ink2", "ink3", "accent"] as const)("%s reads at AA on paper", (name) => {
    for (const surface of [paper.bg, paper.bg2])
      expect(contrast(paper[name], surface)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("type", () => {
  it("gives every size a line that fits it", () => {
    for (const { size, line } of Object.values(type)) expect(line).toBeGreaterThan(size);
  });
});

describe("cssVariables", () => {
  it("writes every group as custom properties on the root", () => {
    const css = cssVariables();

    expect(css).toMatch(/^:root \{\n/);
    expect(css).toContain(`--color-bg-2: ${color.bg2};`);
    expect(css).toContain(`--color-accent-soft: ${color.accentSoft};`);
    expect(css).toContain(`--paper-ink-2: ${paper.ink2};`);
    expect(css).toContain("--light-green: 61, 220, 151;");
    expect(css).toContain("--radius-full: 999px;");
    expect(css).toContain("--space-gutter: 20px;");
  });
});
