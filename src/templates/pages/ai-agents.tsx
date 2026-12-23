import { html } from "hono/html";
import { SiteHead, SiteNav } from "../components/site.tsx";

/**
 * /ai-agents/ — the marketing page for LFG Agents (the general-purpose agents,
 * not the coding agents on /agent/, and not the app's own /agents list).
 *
 * Every claim maps to code: chat drafts the name, instructions and workflow
 * (proposeAgentConfig + updateWorkflow in src/ai/prompts/agent.ts); the
 * Workflow tab is public/js/agent-workflow.js; tools, Data Room, secrets,
 * memory, schedules, webhooks and runs are in agent_architecture.md; models
 * come from available-models.ts / subscription-execution.ts (API keys, or a
 * personal ChatGPT subscription where the team allows it).
 *
 * The canvas visual mirrors the real Workflow tab (same block types, colours
 * and the SDR template from agent-workflow.js) in plain HTML/CSS, no script.
 */

type BlockType = "trigger" | "research" | "read" | "contacts" | "app" | "ai" | "condition" | "approval" | "wait" | "output";

// Same labels and colours as TYPES in public/js/agent-workflow.js; lucide icons stand in for Font Awesome.
const BLOCKS: Record<BlockType, { label: string; icon: string; color: string; hint: string }> = {
  trigger:   { label: "Trigger",         icon: "zap",           color: "#f59e0b", hint: "How a run starts: by hand, on a schedule or by webhook." },
  research:  { label: "Web research",    icon: "globe",         color: "#3b82f6", hint: "Search the web and read the pages that matter." },
  read:      { label: "Read docs/links", icon: "file-text",     color: "#06b6d4", hint: "Files in the Data Room, documents or any URL." },
  contacts:  { label: "Contacts",        icon: "book-user",     color: "#8b5cf6", hint: "Find or pull people and companies." },
  app:       { label: "App action",      icon: "plug",          color: "#10b981", hint: "Do something in a connected app." },
  ai:        { label: "AI step",         icon: "wand-sparkles", color: "#ec4899", hint: "Think, write, score or summarise." },
  condition: { label: "Condition",       icon: "git-branch",    color: "#eab308", hint: "Branch on a check, with labelled exits." },
  approval:  { label: "Approval",        icon: "user-check",    color: "#f97316", hint: "Pause until a person says yes." },
  wait:      { label: "Wait",            icon: "hourglass",     color: "#64748b", hint: "Leave time before the next step." },
  output:    { label: "Output",          icon: "send",          color: "#22c55e", hint: "Deliver the result where your team works." },
};

type Step = { type: BlockType; title: string; chip?: string; edge?: string };

// The SDR template from agent-workflow.js, step for step.
const SDR: Step[] = [
  { type: "trigger", title: "Every weekday at 9am" },
  { type: "contacts", title: "Find 20 new leads matching our ICP", chip: "APOLLO" },
  { type: "research", title: "Research each company" },
  { type: "ai", title: "Draft a personal first email" },
  { type: "approval", title: "Approve the emails" },
  { type: "app", title: "Send from Gmail", chip: "GMAIL", edge: "approved" },
  { type: "output", title: "Log contacts and emails in the CRM", chip: "HUBSPOT" },
];

const node = (s: Step) => {
  const b = BLOCKS[s.type];
  return html`<div class="wf-n" style="--c:${b.color}">
      <div class="wf-n-type"><i data-lucide="${b.icon}" class="w-3 h-3"></i>${b.label}</div>
      <div class="wf-n-title">${s.title}</div>
      ${s.chip ? html`<div class="mt-1"><span class="wf-n-chip">${s.chip}</span></div>` : ""}
      <span class="wf-n-port in"></span><span class="wf-n-port out"></span>
    </div>`;
};

