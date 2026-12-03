import { html } from "hono/html";
import { SiteHead, SiteNav, SiteFooter, CONTACT_HREF, GITHUB } from "../components/site.tsx";
import { SHOTS, showcase, branchPreview } from "../components/app-shots.tsx";
import { WalkthroughVideo, CredibilityStrip } from "../components/trust.tsx";
import { getPortfolioProject } from "../../data/portfolio.ts";
import type { BlogPost } from "../../utils/blog.ts";

/**
 * Homepage, factory first: LFG is the open-source, model-agnostic software factory a team sets
 * up inside its own org. Hero and the product's screens by stage, the problem it solves, how
 * the pipeline works, production systems built on it, and custom builds as a quiet aside.
 *
 * Claims stay inside what ships: Linear and Jira (not GitHub Issues), hosted frontier and
 * open-weight models (no local inference yet), Docker or Firecracker sandboxes.
 */

const TRUST: Array<[icon: string, label: string]> = [
  ["shuffle", "Model-agnostic"],
  ["server", "Your VPC or on-prem"],
  ["user-check", "Human-in-the-loop governance"],
  ["git-pull-request", "Verified PRs, not raw diffs"],
];

const ADHOC = [
  "Prompt-driven diffs with no spec or architectural context",
  "Unverified PRs flooding senior engineers",
  "Model lock-in and scattered local agent configs",
  "No audit trail or boundary enforcement across repos",
];
const FACTORY = [
  "Ticket triage and technical specs generated before code",
  "Automated tests and eval harnesses gating every PR",
  "Swap frontier or open-weight models per stage without rewrites",
  "Isolated sandboxes, role-based approvals, and full run logs",
];

const PILLARS: Array<{ id?: string; icon: string; title: string; body: string }> = [
  { icon: "list-tree", title: "Triage to spec, not prompt to slop",
    body: "Ingest tickets from Linear or Jira. LFG gathers repo context, drafts requirements and architecture docs, and breaks work into scoped tasks before an agent writes a line of code." },
  { icon: "shuffle", title: "Model-agnostic by design",
    body: "Bring Claude, Codex, Gemini, or open-weight models like DeepSeek, Kimi and GLM. Route planning, implementation, and review to different models and upgrade the day a better model drops." },
  { icon: "box", title: "Isolated sandboxes and eval gates",
    body: "Every task runs in its own sandbox, a Firecracker microVM or a container on your server, on its own branch and never against main. Automated test suites and verification harnesses gate every PR before a human sees it." },
  { id: "governance", icon: "shield-check", title: "Governance for real orgs",
    body: "Deploy in your VPC or on-prem with zero vendor lock-in. Enforce repo permissions, human approval checkpoints, and full audit trails across every agent run." },
];

/** The factory's seven stages, in order; the showcase groups its screens under them. */
const STAGES = ["Scope", "Plan", "Document", "Ticket", "Implement", "Test", "QA"];

/** Production systems built on the factory, with how long each took. */
const PROOF: Array<{ slug: string; time: string; name: string; client: string; body: string }> = [
  { slug: "accounts-payable-automation", time: "3 weeks", name: "Invoice Processing Agent", client: "Multi-site Retail, Australia",
    body: "Rules-first accounts payable pipeline extracting supplier PDFs and emails, validating against deterministic rules, and staging draft bills in Xero." },
  { slug: "ringdesk", time: "5 days", name: "RingDesk", client: "Dental Practice, US",
    body: "Production voice agent handling overflow and after-hours clinic calls, appointment booking, messages, and emergency routing." },
  { slug: "screenline", time: "12 days", name: "Screenline", client: "Recruiting, India",
    body: "Recruiter workspace where a voice agent runs initial candidate screens and returns verbatim notes with human-in-the-loop governance." },
];

const proofCard = (c: (typeof PROOF)[number]) => {
  const p = getPortfolioProject(c.slug)!;
  return html`
  <a href="/portfolio/${p.slug}/" class="h-card group flex flex-col rounded-2xl p-6">
    <p class="h-muted text-xs font-medium">${c.client}</p>
    <p class="h-accent font-display font-semibold text-4xl tracking-tight mt-5">${c.time}</p>
    <p class="h-muted text-sm mt-1">${p.proof}</p>
    <div class="h-rule my-5"></div>
    <h3 class="h-ink font-display font-semibold text-lg">${c.name}</h3>
    <p class="h-muted text-sm leading-relaxed mt-1">${c.body}</p>
    <span class="h-ink mt-auto pt-6 text-sm font-semibold inline-flex items-center gap-1.5">Read the case study <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i></span>
  </a>`;
};

