import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { buildSite, missingReferences, parseSiteUrl } from "./build.ts";
import { localReferences } from "./references.ts";

const SITE = fileURLToPath(new URL("../site", import.meta.url));

describe("the site", () => {
  it("refers only to files that exist", async () => {
    expect(await missingReferences(SITE)).toEqual([]);
  });

  it("uses every file in assets/, apart from the font licences", async () => {
    const html = await readFile(join(SITE, "index.html"), "utf8");
    const used = new Set(localReferences(html));
    const unused = (await readdir(join(SITE, "assets")))
      .filter((name) => !name.startsWith(".") && !name.endsWith("-OFL.txt"))
      .filter((name) => !used.has(`assets/${name}`));

    expect(unused).toEqual([]);
  });

  it("ships the licence of each font next to it", async () => {
    const assets = await readdir(join(SITE, "assets"));

    expect(assets).toEqual(expect.arrayContaining(["inter-OFL.txt", "young-serif-OFL.txt"]));
  });
});

describe("parseSiteUrl", () => {
  it.each([undefined, "", "  "])("treats %j as unset", (value) => {
    expect(parseSiteUrl(value)).toBeUndefined();
  });

  it("reads the address as a folder", () => {
    expect(parseSiteUrl("https://example.com")?.href).toBe("https://example.com/");
    expect(parseSiteUrl(" https://example.com/nd ")?.href).toBe("https://example.com/nd/");
  });

  it.each(["example.com", "ftp://example.com/"])("rejects %s", (value) => {
    expect(() => parseSiteUrl(value)).toThrow(/SITE_URL/);
  });
});

describe("buildSite", () => {
  let work: string;
  let site: string;
  let out: string;

  beforeEach(async () => {
    work = await mkdtemp(join(tmpdir(), "nd-landing-"));
    site = join(work, "site");
    out = join(work, "dist");
    await mkdir(join(site, "assets"), { recursive: true });
    await writeFile(join(site, "assets", "card.jpg"), "jpg");
    await writeFile(join(site, ".DS_Store"), "");
    await writeFile(
      join(site, "index.html"),
      `<meta property="og:image" content="assets/card.jpg"><img src="/assets/card.jpg" alt="">`,
    );
  });

  afterEach(async () => {
    await rm(work, { recursive: true, force: true });
  });

  it("copies the site without dotfiles, replacing what was there", async () => {
    await mkdir(out);
    await writeFile(join(out, "stale.html"), "");

    await buildSite({ siteDir: site, outDir: out });

    expect((await readdir(out, { recursive: true })).sort()).toEqual([
      "assets",
      join("assets", "card.jpg"),
      "index.html",
    ]);
    expect(await readFile(join(out, "index.html"), "utf8")).toContain('content="assets/card.jpg"');
  });

  it("makes the social-card image absolute when the address is known", async () => {
    await buildSite({ siteDir: site, outDir: out, siteUrl: new URL("https://example.com/") });

    expect(await readFile(join(out, "index.html"), "utf8")).toBe(
      `<meta property="og:image" content="https://example.com/assets/card.jpg"><img src="/assets/card.jpg" alt="">`,
    );
  });

  it("fails on a reference to a missing file or one outside the site", async () => {
    await mkdir(join(site, "help"));
    await writeFile(
      join(site, "help", "index.html"),
      `<img src="../assets/gone.webp" alt=""><a href="../../secret.txt">x</a><a href="../index.html">ok</a>`,
    );

    await expect(buildSite({ siteDir: site, outDir: out })).rejects.toThrow(
      [
        "The site refers to files that do not exist:",
        `  ${join("help", "index.html")} -> ../../secret.txt`,
        `  ${join("help", "index.html")} -> ../assets/gone.webp`,
      ].join("\n"),
    );
  });
});