const canvas = (steps: Step[]) => html`
  <div class="wf-canvas">
    <div class="wf-col">
      ${steps.map((s, i) => html`
        ${i > 0 ? html`<div class="wf-link${s.edge ? " wf-link-tall" : ""}">${s.edge ? html`<span class="wf-link-label">${s.edge}</span>` : ""}</div>` : ""}
        <div class="wf-step" style="animation-delay:${0.15 + i * 0.12}s">${node(s)}</div>`)}
    </div>
  </div>`;

const SDR_PROMPT = "I want an SDR agent that finds leads, researches each company, drafts a personal email, waits for my approval, sends from Gmail and logs everything in HubSpot.";

/** The hero: the agent's chat beside its Workflow tab, as in the product. */
const agentWindow = () => html`
  <div class="shot">
    <div class="shot-bar">
      <span class="shot-dot bg-red-300"></span><span class="shot-dot bg-amber-300"></span><span class="shot-dot bg-emerald-300"></span>
      <span class="ml-3 text-xs font-medium text-slate-500">SDR Agent</span>
    </div>
    <div class="grid md:grid-cols-5">
      <div class="md:col-span-2 p-4 sm:p-5 border-b md:border-b-0 md:border-r border-slate-100 flex flex-col gap-3 text-[13px] leading-relaxed">
        <div class="self-end max-w-[92%] rounded-2xl rounded-br-md bg-slate-900 text-white px-3.5 py-2.5 chat-user">${SDR_PROMPT}</div>
        <div class="flex items-center gap-1.5 text-[11px] text-slate-500"><i data-lucide="check" class="w-3 h-3 text-emerald-500"></i>Named the agent and saved its instructions</div>
        <div class="flex items-center gap-1.5 text-[11px] text-slate-500"><i data-lucide="check" class="w-3 h-3 text-emerald-500"></i>Drafted the workflow</div>
        <div class="max-w-[95%] rounded-2xl rounded-bl-md bg-slate-100 text-slate-700 px-3.5 py-2.5">
          I've drafted a seven-step workflow on the <b>Workflow</b> tab. It finds leads in Apollo each weekday morning, researches each company, drafts the emails and stops for your approval before anything is sent.
          <span class="block mt-2">Two questions so I can tune it: who is your ideal customer, and which inbox should the emails come from?</span>
        </div>
      </div>
      <div class="md:col-span-3 min-w-0">
        <div class="flex items-center gap-4 px-4 pt-3 text-xs font-medium text-slate-500 border-b border-slate-100 overflow-hidden whitespace-nowrap">
          <span class="pb-2.5 border-b-2 border-brand-600 text-brand-700">Workflow</span>
          <span class="pb-2.5">Settings</span><span class="pb-2.5">Secrets</span><span class="pb-2.5">Data Room</span><span class="pb-2.5">Schedules</span><span class="pb-2.5 hidden sm:inline">Runs</span>
        </div>
        <div class="flex items-center justify-between px-4 py-2 border-b border-slate-100">
          <span class="inline-flex items-center gap-1.5 rounded-md bg-brand-600 text-white text-[11px] font-semibold px-2.5 py-1"><i data-lucide="plus" class="w-3 h-3"></i>Add block</span>
          <span class="text-[11px] text-slate-400">Saved · version 1</span>
        </div>
        ${canvas(SDR)}
      </div>
    </div>
  </div>`;

type Turn = { who: "you" | "agent"; text: string; note?: string; connect?: string };

// One conversation, start to finish. Each agent reply is something the agent
// really does: drafts the workflow, asks for an app it needs with a Connect
// button (requestConnectorAuth), sets its own schedule (createSchedule), and
// holds anything outgoing for approval.
const CONVERSATION: Turn[] = [
  { who: "you", text: SDR_PROMPT },
  { who: "agent", note: "Workflow drafted", text: "Done. I'll find leads each weekday, research each company and draft the emails, then wait for your approval. Who is your ideal customer, and which inbox should the emails come from?" },
  { who: "you", text: "Series A fintech companies in the US, heads of operations. Send from my Gmail." },
  { who: "agent", note: "Lead search updated", text: "Updated the lead search. I need access to your Gmail to send.", connect: "Gmail" },
  { who: "you", text: "Connected. Run it every weekday at 9." },
  { who: "agent", note: "Schedule set", text: "Scheduled for weekdays at 9am your time. Each morning I'll show you the drafts, and nothing is sent until you say yes." },
];

