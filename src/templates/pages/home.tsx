import { html, raw } from "hono/html";
import { SiteHead, SiteNav, SiteFooter, GITHUB, GITHUB_ICON } from "../components/site.tsx";
import { SHOTS, showcase, branchPreview } from "../components/app-shots.tsx";
import { WalkthroughVideo, CredibilityStrip, FOUNDER } from "../components/trust.tsx";
import { ModelStrip } from "../components/model-strip.tsx";
import { getPortfolioProject } from "../../data/portfolio.ts";
import type { BlogPost } from "../../utils/blog.ts";

/**
 * Homepage — founder-led software factory & select builds.
 *
 * Designed for two concrete goals:
 *   1. Founding Factory Pilots — help engineering teams & software services firms
 *      stand up LFG on their own repos in 2 weeks using the Claude/Codex plans
 *      they already pay for.
 *   2. Select Client Builds — ship production AI systems, voice/workflow agents,
 *      and web apps directly on top of the factory, starting with a contained sprint.
 *
 * Claims stay strictly inside what ships today: GitHub & GitLab, Linear & Jira,
 * Claude Code / Codex / Gemini / open-weight models, Docker or Firecracker sandboxes.
 */

const TRUST: Array<[icon: string, label: string]> = [
  ["wallet", "Free to self-host (MIT core)"],
  ["server", "Runs on your repos & infra"],
  ["flask-conical", "Proven tests + live previews"],
  ["user-check", "Founder-led, zero handoffs"],
];

const STACK_TAGS = [
  "GitHub",
  "GitLab",
  "Linear",
  "Jira",
  "Docker",
  "Firecracker microVMs",
  "VPC / On-prem",
  "MIT Open Source",
];

const ADHOC = [
  "Prompt-driven diffs with no spec or architectural context",
  "Unverified PRs turning senior engineers into full-time reviewers",
  "Every developer juggling scattered local agent prompts and configs",
  "No audit trail, branch isolation, or proof that tests catch real changes",
];

const FACTORY = [
  "Scope, technical analysis, and acceptance criteria written before code",
  "Independent QA tests proven to fail before the change and pass after",
  "Orchestrates Claude Code, Codex, Gemini, or open-weight models per stage",
  "Isolated sandboxes, live branch previews, and a human approval gate on every PR",
];

const PILLARS: Array<{ id?: string; icon: string; title: string; body: string }> = [
  {
    icon: "list-tree",
    title: "Triage to spec, not prompt to slop",
    body: "Pull tickets from Linear or Jira (or write them in LFG). The pipeline reads your repo, drafts technical specs and sequence diagrams, and breaks work into dependency-aware tickets before an agent writes a line of code.",
  },
  {
    icon: "shuffle",
    title: "Runs on the AI plans you already pay for",
    body: "Bring Claude Code, Codex, Gemini, or open-weight models like DeepSeek, Kimi, and GLM—on existing team subscriptions or API keys. Route planning, coding, and review to different models with zero vendor lock-in.",
  },
  {
    icon: "box",
    title: "Isolated sandboxes and real verification",
    body: "Every ticket runs on its own branch inside a Docker container on your server or a Firecracker microVM. A separate QA step writes tests from acceptance criteria and boots a live preview before a human ever reviews the PR.",
  },
  {
    id: "governance",
    icon: "shield-check",
    title: "Your repos, your rules, your approval gate",
    body: "Open-source MIT core that deploys in your VPC or on-prem. Pull requests land under your existing branch protection with full traceability from requirement to diff—and nothing merges without a named engineer approving it.",
  },
];

/** The factory's seven stages, in order; the showcase groups its screens under them. */
const STAGES = ["Scope", "Plan", "Document", "Ticket", "Implement", "Test", "QA"];

/** Four real client systems shipped through the factory — no repeated duration text. */
const PROOF: Array<{ slug: string; metric: string; submetric: string; name: string; client: string; body: string }> = [
  {
    slug: "tia",
    metric: "894 commits",
    submetric: "8 months · 217 test files",
    name: "TIA — AI Test Automation",
    client: "Software Testing Services Firm · India",
    body: "Playwright automation platform that observes live web apps step by step, compiles working paths into plain tests, and heals locators without weakening assertions.",
  },
  {
    slug: "accounts-payable-automation",
    metric: "3 weeks",
    submetric: "First commit to production · 600+ tests",
    name: "Invoice Processing Platform",
    client: "Multi-site Retail Operator · Australia",
    body: "Rules-first accounts payable system extracting supplier PDFs, emails, and links with quoted evidence, reconciling statements, and staging draft bills in Xero.",
  },
  {
    slug: "screenline",
    metric: "12 days",
    submetric: "19 scoped tickets · 113 test cases",
    name: "Screenline Voice Screening",
    client: "Recruiting Firm · India",
    body: "Recruiter workspace where a realtime voice agent runs consented first-round phone screens and returns verbatim quote-backed notes with human-in-the-loop gates.",
  },
  {
    slug: "ringdesk",
    metric: "5 days",
    submetric: "Scaffold to live clinic phone line",
    name: "RingDesk AI Front Desk",
    client: "Dental Practice · United States",
    body: "Multi-tenant voice agent handling overflow and after-hours clinic calls, checking real Cal.com availability, booking confirmed slots, and routing emergencies safely.",
  },
];

const OWN_PRODUCTS = [
  { slug: "mags-sandboxes", name: "Mags Sandboxes", note: "Firecracker microVMs for AI agents" },
  { slug: "kitereach", name: "KiteReach", note: "Live SaaS video & content studio" },
  { slug: "easylogs", name: "Easylogs", note: "Go log search, metrics & alerting" },
];

