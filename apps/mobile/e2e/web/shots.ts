/**
 * Photographs every screen of the product: it walks the app's journeys in the
 * web build and saves every screen and state at two phone sizes, does the same
 * for the landing page at three widths, and writes `index.html`, a page that
 * shows all of the pictures together for review. With ND_SHOTS_BEFORE set to
 * the folder of an earlier run, that page shows each picture beside its
 * earlier self. The web build is a verification tool. Its maps are
 * the real ones, drawn by MapLibre GL JS (src/ui/Maps.web.tsx), so the walk
 * needs the network for their tiles.
 *
 *   pnpm --filter @nd/mobile web:shots
 *   ND_JOURNEYS=host ND_SHOTS_DIR=/tmp/shots pnpm --filter @nd/mobile web:shots
 *
 * The demo strips are hidden in the pictures, since customers never see them.
 *
 * It exports the web build with `expo export`, serves it on a free local port
 * and drives it with Playwright's Chromium. The steps are the device walk's
 * (e2e/device/journeys.ts), so both walks visit the same screens.
 */
import { spawnSync } from "node:child_process";
import { createReadStream, mkdtempSync } from "node:fs";
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve, sep } from "node:path";

import { type Browser, chromium, type Page } from "playwright";

import { type Journey, JOURNEYS, type Step } from "../device/journeys.ts";
import { galleryHtml } from "./gallery.ts";

// React Native's globals type process.env loosely; read it as plain strings.
const env = process.env as Partial<Record<string, string>>;

const appDir = resolve(import.meta.dirname, "../..");
// A fresh folder for each run, private to this user: the temp dir is shared, and
// a name that others could guess is one that they could put a link at.
const shotsDir = env.ND_SHOTS_DIR ?? mkdtempSync(join(tmpdir(), "nightdock-web-shots-"));
const distDir = env.ND_WEB_DIST ?? mkdtempSync(join(tmpdir(), "nightdock-web-dist-"));
const only = env.ND_JOURNEYS?.split(",").map((j) => j.trim());
/** A Chromium that is already installed, for machines without Playwright's own download. */
const chromiumPath = env.ND_CHROMIUM;
const TIMEOUT_MS = 15_000;

const landingDir = resolve(appDir, "../landing");
const beforeDir = env.ND_SHOTS_BEFORE;
/** How many pages are walked at once. */
const WORKERS = 4;

/** The landing page's widths: a phone, a tablet and a laptop. */
const LANDING_SIZES = [
  { name: "390", width: 390, height: 844 },
  { name: "820", width: 820, height: 1180 },
  { name: "1440", width: 1440, height: 900 },
] as const;

/** The two phone sizes: a current iPhone and a small Android phone. */
const SIZES = [
  { name: "390", width: 390, height: 844 },
  { name: "360", width: 360, height: 740 },
] as const;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".ico": "image/x-icon",
  ".avif": "image/avif",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function exportWeb() {
  console.log(`Exporting the web build to ${distDir}`);
  const result = spawnSync(
    "expo",
    ["export", "--platform", "web", "--output-dir", distDir, "--clear"],
    { cwd: appDir, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, CI: "1" } },
  );
  if (result.status !== 0) throw new Error("expo export failed");
}

/** Builds the landing page, whose colours are written in by its build. */
function buildLanding() {
  const result = spawnSync(process.execPath, ["--conditions=@nd/source", "src/main.ts"], {
    cwd: landingDir,
    stdio: ["ignore", "ignore", "inherit"],
  });
  if (result.status !== 0) throw new Error("the landing page's build failed");
}

/** Serves a folder, sending index.html for any path that is not a file (the router's routes). */
async function serve(dir: string): Promise<{ server: Server; base: string }> {
  const root = normalize(dir + sep);
  const server = createServer((req, res) => {
    void (async () => {
      const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
      let file = normalize(join(root, path));
      if (!file.startsWith(root)) file = join(root, "index.html");
      const found = await stat(file).catch(() => undefined);
      if (found?.isFile() !== true) file = join(root, "index.html");
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
      createReadStream(file).pipe(res);
    })();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  return { server, base: `http://127.0.0.1:${String(port)}` };
}

/** The visible element with this test id (react-native-web renders testID as data-testid). */
function byId(page: Page, id: string) {
  return page.getByTestId(id).filter({ visible: true }).first();
}

/** Scrolls every scrolling container back to its top. */
async function toTop(page: Page) {
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("*")) if (el.scrollTop > 0) el.scrollTop = 0;
  });
}

