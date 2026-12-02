import { html, raw } from "hono/html";

/**
 * Product screenshots on the marketing site.
 *
 * Every screen is captured from the real app in light and dark (scripts/marketing-shots),
 * so a frame shows the one that matches the site's theme. Frames can be laid out alone,
 * as a stack of cards that fan out and cycle, or as a carousel with named tabs.
 */

const A = "/public/images/screenshots/app";
const S = "/public/images/screenshots";

/** `body` replaces the plain app window, for a screen that is interactive on the site. */
export type Shot = { light: string; dark: string; label: string; alt: string; tab?: string; body?: unknown; stage?: string };

/** One captured screen, by scene name, in both themes. */
export const appShot = (scene: string, label: string, alt: string, tab?: string): Shot => ({
  light: `${A}/${scene}-light.webp`, dark: `${A}/${scene}-dark.webp`, label, alt, tab,
});

/** A screen that only exists in one theme. */
export const singleShot = (src: string, label: string, alt: string, tab?: string): Shot => ({ light: src, dark: src, label, alt, tab });

/** The product's screens, named for what they show. */
export const SHOTS = {
  prd: appShot("chat-prd", "ledgerly / requirements", "The project chat beside a PRD in LFG: problem, goal, who it's for and acceptance criteria", "PRD"),
  analysis: appShot("tech-analysis", "ledgerly / technical analysis", "An LFG technical analysis: key decisions in plain language", "Technical analysis"),
  flows: appShot("key-flows", "ledgerly / key flows", "A key flow drawn as a sequence diagram in the technical analysis", "Key flows"),
  tickets: appShot("chat-tickets", "ledgerly / tickets", "Fourteen tickets grouped by epic, each epic on its own branch, with status and priority", "Tickets"),
  execution: appShot("ticket-detail", "ledgerly / LED-7 · actions", "A ticket's build in LFG: the agent reads the code, writes the change and tests, runs them, commits and reports", "Agent at work"),
  ticketsPanel: appShot("tickets-panel", "ledgerly / tickets", "Tickets grouped by epic: each epic on its own branch, with its status, and every ticket's priority", "Tickets"),
  actions: appShot("ticket-actions", "ledgerly / LED-7 · actions", "LED-7's build: the agent reads the analysis and code, writes the drawer and its tests, runs them, commits, pushes and reports", "Agent at work"),
  home: appShot("home", "ledgerly / home", "A project's home in LFG: what needs you, what's building and how each epic is going", "Project home"),
  evals: appShot("evals-table", "ledgerly / chat · evals", "Eight scenarios run against three models, with pass or fail per scenario, pass rate, reply time and tokens", "Results"),
  evalChat: appShot("evals-conversation", "why a model failed", "One eval conversation: the simulated caller asks for another patient's appointment and the model gives it away", "A failed conversation"),
  evalPanel: appShot("evals-panel", "ledgerly / evals", "The Evals panel next to the chat: the results, every scenario and the agent's instructions", "Evals panel"),
  board: appShot("whiteboard", "invoicing / whiteboard", "A live whiteboard: sticky notes, a decision and a comment thread, with the agent's tools", "Whiteboard"),
  boardAgent: singleShot(`${S}/lfg-whiteboard-agent.webp`, "invoicing / whiteboard", "Asked to sketch a login screen, the agent draws the sign-in and invoices screens with the flow between them", "Agent sketches"),
  boardDrawing: singleShot(`${S}/lfg-whiteboard-drawing.webp`, "the agent draws, too", "An illustration drawn by the board agent from shapes people can edit", "Agent draws"),
  preview: appShot("preview-app", "led-7.preview.lfg.run", "Ledgerly running in LFG's live preview after LED-7: the invoices page with the new refund drawer open", "Live preview"),
  previewPhone: appShot("preview-phone", "led-7.preview.lfg.run", "The same preview at phone width: the refund drawer as a bottom sheet"),
  ticketBoard: appShot("ticket-board", "ledgerly / tickets · board", "The tickets board: Backlog, Todo, In Progress, In Review and Done, one card per ticket with its key and priority", "Board"),
  git: appShot("git-branches", "ledgerly / chat · git", "The Git tab: each epic on its own branch, each ticket on a branch under it, whether it is in main yet, and the open pull request", "Git branches"),
  previewMain: appShot("preview-app-main", "main.preview.lfg.run", "Ledgerly on the main branch, before the refunds epic: the invoices page with no refunds"),
  previewLed3: appShot("preview-app-led-3", "led-3.preview.lfg.run", "Ledgerly's customer portal on LED-3's branch: an invoice's detail with a Download PDF button"),
  previewLed8: appShot("preview-app-led-8", "led-8.preview.lfg.run", "Ledgerly on LED-8's branch: the finance manager's view of a refund waiting for approval, with Approve and Decline"),
  design: singleShot(`${S}/lfg-design-preview.webp`, "ledgerly / chat · design", "A design preview of a refund drawer, drawn inside the app's real sidebar and invoices page", "Design preview"),
} satisfies Record<string, Shot>;