/**
 * The questions a buyer has before booking a call. Answers stay inside what the
 * rest of the site already claims; they also feed the FAQPage structured data.
 */
const FAQ: Array<{ q: string; a: string; link?: [href: string, label: string] }> = [
  {
    q: "What does it cost?",
    a: "LFG itself is free: the core is MIT-licensed and you can self-host it without ever talking to me. Model usage is billed to your own Claude, Codex or API accounts and is never resold through me. What you pay for is my time. Pilot setup is at reduced founding rates for the first three teams, and client builds are quoted against a written scope before any work starts.",
  },
  {
    q: "You're one person. What happens if you're unavailable?",
    a: "The factory does not depend on me to keep running. It is MIT-licensed, installed on your infrastructure, and wired to your own repos, tracker and model accounts, so the pilot ends with a setup your team can operate without me. On client builds, all code, tests, docs and infra config land in your repository from the first commit, so any engineer can pick the work up.",
  },
  {
    q: "Does our code leave our infrastructure?",
    a: "Self-hosted, LFG, its database and its sandboxes all run on your own servers. The only thing that leaves is what the coding agents send to the model provider you choose, under the accounts and data terms you already have with that provider. You pick the model for each stage, including open-weight models.",
    link: ["/self-host/", "How self-hosting works"],
  },
  {
    q: "We already use Claude Code or Codex. Why add this?",
    a: "Keep them: LFG runs Claude Code and Codex as its workers. What it adds is the pipeline around them. Specs and acceptance criteria are written before code, a separate QA step writes tests proven to fail before the change and pass after, every ticket gets an isolated branch with a live preview, and a human approves every pull request.",
    link: ["/vs-coding-agents/", "LFG vs. Claude Code and Codex"],
  },
  {
    q: "What happens after the two-week pilot, and what if it doesn't work for us?",
    a: "You compare delivery speed and review load against your own baseline, on your own tickets, and decide from that. If it works, keep running the MIT setup yourself or have me keep customising and operating it. If it doesn't, you stop there. There is no lock-in contract either way, and nothing merged without your own engineer approving it.",
  },
  {
    q: "Can I try it before talking to you?",
    a: "Yes. Clone the repository and run it on your own machine or server, or sign up for the hosted app. Both are open without a call.",
    link: ["/auth/register", "Try the hosted app"],
  },
];

const FAQ_JSONLD = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: "LFG",
      url: "https://lfg.run/",
      logo: "https://lfg.run/public/images/logo_lfg.png",
      sameAs: [GITHUB],
    },
    {
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ],
}).replace(/</g, "\\u003c");

const proofCard = (c: (typeof PROOF)[number]) => {
  const p = getPortfolioProject(c.slug);
  const href = p ? `/portfolio/${p.slug}/` : "/portfolio/";
  return html`
  <a href="${href}" class="h-card group flex flex-col rounded-2xl p-6 sm:p-7">
    <div class="flex items-center justify-between gap-3">
      <p class="h-muted text-xs font-semibold uppercase tracking-[0.08em]">${c.client}</p>
      <span class="h-pill text-[11px] font-semibold px-2.5 py-0.5 rounded-full shrink-0">Client build</span>
    </div>
    <p class="h-accent font-display font-semibold text-3xl sm:text-4xl tracking-tight mt-5">${c.metric}</p>
    <p class="h-muted text-xs font-medium mt-1">${c.submetric}</p>
    <div class="h-rule my-5"></div>
    <h3 class="h-ink font-display font-semibold text-lg">${c.name}</h3>
    <p class="h-muted text-sm leading-relaxed mt-1.5">${c.body}</p>
    <span class="h-ink mt-auto pt-6 text-sm font-semibold inline-flex items-center gap-1.5">Read the case study <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i></span>
  </a>`;
};

const callHref = FOUNDER.bookingUrl ?? "/?intent=call#start";
const callExternal = Boolean(FOUNDER.bookingUrl);