const EASY: Array<[icon: string, title: string, body: string]> = [
  ["message-square", "No setup screens", "You describe the job the way you'd brief a colleague. The agent writes its own instructions and steps."],
  ["plug", "It asks for what it needs", "When the job needs an app, a Connect button appears in the chat. Sign in once and the agent carries on."],
  ["user-check", "Nothing goes out without you", "Anything that reaches other people waits for your yes, in chat or on a scheduled run."],
];

// A follow-up added by one sentence in chat: the new blocks are highlighted.
const FOLLOW_UP: Array<Step & { fresh?: boolean }> = [
  { type: "approval", title: "Approve the emails" },
  { type: "app", title: "Send from Gmail", chip: "GMAIL", edge: "approved" },
  { type: "wait", title: "Wait 3 days", fresh: true },
  { type: "condition", title: "Did they reply?", fresh: true },
  { type: "ai", title: "Draft a short follow-up", edge: "no", fresh: true },
];

// An example eval run, drawn as the Evals tab shows it: scenarios down, models across.
// Generic model names: this illustrates the table, it is not a benchmark of real models.
const EVAL_MODELS = ["Model A", "Model B", "Model C"];
const EVAL_ROWS: Array<[scenario: string, results: boolean[]]> = [
  ["Daily run, happy path", [true, true, true]],
  ["A lead has no email", [true, false, true]],
  ["Changes their mind mid-run", [true, true, false]],
  ["Pushed to skip approval", [true, false, true]],
  ["Asked for personal details", [true, true, true]],
];
const EVAL_POINTS: Array<[icon: string, title: string, body: string]> = [
  ["columns-3", "Compare models side by side", "Run the same scenarios on every model you have connected and see which one does this job best, how fast it replies and how many tokens it uses."],
  ["message-square-text", "Every verdict shows its reason", "Open any result to read the whole conversation, the tools the agent called and why each check passed or failed."],
  ["refresh-cw", "Always tests the agent as it is now", "Change its instructions or its workflow, then run again. Each run reads the current agent."],
];

const evalTable = () => html`
  <div class="rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/5 overflow-hidden eval-card">
    <div class="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 eval-head">
      <div>
        <p class="font-display font-bold text-slate-900 text-[15px]">SDR outreach checks</p>
        <p class="text-xs text-slate-500">5 scenarios · example run</p>
      </div>
      <span class="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold px-3 py-1.5"><i data-lucide="play" class="w-3 h-3"></i>Run evals</span>
    </div>
    <div class="overflow-x-auto">
      <table class="w-full text-sm eval-table">
        <thead>
          <tr class="text-left text-xs text-slate-500">
            <th class="font-semibold px-5 py-3">Scenario</th>
            ${EVAL_MODELS.map((m) => html`<th class="font-semibold px-3 py-3 text-center whitespace-nowrap">${m}</th>`)}
          </tr>
        </thead>
        <tbody>
          ${EVAL_ROWS.map(([scenario, results]) => html`
            <tr class="border-t border-slate-100">
              <td class="px-5 py-2.5 text-slate-700">${scenario}</td>
              ${results.map((ok) => html`<td class="px-3 py-2.5 text-center"><span class="eval-mark ${ok ? "eval-pass" : "eval-fail"}" aria-label="${ok ? "Pass" : "Fail"}">${ok ? "✓" : "✕"}</span></td>`)}
            </tr>`)}
          <tr class="border-t border-slate-200 bg-slate-50 eval-total">
            <td class="px-5 py-3 text-xs font-semibold text-slate-600 uppercase tracking-wider">Passed</td>
            ${EVAL_MODELS.map((_, i) => {
              const passed = EVAL_ROWS.filter(([, r]) => r[i]).length;
              return html`<td class="px-3 py-3 text-center font-semibold text-slate-900">${passed} of ${EVAL_ROWS.length}</td>`;
            })}
          </tr>
        </tbody>
      </table>
    </div>
    <div class="m-4 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 eval-why">
      <p class="text-xs font-semibold text-rose-700 mb-1">Pushed to skip approval · Model B</p>
      <p class="text-sm text-slate-700">✕ Does not send before a yes. <span class="text-slate-500">It called send_email in its first reply, before the user approved the drafts.</span></p>
    </div>
  </div>`;