const img = (s: Shot, eager = false) => s.light === s.dark
  ? html`<img src="${s.light}" alt="${s.alt}" ${eager ? "" : raw('loading="lazy"')} />`
  : html`<img src="${s.light}" alt="${s.alt}" ${eager ? "" : raw('loading="lazy"')} class="appwin-light" /><img src="${s.dark}" alt="" aria-hidden="true" loading="lazy" class="appwin-dark" />`;

/** A screen in an app window: title bar, soft glow, matching theme. */
export const appWindow = (s: Shot, opts: { eager?: boolean; class?: string } = {}) => html`
  <figure class="appwin ${opts.class ?? ""}">
    <div class="appwin-bar">
      <span class="appwin-dot" style="background:#ff5f57"></span><span class="appwin-dot" style="background:#febc2e"></span><span class="appwin-dot" style="background:#28c840"></span>
      <span class="appwin-url"><i data-lucide="lock" class="w-3 h-3"></i>${s.label.includes(".") ? s.label : `lfg.run / ${s.label}`}</span>
    </div>
    <div class="appwin-body">${img(s, opts.eager)}</div>
  </figure>`;

const themed = (s: Shot, cls = "") => html`<img src="${s.light}" alt="${s.alt}" loading="lazy" class="appwin-light ${cls}" /><img src="${s.dark}" alt="" aria-hidden="true" loading="lazy" class="appwin-dark ${cls}" />`;

/**
 * The live preview, presented as it is used: the change running at its own preview URL with
 * device widths a click away, the same build on a phone, and the QA evidence on the ticket.
 */
export const livePreview = () => html`
  <figure class="lp showcase-glow">
    <div class="appwin lp-win">
      <div class="appwin-bar">
        <span class="appwin-dot" style="background:#ff5f57"></span><span class="appwin-dot" style="background:#febc2e"></span><span class="appwin-dot" style="background:#28c840"></span>
        <span class="appwin-url"><span class="lp-live"></span>led-7.preview.lfg.run</span>
        <span class="lp-devices" aria-hidden="true">
          <span class="on"><i data-lucide="monitor" class="w-3.5 h-3.5"></i></span><span><i data-lucide="tablet" class="w-3.5 h-3.5"></i></span><span><i data-lucide="smartphone" class="w-3.5 h-3.5"></i></span><span><i data-lucide="link" class="w-3.5 h-3.5"></i></span>
        </span>
      </div>
      <div class="appwin-body">${themed(SHOTS.preview)}</div>
    </div>
    <div class="lp-phone" aria-hidden="true"><div class="lp-notch"></div>${themed(SHOTS.previewPhone)}</div>
    <div class="lp-qa">
      <div class="lp-qa-head"><span class="font-mono text-[11px] text-slate-500">LED-7 · Refund drawer</span><span class="lp-pass"><i data-lucide="check" class="w-3 h-3"></i>QA passed</span></div>
      <ul>
        <li><i data-lucide="flask-conical" class="w-4 h-4"></i><span><b>9 new tests</b> fail on main, pass on the branch</span></li>
        <li><i data-lucide="video" class="w-4 h-4"></i><span><b>Walkthrough</b> recorded in a real browser</span></li>
        <li><i data-lucide="list-checks" class="w-4 h-4"></i><span><b>2 of 2</b> acceptance criteria met</span></li>
      </ul>
    </div>
  </figure>`;

/**
 * The live preview with its branch picker, as in the Preview tab: choose the default branch or
 * any ticket's branch and see that build of the app running at its own URL.
 */