export const HomePage = ({ posts = [], turnstileSiteKey = "" }: { posts?: BlogPost[]; turnstileSiteKey?: string }) => html`
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
<head>
${SiteHead({
  title: "LFG | Ship verified software faster with an AI software factory",
  description: "Open-source, model-agnostic AI software factory. Set it up on your repos with me in a 2-week founding pilot, or hire me to ship your next production AI or web system on top of it.",
  path: "/",
  image: "/public/images/social/home-og.jpg",
})}
<script type="application/ld+json">${raw(FAQ_JSONLD)}</script>
${turnstileSiteKey ? html`<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>` : ""}
<style>
  /* Homepage top: crisp light neutral, near-black type, 1px hairline rules */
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
  .h-btn-accent { background:#4F46E5; color:#fff; border:1px solid #4F46E5; }
  .h-btn-accent:hover { background:#4338CA; }
  .h-card { background:#fff; border:1px solid #E5E7EB; transition:border-color .2s ease, transform .2s ease, box-shadow .2s ease; }
  .h-card:hover { border-color:#A5B4FC; transform:translateY(-2px); box-shadow:0 14px 30px -18px rgba(79,70,229,.35); }
  .h-offer { background:#fff; border:1px solid #E5E7EB; transition:border-color .2s ease, box-shadow .2s ease; }
  .h-offer-featured { border-color:#C7D2FE; box-shadow:0 20px 44px -28px rgba(79,70,229,.35); }
  .h-accent { color:#4F46E5; }
  .h-pill { background:#EEF2FF; color:#4338CA; border:1px solid #E0E7FF; }
  .h-pill-emerald { background:#ECFDF5; color:#047857; border:1px solid #A7F3D0; }
  .h-pill-dot { width:6px; height:6px; border-radius:50%; background:#6366F1; box-shadow:0 0 0 3px rgba(99,102,241,.18); }
  .h-wash::before { content:""; position:absolute; inset:18% -4% -6% -4%; z-index:0; pointer-events:none; border-radius:48px; filter:blur(48px);
    background:radial-gradient(45% 55% at 20% 40%, rgba(99,102,241,.14), transparent 70%), radial-gradient(40% 50% at 82% 65%, rgba(20,184,166,.10), transparent 70%); }
  .h-wash > * { position:relative; z-index:1; }
  .h-wash .showcase-tab[aria-selected="true"] { background:#4F46E5; border-color:#4F46E5; box-shadow:0 6px 16px -8px rgba(79,70,229,.7); }
  .h-wash .showcase-tab-n { color:#818CF8; }
  .h-wash .showcase-tab[aria-selected="true"] .showcase-tab-n { color:#C7D2FE; }
  .h-nudge { transition:transform .2s ease; }
  .group:hover .h-nudge { transform:translateX(4px); }
  .h-trust { color:#52525B; }
  .h-trust i { color:#6366F1; }
  .h-dark { background:#0A0A0A; }
  .h-icon { background:#EEF2FF; color:#4F46E5; }
  .h-chip { background:#fff; border:1px solid #E5E7EB; color:#3F3F46; }
  .h-quiet { background:#F4F4F5; border:1px solid #E5E7EB; }
  .h-faq { background:#fff; border:1px solid #E5E7EB; }
  .h-faq[open] { border-color:#C7D2FE; }
  .h-faq summary { list-style:none; }
  .h-faq summary::-webkit-details-marker { display:none; }
  .h-faq-icon { transition:transform .2s ease; }
  .h-faq[open] .h-faq-icon { transform:rotate(45deg); }
  .intent-tab { background:#F4F4F5; color:#52525B; border:1px solid transparent; transition:all .15s ease; }
  .intent-tab:hover { color:#0A0A0A; }
  .intent-tab[aria-pressed="true"] { background:#0A0A0A; color:#fff; border-color:#0A0A0A; }

  html.dark .h-top { background:#0d1117; }
  html.dark .h-top + .h-top { border-top-color:rgba(255,255,255,.08); }
  html.dark .h-ink { color:#F4F4F5 !important; }
  html.dark .h-muted { color:#A1A1AA !important; }
  html.dark .h-rule { background:rgba(255,255,255,.08); }
  html.dark .h-accent { color:#818CF8 !important; }
  html.dark .h-pill { background:rgba(99,102,241,.14); color:#A5B4FC; border-color:rgba(99,102,241,.28); }
  html.dark .h-pill-emerald { background:rgba(16,185,129,.12); color:#6EE7B7; border-color:rgba(16,185,129,.28); }
  html.dark .h-btn-primary { background:#F4F4F5; color:#0A0A0A; border-color:#F4F4F5; }
  html.dark .h-btn-primary:hover { background:#D4D4D8; }
  html.dark .h-btn-secondary { background:#161b22; color:#F4F4F5; border-color:rgba(255,255,255,.14); }
  html.dark .h-card, html.dark .h-offer { background:#161b22; border-color:rgba(255,255,255,.08); }
  html.dark .h-offer-featured { border-color:rgba(129,140,248,.4); }
  html.dark .h-card:hover { border-color:rgba(255,255,255,.24); }
  html.dark .h-wash::before { opacity:.8; }
  html.dark .h-wash .showcase-tab[aria-selected="true"] { background:#6366F1; border-color:#6366F1; color:#fff; }
  html.dark .h-trust { color:#A1A1AA; }
  html.dark .h-trust i { color:#818CF8; }
  html.dark .h-dark { background:#07090c; }
  html.dark .h-icon { background:rgba(99,102,241,.14); color:#A5B4FC; }
  html.dark .h-chip { background:#161b22; border-color:rgba(255,255,255,.1); color:#D4D4D8; }
  html.dark .h-quiet { background:#161b22; border-color:rgba(255,255,255,.08); }
  html.dark .h-faq { background:#161b22; border-color:rgba(255,255,255,.08); }
  html.dark .h-faq[open] { border-color:rgba(129,140,248,.4); }
  html.dark .intent-tab { background:#1c2128; color:#A1A1AA; }
  html.dark .intent-tab:hover { color:#F4F4F5; }
  html.dark .intent-tab[aria-pressed="true"] { background:#6366F1; color:#fff; border-color:#6366F1; }

  #proof, #pipeline, #governance, #offers, #founder, #faq, #start { scroll-margin-top:84px; }
</style>
</head>
<body class="text-slate-900 font-sans selection:bg-brand-600 selection:text-white">

${SiteNav({ active: "home" })}

<main>

  <!-- ═══════════ HERO ═══════════ -->
  <section class="h-top pt-32 sm:pt-40 pb-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mx-auto text-center">
        <p class="h-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] mb-7 animate-fade-up">
          <span class="h-pill-dot"></span>Open-source AI software factory · Free to self-host
        </p>
        <h1 class="h-ink font-display font-semibold text-4xl sm:text-6xl leading-[1.05] tracking-tight animate-fade-up">
          Ship verified software faster — <span class="h-accent">on the AI plans you already pay for.</span>
        </h1>
        <p class="h-muted text-lg sm:text-xl mt-6 leading-relaxed animate-fade-up">
          LFG turns backlog tickets into tested, previewed pull requests on your own repos, using your team's Claude Code and Codex subscriptions, with an engineer approving every merge. I set it up with your team in a 2-week pilot.
        </p>
        <div class="flex flex-col sm:flex-row gap-3 justify-center mt-9 animate-fade-up">
          <a href="${callHref}" ${callExternal ? html`target="_blank" rel="noopener noreferrer"` : html`data-intent="call" data-focus-form`} class="h-btn-primary group px-6 py-3.5 rounded-full font-semibold inline-flex items-center justify-center gap-2 transition-colors">
            Book a 15-min call <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i>
          </a>
          <a href="#offers" class="h-btn-secondary px-6 py-3.5 rounded-full font-semibold inline-flex items-center justify-center gap-2 transition-colors">
            See the 2-week pilot
          </a>
          <a href="/self-host/" class="h-btn-secondary px-5 py-3.5 rounded-full font-semibold inline-flex items-center justify-center gap-2 transition-colors">
            ${GITHUB_ICON} Self-host it free
          </a>
        </div>
        <p class="h-muted text-sm mt-5 animate-fade-up">
          Not ready for a call? <a href="/auth/register" class="h-ink font-semibold underline decoration-slate-300 underline-offset-4 hover:decoration-indigo-400">Try the hosted app</a>
          <span class="mx-1.5" aria-hidden="true">&middot;</span>
          Need a system built for you instead? <a href="#offers" class="h-ink font-semibold underline decoration-slate-300 underline-offset-4 hover:decoration-indigo-400">See client builds</a>
        </p>
        <ul class="h-trust grid grid-cols-2 sm:flex sm:flex-wrap sm:justify-center gap-x-6 gap-y-3 mt-8 text-sm lg:-mx-20 animate-fade-up">
          ${TRUST.map(([icon, label]) => html`<li class="inline-flex items-center gap-2 justify-center sm:justify-start"><i data-lucide="${icon}" class="w-4 h-4 shrink-0"></i>${label}</li>`)}
        </ul>
      </div>

      <!-- The product, opening on Tickets (stage 04) to match the backlog-to-PR promise -->
      <div class="h-wash relative mt-16 sm:mt-20 animate-fade-up" style="animation-delay:.12s">
        ${showcase([
          { ...SHOTS.board, tab: "Whiteboard", stage: "Scope" },
          { ...SHOTS.flows, tab: "Key flows", stage: "Plan" },
          { ...SHOTS.design, tab: "Design preview", stage: "Plan" },
          { ...SHOTS.prd, tab: "PRD", stage: "Document" },
          { ...SHOTS.tickets, tab: "Tickets", stage: "Ticket" },
          { ...SHOTS.ticketBoard, tab: "Board", stage: "Ticket" },
          { ...SHOTS.execution, tab: "Agent at work", stage: "Implement" },
          { ...SHOTS.git, tab: "Git branches", stage: "Implement" },
          { ...SHOTS.evalPanel, tab: "Evals", stage: "Test" },
          { ...branchPreview(), stage: "QA" },
        ], { mode: "carousel", flat: true, eager: true, start: 4, stages: STAGES })}
      </div>

      <!-- Scannable stack & model compatibility strip -->
      <div class="mt-14 pt-10 border-t border-slate-200/80 dark:border-white/10">
        <p class="h-muted text-xs font-semibold uppercase tracking-[0.14em] text-center mb-5">Plugs into what your team already runs</p>
        <div class="flex flex-wrap items-center justify-center gap-2 mb-6">
          ${STACK_TAGS.map((tag) => html`<span class="h-chip text-xs font-semibold px-3 py-1.5 rounded-full">${tag}</span>`)}
        </div>
        ${ModelStrip()}
      </div>
    </div>
  </section>

  ${WalkthroughVideo()}

  <!-- ═══════════ REAL SHIPPED WORK (MOVED ABOVE THEORY) ═══════════ -->
  <section id="proof" class="h-top py-24">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-12">
        <p class="h-accent text-xs font-semibold uppercase tracking-[0.14em] mb-4">Proven in production</p>
        <h2 class="h-ink font-display font-semibold text-3xl md:text-4xl tracking-tight">Real client systems already shipped through this factory.</h2>
        <p class="h-muted text-lg mt-4 leading-relaxed">
          LFG wasn't built in a vacuum. I built it to deliver production software for real clients and my own products—every system below went from spec to production on this pipeline.
        </p>
      </div>

      <div class="grid md:grid-cols-2 gap-5">
        ${PROOF.map(proofCard)}
      </div>

      <!-- Own live products strip -->
      <div class="h-quiet rounded-2xl p-5 sm:p-6 mt-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div class="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <span class="h-muted font-semibold text-xs uppercase tracking-[0.1em]">Also powering my own live products:</span>
          ${OWN_PRODUCTS.map((op) => html`
            <a href="/portfolio/${op.slug}/" class="h-ink hover:text-brand-600 font-semibold transition-colors inline-flex items-center gap-1.5">
              ${op.name} <span class="h-muted font-normal hidden sm:inline">(${op.note})</span>
            </a>`)}
        </div>
        <a href="/portfolio/" class="h-accent group shrink-0 inline-flex items-center gap-1.5 text-sm font-semibold">
          All case studies <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i>
        </a>
      </div>
    </div>
  </section>

  <!-- ═══════════ TWO WAYS TO WORK WITH ME (CORE DUAL-FRONT SECTION) ═══════════ -->
  <section id="offers" class="h-top py-24">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-12">
        <p class="h-accent text-xs font-semibold uppercase tracking-[0.14em] mb-4">Work with me</p>
        <h2 class="h-ink font-display font-semibold text-3xl md:text-4xl tracking-tight">Two concrete ways we can start.</h2>
        <p class="h-muted text-lg mt-4 leading-relaxed">
          No 6-month contracts or enterprise sales cycles. Whether you want your own team running this pipeline or need a production system shipped fast, we start small so you can judge the output first.
        </p>
      </div>

      <div class="grid lg:grid-cols-2 gap-6 items-stretch">

        <!-- FRONT 1: FOUNDING FACTORY PILOT -->
        <div class="h-offer h-offer-featured rounded-2xl p-7 sm:p-8 flex flex-col">
          <div class="flex items-center justify-between gap-3 mb-5">
            <span class="h-pill inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] px-3 py-1 rounded-full">
              <span class="h-pill-dot"></span>Founding Pilot · 3 Spots
            </span>
            <span class="h-muted text-xs font-mono font-semibold">2 weeks</span>
          </div>
          <h3 class="h-ink font-display font-semibold text-2xl tracking-tight">Set up a software factory on your repos</h3>
          <p class="h-muted text-sm sm:text-base leading-relaxed mt-3">
            For engineering teams and software services firms who already use Claude Code or Codex, and want repeatable spec-to-verified-PR delivery across their backlog.
          </p>

          <div class="h-rule my-6"></div>

          <ul class="space-y-4 text-sm">
            <li class="flex items-start gap-3">
              <span class="h-icon w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 font-mono text-xs font-bold">01</span>
              <div>
                <p class="h-ink font-semibold">Week 1 — Wired into your stack</p>
                <p class="h-muted leading-relaxed mt-0.5">I personally install LFG on your infra (or hosted), connect GitHub/GitLab, Linear/Jira, your existing AI subscriptions, and configure your coding standards and review gates.</p>
              </div>
            </li>
            <li class="flex items-start gap-3">
              <span class="h-icon w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 font-mono text-xs font-bold">02</span>
              <div>
                <p class="h-ink font-semibold">Weeks 1–2 — Run one real backlog</p>
                <p class="h-muted leading-relaxed mt-0.5">We put real tickets through the 7-stage pipeline into isolated sandboxes, with proven tests and live previews—your lead engineer holds the merge gate.</p>
              </div>
            </li>
            <li class="flex items-start gap-3">
              <span class="h-icon w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5 font-mono text-xs font-bold">03</span>
              <div>
                <p class="h-ink font-semibold">End of week 2 — Measure &amp; keep it</p>
                <p class="h-muted leading-relaxed mt-0.5">Compare delivery speed and review load against your own baseline. Keep the MIT setup running internally, or have me keep customizing and operating it.</p>
              </div>
            </li>
          </ul>

          <div class="h-quiet rounded-xl p-4 mt-6 text-xs sm:text-sm h-muted leading-relaxed">
            <strong class="h-ink">What it costs:</strong> The software is free (MIT) and model usage stays on your own Claude or Codex accounts. The only fee is my setup time, at reduced founding rates for my first 3 teams in exchange for candid feedback and a case study if it delivers.
          </div>

          <div class="mt-auto pt-7 flex flex-col sm:flex-row sm:items-center gap-3">
            <a href="/?intent=pilot#start" data-intent="pilot" data-focus-form class="h-btn-accent group px-5 py-3 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors">
              Apply for a founding pilot <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i>
            </a>
            <div class="flex items-center justify-center sm:justify-start gap-4 text-xs font-semibold h-muted">
              <a href="/software-services/" class="hover:text-brand-600 transition-colors">For agencies</a>
              <span aria-hidden="true">&middot;</span>
              <a href="/self-host/" class="hover:text-brand-600 transition-colors">Self-host</a>
            </div>
          </div>
        </div>

        <!-- FRONT 2: SELECT CLIENT BUILDS -->
        <div class="h-offer rounded-2xl p-7 sm:p-8 flex flex-col">
          <div class="flex items-center justify-between gap-3 mb-5">
            <span class="h-pill-emerald inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] px-3 py-1 rounded-full">
              Select Client Builds
            </span>
            <span class="h-muted text-xs font-mono font-semibold">1–6 weeks</span>
          </div>
          <h3 class="h-ink font-display font-semibold text-2xl tracking-tight">Have me build your next production system</h3>
          <p class="h-muted text-sm sm:text-base leading-relaxed mt-3">
            For founders and operators who need production AI agents, operational automation, or multi-tenant web apps—shipped fast by a principal engineer using the factory.
          </p>

          <div class="h-rule my-6"></div>

          <ul class="space-y-4 text-sm">
            <li class="flex items-start gap-3">
              <span class="h-icon w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5"><i data-lucide="zap" class="w-3.5 h-3.5"></i></span>
              <div>
                <p class="h-ink font-semibold">Start with a 1-week scoped sprint</p>
                <p class="h-muted leading-relaxed mt-0.5">Test me on one contained feature, workflow agent, or architecture slice. You see real code, tests, and a live preview before committing to a full build.</p>
              </div>
            </li>
            <li class="flex items-start gap-3">
              <span class="h-icon w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5"><i data-lucide="layers" class="w-3.5 h-3.5"></i></span>
              <div>
                <p class="h-ink font-semibold">2–6 week production delivery</p>
                <p class="h-muted leading-relaxed mt-0.5">Written spec and acceptance criteria up front so there are zero surprises. Every milestone ships to a clickable preview URL you can verify yourself.</p>
              </div>
            </li>
            <li class="flex items-start gap-3">
              <span class="h-icon w-6 h-6 rounded-lg flex items-center justify-center shrink-0 mt-0.5"><i data-lucide="git-branch" class="w-3.5 h-3.5"></i></span>
              <div>
                <p class="h-ink font-semibold">100% yours from the first commit</p>
                <p class="h-muted leading-relaxed mt-0.5">All code, tests, docs, and infra configs land directly in your GitHub/GitLab repository. Easy to hand off to an in-house team anytime.</p>
              </div>
            </li>
          </ul>

          <div class="h-quiet rounded-xl p-4 mt-6 text-xs sm:text-sm h-muted leading-relaxed">
            <strong class="h-ink">Best fit:</strong> Production AI/voice agents, back-office automation, developer tools, and full-stack SaaS—not brochure sites or staff augmentation.
          </div>

          <div class="mt-auto pt-7 flex flex-col sm:flex-row sm:items-center gap-3">
            <a href="/?intent=project#start" data-intent="project" data-focus-form class="h-btn-primary group px-5 py-3 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors">
              Discuss a build <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i>
            </a>
            <a href="/services/" class="text-xs font-semibold h-muted hover:text-brand-600 transition-colors text-center sm:text-left">
              How client engagements work &rarr;
            </a>
          </div>
        </div>

      </div>
    </div>
  </section>

  <!-- ═══════════ PROBLEM (DARK CONTRAST BAND) ═══════════ -->
  <section class="h-dark py-24">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <p class="text-xs font-semibold uppercase tracking-[0.14em] mb-4" style="color:#A5B4FC">Already using Claude Code or Codex?</p>
      <h2 class="font-display font-semibold text-3xl md:text-4xl lg:text-[2.6rem] text-white leading-tight tracking-tight">Writing code got fast.<br class="hidden sm:block"> <span style="color:#A5B4FC">Everything around it broke.</span></h2>
      <p class="text-lg mt-6 max-w-3xl leading-relaxed" style="color:#A1A1AA">
        Coding agents make one developer faster at one file—they don't scope requirements, sequence dependent tickets, prove tests catch regressions, or spin up previews. LFG doesn't replace Claude Code or Codex; it puts a repeatable delivery pipeline around them.
      </p>
      <div class="mt-14 grid md:grid-cols-2 gap-6">
        <div class="rounded-2xl border border-white/10 p-8">
          <p class="text-xs font-semibold uppercase tracking-[0.12em] mb-6" style="color:#71717A">Ad-hoc coding agents</p>
          <ul class="space-y-4">
            ${ADHOC.map((t) => html`<li class="flex items-start gap-3"><span class="mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0" style="background:rgba(255,255,255,.08);color:#A1A1AA"><i data-lucide="x" class="w-3 h-3"></i></span><span class="leading-snug" style="color:#A1A1AA">${t}</span></li>`)}
          </ul>
        </div>
        <div class="rounded-2xl p-8" style="border:1px solid rgba(129,140,248,.4);background:rgba(99,102,241,.07)">
          <p class="text-xs font-semibold uppercase tracking-[0.12em] mb-6" style="color:#A5B4FC">The LFG Software Factory</p>
          <ul class="space-y-4">
            ${FACTORY.map((t) => html`<li class="flex items-start gap-3"><span class="mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0" style="background:#6366F1;color:#fff"><i data-lucide="check" class="w-3 h-3"></i></span><span class="text-white leading-snug">${t}</span></li>`)}
          </ul>
        </div>
      </div>
      <div class="mt-8">
        <a href="/vs-coding-agents/" class="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-300 hover:text-white transition-colors">
          Read the full comparison: LFG vs. Claude Code &amp; Codex <i data-lucide="arrow-right" class="w-4 h-4"></i>
        </a>
      </div>
    </div>
  </section>

  <!-- ═══════════ HOW THE FACTORY WORKS ═══════════ -->
  <section id="pipeline" class="h-top py-24">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl">
        <p class="h-accent text-xs font-semibold uppercase tracking-[0.14em] mb-4">Under the hood</p>
        <h2 class="h-ink font-display font-semibold text-3xl md:text-4xl tracking-tight">From backlog ticket to verified pull request.</h2>
        <p class="h-muted text-lg mt-4 leading-relaxed">Wire LFG into your existing issue tracker, git repos, and CI. Every run follows a deterministic, inspectable seven-stage pipeline.</p>
      </div>
      <ol class="mt-10 flex flex-wrap items-center gap-x-2 gap-y-3" aria-label="The pipeline's stages">
        ${STAGES.map((st, i) => html`<li class="inline-flex items-center gap-2"><span class="h-card inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm" style="transform:none"><span class="h-accent font-mono text-xs font-semibold">0${i + 1}</span><span class="h-ink font-medium">${st}</span></span>${i < STAGES.length - 1 ? html`<i data-lucide="chevron-right" class="h-muted w-4 h-4"></i>` : ""}</li>`)}
      </ol>
      <div class="mt-10 grid md:grid-cols-2 gap-5">
        ${PILLARS.map((p) => html`
        <div ${p.id ? html`id="${p.id}"` : ""} class="h-card rounded-2xl p-7">
          <div class="h-icon w-10 h-10 rounded-xl flex items-center justify-center mb-5"><i data-lucide="${p.icon}" class="w-5 h-5"></i></div>
          <h3 class="h-ink font-display font-semibold text-xl">${p.title}</h3>
          <p class="h-muted leading-relaxed mt-2">${p.body}</p>
        </div>`)}
      </div>
      <div class="mt-8 flex flex-wrap gap-6 text-sm font-semibold">
        <a href="/how-it-works/" class="h-ink group inline-flex items-center gap-1.5">Walk through all 7 stages <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i></a>
        <a href="${GITHUB}" target="_blank" rel="noopener noreferrer" class="h-muted hover:text-brand-600 inline-flex items-center gap-1.5 transition-colors">${GITHUB_ICON} Inspect the MIT codebase</a>
      </div>
    </div>
  </section>

  <!-- ═══════════ WHO YOU WORK WITH ═══════════ -->
  ${CredibilityStrip()}

  <!-- ═══════════ RECENT WRITING (USES LOADED BLOG POSTS IF PRESENT) ═══════════ -->
  ${posts.length > 0 ? html`
  <section class="h-top py-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
        <div>
          <p class="h-accent text-xs font-semibold uppercase tracking-[0.14em] mb-2">Notes from building</p>
          <h2 class="h-ink font-display font-semibold text-2xl sm:text-3xl tracking-tight">How I think about software factories.</h2>
        </div>
        <a href="/blog/" class="h-ink group inline-flex items-center gap-1.5 text-sm font-semibold">All articles <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i></a>
      </div>
      <div class="grid md:grid-cols-3 gap-5">
        ${posts.slice(0, 3).map((post) => html`
        <a href="/blog/${post.slug}/" class="h-card group rounded-2xl p-6 flex flex-col">
          <p class="h-muted text-xs font-medium">${post.dateDisplay}${post.readingMinutes ? html` &middot; ${post.readingMinutes} min read` : ""}</p>
          <h3 class="h-ink font-display font-semibold text-base leading-snug mt-2 group-hover:text-brand-600 transition-colors">${post.title}</h3>
          <p class="h-muted text-sm leading-relaxed mt-2 line-clamp-3">${post.excerpt}</p>
          <span class="h-ink mt-auto pt-5 text-xs font-semibold inline-flex items-center gap-1.5">Read <i data-lucide="arrow-right" class="h-nudge w-3.5 h-3.5"></i></span>
        </a>`)}
      </div>
    </div>
  </section>` : ""}

  <!-- ═══════════ QUESTIONS BEFORE THE CALL ═══════════ -->
  <section id="faq" class="h-top py-24">
    <div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
      <p class="h-accent text-xs font-semibold uppercase tracking-[0.14em] mb-4">Before you book</p>
      <h2 class="h-ink font-display font-semibold text-3xl md:text-4xl tracking-tight">Questions worth asking first.</h2>
      <div class="mt-10 space-y-3">
        ${FAQ.map((f, i) => html`
        <details class="h-faq rounded-2xl" ${i === 0 ? "open" : ""}>
          <summary class="h-ink flex items-center justify-between gap-4 cursor-pointer px-6 py-5 font-display font-semibold text-base sm:text-lg">
            ${f.q}
            <i data-lucide="plus" class="h-faq-icon h-muted w-5 h-5 shrink-0"></i>
          </summary>
          <div class="px-6 pb-6 -mt-1">
            <p class="h-muted leading-relaxed">${f.a}</p>
            ${f.link ? html`<a href="${f.link[0]}" class="h-accent group inline-flex items-center gap-1.5 text-sm font-semibold mt-3">${f.link[1]} <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i></a>` : ""}
          </div>
        </details>`)}
      </div>
    </div>
  </section>

  <!-- ═══════════ FINAL LOW-FRICTION CTA ═══════════ -->
  <section id="start" class="h-top py-24">
    <div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="text-center mb-10">
        <p class="h-accent text-xs font-semibold uppercase tracking-[0.14em] mb-3">Start a conversation</p>
        <h2 id="start-heading" class="h-ink font-display font-semibold text-3xl md:text-5xl tracking-tight leading-tight">Let's talk for 15 minutes.</h2>
        <p id="start-sub" class="h-muted text-lg leading-relaxed mt-4 max-w-2xl mx-auto">
          Tell me whether you want to test a 2-week factory pilot on your repo or have me build a system for you. A sentence or two is plenty—I'll reply personally within one business day.
        </p>
        ${FOUNDER.bookingUrl ? html`
        <div class="mt-7 flex flex-col sm:flex-row gap-3 justify-center">
          <a href="${FOUNDER.bookingUrl}" target="_blank" rel="noopener noreferrer" class="h-btn-primary group px-6 py-3.5 rounded-full font-semibold inline-flex items-center justify-center gap-2 transition-colors">
            <i data-lucide="calendar" class="w-4 h-4"></i> Pick a 15-min slot on my calendar <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i>
          </a>
        </div>` : ""}
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xl">
        <form id="start-form" class="space-y-5">
          <!-- Segmented intent picker -->
          <div>
            <label class="text-xs font-semibold text-slate-600 mb-2 block">What would you like to talk about?</label>
            <input type="hidden" name="intent" id="intent-input" value="call" />
            <div class="grid sm:grid-cols-3 gap-2" role="group" aria-label="Conversation topic">
              <button type="button" class="intent-tab rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-center cursor-pointer" data-pick-intent="call" aria-pressed="true">
                15-min intro call
              </button>
              <button type="button" class="intent-tab rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-center cursor-pointer" data-pick-intent="pilot" aria-pressed="false">
                2-week factory pilot
              </button>
              <button type="button" class="intent-tab rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-center cursor-pointer" data-pick-intent="project" aria-pressed="false">
                Custom build / services
              </button>
            </div>
          </div>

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

          <div>
            <label id="brief-label" class="text-xs font-semibold text-slate-600 mb-1 block">Quick note (optional for a call)</label>
            <textarea name="brief" id="brief-input" rows="3" placeholder="A sentence or two is plenty—your repo/team size, what you're looking to build, or preferred times for a 15-min chat." class="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none bg-white resize-none"></textarea>
          </div>

          ${turnstileSiteKey ? html`<div class="cf-turnstile" data-sitekey="${turnstileSiteKey}"></div>` : ""}

          <div class="flex flex-col sm:flex-row sm:items-center gap-3">
            <button type="submit" class="flex-1 inline-flex items-center justify-center gap-2 bg-brand-600 hover:bg-brand-700 text-white py-3 px-6 rounded-lg font-semibold text-sm transition-colors">
              <i data-lucide="send" class="w-4 h-4"></i><span class="btn-text">Send note to Jitin</span>
            </button>
            <a href="mailto:${FOUNDER.email}" class="inline-flex items-center justify-center gap-2 border border-slate-200 bg-white text-slate-700 py-3 px-5 rounded-lg font-semibold text-sm hover:border-brand-400 hover:text-brand-700 transition-colors whitespace-nowrap">
              <i data-lucide="mail" class="w-4 h-4"></i> Or email ${FOUNDER.email}
            </a>
          </div>

          <p class="text-xs text-slate-500 text-center">No sales sequence—you'll hear back directly from Jitin within one business day.</p>

          <div id="start-success" class="hidden text-center py-2 text-sm font-semibold text-emerald-600">
            <i data-lucide="check-circle" class="w-4 h-4 inline mr-1"></i>Got it—I'll reply personally within one business day.
          </div>
          <div id="start-error" class="hidden text-center py-2 text-sm text-red-500"></div>
        </form>
      </div>
    </div>
  </section>

</main>

${SiteFooter()}

<script>
  // ── Intent state: works from URL (?intent=pilot|project|call), CTAs, and tabs ──
  (function () {
    var COPY = {
      call: {
        heading: "Let's talk for 15 minutes.",
        sub: "No pitch deck—tell me what you're shipping or what's slowing your team down, and I'll be straight about whether LFG or a custom build is a fit.",
        label: "Quick note (optional)",
        placeholder: "A sentence or two is plenty—your team/project, or a couple times that work for a 15-min chat.",
        required: false,
        btn: "Request a 15-min call"
      },
      pilot: {
        heading: "Apply for a 2-week founding factory pilot.",
        sub: "I'm working hands-on with 3 founding teams to wire LFG into one repo on your existing Claude or Codex plans and measure verified PR output in two weeks.",
        label: "What repo or backlog would we pilot on? *",
        placeholder: "Rough team size, stack (e.g. TypeScript/Go/Python), tracker (Linear/Jira), and the kind of tickets you'd start with.",
        required: true,
        btn: "Apply for founding pilot"
      },
      project: {
        heading: "Tell me what you want to ship.",
        sub: "Start with a 1-week scoped sprint or a 2–6 week production build. You get a written spec up front, live previews, and 100% of the code in your repo.",
        label: "What are you looking to build? *",
        placeholder: "A short description of the workflow, AI agent, or product—and roughly when you want it live.",
        required: true,
        btn: "Send project note"
      }
    };

    var input = document.getElementById('intent-input');
    var heading = document.getElementById('start-heading');
    var sub = document.getElementById('start-sub');
    var briefLabel = document.getElementById('brief-label');
    var brief = document.getElementById('brief-input');
    var btnText = document.querySelector('#start-form .btn-text');
    var tabs = document.querySelectorAll('[data-pick-intent]');

    function setIntent(key) {
      var k = COPY[key] ? key : 'call';
      var cfg = COPY[k];
      if (input) input.value = k;
      if (heading) heading.textContent = cfg.heading;
      if (sub) sub.textContent = cfg.sub;
      if (briefLabel) briefLabel.textContent = cfg.label;
      if (brief) {
        brief.placeholder = cfg.placeholder;
        brief.required = cfg.required;
      }
      if (btnText) btnText.textContent = cfg.btn;
      tabs.forEach(function (t) {
        t.setAttribute('aria-pressed', t.getAttribute('data-pick-intent') === k ? 'true' : 'false');
      });
    }

    tabs.forEach(function (t) {
      t.addEventListener('click', function () { setIntent(t.getAttribute('data-pick-intent')); });
    });

    // Apply ?intent=... on page load (handles cross-page links from /services/, /portfolio/, etc.)
    try {
      var params = new URLSearchParams(window.location.search);
      var fromUrl = params.get('intent');
      if (fromUrl && COPY[fromUrl]) setIntent(fromUrl);
      else setIntent('call');
    } catch (e) { setIntent('call'); }

    // Same-page CTA clicks smoothly scroll and preselect intent
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-intent]');
      if (!a) return;
      var intent = a.getAttribute('data-intent');
      if (intent) setIntent(intent);
      if (a.hasAttribute('data-focus-form') || a.getAttribute('href') === '/?intent=' + intent + '#start') {
        e.preventDefault();
        var formEl = document.getElementById('start');
        var first = document.querySelector('#start-form input[name="name"]');
        if (formEl) formEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 450);
      }
    });
  })();

  // ── Intake submission ─────────────────────────────────────────
  (function () {
    var form = document.getElementById('start-form');
    if (!form) return;
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = form.querySelector('button[type="submit"]');
      var btnText = form.querySelector('.btn-text');
      var prevLabel = btnText.textContent;
      var ok = document.getElementById('start-success');
      var err = document.getElementById('start-error');
      ok.classList.add('hidden');
      err.classList.add('hidden');
      btn.disabled = true;
      btnText.textContent = 'Sending...';
      try {
        var payload = Object.fromEntries(new FormData(form).entries());
        var res = await fetch('/api/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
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
        err.textContent = 'Unable to submit. Email me directly at hello@lfg.run';
        err.classList.remove('hidden');
      } finally {
        if (window.turnstile) { try { turnstile.reset(); } catch (e3) {} }
        btn.disabled = false;
        btnText.textContent = prevLabel;
      }
    });
  })();
</script>

</body>
</html>
`;
