/** The review page: every picture of a run, by journey, on one page. */
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";

const escape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");

interface Shot {
  readonly file: string;
  readonly size: string;
  readonly journey: string;
  readonly screen: string;
}

/** Reads <size>-<journey>-<nn>-<screen>.png names; a -full picture stands in for its shorter one. */
function parse(files: readonly string[]): Shot[] {
  return (
    files
      // A walk that broke off leaves a picture without a number, which is not a screen.
      .filter((f) => /^\d+-[a-z]+-\d+-.+\.png$/.test(f) && !f.endsWith("-full.png"))
      .map((f) => {
        const [size = "", journey = "", , ...screen] = f.slice(0, -4).split("-");
        const full = f.replace(/\.png$/, "-full.png");
        return { file: files.includes(full) ? full : f, size, journey, screen: screen.join("-") };
      })
      .sort((a, b) => a.file.localeCompare(b.file))
  );
}

/**
 * The page's HTML. Pictures are linked, not embedded. `before` is the folder
 * of an earlier run; a picture that both runs hold is shown beside its earlier
 * self, matched by size, journey and screen name, so a step that was added in
 * between does not shift the pairs.
 */
export function galleryHtml(
  journeys: readonly { readonly name: string; readonly title: string }[],
  files: readonly string[],
  dir: string,
  before?: string,
): string {
  const shots = parse(files);
  const earlier = before === undefined ? [] : parse(readdirSync(before));
  const sizes = [...new Set(shots.map((s) => s.size))].sort((a, b) => Number(b) - Number(a));
  const picture = (src: string, label: string) =>
    `<a href="${escape(src)}"><img loading="lazy" src="${escape(src)}" alt="${escape(label)}"></a>`;
  const sections = journeys
    .map(({ name, title }) => {
      const own = shots.filter((s) => s.journey === name);
      if (own.length === 0) return "";
      const cards = own
        .map((s) => {
          const old = earlier.find(
            (e) => e.size === s.size && e.journey === s.journey && e.screen === s.screen,
          );
          const pair =
            before !== undefined && old !== undefined
              ? picture(relative(dir, join(before, old.file)), `${s.screen}, before`)
              : "";
          return `<figure data-size="${s.size}"><div>${pair}${picture(s.file, s.screen)}</div><figcaption>${escape(s.screen.replaceAll("-", " "))} <small>${s.size}</small></figcaption></figure>`;
        })
        .join("\n");
      return `<section><h2>${escape(title)}</h2><div class="grid">${cards}</div></section>`;
    })
    .join("\n");
  const filters = ["all", ...sizes]
    .map(
      (s, i) =>
        `<label><input type="radio" name="size" value="${s}"${i === 0 ? " checked" : ""}> ${s === "all" ? "All sizes" : `${s} px`}</label>`,
    )
    .join("");
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>NightDock screens</title>
<style>
  body { margin: 0; padding: 32px; background: #0b0c0e; color: #f4f5f6; font: 16px/1.5 system-ui, sans-serif; }
  h1 { margin: 0 0 8px; } h2 { margin: 48px 0 16px; } label { margin-right: 16px; }
  .grid { display: flex; flex-wrap: wrap; gap: 24px; align-items: flex-start; }
  figure { margin: 0; } figure div { display: flex; gap: 8px; }
  img { display: block; height: 520px; width: auto; border-radius: 12px; border: 1px solid #2f3034; }
  figcaption { margin-top: 8px; } small { color: #a4a7ad; }
</style>
<h1>NightDock screens</h1>
<form>${filters}</form>
${sections}
<script>
  document.querySelector("form").addEventListener("change", (e) => {
    for (const f of document.querySelectorAll("figure"))
      f.hidden = e.target.value !== "all" && f.dataset.size !== e.target.value;
  });
</script>
</html>
`;
}
