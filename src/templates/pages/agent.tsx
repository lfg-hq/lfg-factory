import { html } from "hono/html";
import { SiteHead, SiteNav, SiteFooter } from "../components/site.tsx";
import { ModelStrip } from "../components/model-strip.tsx";
import { LifecycleRail } from "../components/lifecycle.tsx";

/**
 * /agent/ — the platform page.
 *
 * The homepage says what LFG does for a team; this page shows the machinery
 * that makes those claims true: the agent sessions it orchestrates, the
 * sandboxes they run in, the in-app preview, the QA agent, and how it plugs
 * into a company's models, subscriptions and tools. Every capability named
 * here exists in the product today.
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
  ["presentation", "whiteboards", "Live whiteboards", "A shared canvas the agent can read and draw on, live for everyone in the room.", true],
  ["layout-template", "design", "Preview before you build", "Real screens of a feature, drawn inside your app's own layout, approved before the build.", true],
  ["git-fork", "architecture", "Architecture first", "Technical analysis and sequence diagrams your architect signs off before tickets run.", false],
  ["layers", "orchestration", "Parallel agents", "Claude Code, Codex and Pi sessions in their own sandboxes and branches, coordinated by the plan.", false],
  ["monitor-play", "preview", "Live preview", "Every change running at its own URL inside LFG, with its databases and logs.", false],
  ["flask-conical", "evals", "QA and evals", "Tests that must flip red to green, and eval suites for the AI agents you build.", true],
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
  title: "The LFG Platform | Whiteboards, design previews, orchestration, live preview and evals",
  description: "How LFG works under the hood: live whiteboards the agent draws on, design previews of a feature before it is built, Claude Code, Codex and Pi sessions in parallel sandboxes, a live preview of every change, a QA agent that proves its tests, and evals for the AI agents you build.",
  path: "/agent/",
  image: "/public/images/screenshots/lfg-design-preview.webp",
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
            Sketch it. See it.
            <span class="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-pink-500">Build it. Prove it.</span>
          </h1>
          <p class="text-lg text-slate-600 mt-6 leading-relaxed animate-fade-up">
            One workspace for the whole lifecycle. Your team thinks out loud on a live whiteboard, reviews the feature as real screens before a line is written, then LFG orchestrates Claude Code, Codex and Pi in parallel sandboxes, runs every change in a live preview, and checks it, including evals for the AI agents you ship.
          </p>
          <div class="mt-8 flex flex-col sm:flex-row gap-3 animate-fade-up">
            <a href="/auth/register" class="px-7 py-3.5 rounded-full bg-slate-900 text-white font-semibold hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2">
              Try LFG free <i data-lucide="arrow-right" class="w-4 h-4"></i>
            </a>
            <a href="#tour" class="px-7 py-3.5 rounded-full border border-slate-300 bg-white text-slate-800 font-semibold hover:border-brand-400 hover:text-brand-700 transition-colors inline-flex items-center justify-center gap-2">
              Take the tour
            </a>
          </div>
        </div>
        <div class="min-w-0 lg:col-span-7 animate-fade-up relative pb-10 sm:pb-16" style="animation-delay:.12s">
          ${frame(`${S}/lfg-design-preview.webp`, "LFG drawing a refund flow as real screens inside the app's own layout, before it is built", "your-project / chat · design preview")}
          <div class="hidden sm:block absolute -bottom-2 -left-6 w-[46%] rotate-[-2deg]">
            ${frame(`${S}/lfg-whiteboard-agent.webp`, "The LFG agent sketching a sign-in flow on a live whiteboard", "whiteboard")}
          </div>
          <div class="hidden sm:block absolute -bottom-6 -right-4 w-[42%] rotate-[2deg]">
            ${frame(`${S}/lfg-evals-table.webp`, "An eval suite run across three models, pass and fail per scenario", "evals")}
          </div>
        </div>
      </div>
      <div class="mt-16 animate-fade-up">${LifecycleRail()}</div>
    </div>
  </section>

  <!-- TOUR -->
  <section id="tour" class="band py-16">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="text-center max-w-2xl mx-auto mb-10">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">What's inside</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900">Everything between an idea and a proven release.</h2>
      </div>
      <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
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

  <!-- WHITEBOARDS -->
  <section id="whiteboards" class="band-tint py-20">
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
  <section id="design" class="band py-20">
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

  <!-- ARCHITECTURE -->
  <section id="architecture" class="band-tint py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-12">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Architecture decisions</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 mb-5">Designed before it's built.</h2>
        <p class="text-slate-600 text-lg leading-relaxed">
          Before a single ticket runs, LFG writes the technical analysis for the epic: what is being built, how, in plain language, and the key flows as sequence diagrams with their failure paths. Agents build against decisions your architect has already approved, so they don't make them up halfway through a session.
        </p>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div class="min-w-0">${frame(`${S}/lfg-analysis.webp`, "An LFG technical analysis in plain language", "technical analysis")}</div>
        <div class="min-w-0 lg:mt-16">${frame(`${S}/lfg-key-flows.webp`, "A sequence diagram of a key flow", "key flows")}</div>
      </div>
    </div>
  </section>

  <!-- ORCHESTRATION -->
  <section id="orchestration" class="band py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid lg:grid-cols-2 gap-12 items-center">
        <div>
          <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Orchestration</p>
          <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 mb-5">Coding agents, run at scale.</h2>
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
  <section id="preview" class="band-tint py-20">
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
  <section id="qa" class="band py-20">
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

  <!-- EVALS -->
  <section id="evals" class="band-tint py-20">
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
  <section id="models" class="band py-20">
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
  <section id="integrations" class="band-tint py-20">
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
