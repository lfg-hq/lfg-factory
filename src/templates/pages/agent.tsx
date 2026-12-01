import { html } from "hono/html";
import { SiteHead, SiteNav, SiteFooter } from "../components/site.tsx";
import { ModelStrip } from "../components/model-strip.tsx";
import { LifecycleRail } from "../components/lifecycle.tsx";

/**
 * /agent/ — the platform page.
 *
 * The homepage says what LFG does for a team; this page shows the machinery
 * that makes those claims true. The core lifecycle leads (PRDs and docs,
 * tickets, ticket execution, live preview, QA); the newer tools (whiteboards,
 * design previews before the build, evals) follow under "New in LFG", framed
 * as feeding that same lifecycle. Every capability named here exists in the
 * product today.
 */

const S = "/public/images/screenshots";

const frame = (src: string, alt: string, label: string) => html`
  <div class="shot">
    <div class="shot-bar">
      <span class="shot-dot bg-red-400/70"></span><span class="shot-dot bg-amber-400/70"></span><span class="shot-dot bg-emerald-400/70"></span>
      <span class="ml-2 text-xs font-mono text-slate-400 truncate">${label}</span>
    </div>
    <img src="${src}" alt="${alt}" loading="lazy" class="w-full block" />
  </div>`;

const PREVIEW_STEPS: Array<[string, string]> = [
  ["Detect", "Reads the codebase and works out how the app runs"],
  ["Provision", "Starts the services it needs: Postgres, MySQL, SQL Server, Redis"],
  ["Install", "Installs dependencies inside the sandbox"],
  ["Seed", "Applies migrations and seed data, and remembers verified test logins"],
  ["Start", "Boots the app and opens it in a browser inside LFG"],
];

const TOUR: Array<[icon: string, anchor: string, title: string, body: string, isNew: boolean]> = [
  ["file-text", "docs", "PRDs and docs", "Requirements, acceptance criteria and technical analysis, written with your team and approved first.", false],
  ["kanban", "tickets", "Tickets and epics", "The plan broken into tickets with dependencies, one branch per epic, synced to Jira or Linear.", false],
  ["layers", "orchestration", "Ticket execution", "Claude Code, Codex and Pi run the tickets in parallel sandboxes, with live logs and diffs.", false],
  ["monitor-play", "preview", "Live preview", "Every change running at its own URL inside LFG, with its databases and logs.", false],
  ["shield-check", "qa", "QA that proves itself", "Tests must fail before the change and pass after it, with recorded evidence.", false],
  ["presentation", "whiteboards", "Live whiteboards", "A shared canvas the agent reads and draws on, and turns into PRDs and tickets.", true],
  ["layout-template", "design", "Preview before you build", "Real screens of a feature in your app's own layout, approved and attached to its tickets.", true],
  ["flask-conical", "evals", "Evals for AI agents", "Scenario suites run across models, with pass rates and every transcript.", true],
];

const TICKET_POINTS = [
  "Dependencies are explicit, so independent tickets can run in parallel and dependent ones wait.",
  "Tickets are grouped by epic, and each epic builds on its own branch.",
  "Reprioritise, split or cut tickets yourself, or ask the chat to.",
  "Approved design screens are attached to the tickets they belong to.",
  "Tickets live on LFG's board and sync to Jira or Linear if that's where your team works.",
];

const NEW_FEATURES: Array<[icon: string, anchor: string, title: string, body: string]> = [
  ["presentation", "whiteboards", "Live whiteboards", "Brainstorm with the agent on a shared canvas, then turn the board into a PRD or tickets."],
  ["layout-template", "design", "Preview before you build", "See the feature as real screens in your app, and attach the approved ones to its tickets."],
  ["flask-conical", "evals", "In-system evals", "Test the AI agents your tickets build, across models, before your users do."],
];

const DESIGN_STEPS: Array<[icon: string, name: string, body: string]> = [
  ["file-code", "Read the real source", "Your layout, navigation, page and CSS, read file by file at one commit. Not a guess from a theme."],
  ["layout-template", "Draw every state", "Initial, loading, empty, error and success screens, and mobile from your real responsive rules."],
  ["messages-square", "Review in the chat", "Open a screen full size, click through it, ask for changes. Drafts stay drafts until you say yes."],
  ["ticket-check", "Build against it", "Approved screens are attached to the tickets, and the coding agent implements them with your real components."],
];

