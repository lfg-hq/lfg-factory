import { html } from "hono/html";
import { SiteHead, SiteNav, SiteFooter } from "../components/site.tsx";
import { ModelStrip } from "../components/model-strip.tsx";
import { SHOTS, livePreview, appWindow, showcase, branchPreview } from "../components/app-shots.tsx";
import { WalkthroughVideo, CredibilityStrip } from "../components/trust.tsx";
import { getPortfolioProject } from "../../data/portfolio.ts";
import type { BlogPost } from "../../utils/blog.ts";

/**
 * Homepage.
 *
 * Told as a story in four chapters, because that is how a project actually
 * moves through LFG: decide what to build → settle the architecture → turn it
 * into tickets and agents → prove it works. The tension comes first (the model
 * writes the code; everything around it decides whether you ship), and every
 * chapter is backed by a real screenshot of the product doing that job.
 *
 * Positioning rules: LFG amplifies teams (5–10x capacity), it does not replace
 * them; no invented metrics or fake speed; no fear-led framing.
 */



/** The questions coding agents leave open, each paired with what LFG produces to answer it. */
const BEFORE: Array<[question: string, answer: string]> = [
  ["Is this the right thing to build?", "A scoped PRD your team reviews"],
  ["Does it fit the architecture we have?", "A technical analysis with sequence diagrams"],
  ["What does done actually mean?", "Acceptance criteria on every ticket"],
];
const AFTER: Array<[question: string, answer: string]> = [
  ["Does it run, or does it just compile?", "A live preview of every change"],
  ["Do the tests test anything?", "Tests proven against the code before and after"],
  ["Who signed off, and why?", "An approval trail from intent to merge"],
];

/**
 * One question card. Questions rise in one after another, then LFG's answers
 * tick in under each, so the section plays out its own argument on scroll.
 * Delays are per item: all six questions first, then the six answers.
 */
const questionCard = (label: string, items: Array<[string, string]>, offset: number) => html`
  <div class="rounded-2xl border border-white/10 p-8">
    <p class="text-xs font-bold text-slate-400 uppercase tracking-wider mb-6">${label}</p>
    <ul class="space-y-5">
      ${items.map(([q, a], i) => html`
        <li class="qa-item flex items-start gap-3" style="--q:${(offset + i) * 140}ms; --a:${1100 + (offset + i) * 260}ms">
          <span class="qa-check mt-1 w-5 h-5 rounded-full bg-brand-500 text-white flex items-center justify-center shrink-0">
            <i data-lucide="check" class="w-3 h-3"></i>
          </span>
          <div>
            <p class="font-display text-xl text-white leading-snug">${q}</p>
            <p class="qa-answer text-sm font-semibold text-brand-300 mt-1">${a}</p>
          </div>
        </li>`)}
    </ul>
  </div>`;

const GOVERNANCE: Array<[icon: string, title: string, body: string]> = [
  ["git-pull-request-arrow", "Traceable from intent to merge",
   "Every commit links to a ticket, every ticket to a requirement, every requirement to the decision behind it."],
  ["user-check", "Human approval gates",
   "Agents propose. People approve the plan, the architecture and the final change before anything ships."],
  ["history", "A complete audit trail",
   "Agent sessions, diffs, test runs, recordings and approvals, kept on the record after the work ships."],
  ["shield-check", "Model and access policy",
   "Admins decide which models and subscriptions each team and project may use, and who can access what."],
  ["box", "Isolated execution",
   "Every agent session runs in its own sandbox, on its own branch. Never against main, never on a laptop."],
  ["server", "Your infrastructure, if you need it",
   "Self-host the whole factory, so code, data and keys never leave your environment."],
];

/** Client work, each with how long the factory took to deliver it. */
const PROOF: Array<{ slug: string; time: string }> = [
  { slug: "accounts-payable-automation", time: "3 weeks" },
  { slug: "ringdesk", time: "5 days" },
  { slug: "screenline", time: "12 days" },
];