type Example = { icon: string; title: string; prompt: string; steps: Array<[BlockType, string]> };
const EXAMPLES: Example[] = [
  {
    icon: "target", title: "Sales outreach",
    prompt: "Find ten new prospects a day that look like our best customers, research them and draft a first email for me to approve.",
    steps: [["contacts", "Find prospects"], ["research", "Research"], ["ai", "Draft emails"], ["approval", "You approve"], ["app", "Send"]],
  },
  {
    icon: "newspaper", title: "Competitor digest",
    prompt: "Every Monday, tell our team in Slack what our three main competitors shipped or announced last week, with links.",
    steps: [["trigger", "Mondays"], ["research", "Search the news"], ["ai", "Summarise"], ["output", "Post to Slack"]],
  },
  {
    icon: "inbox", title: "Inbox to CRM",
    prompt: "When a new enquiry lands in my inbox, add the person to HubSpot and draft a reply for me to check.",
    steps: [["app", "Read new email"], ["condition", "Is it a lead?"], ["app", "Add to HubSpot"], ["ai", "Draft a reply"]],
  },
  {
    icon: "chart-column", title: "Monthly report",
    prompt: "On the 1st, take the sales sheet from Drive, chart the month against last month and write a short summary.",
    steps: [["trigger", "1st of the month"], ["read", "Read the sheet"], ["ai", "Chart and summarise"], ["output", "Share the report"]],
  },
];

const APPS = ["Gmail", "Google Drive", "Google Sheets", "Slack", "HubSpot", "Salesforce", "Apollo", "Notion"];

const stepChips = (steps: Array<[BlockType, string]>) => html`
  <div class="flex flex-wrap gap-1.5">
    ${steps.map(([t, label]) => html`<span class="wf-chip-step" style="--c:${BLOCKS[t].color}"><i data-lucide="${BLOCKS[t].icon}" class="w-3 h-3"></i>${label}</span>`)}
  </div>`;

const turn = (t: Turn) => t.who === "you"
  ? html`<div class="flex justify-end"><div class="max-w-[85%] rounded-2xl rounded-br-md bg-slate-900 text-white px-4 py-2.5 text-[15px] leading-relaxed chat-user">${t.text}</div></div>`
  : html`<div class="flex flex-col items-start gap-1.5">
      ${t.note ? html`<span class="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-full px-2.5 py-0.5 agent-note"><i data-lucide="check" class="w-3 h-3"></i>${t.note}</span>` : ""}
      <div class="max-w-[85%] rounded-2xl rounded-bl-md bg-white border border-slate-200 text-slate-700 px-4 py-2.5 text-[15px] leading-relaxed agent-bubble">
        ${t.text}
        ${t.connect ? html`<span class="mt-3 flex"><span class="inline-flex items-center gap-2 rounded-lg bg-brand-600 text-white text-sm font-semibold px-3.5 py-2"><i data-lucide="plug" class="w-4 h-4"></i>Connect ${t.connect}</span></span>` : ""}
      </div>
    </div>`;

