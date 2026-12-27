import { access, cp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";

import { cssVariables } from "@nd/design";

import { absoluteSocialImages, localReferences } from "./references.ts";

export interface BuildOptions {
  /** The hand-written site: index.html, robots.txt and assets/. */
  readonly siteDir: string;
  /** Where the deployable folder is written. It is emptied first. */
  readonly outDir: string;
  /** The public address, if known. Social-card image URLs are made absolute against it. */
  readonly siteUrl?: URL | undefined;
}

/**
 * Reads SITE_URL. Empty counts as unset; anything else must be an absolute
 * http(s) URL. It is treated as a folder, so the page's relative paths resolve under it.
 */
export function parseSiteUrl(value: string | undefined): URL | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const url = URL.parse(value.trim());
  if (url === null || (url.protocol !== "https:" && url.protocol !== "http:")) {
    throw new Error(`SITE_URL must be an absolute http(s) URL, got "${value}"`);
  }
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  return url;
}

const TOKENS_MARKER = "/* design tokens */";

/** Writes the design system's tokens over the marker line in the page's style block. */
export function withDesignTokens(html: string): string {
  const parts = html.split(TOKENS_MARKER);
  if (parts.length !== 2) {
    throw new Error(
      `index.html must have "${TOKENS_MARKER}" once in its style block, found ${String(parts.length - 1)}`,
    );
  }
  return parts.join(cssVariables());
}

/** Every *.html file under a folder, as paths relative to it. */
async function htmlFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort();
}

/**
 * The local references in the folder's HTML pages that point at no file, as
 * "page -> reference". A root-relative reference ("/x") resolves from the folder.
 */
export async function missingReferences(dir: string): Promise<string[]> {
  const root = resolve(dir);
  const missing: string[] = [];
  for (const page of await htmlFiles(root)) {
    const html = await readFile(join(root, page), "utf8");
    for (const reference of localReferences(html)) {
      const decoded = decodeURIComponent(reference);
      const target = decoded.startsWith("/")
        ? join(root, decoded)
        : resolve(root, dirname(page), decoded);
      const inside = target === root || target.startsWith(root + sep);
      const exists =
        inside &&
        (await access(target).then(
          () => true,
          () => false,
        ));
      if (!exists) missing.push(`${page} -> ${reference}`);
    }
  }
  return missing;
}

/**
 * Copies the site to outDir (skipping dotfiles such as .DS_Store), writes the
 * design tokens into index.html, fails if any page refers to a file that is not
 * there, and makes the social-card image URLs absolute when the address is known.
 */
export async function buildSite({ siteDir, outDir, siteUrl }: BuildOptions): Promise<void> {
  await rm(outDir, { recursive: true, force: true });
  await cp(siteDir, outDir, {
    recursive: true,
    filter: (source) =>
      !relative(siteDir, source)
        .split(sep)
        .some((part) => part.startsWith(".")),
  });

  const index = join(outDir, "index.html");
  await writeFile(index, withDesignTokens(await readFile(index, "utf8")));

  const missing = await missingReferences(outDir);
  if (missing.length > 0) {
    throw new Error(`The site refers to files that do not exist:\n  ${missing.join("\n  ")}`);
  }

  if (siteUrl !== undefined) {
    for (const page of await htmlFiles(outDir)) {
      const path = join(outDir, page);
      await writeFile(path, absoluteSocialImages(await readFile(path, "utf8"), siteUrl));
    }
  }
}