export const HomePage = ({ posts = [] }: { posts?: BlogPost[]; turnstileSiteKey?: string }) => html`
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
<head>
${SiteHead({
  title: "LFG | The open-source AI software factory for your engineering org",
  description: "Set up an AI software factory inside your org. LFG turns backlog tickets into verified pull requests: specs before code, any model, isolated sandboxes, tests and evals on every PR, and governance your team controls. Open source, in your VPC or on-prem.",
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
  html.dark .h-accent { color:#818CF8 !important; }
  html.dark .h-pill { background:rgba(99,102,241,.12); color:#A5B4FC; border-color:rgba(99,102,241,.28); }
  html.dark .h-wash::before { opacity:.8; }
  html.dark .h-wash .showcase-tab[aria-selected="true"] { background:#6366F1; border-color:#6366F1; color:#fff; }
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
  .h-trust { color:#52525B; }
  .h-trust i { color:#6366F1; }
  html.dark .h-trust { color:#A1A1AA; }
  html.dark .h-trust i { color:#818CF8; }
  .h-dark { background:#0A0A0A; }
  html.dark .h-dark { background:#07090c; }
  .h-icon { background:#EEF2FF; color:#4F46E5; }
  html.dark .h-icon { background:rgba(99,102,241,.14); color:#A5B4FC; }
  .h-quiet { background:#F4F4F5; border:1px solid #E5E7EB; }
  html.dark .h-quiet { background:#161b22; border-color:rgba(255,255,255,.08); }
  #pipeline, #governance, #proof, #services, #start { scroll-margin-top:84px; }
</style>
</head>
<body class="text-slate-900 font-sans selection:bg-brand-600 selection:text-white">

${SiteNav({ active: "home" })}

<main>

  <!-- ═══════════ HERO ═══════════ -->
  <section class="h-top pt-32 sm:pt-40 pb-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mx-auto text-center">
        <p class="h-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] mb-7 animate-fade-up"><span class="h-pill-dot"></span>Open-source, model-agnostic software factory</p>
        <h1 class="h-ink font-display font-semibold text-4xl sm:text-6xl leading-[1.05] tracking-tight animate-fade-up">
          Set up an AI software factory <span class="h-accent">inside your org.</span>
        </h1>
        <p class="h-muted text-lg sm:text-xl mt-6 leading-relaxed animate-fade-up">
          Turn backlog tickets into verified pull requests without losing architectural control. Model-agnostic, sandboxed, and wired into your own repos, trackers, and infrastructure.
        </p>
        <div class="flex flex-col sm:flex-row gap-3 justify-center mt-9 animate-fade-up">
          <a href="${CONTACT_HREF}" data-intent="pilot" class="h-btn-primary group px-6 py-3.5 rounded-full font-semibold inline-flex items-center justify-center gap-2 transition-colors">
            Deploy a Pilot <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i>
          </a>
          <a href="${GITHUB}" target="_blank" rel="noopener noreferrer" class="h-btn-secondary px-6 py-3.5 rounded-full font-semibold inline-flex items-center justify-center gap-2 transition-colors">
            <i data-lucide="github" class="w-4 h-4"></i> View on GitHub
          </a>
        </div>
        <ul class="h-trust grid grid-cols-2 sm:flex sm:flex-wrap sm:justify-center gap-x-6 gap-y-3 mt-9 text-sm lg:-mx-24 animate-fade-up">
          ${TRUST.map(([icon, label]) => html`<li class="inline-flex items-center gap-2 justify-center sm:justify-start"><i data-lucide="${icon}" class="w-4 h-4 shrink-0"></i>${label}</li>`)}
        </ul>
      </div>

      <!-- The product, one stage at a time -->
      <div class="h-wash relative mt-20 animate-fade-up" style="animation-delay:.12s">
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
        ], { mode: "carousel", flat: true, eager: true, stages: STAGES })}
      </div>
    </div>
  </section>

  ${WalkthroughVideo()}

  <!-- ═══════════ PROBLEM ═══════════ -->
  <section class="h-dark py-24">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <p class="text-xs font-semibold uppercase tracking-[0.14em] mb-4" style="color:#A5B4FC">The bottleneck shifted</p>
      <h2 class="font-display font-semibold text-3xl md:text-4xl lg:text-[2.6rem] text-white leading-tight tracking-tight">Writing code got fast.<br class="hidden sm:block"> <span style="color:#A5B4FC">Everything around it broke.</span></h2>
      <p class="text-lg mt-6 max-w-3xl leading-relaxed" style="color:#A1A1AA">
        Coding agents can generate thousands of lines a day. Without triage, specs, isolated verification, and governance, your senior engineers just become full-time PR babysitters.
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
    </div>
  </section>

  <!-- ═══════════ HOW THE FACTORY WORKS ═══════════ -->
  <section id="pipeline" class="h-top py-24">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl">
        <p class="h-accent text-xs font-semibold uppercase tracking-[0.14em] mb-4">How the factory works</p>
        <h2 class="h-ink font-display font-semibold text-3xl md:text-4xl tracking-tight">From backlog ticket to verified pull request.</h2>
        <p class="h-muted text-lg mt-4 leading-relaxed">Wire LFG into your existing issue tracker, git repos, and CI. Every run follows a deterministic, inspectable pipeline.</p>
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
    </div>
  </section>

  <!-- ═══════════ PROOF ═══════════ -->
  <section id="proof" class="h-top py-24">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="max-w-3xl mb-10">
        <p class="h-accent text-xs font-semibold uppercase tracking-[0.14em] mb-4">Built on the factory</p>
        <h2 class="h-ink font-display font-semibold text-3xl md:text-4xl tracking-tight">Production systems shipped with LFG.</h2>
        <p class="h-muted text-lg mt-4 leading-relaxed">We run the same factory internally to build and maintain production software across regulated and high-volume environments.</p>
      </div>
      <div class="grid md:grid-cols-3 gap-5">
        ${PROOF.map(proofCard)}
      </div>
      <a href="/portfolio/" class="h-ink group inline-flex items-center gap-1.5 mt-8 text-sm font-semibold">View all builds <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i></a>
    </div>
  </section>

  <!-- ═══════════ CUSTOM BUILDS ═══════════ -->
  <section id="services" class="h-top h-flush pb-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="h-quiet rounded-2xl px-6 py-6 sm:px-8 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
        <div class="max-w-2xl">
          <h2 class="h-ink font-display font-semibold text-lg">Want us to build it for you instead?</h2>
          <p class="h-muted text-sm leading-relaxed mt-1">We take on a limited number of custom builds (AI agents, platform architecture, and cloud infrastructure) delivered by our team on top of the LFG factory.</p>
        </div>
        <a href="${CONTACT_HREF}" data-intent="project" class="h-btn-secondary shrink-0 px-5 py-2.5 rounded-full text-sm font-semibold inline-flex items-center justify-center transition-colors">Talk about a custom build</a>
      </div>
    </div>
  </section>

  ${CredibilityStrip()}

  <!-- ═══════════ FINAL CTA ═══════════ -->
  <section id="start" class="h-top py-24">
    <div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="text-center mb-10">
        <h2 class="h-ink font-display font-semibold text-3xl md:text-5xl tracking-tight leading-tight">Deploy a software factory pilot in your org.</h2>
        <p class="h-muted text-lg leading-relaxed mt-5">Wire it into one repo, run it on your models, and measure verified PR throughput in weeks.</p>
        <div class="flex flex-col sm:flex-row gap-3 justify-center mt-8">
          <a href="#start-form" data-intent="pilot" data-focus-form class="h-btn-primary group px-6 py-3.5 rounded-full font-semibold inline-flex items-center justify-center gap-2 transition-colors">Book a Pilot Setup <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i></a>
          <a href="${GITHUB}#readme" target="_blank" rel="noopener noreferrer" class="h-btn-secondary px-6 py-3.5 rounded-full font-semibold inline-flex items-center justify-center gap-2 transition-colors"><i data-lucide="book-open" class="w-4 h-4"></i> Read the Docs</a>
        </div>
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
                <option value="pilot">A factory pilot for my team</option>
                <option value="project">A custom build</option>
                <option value="other">Something else</option>
              </select>
            </div>
          </div>
          <div>
            <label class="text-xs font-semibold text-slate-600 mb-1 block">What repo, ticket, or workflow do you want to test it on? *</label>
            <textarea name="brief" required rows="5" placeholder="For a pilot: the repo, the kind of tickets you would start with, and the models you use. For a custom build: what you need built." class="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none bg-white resize-none"></textarea>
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


  // ── Pilot and custom-build links preselect what the form is about ──
  (function () {
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-intent]');
      if (!a) return;
      var sel = document.querySelector('#start-form select[name="intent"]');
      if (sel) sel.value = a.getAttribute('data-intent');
      if (a.hasAttribute('data-focus-form')) {
        e.preventDefault();
        var first = document.querySelector('#start-form input[name="name"]');
        document.getElementById('start-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 450);
      }
    });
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
