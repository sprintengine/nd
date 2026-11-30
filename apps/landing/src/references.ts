/**
 * Finds the local files an HTML page asks the browser for, so the build can
 * fail on a broken link before a visitor sees a 404. Regular expressions are
 * enough here: the input is our own hand-written page, not arbitrary HTML.
 */

const ATTRIBUTE = /\s(?:src|href)\s*=\s*(["'])(.*?)\1/gis;
const SRCSET = /\s(?:srcset|imagesrcset)\s*=\s*(["'])(.*?)\1/gis;
const CSS_URL = /url\(\s*(["']?)([^"')]+)\1\s*\)/gi;
const SOCIAL_IMAGE =
  /<meta\s[^>]*?(?:property|name)\s*=\s*["'](?:og:image|twitter:image)["'][^>]*>/gis;
const CONTENT = /\scontent\s*=\s*(["'])(.*?)\1/is;

/** True for a reference to a file served next to the page (not a fragment, data URL or other site). */
export function isLocal(reference: string): boolean {
  return (
    reference !== "" &&
    !reference.startsWith("#") &&
    !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(reference)
  );
}

/** The local files an HTML page refers to, relative to the page, without query or fragment. */
export function localReferences(html: string): string[] {
  const found: string[] = [];
  for (const [, , value = ""] of html.matchAll(ATTRIBUTE)) found.push(value);
  for (const [, , value = ""] of html.matchAll(SRCSET)) {
    for (const candidate of value.split(",")) found.push(candidate.trim().split(/\s+/)[0] ?? "");
  }
  for (const [, , value = ""] of html.matchAll(CSS_URL)) found.push(value);
  for (const [tag] of html.matchAll(SOCIAL_IMAGE)) found.push(CONTENT.exec(tag)?.[2] ?? "");

  const paths = found.map((reference) => reference.trim().replace(/[?#].*$/s, "")).filter(isLocal);
  return [...new Set(paths)].sort();
}

/** Makes the og:image and twitter:image URLs absolute: link previews do not resolve relative ones. */
export function absoluteSocialImages(html: string, siteUrl: URL): string {
  return html.replaceAll(SOCIAL_IMAGE, (tag) =>
    tag.replace(CONTENT, (attribute, quote: string, value: string) =>
      isLocal(value) ? ` content=${quote}${new URL(value, siteUrl).href}${quote}` : attribute,
    ),
  );
}
