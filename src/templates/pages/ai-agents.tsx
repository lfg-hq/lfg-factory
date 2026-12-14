import { html } from "hono/html";
import { SiteHead, SiteNav, SiteFooter } from "../components/site.tsx";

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
const ORDER: BlockType[] = ["trigger", "research", "read", "contacts", "app", "ai", "condition", "approval", "wait", "output"];

type Step = { type: BlockType; title: string; chip?: string; edge?: string };

// The SDR template from agent-workflow.js, step for step.
const SDR: Step[] = [
  { type: "trigger", title: "Every weekday at 9am", chip: "0 9 * * 1-5" },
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

const STEPS: Array<[icon: string, title: string, body: string]> = [
  ["message-square", "Describe the job in chat", "Tell the agent what you need in your own words, the way you would brief a colleague. No forms to fill in."],
  ["workflow", "It drafts itself", "The agent gives itself a name and standing instructions, draws its workflow as a flowchart and asks the one or two questions that change the design most."],
  ["mouse-pointer-click", "Shape it, then run it", "Refine it in chat or edit the flowchart by hand. Run it now, on a schedule or from a webhook, and read every run afterwards."],
];

const CANVAS_POINTS = [
  "Drag blocks to rearrange them, and drag from a block's bottom dot to connect it to the next step.",
  "Add any of ten block types from the menu, and click a block to edit its title, details or app.",
  "Label branches out of a condition, like yes and no, so the agent knows which path to take.",
  "Chat and canvas edit the same workflow. Ask for a change in chat and the flowchart redraws; move a block and the agent follows the new plan.",
  "Every save is versioned, so an edit in chat never quietly overwrites one you made on the canvas.",
];

const TOOLS: Array<[icon: string, title: string, body: string]> = [
  ["globe", "Web research", "Searches the web and reads any page or PDF in full, then cites what it found."],
  ["folder-open", "Data Room", "Upload documents and spreadsheets for the agent to work from. Files it creates land here too, ready to download."],
  ["blocks", "Hundreds of apps", "Gmail, HubSpot, Slack, Google Drive, Apollo and many more through Composio. You connect each app once with its own sign-in, then choose which agents may use it."],
  ["key-round", "Secrets for any API", "For services without a ready connector, paste an API key once. It is stored encrypted and only ever available inside the agent's sandbox."],
  ["terminal", "Python and shell", "Each agent has its own sandboxed computer for data work, charts, scripts and files, with Python that keeps its state between steps."],
  ["brain", "Long-term memory", "The agent keeps notes on your preferences and ongoing work, and reads them at the start of every conversation."],
  ["calendar-clock", "Schedules", 'Say "every weekday at 9am" and the agent sets up the schedule itself, in your time zone.'],
  ["webhook", "Webhooks", "Every agent has its own webhook URL, so another system can start a run whenever something happens."],
  ["history", "Run history", "Every run is recorded with what the agent did and what it produced, so you can check the work."],
];

type UseCase = { icon: string; title: string; body: string; flow: Array<[BlockType, string]> };
const USE_CASES: UseCase[] = [
  {
    icon: "target", title: "Sales development",
    body: "Your SDRs spend their time on conversations while the agent does the list building, the research and the first drafts. Nothing is sent until you approve it.",
    flow: [["trigger", "Weekdays 9am"], ["contacts", "Leads from Apollo"], ["research", "Research each company"], ["ai", "Draft an email"], ["approval", "Approve"], ["app", "Send from Gmail"], ["output", "Log in HubSpot"]],
  },
  {
    icon: "newspaper", title: "Research digests",
    body: "A weekly brief on competitors, a market or a list of accounts, with links to every source, delivered to the channel your team already reads.",
    flow: [["trigger", "Mondays 8am"], ["research", "Search the week's news"], ["read", "Read the best sources"], ["ai", "Summarise with links"], ["output", "Post to Slack"]],
  },
  {
    icon: "inbox", title: "Inbox and CRM upkeep",
    body: "New enquiries sorted, contact records kept current and replies drafted for a person to review, so the CRM stays accurate without anyone retyping emails.",
    flow: [["trigger", "Every hour"], ["app", "Read new Gmail"], ["condition", "Is it a lead?"], ["app", "Update HubSpot"], ["ai", "Draft a reply"], ["approval", "Approve"]],
  },
  {
    icon: "chart-column", title: "Recurring reports",
    body: "The monthly numbers pulled from a spreadsheet, analysed in Python with charts, and written up as a short summary your team can read in two minutes.",
    flow: [["trigger", "1st of the month"], ["read", "Sheet from Drive"], ["ai", "Analyse and chart"], ["ai", "Write the summary"], ["output", "Share in Google Docs"]],
  },
];

const flowChips = (flow: Array<[BlockType, string]>) => html`
  <div class="flex flex-wrap items-center gap-1.5">
    ${flow.map(([t, label], i) => html`${i > 0 ? html`<i data-lucide="chevron-right" class="w-3 h-3 text-slate-300"></i>` : ""}<span class="wf-chip-step" style="--c:${BLOCKS[t].color}"><i data-lucide="${BLOCKS[t].icon}" class="w-3 h-3"></i>${label}</span>`)}
  </div>`;

const MODEL_PROVIDERS = ["Anthropic", "OpenAI", "Google", "DeepSeek", "Kimi", "GLM"];

export const AiAgentsPage = () => html`
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
<head>
${SiteHead({
  title: "LFG Agents | Describe the work, get an agent with an editable workflow",
  description: "Create an AI agent by chatting with it. It drafts its own instructions and a workflow you can edit as a flowchart, uses web research, your documents and hundreds of apps, and asks for approval before anything goes out.",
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

${SiteNav({ active: "ai-agents" })}

<main>

  <!-- HERO -->
  <section class="relative pt-28 sm:pt-36 pb-16 overflow-hidden mesh">
    <div class="absolute -top-10 right-[8%] w-72 h-72 rounded-full bg-brand-100 blur-3xl animate-drift"></div>
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-center">
        <div class="lg:col-span-5">
          <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full glass shadow-sm mb-7 animate-fade-up">
            <span class="w-2 h-2 rounded-full bg-brand-500 animate-pulse"></span>
            <span class="text-xs font-bold text-slate-600 uppercase tracking-wider">LFG Agents</span>
          </div>
          <h1 class="font-display font-semibold text-4xl sm:text-5xl leading-[1.08] tracking-tight text-slate-900 animate-fade-up">
            Describe the work.
            <span class="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-pink-500">Your agent draws the workflow.</span>
          </h1>
          <p class="text-lg text-slate-600 mt-6 leading-relaxed animate-fade-up">
            Tell an agent what you need in plain words. It writes its own instructions and lays out the job as a flowchart you can edit. Then it does the research, the drafting and the follow-through in the apps you already use, and checks with you before anything goes out.
          </p>
          <div class="mt-8 flex flex-col sm:flex-row gap-3 animate-fade-up">
            <a href="/auth/register" class="px-7 py-3.5 rounded-full bg-slate-900 text-white font-semibold hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2">
              Try LFG free <i data-lucide="arrow-right" class="w-4 h-4"></i>
            </a>
            <a href="#workflow" class="px-7 py-3.5 rounded-full border border-slate-300 bg-white text-slate-800 font-semibold hover:border-brand-400 hover:text-brand-700 transition-colors inline-flex items-center justify-center gap-2">
              See the workflow canvas
            </a>
          </div>
        </div>
        <div class="min-w-0 lg:col-span-7 animate-fade-up" style="animation-delay:.12s">
          ${agentWindow()}
        </div>
      </div>
    </div>
  </section>

  <!-- HOW IT WORKS -->
  <section id="how" class="band py-16">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="text-center max-w-2xl mx-auto mb-10">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">How it works</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900">An agent set up in one conversation.</h2>
        <p class="text-slate-600 text-lg mt-4">We built Agents for the recurring work that fills a team's week, so the people on it can spend more of their time where they add the most.</p>
      </div>
      <div class="grid md:grid-cols-3 gap-5">
        ${STEPS.map(([icon, title, body], i) => html`
          <div class="rounded-2xl border border-slate-200 bg-white p-6">
            <div class="flex items-center justify-between mb-4">
              <div class="w-10 h-10 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center"><i data-lucide="${icon}" class="w-5 h-5"></i></div>
              <span class="text-xs font-semibold text-slate-400 tabular-nums">${i + 1}</span>
            </div>
            <h3 class="font-display font-bold text-slate-900 mb-1.5">${title}</h3>
            <p class="text-sm text-slate-600 leading-relaxed">${body}</p>
          </div>`)}
      </div>
    </div>
  </section>

  <!-- WORKFLOW CANVAS -->
  <section id="workflow" class="band-tint py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid lg:grid-cols-12 gap-12 items-start">
        <div class="lg:col-span-5">
          <p class="text-xs font-bold text-pink-600 uppercase tracking-wider mb-2">New: the Workflow tab</p>
          <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 mb-5">See exactly how your agent works, and change it by hand.</h2>
          <p class="text-slate-600 text-lg leading-relaxed mb-6">
            Every agent has a Workflow tab. The agent drafts the flowchart from your conversation, and you can open it and adjust it like a whiteboard. The agent treats the flowchart as its plan on every run.
          </p>
          <ul class="space-y-3">
            ${CANVAS_POINTS.map((d) => html`<li class="flex gap-3 text-slate-600"><i data-lucide="check" class="w-4 h-4 text-brand-600 mt-1 shrink-0"></i><span class="leading-relaxed">${d}</span></li>`)}
          </ul>
        </div>
        <div class="lg:col-span-7 min-w-0">
          <p class="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Ten building blocks</p>
          <div class="grid sm:grid-cols-2 gap-3">
            ${ORDER.map((t) => html`
              <div class="wf-palette-item rounded-xl border border-slate-200 bg-white px-4 py-3 flex gap-3" style="--c:${BLOCKS[t].color}">
                <i data-lucide="${BLOCKS[t].icon}" class="ico w-4 h-4 mt-0.5 shrink-0"></i>
                <div><p class="font-display font-bold text-sm text-slate-900">${BLOCKS[t].label}</p><p class="text-sm text-slate-600 leading-snug">${BLOCKS[t].hint}</p></div>
              </div>`)}
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- TOOLS -->
  <section id="tools" class="band py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-10">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">What an agent can use</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 mb-4">Real tools, in the apps your team already works in.</h2>
        <p class="text-slate-600 text-lg leading-relaxed">When a task needs an app that isn't connected yet, the agent shows a Connect button right in the chat and picks up where it left off once you sign in.</p>
      </div>
      <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        ${TOOLS.map(([icon, title, body]) => html`
          <div class="rounded-2xl border border-slate-200 bg-white p-6">
            <div class="w-10 h-10 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center mb-4"><i data-lucide="${icon}" class="w-5 h-5"></i></div>
            <h3 class="font-display font-bold text-slate-900 mb-1.5">${title}</h3>
            <p class="text-sm text-slate-600 leading-relaxed">${body}</p>
          </div>`)}
      </div>
    </div>
  </section>

  <!-- APPROVAL AND CONTROL -->
  <section id="control" class="band-tint py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-10">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">You stay in charge</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900">The agent prepares. A person approves.</h2>
      </div>
      <div class="grid md:grid-cols-3 gap-6">
        <div class="rounded-2xl border border-slate-200 bg-white p-7">
          <div class="w-11 h-11 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center mb-5"><i data-lucide="user-check" class="w-5 h-5"></i></div>
          <h3 class="font-display font-bold text-lg mb-2">Approval before it goes out</h3>
          <p class="text-sm text-slate-600 leading-relaxed">When the agent drafts a workflow, it puts an approval step before anything is sent to other people. In chat it shows you what it prepared and waits for your yes.</p>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-white p-7">
          <div class="w-11 h-11 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center mb-5"><i data-lucide="calendar-check" class="w-5 h-5"></i></div>
          <h3 class="font-display font-bold text-lg mb-2">Scheduled runs wait too</h3>
          <p class="text-sm text-slate-600 leading-relaxed">On a schedule or a webhook, the agent prepares everything up to the approval step, reports it as waiting for approval and does not send it.</p>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-white p-7">
          <div class="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-5"><i data-lucide="shield-check" class="w-5 h-5"></i></div>
          <h3 class="font-display font-bold text-lg mb-2">Access you choose</h3>
          <p class="text-sm text-slate-600 leading-relaxed">A new agent starts with no apps. It only gets the ones you enable for it, and API keys stay encrypted and are never shown to the model.</p>
        </div>
      </div>
    </div>
  </section>

  <!-- USE CASES -->
  <section id="use-cases" class="band py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="text-center max-w-2xl mx-auto mb-10">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Use cases</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900">More capacity for the work that repeats.</h2>
        <p class="text-slate-600 text-lg mt-4">Each of these starts as one message to a new agent. Its workflow is a starting point you can reshape.</p>
      </div>
      <div class="grid md:grid-cols-2 gap-5">
        ${USE_CASES.map((u) => html`
          <div class="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 flex flex-col">
            <div class="flex items-center gap-3 mb-3">
              <div class="w-10 h-10 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center"><i data-lucide="${u.icon}" class="w-5 h-5"></i></div>
              <h3 class="font-display font-bold text-lg text-slate-900">${u.title}</h3>
            </div>
            <p class="text-sm text-slate-600 leading-relaxed mb-5">${u.body}</p>
            <div class="mt-auto rounded-xl bg-slate-50 border border-slate-100 p-3.5">${flowChips(u.flow)}</div>
          </div>`)}
      </div>
    </div>
  </section>

  <!-- MODELS -->
  <section id="models" class="band-tint py-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="text-center max-w-2xl mx-auto mb-10">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Models</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900">Runs on the models you choose.</h2>
        <p class="text-slate-600 text-lg mt-4">Use API keys for the providers below, or connect a personal ChatGPT subscription where your team admin allows it. Scheduled and webhook runs use the same choice.</p>
      </div>
      <div class="flex flex-wrap items-center justify-center gap-3">
        ${MODEL_PROVIDERS.map((p) => html`<span class="px-4 py-2 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-700 shadow-sm">${p}</span>`)}
        <span class="px-4 py-2 rounded-xl bg-white border border-brand-200 text-sm font-semibold text-brand-700 shadow-sm">ChatGPT subscription</span>
      </div>
    </div>
  </section>

  <!-- CTA -->
  <section class="bg-slate-900 py-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid md:grid-cols-2 gap-10 items-center">
        <div>
          <p class="text-xs font-bold text-brand-400 uppercase tracking-wider mb-3">Start with one job</p>
          <h2 class="font-display font-bold text-3xl text-white leading-tight mb-4">Give your team an agent for the work that repeats.</h2>
          <p class="text-slate-300 leading-relaxed">
            Agents are part of LFG, our open-source software factory. Use them in the cloud, or run the open-source core on your own infrastructure.
          </p>
        </div>
        <div class="flex flex-col gap-3">
          <a href="/auth/register" class="px-6 py-3.5 rounded-xl bg-white text-slate-900 font-semibold hover:bg-slate-100 transition-colors inline-flex items-center justify-between gap-2">Try LFG free <i data-lucide="arrow-right" class="w-4 h-4"></i></a>
          <a href="/self-host/" class="px-6 py-3.5 rounded-xl border border-white/20 text-white font-semibold hover:border-white/40 transition-colors inline-flex items-center justify-between gap-2">Self-host LFG <i data-lucide="arrow-right" class="w-4 h-4"></i></a>
        </div>
      </div>
    </div>
  </section>

</main>

${SiteFooter()}

</body>
</html>
`;