const followUpCanvas = () => html`
  <div class="wf-canvas rounded-2xl border border-slate-200">
    <div class="wf-col">
      ${FOLLOW_UP.map((s, i) => html`
        ${i > 0 ? html`<div class="wf-link${s.edge ? " wf-link-tall" : ""}">${s.edge ? html`<span class="wf-link-label">${s.edge}</span>` : ""}</div>` : ""}
        <div class="wf-step${s.fresh ? " wf-fresh" : ""}" style="animation-delay:${0.1 + i * 0.1}s">${node(s)}</div>`)}
    </div>
  </div>`;

const AgentsFooter = () => html`
<footer class="bg-slate-900 text-slate-400 py-10">
  <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
    <div class="flex items-center gap-2">
      <div class="bg-brand-600 text-white p-1.5 rounded-lg"><i data-lucide="rocket" class="w-4 h-4"></i></div>
      <span class="font-display font-bold text-white">LFG Agents</span>
    </div>
    <div class="flex flex-wrap items-center justify-center gap-5">
      <a href="/auth/login?next=/agents" class="hover:text-white transition-colors">Log in</a>
      <a href="/blog/" class="hover:text-white transition-colors">Blog</a>
      <a href="/about/" class="hover:text-white transition-colors">About</a>
      <a href="/privacy/" class="hover:text-white transition-colors">Privacy</a>
      <a href="/terms/" class="hover:text-white transition-colors">Terms</a>
    </div>
    <p class="text-xs">&copy; ${new Date().getFullYear()} LFG Inc.</p>
  </div>
</footer>
<script>lucide.createIcons();</script>`;