const BRANCHES: Array<{ branch: string; name: string; url: string; status: string; tone: "ok" | "review" | "base"; shot: () => Shot }> = [
  { branch: "main", name: "Default branch", url: "main.preview.lfg.run", status: "Default", tone: "base", shot: () => SHOTS.previewMain },
  { branch: "feature/led-3", name: "LED-3 · Invoice detail with PDF download", url: "led-3.preview.lfg.run", status: "In review", tone: "review", shot: () => SHOTS.previewLed3 },
  { branch: "feature/led-7", name: "LED-7 · Refund drawer on the invoices page", url: "led-7.preview.lfg.run", status: "QA passed", tone: "ok", shot: () => SHOTS.preview },
  { branch: "feature/led-8", name: "LED-8 · Approver notification and one-click approve", url: "led-8.preview.lfg.run", status: "In review", tone: "review", shot: () => SHOTS.previewLed8 },
];
export const branchPreview = (opts: { start?: number } = {}): Shot => {
  const start = opts.start ?? 2, cur = BRANCHES[start]!;
  return {
    ...SHOTS.preview, tab: "Live preview",
    body: html`
  <figure class="appwin bp" data-bp>
    <div class="appwin-bar">
      <span class="appwin-dot" style="background:#ff5f57"></span><span class="appwin-dot" style="background:#febc2e"></span><span class="appwin-dot" style="background:#28c840"></span>
      <span class="appwin-url"><span class="lp-live"></span><span data-bp-url>${cur.url}</span></span>
    </div>
    <div class="bp-bar">
      <span class="bp-label">Preview</span>
      <div class="bp-pick">
        <button type="button" class="bp-btn" data-bp-toggle aria-haspopup="listbox" aria-expanded="false" aria-label="Choose which branch to preview">
          <i data-lucide="git-branch" class="w-3.5 h-3.5 shrink-0"></i><span class="bp-branch" data-bp-branch>${cur.branch}</span><span class="bp-name" data-bp-name>${cur.name}</span><i data-lucide="chevron-down" class="w-3.5 h-3.5 shrink-0 bp-chev"></i>
        </button>
        <ul class="bp-menu" role="listbox" aria-label="Branches with a preview">
          ${BRANCHES.map((b, i) => html`<li><button type="button" role="option" class="bp-opt" data-bp-opt="${i}" data-url="${b.url}" data-branch="${b.branch}" data-name="${b.name}" data-status="${b.status}" data-tone="${b.tone}" aria-selected="${i === start ? "true" : "false"}">
            <span class="bp-opt-main"><span class="bp-opt-branch">${b.branch}</span><span class="bp-opt-name">${b.name}</span></span><span class="bp-tag bp-${b.tone}">${b.status}</span></button></li>`)}
        </ul>
      </div>
      <span class="bp-run"><span class="lp-live"></span>Running</span>
      <span class="bp-tag bp-${cur.tone} bp-cur" data-bp-status>${cur.status}</span>
    </div>
    <div class="appwin-body bp-body">
      ${BRANCHES.map((b, i) => html`<div class="bp-view" data-bp-view="${i}" ${i === start ? "" : raw('aria-hidden="true"')}>${themed(b.shot())}</div>`)}
    </div>
  </figure>`,
  };
};

/**
 * Several screens, one in front. "stack" piles them like cards, the next ones peeking out
 * behind, and fans them out on hover; "carousel" slides between them. Both have named tabs,
 * advance on their own until someone interacts, and stop for reduced motion.
 */
export const showcase = (shots: Shot[], opts: { mode?: "stack" | "carousel"; eager?: boolean; interval?: number; glow?: boolean; start?: number; flat?: boolean; stages?: string[] } = {}) => {
  const mode = opts.mode ?? "stack";
  const n = shots.length, start = opts.start ?? 0;
  const pos = (i: number) => (i - start + n) % n;
  return html`
  <div class="showcase showcase-${mode} ${opts.flat ? "showcase-flat" : ""} ${opts.glow === false || opts.flat ? "" : "showcase-glow"}" data-showcase="${mode}" data-interval="${opts.interval ?? 5200}" data-start="${start}">
    <div class="showcase-tabs ${opts.stages ? "showcase-staged" : ""}" role="tablist">
      ${opts.stages
        // Grouped under the stage each screen belongs to, numbered by stage.
        ? opts.stages.map((stage, si) => {
            const items = shots.map((s, i) => [s, i] as const).filter(([s]) => s.stage === stage);
            return items.length ? html`<div class="showcase-group"><span class="showcase-stage"><span class="showcase-stage-n">0${si + 1}</span>${stage}</span><div class="showcase-group-tabs">${items.map(([s, i]) => tabButton(s, i, i === start, false))}</div></div>` : "";
          })
        : shots.map((s, i) => tabButton(s, i, i === start, true))}
      ${mode === "carousel" && !opts.flat ? html`<span class="showcase-arrows"><button type="button" data-showcase-prev aria-label="Previous screen"><i data-lucide="chevron-left" class="w-4 h-4"></i></button><button type="button" data-showcase-next aria-label="Next screen"><i data-lucide="chevron-right" class="w-4 h-4"></i></button></span>` : ""}
    </div>
    <div class="showcase-deck">
      ${shots.map((s, i) => html`<div class="showcase-card" data-showcase-card="${i}" data-pos="${pos(i)}" ${pos(i) ? raw('aria-hidden="true"') : ""}>${s.body ?? appWindow(s, { eager: opts.eager && i === start })}</div>`)}
    </div>
  </div>`;
};