/**
 * Lists what a reviewer should look at on the current screen: controls smaller
 * than 44 points (hitSlop does not exist on the web, so a control that has it
 * may show up here) and anything that runs past the sides of the screen.
 */
async function audit(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const notes: string[] = [];
    const width = window.innerWidth;
    const name = (el: Element) =>
      (el.getAttribute("aria-label") ?? el.getAttribute("data-testid") ?? el.textContent)
        .trim()
        .slice(0, 30);
    for (const el of document.querySelectorAll('[role="button"],[role="switch"],[role="tab"],a')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.width < 43.5 || r.height < 43.5)
        notes.push(
          `small: ${name(el)} ${String(Math.round(r.width))}x${String(Math.round(r.height))}`,
        );
    }
    for (const el of document.querySelectorAll("div,span")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || el.closest("svg") !== null) continue;
      let scroller = el.parentElement;
      while (scroller !== null && getComputedStyle(scroller).overflowX === "visible")
        scroller = scroller.parentElement;
      if (
        scroller !== null &&
        scroller !== document.body &&
        scroller.scrollWidth > scroller.clientWidth + 1
      )
        continue;
      if (r.right > width + 0.5 || r.left < -0.5)
        if (el.children.length === 0 && el.textContent.trim() !== "")
          notes.push(`off screen: ${name(el)}`);
    }
    return [...new Set(notes)];
  });
}

/**
 * Saves the screen as the phone shows it, then the whole page: the viewport
 * grows to fit the tallest scrolling content, like a full-page capture.
 */