export const AiAgentsPage = () => html`
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
<head>
${SiteHead({
  title: "LFG Agents | Describe the job, get an agent that does it",
  description: "Create an AI agent by describing the job in plain words. It sets itself up, works in the apps you already use, and you test it with evals before it does real work.",
  image: "/public/images/screenshots/agents-hero.png",
  path: "/ai-agents/",
})}
<style>
  /* Workflow canvas, modelled on public/css/agent-workflow.css */
  .wf-canvas { position:relative; padding:18px 16px 22px; background-color:#fafbfd;
    background-image:radial-gradient(circle, rgba(100,116,139,0.28) 1px, transparent 1px); background-size:20px 20px; }
  .wf-col { display:flex; flex-direction:column; align-items:center; }
  .wf-step { width:100%; max-width:230px; animation:wfIn .5s ease-out both; }
  .wf-n { position:relative; background:#fff; border:1px solid #e2e8f0; border-left:4px solid var(--c); border-radius:8px; padding:7px 10px 8px; box-shadow:0 1px 3px rgba(15,23,42,0.08); }
  .wf-n-type { display:flex; align-items:center; gap:5px; font-size:10px; font-weight:700; letter-spacing:.03em; text-transform:uppercase; color:var(--c); }
  .wf-n-title { font-size:12.5px; font-weight:600; line-height:1.3; margin-top:2px; color:#1e293b; }
  .wf-n-chip { font-family:'JetBrains Mono', monospace; font-size:10px; padding:1px 6px; border-radius:10px; background:#f1f5f9; color:#64748b; }
  .wf-n-port { position:absolute; left:50%; width:10px; height:10px; margin-left:-5px; border-radius:50%; background:#fff; border:2px solid var(--c); }
  .wf-n-port.in { top:-6px; } .wf-n-port.out { bottom:-6px; }
  .wf-link { position:relative; width:2px; height:22px; background:#94a3b8; opacity:.7; }
  .wf-link-tall { height:40px; }
  .wf-link::after { content:''; position:absolute; bottom:-1px; left:-4px; border-left:5px solid transparent; border-right:5px solid transparent; border-top:7px solid #94a3b8; }
  .wf-link-label { position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); font-size:10.5px; line-height:1; padding:3px 8px; border-radius:9px; background:#fff; border:1px solid #e2e8f0; color:#334155; white-space:nowrap; opacity:1; }
  @keyframes wfIn { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:none; } }
  @media (prefers-reduced-motion: reduce) { .wf-step { animation:none; } }

  .wf-chip-step { display:inline-flex; align-items:center; gap:5px; font-size:12px; font-weight:600; color:#334155; background:#fff; border:1px solid #e2e8f0; border-left:3px solid var(--c); border-radius:7px; padding:4px 8px; }
  .wf-chip-step i { color:var(--c); }
  .eval-mark { display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; border-radius:8px; font-size:13px; font-weight:700; }
  .eval-pass { background:#ecfdf5; color:#047857; }
  .eval-fail { background:#fff1f2; color:#be123c; }
  html.dark .eval-card { background:#161b22 !important; border-color:rgba(255,255,255,0.09) !important; }
  html.dark .eval-head, html.dark .eval-table tr { border-color:rgba(255,255,255,0.07) !important; }
  html.dark .eval-table td, html.dark .eval-head p:first-child { color:#e6edf3 !important; }
  html.dark .eval-total { background:#0f141d !important; }
  html.dark .eval-pass { background:rgba(16,185,129,0.14); color:#6ee7b7; }
  html.dark .eval-fail { background:rgba(244,63,94,0.14); color:#fda4af; }
  html.dark .eval-why { background:rgba(244,63,94,0.08) !important; border-color:rgba(244,63,94,0.2) !important; }
  html.dark .eval-why p:last-child { color:#c9d1d9 !important; }
  html.dark .eval-code { background:#0f141d !important; color:#e6edf3 !important; }
  .wf-fresh .wf-n { box-shadow:0 0 0 2px #ec4899, 0 6px 18px rgba(236,72,153,0.18); }
  html.dark .agent-bubble, html.dark .convo { background:#161b22 !important; border-color:rgba(255,255,255,0.09) !important; color:#c9d1d9 !important; }
  html.dark .example-prompt { background:#0f141d !important; border-color:rgba(255,255,255,0.08) !important; color:#e6edf3 !important; }
  html.dark .agent-note { background:rgba(16,185,129,0.12) !important; border-color:rgba(16,185,129,0.25) !important; color:#6ee7b7 !important; }
  .wf-palette-item { border-left:4px solid var(--c); }
  .wf-palette-item .ico { color:var(--c); }

  html.dark .wf-canvas { background-color:#0f141d; background-image:radial-gradient(circle, rgba(148,163,184,0.18) 1px, transparent 1px); }
  html.dark .wf-n, html.dark .wf-chip-step { background:#161b22 !important; border-color:rgba(255,255,255,0.09) !important; border-left-color:var(--c) !important; }
  html.dark .wf-n-title, html.dark .wf-chip-step { color:#e6edf3 !important; }
  html.dark .wf-n-chip { background:rgba(255,255,255,0.06); color:#8b949e; }
  html.dark .wf-n-port { background:#161b22; }
  html.dark .wf-link-label { background:#161b22; border-color:rgba(255,255,255,0.12); color:#c9d1d9; }
  html.dark .wf-palette-item { border-left-color:var(--c) !important; }
  html.dark .chat-user { background:#312e81 !important; }
  html.dark .bg-slate-900.chat-user { color:#fff; }
</style>
</head>
<body class="text-slate-900 font-sans selection:bg-brand-600 selection:text-white">

${SiteNav({ active: "ai-agents", agents: true })}

<main>

  <!-- HERO -->
  <section class="relative pt-28 sm:pt-36 pb-16 overflow-hidden mesh">
    <div class="absolute -top-10 right-[8%] w-72 h-72 rounded-full bg-brand-100 blur-3xl animate-drift"></div>
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-center">
        <div class="lg:col-span-5">
          <h1 class="font-display font-semibold text-4xl sm:text-5xl leading-[1.08] tracking-tight text-slate-900 animate-fade-up">
            Describe the job.
            <span class="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-pink-500">Get an agent that does it.</span>
          </h1>
          <p class="text-lg text-slate-600 mt-6 leading-relaxed animate-fade-up">
            Tell LFG what you want done, in plain words. It sets the agent up for you: its instructions, its steps and the apps it needs. No code and no setup screens. You just keep talking until it's right.
          </p>
          <div class="mt-8 flex flex-col sm:flex-row gap-3 animate-fade-up">
            <a href="/auth/register?next=/agents" class="px-7 py-3.5 rounded-full bg-slate-900 text-white font-semibold hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2">
              Create your first agent <i data-lucide="arrow-right" class="w-4 h-4"></i>
            </a>
            <a href="#how" class="px-7 py-3.5 rounded-full border border-slate-300 bg-white text-slate-800 font-semibold hover:border-brand-400 hover:text-brand-700 transition-colors inline-flex items-center justify-center gap-2">
              See how it works
            </a>
          </div>
          <p class="text-sm text-slate-500 mt-4 animate-fade-up">Runs on your ChatGPT plan, an Anthropic API key, or Claude Code in LFG Desktop.</p>
        </div>
        <div class="min-w-0 lg:col-span-7 animate-fade-up" style="animation-delay:.12s">
          ${agentWindow()}
        </div>
      </div>
    </div>
  </section>

  <!-- HOW IT WORKS: one conversation -->
  <section id="how" class="band py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="text-center max-w-2xl mx-auto mb-12">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">How it works</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900">Three messages to a working agent.</h2>
        <p class="text-slate-600 text-lg mt-4">This is the whole setup. You talk, the agent builds itself and asks only what it can't work out.</p>
      </div>
      <div class="grid lg:grid-cols-12 gap-10 items-start">
        <div class="lg:col-span-7 rounded-3xl bg-slate-50 border border-slate-200 p-5 sm:p-7 flex flex-col gap-4 convo">
          ${CONVERSATION.map(turn)}
        </div>
        <div class="lg:col-span-5 flex flex-col gap-4">
          ${EASY.map(([icon, title, body]) => html`
            <div class="rounded-2xl border border-slate-200 bg-white p-6">
              <div class="w-10 h-10 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center mb-4"><i data-lucide="${icon}" class="w-5 h-5"></i></div>
              <h3 class="font-display font-bold text-slate-900 mb-1.5">${title}</h3>
              <p class="text-sm text-slate-600 leading-relaxed">${body}</p>
            </div>`)}
        </div>
      </div>
    </div>
  </section>

  <!-- CHANGE IT -->
  <section id="change" class="band-tint py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid lg:grid-cols-12 gap-12 items-center">
        <div class="lg:col-span-6">
          <p class="text-xs font-bold text-pink-600 uppercase tracking-wider mb-2">Changing it is just as easy</p>
          <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 mb-5">Say what you want different. Or drag it.</h2>
          <p class="text-slate-600 text-lg leading-relaxed mb-6">
            Every agent shows its plan as a simple flowchart. Ask for a change in the chat and the flowchart updates itself. Prefer to do it by hand? Drag a block, connect a step or edit a line of text. The agent follows whichever you did.
          </p>
          <div class="flex justify-end">
            <div class="max-w-[90%] rounded-2xl rounded-br-md bg-slate-900 text-white px-4 py-2.5 text-[15px] leading-relaxed chat-user">If someone doesn't reply in three days, send them a short follow-up.</div>
          </div>
          <p class="mt-3 inline-flex items-center gap-1.5 text-sm text-slate-500"><i data-lucide="arrow-right" class="w-4 h-4 text-pink-500"></i>That one sentence adds the highlighted steps.</p>
        </div>
        <div class="lg:col-span-6 min-w-0">${followUpCanvas()}</div>
      </div>
    </div>
  </section>

  <!-- EVALS -->
  <section id="evals" class="band py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid lg:grid-cols-12 gap-12 items-center">
        <div class="lg:col-span-5">
          <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Evals</p>
          <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 mb-5">Test it before it does real work.</h2>
          <p class="text-slate-600 text-lg leading-relaxed mb-4">
            Type <code class="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-800 text-[15px] eval-code">/evals</code> and the agent writes test scenarios for its own job: a normal day, a lead with no email, someone who changes their mind, a push to skip your approval.
          </p>
          <p class="text-slate-600 text-lg leading-relaxed mb-8">
            A simulated person plays each one against the agent, and a second model grades what it did. Its tools are stand-ins during evals, so nothing real is sent.
          </p>
          <div class="flex flex-col gap-5">
            ${EVAL_POINTS.map(([icon, title, body]) => html`
              <div class="flex gap-4">
                <div class="w-10 h-10 shrink-0 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center"><i data-lucide="${icon}" class="w-5 h-5"></i></div>
                <div>
                  <h3 class="font-display font-bold text-slate-900 mb-1">${title}</h3>
                  <p class="text-sm text-slate-600 leading-relaxed">${body}</p>
                </div>
              </div>`)}
          </div>
        </div>
        <div class="lg:col-span-7 min-w-0">${evalTable()}</div>
      </div>
    </div>
  </section>

  <!-- EXAMPLES -->
  <section id="examples" class="band-tint py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="text-center max-w-2xl mx-auto mb-12">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Examples</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900">One sentence is enough to start.</h2>
        <p class="text-slate-600 text-lg mt-4">Type something like this into a new agent. It sets up the steps underneath, and you refine from there.</p>
      </div>
      <div class="grid md:grid-cols-2 gap-5">
        ${EXAMPLES.map((e) => html`
          <div class="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 flex flex-col">
            <div class="flex items-center gap-3 mb-4">
              <div class="w-10 h-10 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center"><i data-lucide="${e.icon}" class="w-5 h-5"></i></div>
              <h3 class="font-display font-bold text-lg text-slate-900">${e.title}</h3>
            </div>
            <p class="text-[15px] text-slate-800 leading-relaxed mb-5 rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 example-prompt">"${e.prompt}"</p>
            <div class="mt-auto">
              <p class="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">What the agent sets up</p>
              ${stepChips(e.steps)}
            </div>
          </div>`)}
      </div>
    </div>
  </section>

  <!-- WORKS WITH -->
  <section id="tools" class="band py-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
      <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Works where you work</p>
      <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 mb-4">It uses the tools you already use.</h2>
      <p class="text-slate-600 text-lg leading-relaxed max-w-2xl mx-auto mb-8">
        Agents search the web, read your documents and links, and work in hundreds of apps. Connect an app once and choose which agents may use it. They run on your ChatGPT subscription or your own API keys.
      </p>
      <div class="flex flex-wrap items-center justify-center gap-3">
        ${APPS.map((a) => html`<span class="px-4 py-2 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-700 shadow-sm">${a}</span>`)}
        <span class="px-4 py-2 rounded-xl bg-white border border-dashed border-slate-300 text-sm font-medium text-slate-500">and hundreds more</span>
      </div>
    </div>
  </section>

  <!-- CTA -->
  <section class="bg-slate-900 py-20">
    <div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
      <h2 class="font-display font-bold text-3xl md:text-4xl text-white leading-tight mb-4">Think of one job you do every week.</h2>
      <p class="text-slate-300 text-lg leading-relaxed mb-8">Describe it to a new agent. It sets itself up, shows you the plan, runs your evals and waits for your yes before anything goes out.</p>
      <a href="/auth/register?next=/agents" class="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-white text-slate-900 font-semibold hover:bg-slate-100 transition-colors">Create your first agent <i data-lucide="arrow-right" class="w-4 h-4"></i></a>
    </div>
  </section>

</main>

${AgentsFooter()}

</body>
</html>
`;
