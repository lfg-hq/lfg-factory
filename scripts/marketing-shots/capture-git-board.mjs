/**
 * The ticket board (the Jira-style tickets page) and the Git tab's branch map, light and dark at 2x,
 * from a running LFG with the demo project seeded (see README.md). The scratch app has no repository,
 * so the Git tab is served the Ledgerly branches in git-fixture.mjs.
 *   node scripts/marketing-shots/capture-git-board.mjs <cookie-jar> <out-dir> <project-id> <conversation-id> [scene...]
 */
import { chromium } from "playwright-core";
import { readFileSync, mkdirSync } from "node:fs";
import { GIT_FIXTURE } from "./git-fixture.mjs";

const [, , jar, out, projectId, conversationId, ...only] = process.argv;
const BASE = process.env.BASE_URL || "http://localhost:8040";
const fields = readFileSync(jar, "utf8").split("\n").find((l) => l.includes("session_token")).split("\t");
const cookie = { name: fields[5], value: fields[6], domain: new URL(BASE).hostname, path: "/" };
mkdirSync(out, { recursive: true });
const settle = (p, ms = 1200) => p.waitForLoadState("networkidle").catch(() => {}).then(() => p.waitForTimeout(ms));

const SCENES = {
  "ticket-board": {
    path: `/projects/${projectId}/tickets`, size: [1600, 1000],
    async act(p) {
      // Keep the columns a ticket moves through; the empty Failed column and Archive add nothing here.
      await p.addStyleTag({ content: '.kanban-column[data-stage-name="Failed / Blocked"],.kanban-column[data-stage-name="Archive"]{display:none!important}' });
      await settle(p, 600);
    },
  },
  "git-branches": {
    path: `/chat/project/${projectId}/conversation/${conversationId}`, size: [1600, 1000], panel: 1040,
    async act(p) {
      await p.click("#ws-tickets"); await settle(p, 800);
      await p.evaluate(() => window.switchTab("git"));
      await p.waitForSelector(".git-status-map", { timeout: 8000 }); await settle(p, 900);
      // Open the refunds epic and the customer portal epic; leave the empty one closed.
      await p.evaluate(() => document.querySelectorAll("details.git-epic-tree").forEach((d, i) => { d.open = i < 2; }));
      await settle(p, 600);
    },
  },
  "git-tree": {
    path: `/chat/project/${projectId}/conversation/${conversationId}`, size: [1600, 1000], panel: 1040,
    async act(p) {
      await p.click("#ws-tickets"); await settle(p, 800);
      await p.evaluate(() => window.switchTab("git"));
      await p.waitForSelector(".git-status-map", { timeout: 8000 }); await settle(p, 900);
      await p.locator(".git-advanced summary").first().click(); await p.waitForSelector(".git-graph-viewport", { timeout: 8000 });
      await p.locator(".git-advanced").first().evaluate((n) => n.scrollIntoView({ block: "start" }));
      await settle(p, 900);
    },
  },
};

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
for (const [name, scene] of Object.entries(SCENES)) {
  if (only.length && !only.includes(name)) continue;
  for (const theme of ["light", "dark"]) {
    const [w, h] = scene.size;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    await ctx.addCookies([cookie]);
    await ctx.addInitScript(({ theme, panel }) => {
      localStorage.setItem("lfg-theme", theme);
      localStorage.setItem("sidebar_collapsed", "true");
      localStorage.setItem("sidebarMinimized", "true");
      if (panel) localStorage.setItem("artifacts_width", String(panel));
    }, { theme, panel: scene.panel });
    await ctx.route("**/api/projects/*/git/branches", (r) => r.fulfill({ json: GIT_FIXTURE }));
    const p = await ctx.newPage();
    p.on("pageerror", (e) => console.log(`  [${name}/${theme}] page error: ${e.message}`));
    await p.goto(BASE + scene.path, { waitUntil: "networkidle" }).catch(() => {});
    await settle(p);
    if (scene.act) await scene.act(p).catch((e) => console.log(`  [${name}/${theme}] ${e.message.split("\n")[0]}`));
    await p.mouse.move(w - 2, h - 2);
    await p.evaluate(() => document.activeElement?.blur?.());
    await p.screenshot({ path: `${out}/${name}-${theme}.png` });
    console.log(`${name}-${theme}.png`);
    await ctx.close();
  }
}
await browser.close();
