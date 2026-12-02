/**
 * Capture the marketing screenshots from a running LFG with the demo project seeded
 * (see README.md). Every scene is taken in light and dark at 2x:
 *   node scripts/marketing-shots/capture.mjs <cookie-jar> <out-dir> <project-id> <conversation-id> [scene...]
 * Writes <scene>-light.png and <scene>-dark.png.
 */
import { chromium } from "playwright-core";
import { readFileSync, mkdirSync } from "node:fs";

const [, , jar, out, projectId, conversationId, ...only] = process.argv;
const BASE = process.env.BASE_URL || "http://localhost:8040";
const fields = readFileSync(jar, "utf8").split("\n").find((l) => l.includes("session_token")).split("\t");
const cookie = { name: fields[5], value: fields[6], domain: new URL(BASE).hostname, path: "/" };
const CHAT = `/chat/project/${projectId}/conversation/${conversationId}`;
mkdirSync(out, { recursive: true });

const settle = (p, ms = 1200) => p.waitForLoadState("networkidle").catch(() => {}).then(() => p.waitForTimeout(ms));

// Each scene: where to go, and what to click once there.
const SCENES = {
  "home": { path: `/projects/${projectId}`, size: [1600, 1000] },
  "chat-prd": {
    path: CHAT, panel: 880, sidebar: "collapsed", size: [1600, 1000],
    async act(p) {
      await p.click("#ws-docs"); await settle(p);
      await p.locator('[data-file-id] .file-name', { hasText: "requirements" }).first().click(); await settle(p, 1800);
    },
  },
  "chat-tickets": {
    path: CHAT, panel: 880, sidebar: "collapsed", size: [1600, 1000],
    async act(p) {
      await p.click("#ws-tickets"); await settle(p, 1800);
    },
  },
  "tech-analysis": {
    path: CHAT, panel: 960, sidebar: "collapsed", size: [1600, 1000],
    async act(p) {
      await p.click("#ws-docs"); await settle(p);
      await p.locator('[data-file-id] .file-name', { hasText: "technical analysis" }).first().click(); await settle(p, 2500);
      await p.locator("text=Key flows").first().scrollIntoViewIfNeeded().catch(() => {});
      await settle(p, 1500);
    },
  },
  "key-flows": {
    path: CHAT, panel: 1080, sidebar: "collapsed", size: [1600, 1000],
    async act(p) {
      await p.click("#ws-docs"); await settle(p);
      await p.locator('[data-file-id] .file-name', { hasText: "technical analysis" }).first().click(); await settle(p, 2500);
      // Bring the sequence diagram to the top of the document pane.
      await p.locator("svg[id^=mermaid], .mermaid svg, svg[aria-roledescription=sequence]").first().evaluate((el) => el.scrollIntoView({ block: "center" })).catch(() => {});
      await settle(p, 1500);
    },
  },
  "ticket-detail": {
    path: CHAT, panel: 880, sidebar: "collapsed", size: [1600, 1000],
    async act(p) {
      await p.click("#ws-tickets"); await settle(p, 1500);
      await p.locator("text=Refund drawer on the invoices page").first().click(); await settle(p, 2000);
      await p.locator("button, a", { hasText: /^\s*Actions\s*$/ }).first().click().catch(() => {}); await settle(p, 2000);
    },
  },
  "preview-tab": {
    path: CHAT, panel: 1000, sidebar: "collapsed", size: [1600, 1000],
    async act(p) { await p.click("#ws-preview"); await settle(p, 2000); },
  },
};

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
for (const [name, scene] of Object.entries(SCENES)) {
  if (only.length && !only.includes(name)) continue;
  for (const theme of ["light", "dark"]) {
    const [w, h] = scene.size || [1440, 900];
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    await ctx.addCookies([cookie]);
    await ctx.addInitScript(({ theme, panel, sidebar, projectId }) => {
      localStorage.setItem("lfg-theme", theme);
      localStorage.setItem("lfgTicketGroupBy:" + projectId, "epic");
      localStorage.setItem("sidebar_collapsed", sidebar === "collapsed" ? "true" : "false");
      if (panel) localStorage.setItem("artifacts_width", String(panel));
      localStorage.setItem("sidebarMinimized", sidebar === "collapsed" ? "true" : "false");
    }, { theme, panel: scene.panel, sidebar: scene.sidebar, projectId });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => console.log(`  [${name}/${theme}] page error: ${e.message}`));
    await p.goto(BASE + scene.path, { waitUntil: "networkidle" }).catch(() => {});
    await settle(p);
    if (scene.act) await scene.act(p).catch((e) => console.log(`  [${name}/${theme}] ${e.message.split("\n")[0]}`));
    // No hover states, focus rings or blinking carets in a marketing shot.
    await p.mouse.move(w - 2, h - 2);
    await p.evaluate(() => document.activeElement?.blur?.());
    await p.screenshot({ path: `${out}/${name}-${theme}.png` });
    console.log(`${name}-${theme}.png`);
    await ctx.close();
  }
}
await browser.close();