async function shoot(page: Page, file: string, size: (typeof SIZES)[number]) {
  await page.evaluate(async () => document.fonts.ready.then(() => undefined));
  const hidden = await page.addStyleTag({
    content: '[data-testid="demo-strip"] { display: none !important; }',
  });
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${file}.png` });
  const extra = await page.evaluate(() => {
    let most = 0;
    for (const el of document.querySelectorAll("*")) {
      const style = getComputedStyle(el);
      if (!/(auto|scroll)/.test(style.overflowY)) continue;
      most = Math.max(most, el.scrollHeight - el.clientHeight);
    }
    return most;
  });
  if (extra > 0) {
    await page.setViewportSize({ width: size.width, height: size.height + extra });
    await page.waitForTimeout(400);
    await toTop(page);
    await page.screenshot({ path: `${file}-full.png` });
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.waitForTimeout(300);
  }
  await hidden.evaluate((node) => {
    node.parentNode?.removeChild(node);
  });
}

async function run(
  page: Page,
  base: string,
  step: Step,
  name: string,
  n: { value: number },
  size: (typeof SIZES)[number],
) {
  if ("open" in step) {
    const path = step.open.replace(/^nightdock:\/\//, "/");
    if (path.startsWith("/demo/")) {
      // A demo link starts the person over, like opening the app afresh.
      await page.goto(base + path);
    } else {
      // Any other link opens inside the running app, which keeps its state.
      // A link sent while the router is still finishing the last tap's
      // navigation can be lost, so let that settle first.
      await page.waitForTimeout(600);
      await page.evaluate((to) => {
        window.history.pushState(null, "", to);
        window.dispatchEvent(new PopStateEvent("popstate"));
      }, path);
    }
  } else if ("screen" in step) {
    await byId(page, step.screen).waitFor({ state: "visible", timeout: TIMEOUT_MS });
  } else if ("tap" in step) {
    const el = byId(page, step.tap);
    await el.waitFor({ state: "attached", timeout: TIMEOUT_MS });
    // Centre it when it is off screen, so a sticky dock at the bottom does not
    // cover it. Controls already in view stay put, as a finger would find them.
    await el.evaluate((node) => {
      const r = node.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) node.scrollIntoView({ block: "center" });
      // The page itself never scrolls on a phone; only the screen's own scroll view does.
      document.scrollingElement?.scrollTo(0, 0);
    });
    // The scrim fills the screen behind the sheet, so its middle may be covered; its top never is.
    await el.click({
      timeout: TIMEOUT_MS,
      ...(step.tap === "Close sheet" ? { position: { x: 20, y: 20 } } : {}),
    });
  } else if ("type" in step) {
    await byId(page, step.type).fill(step.text, { timeout: TIMEOUT_MS });
  } else if ("back" in step) {
    await byId(page, "Back").click({ timeout: TIMEOUT_MS });
  } else if ("wait" in step) {
    await page.waitForTimeout(step.wait);
  } else if ("top" in step) {
    await toTop(page);
  } else {
    // Let animations settle before the picture, and give the maps time to
    // draw their tiles. A map whose tiles never come is shot as it is.
    await page.waitForTimeout(Math.min(step.settle ?? 700, 900));
    await page
      .getByTestId("map-loading")
      .filter({ visible: true })
      .first()
      .waitFor({ state: "detached", timeout: 10_000 })
      .catch(() => undefined);
    n.value += 1;
    const file = join(
      shotsDir,
      `${size.name}-${name}-${String(n.value).padStart(2, "0")}-${step.shot}`,
    );
    await shoot(page, file, size);
    for (const note of await audit(page)) console.log(`  ${step.shot}: ${note}`);
  }
}

/** Walks one journey at one phone size, and returns what went wrong. */
async function walk(
  browser: Browser,
  base: string,
  journey: Journey,
  size: (typeof SIZES)[number],
): Promise<string[]> {
  const failures: string[] = [];
  const page = await browser.newPage({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  page.on("pageerror", (error) => {
    failures.push(`${size.name} ${journey.name}: page error: ${error.message}`);
  });
  const n = { value: 0 };
  try {
    for (const step of journey.steps) await run(page, base, step, journey.name, n, size);
  } catch (error) {
    const message =
      error instanceof Error ? error.message.split("\n").slice(0, 6).join(" | ") : String(error);
    failures.push(`${size.name} ${journey.name}: ${message}`);
    await page.screenshot({ path: join(shotsDir, `${size.name}-${journey.name}-failed.png`) });
  }
  await page.close();
  console.log(`${size.name}: ${journey.name}: ${String(n.value)} screens`);
  return failures;
}

/** The landing page at one width, as it opens and as a whole. */
async function landing(
  browser: Browser,
  base: string,
  size: (typeof LANDING_SIZES)[number],
): Promise<string[]> {
  const page = await browser.newPage({
    viewport: { width: size.width, height: size.height },
    // Holds the hero still and shows every section that fades in on scroll.
    reducedMotion: "reduce",
  });
  await page.goto(base, { waitUntil: "networkidle" });
  // Lazy pictures load once they have been scrolled past.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      window.scrollTo(0, y);
      await new Promise((done) => setTimeout(done, 40));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForLoadState("networkidle");
  const file = join(shotsDir, `${size.name}-landing-01-landing`);
  await page.screenshot({ path: `${file}.png` });
  await page.screenshot({ path: `${file}-full.png`, fullPage: true });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.close();
  console.log(`${size.name}: landing`);
  return wide > 0 ? [`${size.name} landing: scrolls sideways by ${String(wide)}px`] : [];
}

/** Runs the jobs a few at a time and gathers what they report. */
async function pool(jobs: readonly (() => Promise<string[]>)[]): Promise<string[]> {
  const queue = [...jobs];
  const reports: string[] = [];
  const worker = async () => {
    for (let job = queue.shift(); job !== undefined; job = queue.shift())
      reports.push(...(await job()));
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  return reports;
}

async function main() {
  await mkdir(shotsDir, { recursive: true });
  const wants = (name: string) => only === undefined || only.includes(name);
  const journeys = JOURNEYS.filter((j) => wants(j.name));
  if (env.ND_WEB_DIST === undefined && journeys.length > 0) exportWeb();
  if (wants("landing")) buildLanding();
  const app = await serve(distDir);
  const site = await serve(join(landingDir, "dist"));
  const browser = await chromium.launch(
    chromiumPath === undefined ? {} : { executablePath: chromiumPath },
  );
  let failures: string[];
  try {
    failures = await pool([
      ...journeys.flatMap((journey) =>
        SIZES.map((size) => () => walk(browser, app.base, journey, size)),
      ),
      ...(wants("landing")
        ? LANDING_SIZES.map((size) => () => landing(browser, site.base, size))
        : []),
    ]);
  } finally {
    await browser.close();
    app.server.close();
    site.server.close();
  }
  const titles = [...JOURNEYS, { name: "landing", title: "Landing page" }];
  await writeFile(
    join(shotsDir, "index.html"),
    galleryHtml(titles, await readdir(shotsDir), shotsDir, beforeDir),
  );
  console.log(`Screenshots in ${shotsDir}; open index.html there to review them`);
  if (failures.length > 0) {
    console.error(failures.join("\n"));
    process.exitCode = 1;
  }
}

await main();
