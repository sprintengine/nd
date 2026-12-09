/**
 * Walks the app's four journeys on a physical iPhone and saves a screenshot of
 * every screen and state, through Appium's XCUITest driver.
 *
 *   pnpm --filter @nd/mobile device:walk               # every journey
 *   ND_JOURNEYS=host,setup pnpm --filter @nd/mobile device:walk
 *
 * Needs a running Appium server with the xcuitest driver, the app installed on
 * the phone, and the phone unlocked. Personal values come from the environment
 * (see README.md); nothing about the device or the signing team is in the repo.
 */
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { remote } from "webdriverio";

import { JOURNEYS, type Step } from "./journeys.ts";

type Browser = Awaited<ReturnType<typeof remote>>;

// React Native's globals type process.env loosely; read it as plain strings.
const env = process.env as Partial<Record<string, string>>;

function required(name: string): string {
  const value = env[name];
  if (value === undefined || value === "")
    throw new Error(`Set ${name} (see apps/mobile/README.md)`);
  return value;
}

const appiumUrl = new URL(env.ND_APPIUM_URL ?? "http://127.0.0.1:4723");
const bundleId = env.ND_IOS_BUNDLE_ID ?? "dev.nightdock.app";
const shotsDir = env.ND_SHOTS_DIR ?? join(tmpdir(), "nightdock-device-shots");
const only = env.ND_JOURNEYS?.split(",").map((j) => j.trim());
const TIMEOUT_MS = 20_000;

const capabilities = {
  platformName: "iOS",
  "appium:automationName": "XCUITest",
  "appium:udid": required("ND_IOS_DEVICE_UDID"),
  "appium:bundleId": bundleId,
  "appium:xcodeOrgId": required("ND_IOS_TEAM_ID"),
  "appium:xcodeSigningId": "Apple Development",
  "appium:allowProvisioningDeviceRegistration": true,
  "appium:noReset": true,
  "appium:newCommandTimeout": 300,
  "appium:wdaLaunchTimeout": 240_000,
  ...(env.ND_WDA_BUNDLE_ID === undefined
    ? {}
    : { "appium:updatedWDABundleId": env.ND_WDA_BUNDLE_ID }),
  ...(env.ND_WDA_DERIVED === undefined ? {} : { "appium:derivedDataPath": env.ND_WDA_DERIVED }),
  ...(env.ND_WDA_PREINSTALLED === "1" ? { "appium:usePreinstalledWDA": true } : {}),
};

async function find(driver: Browser, id: string, timeout = TIMEOUT_MS) {
  const el = driver.$(`~${id}`);
  await el.waitForExist({ timeout, timeoutMsg: `"${id}" did not appear` });
  return el;
}

/**
 * The control with this id. A heading can carry the same words as the button
 * under it ("Start charging"), so when several elements match, the button is
 * the one meant.
 */
async function control(driver: Browser, id: string) {
  if ((await driver.$$(`~${id}`).length) <= 1) return driver.$(`~${id}`);
  return driver.$(`-ios predicate string:name == '${id}' AND type == 'XCUIElementTypeButton'`);
}

/** Scrolls down until the element is on screen, then returns it. */
async function reveal(driver: Browser, id: string) {
  const el = await control(driver, id);
  for (let i = 0; i < 8; i++) {
    if ((await el.isExisting()) && (await el.isDisplayed())) return el;
    await driver.execute("mobile: swipe", { direction: "up" });
  }
  await el.waitForDisplayed({
    timeout: 2000,
    timeoutMsg: `"${id}" is not on screen after scrolling`,
  });
  return el;
}

async function run(driver: Browser, step: Step, journey: string, n: { value: number }) {
  if ("open" in step) {
    await driver.execute("mobile: deepLink", { url: step.open, bundleId });
  } else if ("screen" in step) {
    await find(driver, step.screen);
  } else if ("tap" in step) {
    await (await reveal(driver, step.tap)).click();
  } else if ("type" in step) {
    const field = await reveal(driver, step.type);
    await field.click();
    await field.setValue(step.text);
    // Put the keyboard away, so that it does not cover the next control.
    await driver.execute("mobile: hideKeyboard", { keys: ["done"] }).catch(() => undefined);
  } else if ("back" in step) {
    await (await find(driver, "Back")).click();
  } else if ("wait" in step) {
    await driver.pause(step.wait);
  } else if ("top" in step) {
    for (let i = 0; i < 4; i++) await driver.execute("mobile: swipe", { direction: "down" });
  } else {
    // Let animations and the map settle before the picture.
    await driver.pause(step.settle ?? 900);
    n.value += 1;
    const file = join(shotsDir, `${journey}-${String(n.value).padStart(2, "0")}-${step.shot}.png`);
    await driver.saveScreenshot(file);
    console.log(`  saved ${file}`);
  }
}

async function main() {
  await mkdir(shotsDir, { recursive: true });
  const driver = await remote({
    protocol: appiumUrl.protocol.replace(":", ""),
    hostname: appiumUrl.hostname,
    port: Number(appiumUrl.port),
    path: "/",
    logLevel: "warn",
    capabilities,
  });
  const failures: string[] = [];
  try {
    await driver.execute("mobile: activateApp", { bundleId });
    if (env.ND_METRO_URL !== undefined) {
      // A development build: point it at Metro and wait for the bundle.
      const url = `nightdock://expo-development-client/?url=${encodeURIComponent(env.ND_METRO_URL)}`;
      await driver.execute("mobile: deepLink", { url, bundleId });
      await driver.pause(8000);
    }
    for (const journey of JOURNEYS) {
      if (only !== undefined && !only.includes(journey.name)) continue;
      console.log(`${journey.name}: ${journey.title}`);
      const n = { value: 0 };
      try {
        for (const step of journey.steps) await run(driver, step, journey.name, n);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failures.push(`${journey.name}: ${message}`);
        await driver.saveScreenshot(join(shotsDir, `${journey.name}-failed.png`));
        console.error(`  failed: ${message}`);
      }
    }
  } finally {
    await driver.deleteSession();
  }
  console.log(`Screenshots in ${shotsDir}`);
  if (failures.length > 0) {
    console.error(failures.join("\n"));
    process.exitCode = 1;
  }
}

await main();
