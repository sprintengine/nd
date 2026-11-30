import { describe, expect, it } from "vitest";

import { absoluteSocialImages, isLocal, localReferences } from "./references.ts";

describe("isLocal", () => {
  it.each(["assets/a.webp", "/assets/a.webp", "./a.html", "a.svg"])("keeps %s", (reference) => {
    expect(isLocal(reference)).toBe(true);
  });

  it.each([
    "",
    "#main",
    "https://example.com/a.png",
    "//cdn.example.com/a.js",
    "data:image/png;base64,AA",
    "mailto:dev@example.com",
  ])("skips %s", (reference) => {
    expect(isLocal(reference)).toBe(false);
  });
});

describe("localReferences", () => {
  it("finds src, href, srcset, imagesrcset, CSS url() and social-card images", () => {
    const html = `
      <link rel="icon" href="assets/favicon.svg">
      <link rel="preload" as="image" imagesrcset="assets/w-960.avif 960w, assets/w-1920.avif 1672w">
      <meta property="og:image" content="assets/card.jpg">
      <meta name="twitter:image"
        content="assets/card.jpg?v=2">
      <style>.a{background:url(assets/a.webp)}.b{background:url("assets/b.webp") 0 0/160px}</style>
      <picture>
        <source srcset="assets/p-960.avif 960w,
          assets/p-1920.avif 1672w" sizes="100vw">
        <img src='assets/p.webp' alt="">
      </picture>
      <a href="#main">Skip</a> <a href="https://example.com/">Out</a> <use href="#shape"/>
      <img src="data:image/gif;base64,R0lGOD">
    `;

    expect(localReferences(html)).toEqual([
      "assets/a.webp",
      "assets/b.webp",
      "assets/card.jpg",
      "assets/favicon.svg",
      "assets/p-1920.avif",
      "assets/p-960.avif",
      "assets/p.webp",
      "assets/w-1920.avif",
      "assets/w-960.avif",
    ]);
  });

  it("ignores meta tags other than social-card images", () => {
    expect(localReferences(`<meta name="description" content="assets/not-a-file.txt">`)).toEqual(
      [],
    );
  });
});

describe("absoluteSocialImages", () => {
  const site = new URL("https://example.com/nd/");

  it("resolves og:image and twitter:image against the site address", () => {
    const html = `<meta property="og:image" content="assets/card.jpg"><meta name='twitter:image' content='assets/card.jpg'>`;

    expect(absoluteSocialImages(html, site)).toBe(
      `<meta property="og:image" content="https://example.com/nd/assets/card.jpg"><meta name='twitter:image' content='https://example.com/nd/assets/card.jpg'>`,
    );
  });

  it("leaves absolute image URLs and other tags alone", () => {
    const html = `<meta property="og:image" content="https://cdn.example.com/card.jpg"><img src="assets/a.webp">`;

    expect(absoluteSocialImages(html, site)).toBe(html);
  });
});