const proofCard = ({ slug, time }: { slug: string; time: string }) => {
  const p = getPortfolioProject(slug)!;
  return html`
  <a href="/portfolio/${p.slug}/" class="h-card group flex flex-col rounded-2xl p-6">
    <p class="h-muted text-xs font-medium">${p.client}</p>
    <p class="h-accent font-display font-semibold text-4xl tracking-tight mt-5">${time}</p>
    <p class="h-muted text-sm mt-1">${p.proof}</p>
    <div class="h-rule my-5"></div>
    <h3 class="h-ink font-display font-semibold text-lg">${p.name}</h3>
    <p class="h-muted text-sm leading-relaxed mt-1">${p.tagline}</p>
    <span class="h-ink mt-auto pt-6 text-sm font-semibold inline-flex items-center gap-1.5">Read the case study <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i></span>
  </a>`;
};

const chapter = (num: string, label: string) => html`
  <p class="flex items-center gap-3 mb-5">
    <span class="font-mono text-xs font-semibold text-brand-600">${num}</span>
    <span class="h-px w-8 bg-brand-200"></span>
    <span class="text-xs font-bold text-slate-500 uppercase tracking-wider">${label}</span>
  </p>`;


export const HomePage = ({ posts = [] }: { posts?: BlogPost[]; turnstileSiteKey?: string }) => html`
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
<head>
${SiteHead({
  title: "LFG | Production software, shipped in weeks",
  description: "LFG scopes the work, makes the architecture decisions, turns them into tickets and runs Claude Code, Codex and Pi across them in parallel. Every change comes back running in a live preview, tested against what you asked for.",
  path: "/",
  image: "/public/images/screenshots/app/chat-tickets-light.webp",
})}
<style>
  /* Homepage top: white, near-black type, 1px grey rules */
  .h-top { background:#FAFAFA; }
  .h-top + .h-top { border-top:1px solid #E5E7EB; }
  .h-top.h-flush { border-top:0 !important; }
  .h-ink { color:#0A0A0A; }
  .h-muted { color:#52525B; }
  .h-rule { height:1px; background:#E5E7EB; }
  .h-btn-primary { background:#0A0A0A; color:#fff; border:1px solid #0A0A0A; }
  .h-btn-primary:hover { background:#27272A; }
  .h-btn-secondary { background:#fff; color:#0A0A0A; border:1px solid #E5E7EB; }
  .h-btn-secondary:hover { border-color:#A1A1AA; }
  .h-card { background:#fff; border:1px solid #E5E7EB; transition:border-color .2s ease, transform .2s ease; }
  .h-card:hover { border-color:#A5B4FC; transform:translateY(-2px); box-shadow:0 14px 30px -18px rgba(79,70,229,.35); }
  /* A few touches of the brand indigo, nothing more */
  .h-accent { color:#4F46E5; }
  .h-pill { background:#EEF2FF; color:#4338CA; border:1px solid #E0E7FF; }
  .h-pill-dot { width:6px; height:6px; border-radius:50%; background:#6366F1; box-shadow:0 0 0 3px rgba(99,102,241,.18); }
  .h-wash::before { content:""; position:absolute; inset:18% -4% -6% -4%; z-index:0; pointer-events:none; border-radius:48px; filter:blur(48px);
    background:radial-gradient(45% 55% at 20% 40%, rgba(99,102,241,.14), transparent 70%), radial-gradient(40% 50% at 82% 65%, rgba(20,184,166,.10), transparent 70%); }
  .h-wash > * { position:relative; z-index:1; }
  .h-wash .showcase-tab[aria-selected="true"] { background:#4F46E5; border-color:#4F46E5; box-shadow:0 6px 16px -8px rgba(79,70,229,.7); }
  .h-wash .showcase-tab-n { color:#818CF8; }
  .h-wash .showcase-tab[aria-selected="true"] .showcase-tab-n { color:#C7D2FE; }
  .h-banner { background:#0A0A0A; }
  .h-banner::before { content:""; position:absolute; top:-40%; right:-10%; width:60%; height:180%; pointer-events:none;
    background:radial-gradient(closest-side, rgba(99,102,241,.35), transparent); filter:blur(10px); }
  html.dark .h-accent { color:#818CF8 !important; }
  html.dark .h-pill { background:rgba(99,102,241,.12); color:#A5B4FC; border-color:rgba(99,102,241,.28); }
  html.dark .h-wash::before { opacity:.8; }
  html.dark .h-wash .showcase-tab[aria-selected="true"] { background:#6366F1; border-color:#6366F1; color:#fff; }
  html.dark .h-banner { background:#11131a; }
  .h-chip { background:#fff; color:#0A0A0A; transition:background .2s ease; }
  .group:hover .h-chip { background:#E4E4E7; }
  .h-nudge { transition:transform .2s ease; }
  .group:hover .h-nudge { transform:translateX(4px); }
  html.dark .h-top { background:#0d1117; }
  html.dark .h-top + .h-top { border-top-color:rgba(255,255,255,.08); }
  html.dark .h-ink { color:#F4F4F5 !important; }
  html.dark .h-muted { color:#A1A1AA !important; }
  html.dark .h-rule { background:rgba(255,255,255,.08); }
  html.dark .h-btn-primary { background:#F4F4F5; color:#0A0A0A; border-color:#F4F4F5; }
  html.dark .h-btn-primary:hover { background:#D4D4D8; }
  html.dark .h-btn-secondary { background:#161b22; color:#F4F4F5; border-color:rgba(255,255,255,.14); }
  html.dark .h-card { background:#161b22; border-color:rgba(255,255,255,.08); }
  html.dark .h-card:hover { border-color:rgba(255,255,255,.24); }
  .qa-item { opacity: 0; transform: translateY(10px); }
  .qa-check { opacity: 0; transform: scale(.4); }
  .qa-answer { opacity: 0; transform: translateX(-6px); }
  .qa-on .qa-item { animation: qaRise .55s cubic-bezier(.2,.7,.2,1) var(--q) forwards; }
  .qa-on .qa-check { animation: qaPop .4s cubic-bezier(.3,1.6,.5,1) var(--a) forwards; }
  .qa-on .qa-answer { animation: qaSlide .45s ease-out calc(var(--a) + 120ms) forwards; }
  @keyframes qaRise { to { opacity: 1; transform: none; } }
  @keyframes qaPop { to { opacity: 1; transform: none; } }
  @keyframes qaSlide { to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) {
    .qa-item, .qa-check, .qa-answer { opacity: 1 !important; transform: none !important; animation: none !important; }
  }
</style>
</head>
<body class="text-slate-900 font-sans selection:bg-brand-600 selection:text-white">

${SiteNav({ active: "home" })}

<main>

  <!-- ═══════════ HERO ═══════════ -->
  <section class="h-top pt-32 sm:pt-40 pb-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mx-auto text-center">
        <p class="h-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold mb-7 animate-fade-up"><span class="h-pill-dot"></span>Built on the LFG software factory</p>
        <h1 class="h-ink font-display font-semibold text-4xl sm:text-6xl leading-[1.05] tracking-tight animate-fade-up">
          Production software, shipped <span class="h-accent">in weeks.</span>
        </h1>
        <p class="h-muted text-lg sm:text-xl mt-6 leading-relaxed animate-fade-up">
          We scope, build, test, and deploy production software using our own AI software factory. Approve the spec, click through live previews as features land, and own the repo from day one.
        </p>
        <div class="flex flex-col sm:flex-row gap-3 justify-center mt-9 animate-fade-up">
          <a href="/services/" class="h-btn-primary group px-6 py-3.5 rounded-full font-semibold inline-flex items-center justify-center gap-2 transition-colors">
            Start a project <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i>
          </a>
          <a href="/agent/" class="h-btn-secondary px-6 py-3.5 rounded-full font-semibold inline-flex items-center justify-center transition-colors">
            Deploy the factory for your team
          </a>
        </div>
      </div>

      <!-- The glass box: what a client sees while we build -->
      <div class="h-wash relative mt-20 animate-fade-up" style="animation-delay:.12s">
        <p class="h-muted text-center text-sm sm:text-base mb-6 max-w-2xl mx-auto">
          <span class="h-ink font-semibold">No weekly status calls.</span> Watch your software get scoped, built, and verified in real time.
        </p>
        ${showcase([SHOTS.prd, SHOTS.board, SHOTS.flows, SHOTS.design, SHOTS.tickets, { ...SHOTS.ticketBoard, tab: "Ticket board" }, SHOTS.git, branchPreview(), { ...SHOTS.evalPanel, tab: "Evals" }], { mode: "carousel", flat: true, eager: true })}
      </div>
    </div>
  </section>

  <!-- ═══════════ CLIENT PROOF ═══════════ -->
  <section class="h-top py-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-10">
        <div>
          <h2 class="h-ink font-display font-semibold text-3xl tracking-tight">Shipped for clients.</h2>
          <p class="h-muted mt-2">Requirement to production, and how long it took.</p>
        </div>
        <a href="/portfolio/" class="h-ink group text-sm font-semibold inline-flex items-center gap-1.5 shrink-0">All our work <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i></a>
      </div>
      <div class="grid md:grid-cols-3 gap-5">
        ${PROOF.map(proofCard)}
      </div>
    </div>
  </section>

  <!-- ═══════════ FACTORY BRIDGE ═══════════ -->
  <section class="h-top h-flush pb-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <a href="/agent/" class="h-banner group relative overflow-hidden block rounded-2xl px-7 py-9 sm:px-10 sm:py-10 border border-white/10">
        <div class="relative flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div class="max-w-xl">
            <p class="text-xs font-semibold uppercase tracking-[0.12em]" style="color:#A5B4FC">For engineering teams</p>
            <h2 class="font-display font-semibold text-2xl sm:text-3xl tracking-tight text-white mt-2">Run our software factory on your own repos.</h2>
            <p class="mt-3 leading-relaxed" style="color:#A1A1AA">The same pipeline we deliver with: scoping, parallel agents in isolated sandboxes, live previews and QA, on your Claude and ChatGPT plans.</p>
          </div>
          <span class="h-chip shrink-0 inline-flex items-center gap-2 rounded-full px-6 py-3 font-semibold">Explore the LFG Agent <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i></span>
        </div>
      </a>
    </div>
  </section>

  ${WalkthroughVideo()}

  <!-- ═══════════ THE TENSION ═══════════ -->
  <section class="bg-slate-900 py-24">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <p class="text-xs font-bold text-brand-400 uppercase tracking-wider mb-4">The new bottleneck</p>
      <h2 class="font-display font-bold text-3xl md:text-4xl lg:text-[2.5rem] text-white leading-tight">
        Writing code got fast.<br>
        <span class="text-slate-300">Deciding what to build, and knowing it works, didn't.</span>
      </h2>
      <p class="text-lg text-slate-400 mt-6 max-w-3xl leading-relaxed">
        Point a coding agent at a ticket and it writes the code. It won't ask whether the ticket was right, and it can't tell you whether the result actually works. Those questions used to be answered in planning meetings, design reviews and QA cycles. With agents writing the code, they're now the slowest part of shipping.
      </p>

      <div class="mt-14 grid md:grid-cols-2 gap-6" id="qa-cards">
        ${questionCard("Before the code", BEFORE, 0)}
        ${questionCard("After the code", AFTER, BEFORE.length)}
      </div>

      <p class="mt-12 font-display text-2xl text-white max-w-3xl leading-snug">
        LFG answers them on every ticket. Your agents write the code, your team makes the calls, and ships at <span class="text-brand-300">5&ndash;10x</span> its current capacity.
      </p>
    </div>
  </section>

  <!-- ═══════════ 01 · DECIDE WHAT TO BUILD ═══════════ -->
  <section id="decide" class="band py-24">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div class="lg:col-span-5">
          ${chapter("01", "Decide · Scope")}
          <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 leading-tight mb-5">It starts with a conversation, not a prompt.</h2>
          <p class="text-slate-600 text-lg leading-relaxed mb-5">
            Tell LFG what you want the way you'd tell a senior engineer. It reads your codebase, your docs and the tools you connect, then asks the questions they would ask before writing anything.
          </p>
          <p class="text-slate-600 text-lg leading-relaxed">
            What comes out is a requirements document your team can argue with: scope, priorities and acceptance criteria. Done is defined before the work starts, so at the end passing is a fact, not an opinion.
          </p>
        </div>
        <div class="lg:col-span-7 min-w-0">
          <div class="showcase showcase-glow">${appWindow(SHOTS.prd)}</div>
        </div>
      </div>
    </div>
  </section>

  <!-- ═══════════ 02 · ARCHITECTURE ═══════════ -->
  <section id="architecture" class="band-tint py-24">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-14">
        ${chapter("02", "Decide · Plan and Document")}
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 leading-tight mb-5">Architecture gets decided before anyone writes code, not discovered in a pull request.</h2>
        <p class="text-slate-600 text-lg leading-relaxed">
          For every epic, LFG writes a technical analysis: what is being built, how it will be built in plain language, and the key flows drawn as sequence diagrams. Your architect reviews the decisions in one sitting, while changing them still costs a conversation instead of a rewrite.
        </p>
      </div>

      ${showcase([SHOTS.analysis, SHOTS.flows], { mode: "carousel" })}

      <div class="mt-12 rounded-2xl border-l-4 border-brand-500 bg-white p-7 max-w-3xl">
        <p class="font-display font-bold text-lg text-slate-900">It's honest about what it hasn't proven yet.</p>
        <p class="text-slate-600 mt-2 leading-relaxed">
          A design is labelled a proposal. A diagram is labelled intended behaviour, not tested behaviour. Nothing is called verified until the code has run and the checks have passed.
        </p>
      </div>
    </div>
  </section>

  <!-- ═══════════ 03 · BUILD ═══════════ -->
  <section id="build" class="band py-24">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div class="lg:col-span-5">
          ${chapter("03", "Decide · Ticket, then Build · Implement")}
          <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 leading-tight mb-5">The plan becomes tickets. The tickets become agents.</h2>
          <p class="text-slate-600 text-lg leading-relaxed mb-5">
            Each epic gets its own branch. Each ticket carries its acceptance criteria and knows what it depends on. LFG hands them to Claude Code, Codex or Pi, each session in its own sandbox, as many at once as the dependency graph allows.
          </p>
          <p class="text-slate-600 text-lg leading-relaxed mb-7">
            No babysitting sessions, no copying context between them. Ticket forty knows what ticket three decided. Watch any session live, steer it, or let it run.
          </p>
          <div class="flex flex-wrap gap-2">
            ${["Claude Code", "Codex", "Pi", "Jira and Linear sync"].map((t) => html`<span class="text-sm font-medium px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700">${t}</span>`)}
          </div>
        </div>
        <div class="lg:col-span-7 min-w-0">
          ${showcase([SHOTS.ticketsPanel, SHOTS.actions], { mode: "stack" })}
        </div>
      </div>
    </div>
  </section>

  <!-- ═══════════ 04 · VERIFY ═══════════ -->
  <section id="verify" class="band-tint py-24">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-12">
        ${chapter("04", "Verify · Test and QA")}
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 leading-tight mb-5">&ldquo;All tests passed&rdquo; isn't proof. Seeing it run is.</h2>
        <p class="text-slate-600 text-lg leading-relaxed">
          An agent that has read its own diff will happily write tests that pass. So LFG doesn't take its word for it. Every change is stood up, exercised and checked against the acceptance criteria from chapter one, before a person spends a minute reviewing it.
        </p>
      </div>

      ${livePreview()}

      <div class="mt-10 grid md:grid-cols-3 gap-6">
        <div class="rounded-2xl border border-slate-200 bg-white p-7">
          <div class="w-11 h-11 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center mb-5"><i data-lucide="monitor-play" class="w-5 h-5"></i></div>
          <h3 class="font-display font-bold text-lg text-slate-900 mb-2">A live preview of every change</h3>
          <p class="text-sm text-slate-600 leading-relaxed">LFG works out how your app runs, starts its databases, applies migrations and seed data, and opens it right inside LFG at its own URL. Desktop, tablet or phone. No pulling branches.</p>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-white p-7">
          <div class="w-11 h-11 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center mb-5"><i data-lucide="flask-conical" class="w-5 h-5"></i></div>
          <h3 class="font-display font-bold text-lg text-slate-900 mb-2">Tests that have to earn their place</h3>
          <p class="text-sm text-slate-600 leading-relaxed">The QA agent writes tests from the acceptance criteria, then runs each one before and after the change. A test that passes both times proves nothing, so it's thrown out.</p>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-white p-7">
          <div class="w-11 h-11 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center mb-5"><i data-lucide="video" class="w-5 h-5"></i></div>
          <h3 class="font-display font-bold text-lg text-slate-900 mb-2">Recorded proof on the ticket</h3>
          <p class="text-sm text-slate-600 leading-relaxed">Frontend changes get a walkthrough recorded in a real browser. API changes get the actual requests and responses. Review starts from evidence.</p>
        </div>
      </div>
    </div>
  </section>

  <!-- ═══════════ GOVERNANCE ═══════════ -->
  <section id="governance" class="band py-24">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        <div class="lg:col-span-5 lg:sticky lg:top-28">
          <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-4">Governance</p>
          <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 leading-tight mb-5">Governance built in, not bolted on.</h2>
          <p class="text-slate-600 text-lg leading-relaxed mb-5">
            More agents shouldn't mean less control. Every requirement, architecture decision, ticket, agent session, test and approval in LFG is linked to the next.
          </p>
          <p class="text-slate-600 text-lg leading-relaxed">
            Six months from now, when someone asks why it was built this way and who approved it, the answer is one click away.
          </p>
        </div>
        <div class="lg:col-span-7 grid sm:grid-cols-2 gap-5">
          ${GOVERNANCE.map(([icon, title, body]) => html`
            <div class="rounded-2xl border border-slate-200 bg-white p-6">
              <div class="w-10 h-10 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center mb-4"><i data-lucide="${icon}" class="w-5 h-5"></i></div>
              <h3 class="font-display font-bold text-base text-slate-900 mb-2">${title}</h3>
              <p class="text-sm text-slate-600 leading-relaxed">${body}</p>
            </div>`)}
        </div>
      </div>
    </div>
  </section>

  <!-- ═══════════ YOUR STACK ═══════════ -->
  <section id="fit" class="bg-slate-900 py-24">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-14">
        <p class="text-xs font-bold text-brand-400 uppercase tracking-wider mb-4">Works with what you have</p>
        <h2 class="font-display font-bold text-3xl md:text-5xl text-white leading-tight">Runs on the plans you already pay for.</h2>
        <p class="text-lg text-slate-400 mt-6 leading-relaxed">
          No new model contract, no new tracker, no new way of working. LFG plugs into the subscriptions, repositories and tools your company already runs, and we shape it around how your business delivers software.
        </p>
      </div>
      <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
        ${[
          ["Your models", "Claude, GPT, Gemini, Grok, DeepSeek, Kimi, GLM. Pick per project, per task, or per client policy."],
          ["Your subscriptions", "Sign in with your team's Claude or ChatGPT plan, or bring API keys."],
          ["Your tools", "GitHub or GitLab, Jira or Linear, MCP servers and app connectors."],
          ["Your process", "Your templates, definition of done, review gates and stack conventions."],
        ].map(([t, b]) => html`
          <div class="border-t border-white/15 pt-5">
            <p class="font-display font-bold text-white mb-2">${t}</p>
            <p class="text-sm text-slate-400 leading-relaxed">${b}</p>
          </div>`)}
      </div>
      ${ModelStrip()}
    </div>
  </section>

  <!-- ═══════════ HOW WE WORK ═══════════ -->
  <section id="engage" class="band py-24">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-14">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-4">How we work</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900 leading-tight">We build the factory around your team. Or we run it for you.</h2>
      </div>

      <div class="grid md:grid-cols-3 gap-8 mb-14">
        ${[
          ["01", "Bring us the real problem.", "A product, a backlog that keeps slipping, a system nobody wants to touch. You know the business; we bring the machine."],
          ["02", "We set up the factory with you.", "In your cloud or ours. Connected to your repos, models and tools, and shaped to how your team already ships."],
          ["03", "Your team runs it, or we own the outcome.", "Your engineers hold the gates and ship at 5–10x. Or hand us the whole thing and accept verified pull requests."],
        ].map(([n, t, b]) => html`
          <div>
            <p class="font-mono text-sm font-semibold text-brand-600 mb-4">${n}</p>
            <h3 class="font-display font-bold text-xl text-slate-900 mb-3 leading-snug">${t}</h3>
            <p class="text-slate-600 leading-relaxed">${b}</p>
          </div>`)}
      </div>

      <div class="grid lg:grid-cols-2 gap-6">
        <a href="/self-host/" class="group rounded-2xl border border-brand-200 bg-white p-8 ring-1 ring-brand-100 hover:border-brand-400 transition-colors">
          <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-3">Set up your factory</p>
          <p class="font-display font-bold text-2xl text-slate-900 mb-3">For services firms and product teams.</p>
          <p class="text-slate-600 leading-relaxed mb-6">Self-hosted or a dedicated instance, customised to your delivery process, with your engineers holding the gates.</p>
          <span class="inline-flex items-center gap-2 font-semibold text-brand-700 group-hover:gap-3 transition-all">Self-host and setup <i data-lucide="arrow-right" class="w-4 h-4"></i></span>
        </a>
        <a href="/services/" class="group rounded-2xl border border-slate-200 bg-white p-8 hover:border-brand-300 transition-colors">
          <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-3">We own the outcome</p>
          <p class="font-display font-bold text-2xl text-slate-900 mb-3">For businesses that need software built.</p>
          <p class="text-slate-600 leading-relaxed mb-6">Agree the acceptance criteria up front. Watch every stage happen. Accept verified pull requests in your own repository.</p>
          <span class="inline-flex items-center gap-2 font-semibold text-brand-700 group-hover:gap-3 transition-all">Have it delivered <i data-lucide="arrow-right" class="w-4 h-4"></i></span>
        </a>
      </div>
    </div>
  </section>

  ${posts.length === 0 ? "" : html`
  <!-- ═══════════ BUILD NOTES ═══════════ -->
  <section class="band py-16">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-8">
        <h2 class="font-display font-bold text-2xl text-slate-900">Build notes</h2>
        <a href="/blog/" class="text-sm font-semibold text-brand-700 hover:gap-3 inline-flex items-center gap-2 transition-all">All posts <i data-lucide="arrow-right" class="w-4 h-4"></i></a>
      </div>
      <div class="grid md:grid-cols-3 gap-5">
        ${posts.slice(0, 3).map((post) => html`
          <a href="/blog/${post.slug}/" class="group rounded-2xl border border-slate-200 bg-white p-6 hover:border-brand-300 transition-colors">
            <p class="text-xs text-slate-500 mb-2">${post.dateDisplay} &middot; ${post.readingMinutes} min read</p>
            <h3 class="font-display font-bold text-base text-slate-900 leading-snug group-hover:text-brand-700 transition-colors">${post.title}</h3>
            <p class="text-sm text-slate-600 leading-relaxed mt-2 line-clamp-3">${post.excerpt}</p>
          </a>`)}
      </div>
    </div>
  </section>`}

  <!-- ═══════════ CTA ═══════════ -->
  ${CredibilityStrip()}

  <section id="start" class="band-tint py-24">
    <div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="text-center mb-10">
        <h2 class="font-display font-bold text-3xl md:text-5xl text-slate-900 mb-5 leading-tight">Don't test it on an easy ticket.</h2>
        <p class="text-slate-600 text-lg leading-relaxed">
          Send us something real: a product idea, a feature, the backlog item nobody wants. We'll come back with the scope, the architecture decisions and the plan, and show you what it looks like built and verified.
        </p>
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xl">
        <form id="start-form" class="space-y-4">
          <div class="grid sm:grid-cols-2 gap-3">
            <div>
              <label class="text-xs font-semibold text-slate-600 mb-1 block">Name *</label>
              <input name="name" required placeholder="Your name" class="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none bg-white" />
            </div>
            <div>
              <label class="text-xs font-semibold text-slate-600 mb-1 block">Email *</label>
              <input name="email" type="email" required placeholder="you@company.com" class="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none bg-white" />
            </div>
          </div>
          <div class="grid sm:grid-cols-2 gap-3">
            <div>
              <label class="text-xs font-semibold text-slate-600 mb-1 block">Company</label>
              <input name="company" placeholder="Company name" class="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none bg-white" />
            </div>
            <div>
              <label class="text-xs font-semibold text-slate-600 mb-1 block">What are you after?</label>
              <select name="intent" class="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none bg-white text-slate-700">
                <option value="project">Have software built and verified</option>
                <option value="pilot">Set up a factory for my team</option>
                <option value="other">Something else</option>
              </select>
            </div>
          </div>
          <div>
            <label class="text-xs font-semibold text-slate-600 mb-1 block">The work *</label>
            <textarea name="brief" required rows="5" placeholder="The harder the better. The more concrete it is, the more useful the plan we send back." class="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none bg-white resize-none"></textarea>
          </div>
          <div class="flex flex-col sm:flex-row gap-3">
            <button type="submit" class="flex-1 inline-flex items-center justify-center gap-2 bg-brand-600 hover:bg-brand-700 text-white py-3 rounded-lg font-semibold text-sm transition-colors">
              <i data-lucide="send" class="w-4 h-4"></i><span class="btn-text">Send it over</span>
            </button>
            <a href="/auth/register" class="flex-1 inline-flex items-center justify-center gap-2 border border-slate-300 bg-white text-slate-800 py-3 rounded-lg font-semibold text-sm hover:border-brand-400 hover:text-brand-700 transition-colors">
              Or try it yourself, free
            </a>
          </div>
          <div id="start-success" class="hidden text-center py-2 text-sm font-semibold text-emerald-600">
            <i data-lucide="check-circle" class="w-4 h-4 inline mr-1"></i>Got it. We will reply within one business day.
          </div>
          <div id="start-error" class="hidden text-center py-2 text-sm text-red-500"></div>
        </form>
      </div>
    </div>
  </section>

</main>

${SiteFooter()}

<script>


  // ── Question cards: play once when scrolled into view ────────
  (function () {
    var cards = document.getElementById('qa-cards');
    if (!cards) return;
    if (!('IntersectionObserver' in window)) { cards.classList.add('qa-on'); return; }
    var io = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) { cards.classList.add('qa-on'); io.disconnect(); }
    }, { threshold: 0.35 });
    io.observe(cards);
  })();

  // ── Project intake ────────────────────────────────────────────
  (function () {
    var form = document.getElementById('start-form');
    if (!form) return;
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = form.querySelector('button[type="submit"]');
      var btnText = form.querySelector('.btn-text');
      var ok = document.getElementById('start-success');
      var err = document.getElementById('start-error');
      ok.classList.add('hidden');
      err.classList.add('hidden');
      btn.disabled = true;
      btnText.textContent = 'Sending...';
      try {
        var res = await fetch('/api/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.fromEntries(new FormData(form).entries()))
        });
        if (res.ok) {
          form.reset();
          ok.classList.remove('hidden');
          lucide.createIcons();
        } else {
          var d = await res.json();
          err.textContent = d.error || 'Something went wrong. Please try again.';
          err.classList.remove('hidden');
        }
      } catch (e2) {
        err.textContent = 'Unable to submit. Email us at hello@lfg.run';
        err.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btnText.textContent = 'Send it over';
      }
    });
  })();
</script>

</body>
</html>
`;
