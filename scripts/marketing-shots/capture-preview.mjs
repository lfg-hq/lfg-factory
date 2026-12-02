/**
 * The live-preview shot: Ledgerly with LED-7's refund drawer, at desktop and phone width,
 * light and dark, at 2x.
 *   node scripts/marketing-shots/capture-preview.mjs <out-dir>
 * Writes preview-app-<theme>.png (1440x900) and preview-phone-<theme>.png (390x780) for LED-7,
 * and preview-app-<state>-<theme>.png for the other branches the preview can switch to.
 */
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

const [, , out] = process.argv;
mkdirSync(out, { recursive: true });
const scene = pathToFileURL(new URL("./preview-scene.html", import.meta.url).pathname).href;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
for (const theme of ["light", "dark"]) {
  for (const [name, w, h] of [["preview-app", 1440, 900], ["preview-phone", 390, 780]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    await page.goto(`${scene}?theme=${theme}&w=${w}`, { waitUntil: "load" });
    await page.screenshot({ path: `${out}/${name}-${theme}.png` });
    console.log(`${name}-${theme}.png`);
    await page.close();
  }
  for (const state of ["main", "led-3", "led-8"]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await page.goto(`${scene}?theme=${theme}&w=1440&state=${state}`, { waitUntil: "load" });
    await page.screenshot({ path: `${out}/preview-app-${state}-${theme}.png` });
    console.log(`preview-app-${state}-${theme}.png`);
    await page.close();
  }
}
await browser.close();