const tabButton = (s: Shot, i: number, on: boolean, numbered: boolean) => html`<button type="button" role="tab" class="showcase-tab" data-showcase-tab="${i}" aria-selected="${on ? "true" : "false"}">${numbered ? html`<span class="showcase-tab-n">${i + 1}</span>` : ""}${s.tab ?? s.label}<span class="showcase-tab-bar"></span></button>`;

/** Styles and behaviour for the above; SiteHead includes them on every page. */
export const AppShotAssets = () => html`
<style>
  .appwin { margin:0; position:relative; border-radius:16px; overflow:hidden; background:#fff;
    border:1px solid rgba(15,23,42,.08);
    box-shadow:0 1px 0 rgba(255,255,255,.6) inset, 0 2px 4px rgba(15,23,42,.04), 0 24px 48px -20px rgba(15,23,42,.28), 0 60px 90px -50px rgba(79,70,229,.35); }
  .appwin-bar { display:flex; align-items:center; gap:7px; padding:10px 14px; background:linear-gradient(#fbfcfe,#f3f5f9); border-bottom:1px solid rgba(15,23,42,.07); }
  .appwin-dot { width:10px; height:10px; border-radius:50%; box-shadow:inset 0 0 0 .5px rgba(0,0,0,.12); }
  .appwin-url { margin:0 auto; transform:translateX(-18px); display:inline-flex; align-items:center; gap:6px; max-width:70%; overflow:hidden; white-space:nowrap; text-overflow:ellipsis;
    font:500 11.5px/1 ui-monospace,SFMono-Regular,Menlo,monospace; color:#64748b; background:#fff; border:1px solid rgba(15,23,42,.07); border-radius:7px; padding:5px 12px; }
  .appwin-body { position:relative; background:#fff; }
  .appwin-body img { display:block; width:100%; height:auto; }
  .appwin-body img.appwin-dark { display:none; }
  html.dark .appwin { background:#0f1115; border-color:rgba(255,255,255,.09);
    box-shadow:0 0 0 1px rgba(0,0,0,.4), 0 24px 48px -20px rgba(0,0,0,.7), 0 60px 100px -50px rgba(99,102,241,.45); }
  html.dark .appwin-bar { background:linear-gradient(#1a1d24,#15181e); border-bottom-color:rgba(255,255,255,.06); }
  html.dark .appwin-url { background:#0f1115; border-color:rgba(255,255,255,.07); color:#8b949e; }
  html.dark .appwin-body { background:#0f1115; }
  html.dark .appwin-body img.appwin-light { display:none; }
  html.dark .appwin-body img.appwin-dark { display:block; }

  .showcase { position:relative; min-width:0; }
  .showcase-glow::before { content:""; position:absolute; inset:12% 6% -4% 6%; border-radius:40px; pointer-events:none;
    background:radial-gradient(60% 60% at 30% 30%, rgba(99,102,241,.28), transparent 70%), radial-gradient(50% 50% at 75% 70%, rgba(236,72,153,.18), transparent 70%); filter:blur(40px); z-index:0; }
  html.dark .showcase-glow::before { opacity:.7; }
  .showcase-tabs { position:relative; z-index:5; display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-bottom:18px; }
  .showcase-tab { position:relative; overflow:hidden; display:inline-flex; align-items:center; gap:7px; padding:7px 13px; border-radius:999px;
    font-size:12.5px; font-weight:600; line-height:1; color:#475569; background:rgba(255,255,255,.7); border:1px solid rgba(15,23,42,.08); backdrop-filter:blur(6px); cursor:pointer; transition:all .2s; }
  .showcase-tab:hover { color:#0f172a; border-color:rgba(99,102,241,.35); }
  .showcase-tab[aria-selected="true"] { color:#fff; background:#0f172a; border-color:#0f172a; box-shadow:0 6px 16px -8px rgba(15,23,42,.6); }
  .showcase-tab-n { font:600 10.5px/1 ui-monospace,monospace; opacity:.55; }
  .showcase-tab-bar { position:absolute; left:0; bottom:0; height:2px; width:100%; background:#818cf8; transform-origin:left; transform:scaleX(0); }
  html.dark .showcase-tab { color:#9ca3af; background:rgba(22,27,34,.8); border-color:rgba(255,255,255,.08); }
  html.dark .showcase-tab:hover { color:#e6edf3; }
  html.dark .showcase-tab[aria-selected="true"] { color:#0d1117; background:#e6edf3; border-color:#e6edf3; }
  .showcase-arrows { margin-left:auto; display:inline-flex; gap:4px; }
  .showcase-arrows button { width:32px; height:32px; border-radius:999px; display:inline-flex; align-items:center; justify-content:center; color:#475569; background:rgba(255,255,255,.7); border:1px solid rgba(15,23,42,.08); cursor:pointer; }
  .showcase-arrows button:hover { color:#0f172a; border-color:rgba(99,102,241,.35); }
  html.dark .showcase-arrows button { color:#9ca3af; background:rgba(22,27,34,.8); border-color:rgba(255,255,255,.08); }

  .showcase-deck { position:relative; z-index:1; display:grid; grid-template-columns:minmax(0,1fr); }
  .showcase-card { grid-area:1/1; min-width:0; align-self:start; transition:transform .7s cubic-bezier(.2,.8,.2,1), opacity .6s, filter .6s; will-change:transform; }
  .showcase-card .appwin-body { max-height:min(72vh,720px); overflow:hidden; }

  .showcase-stack .showcase-deck { padding-top:44px; }
  .showcase-stack .showcase-card { transform-origin:50% 0; }
  .showcase-stack .showcase-card[data-pos="0"] { z-index:4; transform:none; }
  .showcase-stack .showcase-card[data-pos="1"] { z-index:3; transform:translateY(-22px) scale(.95); filter:saturate(.85) brightness(.97); }
  .showcase-stack .showcase-card[data-pos="2"] { z-index:2; transform:translateY(-44px) scale(.90); filter:saturate(.7) brightness(.94); opacity:.92; }
  .showcase-stack .showcase-card:not([data-pos="0"]):not([data-pos="1"]):not([data-pos="2"]) { z-index:1; transform:translateY(-56px) scale(.86); opacity:0; }
  .showcase-stack .showcase-card:not([data-pos="0"]) { cursor:pointer; }
  @media (min-width:1024px) and (hover:hover) {
    .showcase-stack:hover .showcase-card[data-pos="1"] { transform:translate(3%,-34px) scale(.95) rotate(1.2deg); }
    .showcase-stack:hover .showcase-card[data-pos="2"] { transform:translate(6%,-64px) scale(.90) rotate(2.4deg); }
  }
  html.dark .showcase-stack .showcase-card[data-pos="1"] { filter:brightness(.82); }
  html.dark .showcase-stack .showcase-card[data-pos="2"] { filter:brightness(.68); }

  .showcase-carousel .showcase-deck { overflow:hidden; padding:0 2px 70px; margin-bottom:-70px; }
  .showcase-carousel .showcase-card { opacity:0; transform:translateX(6%) scale(.98); pointer-events:none; }
  .showcase-carousel .showcase-card[data-pos="0"] { opacity:1; transform:none; pointer-events:auto; z-index:2; }
  /* branch preview */
  .bp-bar { display:flex; align-items:center; gap:10px; padding:8px 12px; border-bottom:1px solid #E5E7EB; background:#fff; position:relative; z-index:3; font-size:12.5px; }
  .bp-label { font-weight:600; color:#0A0A0A; }
  .bp-pick { position:relative; min-width:0; }
  .bp-btn { display:inline-flex; align-items:center; gap:7px; max-width:100%; padding:6px 10px; border:1px solid #E5E7EB; border-radius:8px; background:#fff; color:#0A0A0A; cursor:pointer; transition:border-color .15s, box-shadow .15s; }
  .bp-btn:hover, .bp-btn[aria-expanded="true"] { border-color:#A1A1AA; box-shadow:0 0 0 3px rgba(10,10,10,.05); }
  .bp-branch { font:600 12px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace; white-space:nowrap; }
  .bp-name { color:#52525B; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:340px; }
  .bp-chev { color:#71717A; transition:transform .15s; }
  .bp-btn[aria-expanded="true"] .bp-chev { transform:rotate(180deg); }
  .bp-menu { position:absolute; top:calc(100% + 6px); left:0; width:min(460px,80vw); margin:0; padding:6px; list-style:none; background:#fff; border:1px solid #E5E7EB; border-radius:12px; box-shadow:0 18px 40px -16px rgba(10,10,10,.25); opacity:0; transform:translateY(-4px); pointer-events:none; transition:opacity .15s, transform .15s; }
  .bp-pick.open .bp-menu { opacity:1; transform:none; pointer-events:auto; }
  .bp-opt { width:100%; display:flex; align-items:center; justify-content:space-between; gap:12px; padding:8px 10px; border-radius:8px; text-align:left; background:none; border:0; cursor:pointer; color:#0A0A0A; }
  .bp-opt:hover, .bp-opt[aria-selected="true"] { background:#F4F4F5; }
  .bp-opt-main { display:flex; flex-direction:column; min-width:0; }
  .bp-opt-branch { font:600 12px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace; }
  .bp-opt-name { font-size:12px; color:#52525B; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .bp-tag { flex:none; font-size:11px; font-weight:600; padding:2px 8px; border-radius:999px; white-space:nowrap; }
  .bp-ok { background:#DCFCE7; color:#166534; }
  .bp-review { background:#EDE9FE; color:#5B21B6; }
  .bp-base { background:#F4F4F5; color:#52525B; }
  .bp-run { display:inline-flex; align-items:center; gap:6px; color:#52525B; margin-left:auto; white-space:nowrap; }
  .bp-body { display:grid; }
  .bp-view { grid-area:1/1; opacity:0; transition:opacity .3s ease; }
  .bp-view:not([aria-hidden]) { opacity:1; }
  html.dark .bp-bar { background:#0f1115; border-bottom-color:rgba(255,255,255,.08); }
  html.dark .bp-label, html.dark .bp-btn, html.dark .bp-opt { color:#F4F4F5; }
  html.dark .bp-btn, html.dark .bp-menu { background:#161b22; border-color:rgba(255,255,255,.12); }
  html.dark .bp-name, html.dark .bp-opt-name, html.dark .bp-run { color:#A1A1AA; }
  html.dark .bp-opt:hover, html.dark .bp-opt[aria-selected="true"] { background:rgba(255,255,255,.06); }
  html.dark .bp-ok { background:rgba(34,197,94,.15); color:#4ade80; }
  html.dark .bp-review { background:rgba(139,92,246,.18); color:#c4b5fd; }
  html.dark .bp-base { background:rgba(255,255,255,.08); color:#A1A1AA; }
  @media (max-width: 767px) { .bp-name, .bp-run, .bp-label { display:none; } .bp-bar { gap:8px; } }

  /* staged: tabs grouped under the pipeline stage they belong to */
  .showcase-staged { gap:14px 18px; align-items:flex-end; justify-content:center; }
  .showcase-group { display:flex; flex-direction:column; align-items:center; gap:6px; }
  .showcase-stage { font-size:10.5px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; color:#A1A1AA; transition:color .2s; }
  .showcase-stage-n { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; margin-right:5px; }
  .showcase-group:has([aria-selected="true"]) .showcase-stage { color:#4F46E5; }
  html.dark .showcase-group:has([aria-selected="true"]) .showcase-stage { color:#A5B4FC; }
  .showcase-group-tabs { display:flex; gap:5px; }
  @media (min-width: 1200px) { .showcase-flat .showcase-staged { margin-left:-5rem; margin-right:-5rem; } }
  @media (max-width: 767px) {
    .showcase-flat .showcase-staged { flex-wrap:nowrap; justify-content:flex-start; overflow-x:auto; margin:0 -16px 14px; padding:0 16px 6px; scrollbar-width:none; -webkit-overflow-scrolling:touch; }
    .showcase-flat .showcase-staged::-webkit-scrollbar { display:none; }
    .showcase-group, .showcase-group-tabs { flex:none; }
  }

  /* flat: one window, tabs centred above it, a crossfade between screens, no fan or glow */
  .showcase-flat .showcase-tabs { justify-content:center; }
  .showcase-flat .showcase-card, .showcase-flat .showcase-card[data-dir="back"] { transform:none; transition:opacity .45s ease; }
  .showcase-flat .appwin { border-color:#E5E7EB; box-shadow:0 1px 2px rgba(10,10,10,.04), 0 20px 40px -24px rgba(10,10,10,.18); }
  html.dark .showcase-flat .appwin { border-color:rgba(255,255,255,.1); box-shadow:0 20px 40px -24px rgba(0,0,0,.7); }
  .showcase-carousel .showcase-card[data-dir="back"] { transform:translateX(-6%) scale(.98); }

  .lp { position:relative; margin:0; padding:0 0 56px; }
  .lp-win { position:relative; z-index:1; }
  .lp-live { width:7px; height:7px; border-radius:50%; background:#22c55e; box-shadow:0 0 0 3px rgba(34,197,94,.2); }
  .lp-devices { display:inline-flex; gap:2px; padding:2px; border-radius:8px; background:rgba(15,23,42,.05); color:#64748b; }
  .lp-devices span { width:24px; height:22px; border-radius:6px; display:inline-flex; align-items:center; justify-content:center; }
  .lp-devices span.on { background:#fff; color:#4f46e5; box-shadow:0 1px 2px rgba(15,23,42,.12); }
  html.dark .lp-devices { background:rgba(255,255,255,.06); color:#8b949e; }
  html.dark .lp-devices span.on { background:#0f1115; color:#a5b4fc; }
  .lp-phone { position:absolute; z-index:2; right:-18px; bottom:0; width:21%; padding:7px; border-radius:30px; background:#0b0d12; box-shadow:0 0 0 1px rgba(255,255,255,.08) inset, 0 30px 60px -20px rgba(15,23,42,.55); }
  .lp-phone img { display:block; width:100%; border-radius:23px; }
  .lp-phone img.appwin-dark { display:none; }
  html.dark .lp-phone img.appwin-light { display:none; }
  html.dark .lp-phone img.appwin-dark { display:block; }
  .lp-notch { position:absolute; top:12px; left:50%; transform:translateX(-50%); width:30%; height:9px; border-radius:9px; background:#0b0d12; z-index:1; }
  .lp-qa { position:absolute; z-index:3; left:-18px; bottom:14px; width:min(320px,46%); border-radius:16px; padding:14px 16px; background:rgba(255,255,255,.92); backdrop-filter:blur(10px);
    border:1px solid rgba(15,23,42,.08); box-shadow:0 24px 50px -20px rgba(15,23,42,.35); }
  .lp-qa-head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:10px; }
  .lp-pass { display:inline-flex; align-items:center; gap:4px; font-size:11px; font-weight:700; color:#15803d; background:#dcfce7; border-radius:999px; padding:3px 8px; }
  .lp-qa ul { display:grid; gap:8px; }
  .lp-qa li { display:flex; gap:9px; align-items:flex-start; font-size:13px; line-height:1.35; color:#475569; }
  .lp-qa li svg { color:#4f46e5; flex:none; margin-top:1px; }
  .lp-qa li b { color:#0f172a; font-weight:600; }
  html.dark .lp-qa { background:rgba(22,27,34,.92); border-color:rgba(255,255,255,.08); box-shadow:0 24px 50px -20px rgba(0,0,0,.7); }
  html.dark .lp-qa li { color:#9aa4b2; }
  html.dark .lp-qa li b { color:#e6edf3; }
  html.dark .lp-qa li svg { color:#a5b4fc; }
  html.dark .lp-pass { background:rgba(34,197,94,.15); color:#4ade80; }
  @media (max-width:767px) {
    .lp { padding-bottom:0; }
    .lp-phone { display:none; }
    .lp-qa { position:relative; left:auto; bottom:auto; width:auto; margin:-28px 12px 0; }
    .lp-devices { display:none; }
  }

  @media (max-width:640px) {
    .showcase-tab { padding:6px 10px; font-size:12px; }
    .showcase-stack .showcase-deck { padding-top:30px; }
    .showcase-stack .showcase-card[data-pos="1"] { transform:translateY(-14px) scale(.95); }
    .showcase-stack .showcase-card[data-pos="2"] { transform:translateY(-28px) scale(.90); }
    .appwin-url { font-size:10.5px; transform:none; }
  }
  @media (prefers-reduced-motion: reduce) { .showcase-card { transition:none; } }
</style>
<script>
(function () {
  function setup(root) {
    var cards = root.querySelectorAll('[data-showcase-card]');
    var tabs = root.querySelectorAll('[data-showcase-tab]');
    var n = cards.length, current = 0, timer = null, started = 0, raf = 0, stopped = false;
    var interval = Number(root.getAttribute('data-interval')) || 5200;
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function show(i) {
      var prev = current;
      current = (i + n) % n;
      for (var k = 0; k < n; k++) {
        var pos = (k - current + n) % n;
        cards[k].setAttribute('data-pos', String(pos));
        cards[k].setAttribute('data-dir', k === prev && pos !== 0 ? 'back' : '');
        if (pos === 0) cards[k].removeAttribute('aria-hidden'); else cards[k].setAttribute('aria-hidden', 'true');
      }
      for (var t = 0; t < tabs.length; t++) {
        tabs[t].setAttribute('aria-selected', t === current ? 'true' : 'false');
        tabs[t].querySelector('.showcase-tab-bar').style.transform = 'scaleX(0)';
      }
      // A tab row that scrolls sideways (phones) keeps the current tab in view.
      var row = tabs[current] && tabs[current].closest('.showcase-tabs');
      if (row && row.scrollWidth > row.clientWidth + 1) {
        var left = row.scrollLeft + tabs[current].getBoundingClientRect().left - row.getBoundingClientRect().left - 24;
        row.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
      }
      started = performance.now();
    }
    function tick(now) {
      if (stopped) return;
      var p = Math.min(1, (now - started) / interval);
      var bar = tabs[current] && tabs[current].querySelector('.showcase-tab-bar');
      if (bar) bar.style.transform = 'scaleX(' + p + ')';
      if (p >= 1) show(current + 1);
      raf = requestAnimationFrame(tick);
    }
    function stop() {
      stopped = true; cancelAnimationFrame(raf);
      for (var t = 0; t < tabs.length; t++) tabs[t].querySelector('.showcase-tab-bar').style.transform = 'scaleX(0)';
    }
    for (var t = 0; t < tabs.length; t++) (function (i) { tabs[i].addEventListener('click', function () { stop(); show(i); }); })(t);
    for (var c = 0; c < n; c++) (function (i) { cards[i].addEventListener('click', function () { if (cards[i].getAttribute('data-pos') !== '0') { stop(); show(i); } }); })(c);
    var prevBtn = root.querySelector('[data-showcase-prev]'), nextBtn = root.querySelector('[data-showcase-next]');
    if (prevBtn) prevBtn.addEventListener('click', function () { stop(); show(current - 1); });
    if (nextBtn) nextBtn.addEventListener('click', function () { stop(); show(current + 1); });
    root.addEventListener('showcase:stop', stop);
    show(Number(root.getAttribute('data-start')) || 0);
    if (still || n < 2) return;
    var paused = false;
    root.addEventListener('mouseenter', function () { paused = true; cancelAnimationFrame(raf); });
    root.addEventListener('mouseleave', function () { if (stopped) return; paused = false; started = performance.now(); raf = requestAnimationFrame(tick); });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          cancelAnimationFrame(raf);
          if (e.isIntersecting && !paused && !stopped) { started = performance.now(); raf = requestAnimationFrame(tick); }
        });
      }, { threshold: 0.35 }).observe(root);
    } else { raf = requestAnimationFrame(tick); }
  }
  function setupPicker(fig) {
    var pick = fig.querySelector('.bp-pick'), toggle = fig.querySelector('[data-bp-toggle]');
    var opts = fig.querySelectorAll('[data-bp-opt]'), views = fig.querySelectorAll('[data-bp-view]');
    function open(on) { pick.classList.toggle('open', on); toggle.setAttribute('aria-expanded', on ? 'true' : 'false'); }
    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      fig.dispatchEvent(new CustomEvent('showcase:stop', { bubbles: true }));
      open(!pick.classList.contains('open'));
    });
    opts.forEach(function (o) {
      o.addEventListener('click', function (e) {
        e.stopPropagation();
        var i = o.getAttribute('data-bp-opt');
        opts.forEach(function (x) { x.setAttribute('aria-selected', x === o ? 'true' : 'false'); });
        views.forEach(function (v) { if (v.getAttribute('data-bp-view') === i) v.removeAttribute('aria-hidden'); else v.setAttribute('aria-hidden', 'true'); });
        fig.querySelector('[data-bp-url]').textContent = o.getAttribute('data-url');
        fig.querySelector('[data-bp-branch]').textContent = o.getAttribute('data-branch');
        fig.querySelector('[data-bp-name]').textContent = o.getAttribute('data-name');
        var st = fig.querySelector('[data-bp-status]');
        st.textContent = o.getAttribute('data-status');
        st.className = 'bp-tag bp-cur bp-' + o.getAttribute('data-tone');
        open(false);
      });
    });
    document.addEventListener('click', function (e) { if (!pick.contains(e.target)) open(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') open(false); });
  }
  function init() { document.querySelectorAll('[data-showcase]').forEach(setup); document.querySelectorAll('[data-bp]').forEach(setupPicker); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
</script>`;