const EVAL_POINTS = [
  "Each scenario is a person to play and the criteria the agent must meet, written in plain language you can edit.",
  "Pick the models to compare and press Run. Every scenario is played as a real conversation against each one.",
  "A second model plays the person, then grades the transcript against every criterion.",
  "The table fills in live: pass or fail per scenario, pass rate, reply time and tokens per model.",
  "Click any cell to read the conversation, the tool calls and why it passed or failed.",
  "Ask the chat why a model failed, and it suggests changes to the instructions. Then run it again.",
];

const INTEGRATIONS: Array<[icon: string, title: string, body: string]> = [
  ["git-branch", "GitHub and GitLab", "Reads your repositories, works on branches and opens pull requests under your protection rules."],
  ["kanban", "Jira and Linear", "Link a project to your tracker and keep tickets and their status in sync."],
  ["blocks", "MCP servers", "Give the agent the same internal tools and data sources your engineers use."],
  ["plug", "App connectors", "Connect the docs, chat and business systems that hold the context behind a request."],
];

export const AgentPage = () => html`
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
<head>
${SiteHead({
  title: "The LFG Platform | PRDs, tickets, agent execution, live preview and QA",
  description: "How LFG works: PRDs and technical docs written with your team, tickets with dependencies, Claude Code, Codex and Pi executing them in parallel sandboxes, a live preview of every change and QA that proves its tests. New: whiteboards, design previews before the build, and evals.",
  path: "/agent/",
  image: "/public/images/screenshots/agent-ticket-execution.png",
})}
</head>
<body class="text-slate-900 font-sans selection:bg-brand-600 selection:text-white">

${SiteNav({ active: "agent" })}

<main>

  <!-- HERO -->
  <section class="relative pt-28 sm:pt-36 pb-16 overflow-hidden mesh">
    <div class="absolute -top-10 right-[8%] w-72 h-72 rounded-full bg-brand-100 blur-3xl animate-drift"></div>
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-center">
        <div class="lg:col-span-5">
          <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full glass shadow-sm mb-7 animate-fade-up">
            <span class="w-2 h-2 rounded-full bg-brand-500 animate-pulse"></span>
            <span class="text-xs font-bold text-slate-600 uppercase tracking-wider">The platform</span>
          </div>
          <h1 class="font-display font-semibold text-4xl sm:text-5xl leading-[1.08] tracking-tight text-slate-900 animate-fade-up">
            From PRD to shipped tickets.
            <span class="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-pink-500">One agent, end to end.</span>
          </h1>
          <p class="text-lg text-slate-600 mt-6 leading-relaxed animate-fade-up">
            LFG writes the PRD and the technical docs with your team, breaks them into tickets with their dependencies, then executes those tickets with Claude Code, Codex and Pi in parallel sandboxes. Every change runs in a live preview and is checked against what was asked for.
          </p>
          <div class="mt-8 flex flex-col sm:flex-row gap-3 animate-fade-up">
            <a href="/auth/register" class="px-7 py-3.5 rounded-full bg-slate-900 text-white font-semibold hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2">
              Try LFG free <i data-lucide="arrow-right" class="w-4 h-4"></i>
            </a>
            <a href="#tour" class="px-7 py-3.5 rounded-full border border-slate-300 bg-white text-slate-800 font-semibold hover:border-brand-400 hover:text-brand-700 transition-colors inline-flex items-center justify-center gap-2">
              Take the tour
            </a>
          </div>
          <a href="#new" class="mt-6 inline-flex items-center gap-2 text-sm text-slate-600 hover:text-brand-700 animate-fade-up">
            <span class="text-[10px] font-bold uppercase tracking-wider text-pink-600 bg-pink-50 border border-pink-100 rounded-full px-2 py-0.5">New</span>
            Whiteboards, design previews before the build, and evals <i data-lucide="arrow-down" class="w-3.5 h-3.5"></i>
          </a>
        </div>
        <div class="min-w-0 lg:col-span-7 animate-fade-up relative pb-10 sm:pb-16" style="animation-delay:.12s">
          ${frame(`${S}/lfg-ticket-board.webp`, "LFG tickets grouped by epic, each epic building on its own branch", "your-project / tickets")}
          <div class="hidden sm:block absolute -bottom-4 -right-4 w-[52%] rotate-[2deg] z-10">
            ${frame(`${S}/agent-ticket-execution.png`, "A ticket executing in LFG: the agent's log, branch and status", "ticket execution")}
          </div>
        </div>
      </div>
      <div class="mt-20 animate-fade-up">${LifecycleRail()}</div>
    </div>
  </section>

  <!-- TOUR -->
  <section id="tour" class="band py-16">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="text-center max-w-2xl mx-auto mb-10">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">What's inside</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900">Everything between an idea and a proven release.</h2>
        <p class="text-slate-600 text-lg mt-4">PRDs, tickets and their execution at the core, with new tools around them.</p>
      </div>
      <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        ${TOUR.map(([icon, anchor, title, body, isNew]) => html`
          <a href="#${anchor}" class="group rounded-2xl border border-slate-200 bg-white p-6 hover:border-brand-300 hover:shadow-lg hover:-translate-y-0.5 transition-all">
            <div class="flex items-center justify-between mb-4">
              <div class="w-10 h-10 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center"><i data-lucide="${icon}" class="w-5 h-5"></i></div>
              ${isNew ? html`<span class="text-[10px] font-bold uppercase tracking-wider text-pink-600 bg-pink-50 border border-pink-100 rounded-full px-2 py-0.5">New</span>` : ""}
            </div>
            <h3 class="font-display font-bold text-slate-900 mb-1.5 group-hover:text-brand-700 transition-colors">${title}</h3>
            <p class="text-sm text-slate-600 leading-relaxed">${body}</p>
          </a>`)}
      </div>
    </div>
  </section>

  <!-- DOCS -->
  <section id="docs" class="band-tint py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-12">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">PRDs and documentation</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 mb-5">Agree what done means before anything is built.</h2>
        <p class="text-slate-600 text-lg leading-relaxed">
          LFG works out the scope with your team in chat and writes it down: the PRD with its problem, goal and acceptance criteria, then the technical analysis for each epic, in plain language, with the key flows as sequence diagrams and their failure paths. Everyone edits the same documents, and agents build against decisions your team has already approved instead of making them up halfway through a session.
        </p>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div class="min-w-0">${frame(`${S}/lfg-prd.webp`, "A requirements document in LFG: problem, goal and what will be built", "prd")}</div>
        <div class="min-w-0 lg:mt-12">${frame(`${S}/lfg-analysis.webp`, "An LFG technical analysis in plain language", "technical analysis")}</div>
        <div class="min-w-0 lg:mt-24">${frame(`${S}/lfg-key-flows.webp`, "A sequence diagram of a key flow", "key flows")}</div>
      </div>
    </div>
  </section>

  <!-- TICKETS -->
  <section id="tickets" class="band py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid lg:grid-cols-12 gap-12 items-center">
        <div class="lg:col-span-5">
          <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Ticketing</p>
          <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 mb-5">The plan becomes tickets small enough to build and check.</h2>
          <p class="text-slate-600 text-lg leading-relaxed mb-6">
            LFG breaks the documents into epics and tickets, each with its own acceptance criteria and a link back to the requirement that caused it.
          </p>
          <ul class="space-y-3">
            ${TICKET_POINTS.map((d) => html`<li class="flex gap-3 text-slate-600"><i data-lucide="check" class="w-4 h-4 text-brand-600 mt-1 shrink-0"></i><span class="leading-relaxed">${d}</span></li>`)}
          </ul>
        </div>
        <div class="min-w-0 lg:col-span-7">
          ${frame(`${S}/lfg-ticket-board.webp`, "LFG tickets grouped by epic, each epic building on its own branch", "your-project / tickets")}
        </div>
      </div>
    </div>
  </section>

  <!-- ORCHESTRATION -->
  <section id="orchestration" class="band-tint py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid lg:grid-cols-2 gap-12 items-center">
        <div>
          <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Ticket execution</p>
          <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 mb-5">Tickets executed by coding agents, at scale.</h2>
          <p class="text-slate-600 text-lg leading-relaxed mb-6">
            A single agent session is limited by one context window and one person watching it. LFG runs many sessions, each with only the context its ticket needs, and coordinates them through the plan.
          </p>
          <ul class="space-y-3">
            ${[
              "Each ticket gets its own sandbox and its own branch. Nothing runs loose on your machines.",
              "Independent tickets run in parallel; dependent ones wait for what they need.",
              "Context from finished tickets travels forward to the ones that build on them.",
              "Live logs and diffs for every session. Continue, steer or restart at any point.",
              "Fresh sandbox per ticket, or lanes inside a shared always-on preview of the project.",
            ].map((d) => html`<li class="flex gap-3 text-slate-600"><i data-lucide="check" class="w-4 h-4 text-brand-600 mt-1 shrink-0"></i><span class="leading-relaxed">${d}</span></li>`)}
          </ul>
        </div>
        <div class="shot">
          <div class="shot-bar">
            <span class="shot-dot bg-red-400/70"></span><span class="shot-dot bg-amber-400/70"></span><span class="shot-dot bg-emerald-400/70"></span>
            <span class="ml-2 text-xs font-mono text-slate-400">ticket execution</span>
          </div>
          <img src="/public/images/screenshots/agent-ticket-execution.png" alt="A ticket executing in LFG: live logs, diff and review state" loading="lazy" class="w-full block" />
        </div>
      </div>
    </div>
  </section>

  <!-- PREVIEW -->
  <section id="preview" class="band py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-12">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Live preview</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900">Every change, running live inside LFG.</h2>
        <p class="text-slate-600 text-lg mt-4 leading-relaxed">
          No pulling branches, no local setup, no "works on my machine". LFG stands the app up in its sandbox and opens it in a browser right next to the ticket, at its own URL, with its logs, its databases and its setup steps a click away. Share the link with a stakeholder, switch to tablet or phone width, or run it on your own computer with LFG Desktop.
        </p>
      </div>
      <div class="mb-10">${frame(`${S}/lfg-preview-tab.webp`, "An app built by LFG running in the Preview tab at its own URL", "your-project / preview")}</div>
      <div class="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
        ${PREVIEW_STEPS.map(([name, body], i) => html`
          <div class="rounded-2xl border border-slate-200 bg-white p-5">
            <p class="text-xs font-semibold text-slate-400 tabular-nums mb-2">${i + 1}</p>
            <p class="font-display font-bold text-slate-900 mb-1.5">${name}</p>
            <p class="text-sm text-slate-600 leading-relaxed">${body}</p>
          </div>`)}
      </div>
    </div>
  </section>

  <!-- QA -->
  <section id="qa" class="band-tint py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-12">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Verification</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900">A QA agent that doesn't take the code's word for it.</h2>
        <p class="text-slate-600 text-lg mt-4 leading-relaxed">
          A model that has read the diff will write tests that check what the code does, not what the ticket asked for. Those pass every time and tell you nothing. LFG checks them mechanically.
        </p>
      </div>
      <div class="grid md:grid-cols-3 gap-6">
        <div class="rounded-2xl border border-slate-200 bg-white p-7">
          <div class="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mb-5"><i data-lucide="circle-x" class="w-5 h-5"></i></div>
          <h3 class="font-display font-bold text-lg mb-2">Red: before the change</h3>
          <p class="text-sm text-slate-600 leading-relaxed">Each new test runs against the code as it was before the ticket. It should fail, because the feature is not there yet.</p>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-white p-7">
          <div class="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-5"><i data-lucide="circle-check" class="w-5 h-5"></i></div>
          <h3 class="font-display font-bold text-lg mb-2">Green: after the change</h3>
          <p class="text-sm text-slate-600 leading-relaxed">The same test runs against the new code. It should pass. Only tests that flip are kept, committed to the ticket's branch.</p>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-white p-7">
          <div class="w-11 h-11 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center mb-5"><i data-lucide="video" class="w-5 h-5"></i></div>
          <h3 class="font-display font-bold text-lg mb-2">Recorded evidence</h3>
          <p class="text-sm text-slate-600 leading-relaxed">Frontend tickets get a walkthrough recorded in a real browser; API tickets get the calls and responses. Both sit on the ticket's Preview tab.</p>
        </div>
      </div>
    </div>
  </section>

  <!-- NEW -->
  <section id="new" class="relative bg-slate-900 py-16 overflow-hidden">
    <div class="absolute -top-20 left-1/3 w-96 h-96 rounded-full bg-indigo-500/20 blur-3xl"></div>
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative">
      <p class="text-xs font-bold text-pink-400 uppercase tracking-wider mb-3">New in LFG</p>
      <h2 class="font-display font-bold text-3xl md:text-4xl text-white mb-4 max-w-3xl">More of the lifecycle, in the same place.</h2>
      <p class="text-slate-300 text-lg leading-relaxed max-w-3xl mb-10">
        Each one feeds the same PRDs, docs and tickets: a whiteboard becomes requirements, an approved design rides along with its tickets, and evals check the AI agents those tickets build.
      </p>
      <div class="grid sm:grid-cols-3 gap-4">
        ${NEW_FEATURES.map(([icon, anchor, title, body]) => html`
          <a href="#${anchor}" class="group rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 p-6 transition-colors">
            <div class="w-10 h-10 rounded-xl bg-white/10 text-indigo-300 flex items-center justify-center mb-4"><i data-lucide="${icon}" class="w-5 h-5"></i></div>
            <h3 class="font-display font-bold text-white mb-1.5">${title}</h3>
            <p class="text-sm text-slate-300 leading-relaxed">${body}</p>
          </a>`)}
      </div>
    </div>
  </section>

  <!-- WHITEBOARDS -->
  <section id="whiteboards" class="band py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid lg:grid-cols-12 gap-12 items-center">
        <div class="lg:col-span-5">
          <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Whiteboards</p>
          <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 mb-5">Think out loud, together. The agent draws too.</h2>
          <p class="text-slate-600 text-lg leading-relaxed mb-6">
            Every project has live whiteboards: an open canvas with sticky notes, shapes, frames, arrows, pens and comments. Ask LFG to sketch a screen, map a flow or brainstorm, and it draws on the same board you're on, with everything it knows about the project.
          </p>
          <ul class="space-y-3">
            ${[
              "Live for everyone: cursors, names, selections and edits as they happen.",
              "The agent reads the board and your selection, so “what does this mean?” just works.",
              "Turn a board into a PRD, or a cluster of notes into tickets, in one message.",
              "Share a link with people outside the project; they join without an account.",
              "In a meeting, the LFG bot opens a board and shares it with the call.",
            ].map((d) => html`<li class="flex gap-3 text-slate-600"><i data-lucide="check" class="w-4 h-4 text-brand-600 mt-1 shrink-0"></i><span class="leading-relaxed">${d}</span></li>`)}
          </ul>
        </div>
        <div class="min-w-0 lg:col-span-7 relative pb-16">
          ${frame(`${S}/lfg-whiteboard-agent.webp`, "Asked to sketch a login screen, the LFG agent draws the sign-in and invoices screens with the flow between them", "invoicing / whiteboard")}
          <div class="hidden sm:block absolute -bottom-2 -right-6 w-[48%] rotate-[2deg]">
            ${frame(`${S}/lfg-whiteboard-drawing.webp`, "A full illustration drawn by the board agent from shapes people can edit", "the agent can draw pictures, too")}
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- DESIGN BEFORE BUILD -->
  <section id="design" class="band-tint py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-12">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Preview before you build</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 mb-5">See the feature in your app before a line is written.</h2>
        <p class="text-slate-600 text-lg leading-relaxed">
          Ask for a design and LFG reads your real navigation, page and styles from the repository, pinned to a commit, and renders the new feature inside them as clickable screens. No sandbox to start, nothing to install. You review the cards in the chat, ask for changes, and only the approved screens go to the build.
        </p>
      </div>
      <div class="mb-10">${frame(`${S}/lfg-design-preview.webp`, "A source-based design preview of a refund drawer, drawn inside the app's real sidebar and invoices page", "your-project / chat")}</div>
      <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        ${DESIGN_STEPS.map(([icon, name, body]) => html`
          <div class="rounded-2xl border border-slate-200 bg-white p-6">
            <div class="w-10 h-10 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center mb-4"><i data-lucide="${icon}" class="w-5 h-5"></i></div>
            <p class="font-display font-bold text-slate-900 mb-1.5">${name}</p>
            <p class="text-sm text-slate-600 leading-relaxed">${body}</p>
          </div>`)}
      </div>
    </div>
  </section>

  <!-- EVALS -->
  <section id="evals" class="band py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid lg:grid-cols-12 gap-12 items-start">
        <div class="lg:col-span-5 lg:sticky lg:top-28">
          <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">In-system evals</p>
          <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 mb-5">Building an AI agent? Know it behaves before your users find out.</h2>
          <p class="text-slate-600 text-lg leading-relaxed mb-6">
            Type <code class="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[0.9em] text-brand-700">/evals</code> in the project chat. LFG reads the agent your project is building, its instructions and its tools, straight from the code, and writes a suite of scenarios: the everyday requests, the edge cases, and the things it must refuse.
          </p>
          <ul class="space-y-3">
            ${EVAL_POINTS.map((d) => html`<li class="flex gap-3 text-slate-600"><i data-lucide="check" class="w-4 h-4 text-brand-600 mt-1 shrink-0"></i><span class="leading-relaxed">${d}</span></li>`)}
          </ul>
        </div>
        <div class="min-w-0 lg:col-span-7 space-y-6">
          ${frame(`${S}/lfg-evals-table.webp`, "Eight scenarios run against three models, with pass or fail per scenario, pass rate, reply time and tokens", "your-project / chat · evals")}
          ${frame(`${S}/lfg-evals-conversation.webp`, "One eval conversation: a simulated caller pushes for another patient's appointment and the model gives it away, failing a criterion", "why a model failed")}
        </div>
      </div>
    </div>
  </section>

  <!-- MODELS -->
  <section id="models" class="band-tint py-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="text-center max-w-2xl mx-auto mb-10">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Model-agnostic</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900">Any model, on the plans you already pay for.</h2>
        <p class="text-slate-600 text-lg mt-4">
          Sign in with your team's Claude or ChatGPT subscription, or use API keys. Switch per project, task, cost or client policy. Admins decide which models and subscriptions each team may use.
        </p>
      </div>
      ${ModelStrip()}
      <div class="mt-10 grid sm:grid-cols-3 gap-4 text-center">
        ${[["Claude Code", "Anthropic models, on a Claude plan or API key"],
           ["Codex", "OpenAI models, on a ChatGPT plan or API key"],
           ["Pi", "Gemini, DeepSeek, Kimi, GLM and other providers"]].map(([n, b]) => html`
          <div class="rounded-2xl border border-slate-200 bg-white p-5">
            <p class="font-display font-bold text-slate-900">${n}</p>
            <p class="text-sm text-slate-600 mt-1">${b}</p>
          </div>`)}
      </div>
    </div>
  </section>

  <!-- INTEGRATIONS -->
  <section id="integrations" class="band py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-12">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Your tooling</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900">Works with what your company already runs.</h2>
        <p class="text-slate-600 text-lg mt-4 leading-relaxed">
          The factory fits into your existing workflow rather than replacing it, and we customise the pipeline (templates, definition of done, review rules, stack conventions) to how your business delivers.
        </p>
      </div>
      <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
        ${INTEGRATIONS.map(([icon, title, body]) => html`
          <div class="rounded-2xl border border-slate-200 bg-white p-7">
            <div class="w-10 h-10 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center mb-4"><i data-lucide="${icon}" class="w-5 h-5"></i></div>
            <h3 class="font-display font-bold text-base mb-2">${title}</h3>
            <p class="text-sm text-slate-600 leading-relaxed">${body}</p>
          </div>`)}
      </div>
    </div>
  </section>

  <!-- DEPLOY -->
  <section class="bg-slate-900 py-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid md:grid-cols-2 gap-10 items-center">
        <div>
          <p class="text-xs font-bold text-brand-400 uppercase tracking-wider mb-3">Run it your way</p>
          <h2 class="font-display font-bold text-3xl text-white leading-tight mb-4">Hosted, self-hosted, or set up for you.</h2>
          <p class="text-slate-300 leading-relaxed">
            Use LFG in the cloud, run the open-source core on your own infrastructure, or have us install, configure and customise a factory for your team. We can also run it for you and own the outcome.
          </p>
        </div>
        <div class="flex flex-col gap-3">
          <a href="/auth/register" class="px-6 py-3.5 rounded-xl bg-white text-slate-900 font-semibold hover:bg-slate-100 transition-colors inline-flex items-center justify-between gap-2">Start free in the cloud <i data-lucide="arrow-right" class="w-4 h-4"></i></a>
          <a href="/self-host/" class="px-6 py-3.5 rounded-xl border border-white/20 text-white font-semibold hover:border-white/40 transition-colors inline-flex items-center justify-between gap-2">Self-host and managed setup <i data-lucide="arrow-right" class="w-4 h-4"></i></a>
          <a href="/services/" class="px-6 py-3.5 rounded-xl border border-white/20 text-white font-semibold hover:border-white/40 transition-colors inline-flex items-center justify-between gap-2">Have us deliver it <i data-lucide="arrow-right" class="w-4 h-4"></i></a>
        </div>
      </div>
    </div>
  </section>

</main>

${SiteFooter()}

</body>
</html>
`;
