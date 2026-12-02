/**
 * Evals and whiteboard shots, from the UI test harnesses in --serve mode (see README.md):
 *   EVALS_PORT=8051 bun run scripts/test-evals-ui.ts --serve
 *   WB_PORT=8052 bun run scripts/test-whiteboard-ui.ts --serve
 *   node scripts/marketing-shots/capture-evals-boards.mjs <out-dir> <evals-suite-url> <board-url>
 */
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const [, , out, evalsUrl, boardUrl] = process.argv;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const card = ".chat-artifact-card[data-artifact-kind=evals]";
const open = async (url, theme, size = [1600, 1000]) => {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2 });
  await ctx.addInitScript((t) => localStorage.setItem("lfg-theme", t), theme);
  const p = await ctx.newPage();
  await p.goto(url, { waitUntil: "networkidle" });
  return p;
};
const shot = async (p, name) => { await p.mouse.move(2, 2); await p.evaluate(() => document.activeElement?.blur?.()); await p.screenshot({ path: `${out}/${name}.png` }); console.log(name); };

// One run with all three models; its results stay on the suite for both themes.
let first = true;
for (const theme of ["dark", "light"]) {
  const p = await open(`${evalsUrl}&theme=${theme}`, theme);
  await p.waitForSelector(`${card} .ev-chip`);
  if (first) {
    for (const name of ["Haiku 4.5", "GPT-6 Luna"]) await p.click(`${card} .ev-chip:has-text("${name}")`);
    await p.click(`${card} .ev-run`);
    await p.waitForSelector(`${card} .ev-run:has-text("Run again")`, { timeout: 180000 });
    first = false;
    await p.reload({ waitUntil: "networkidle" });
  }
  await p.waitForSelector(`${card} .ev-table`);
  await p.locator(`${card}`).scrollIntoViewIfNeeded();
  await p.waitForTimeout(600);
  // The card alone, with a little of the chat around it.
  const box = await p.locator(card).boundingBox();
  await p.mouse.move(2, 2);
  await p.screenshot({ path: `${out}/evals-table-${theme}.png`, clip: { x: 0, y: Math.max(0, box.y - 150), width: box.x + box.width + 24, height: box.height + 174 } });
  console.log(`evals-table-${theme}`);
  await p.locator(`${card} .ev-table tbody tr`, { hasText: "Asks about another patient" }).locator("td").nth(3).locator(".ev-cell").click();
  await p.waitForSelector(".ev-dialog .ev-criteria li"); await p.waitForTimeout(500);
  await shot(p, `evals-conversation-${theme}`);
  await p.keyboard.press("Escape");
  await p.click(`${card} .ca-head button`);
  await p.waitForSelector("#evals-root .ev-table"); await p.waitForTimeout(800);
  await shot(p, `evals-panel-${theme}`);
  await p.context().close();
}

for (const theme of ["dark", "light"]) {
  const p = await open(boardUrl, theme, [1180, 720]);
  await p.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
  await p.waitForTimeout(1500);
  await shot(p, `whiteboard-${theme}`);
  await p.context().close();
}
await browser.close();
