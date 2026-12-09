import { html } from "hono/html";
import { SiteHead, SiteNav, SiteFooter, GITHUB } from "../components/site.tsx";
import { FounderCard } from "../components/trust.tsx";
import { PORTFOLIO, type PortfolioProject } from "../../data/portfolio.ts";

/**
 * /portfolio/ and /portfolio/:slug/.
 *
 * The portfolio is proof for the homepage's pitch: client systems built on the
 * factory from the first commit, then our own products (honest about which ones
 * moved onto the factory and which predate it), then a short bridge to the
 * factory itself. Every claim comes from the real build; outcome numbers only
 * appear once measured (see src/data/portfolio.ts).
 */

/** Where the contact form lives; the homepage reads ?intent= to preselect what the enquiry is about. */
const contact = (intent: "pilot" | "project") => `/?intent=${intent}#start`;

/** The factory's seven stages, as on the homepage. */
const STAGES = ["Scope", "Plan", "Document", "Ticket", "Implement", "Test", "QA"];

/** Screenshot when we have one, otherwise a quiet panel with the project's icon and name. */
const visual = (p: PortfolioProject, size: "card" | "hero") => p.image
  ? html`<img src="${p.image}" alt="${p.name}" loading="lazy" class="w-full h-full object-cover object-top" />`
  : html`
    <div class="relative w-full h-full bg-slate-100 flex items-center justify-center overflow-hidden">
      <div class="absolute inset-0 opacity-60" style="background-image: radial-gradient(circle at 1px 1px, #cbd5e1 1px, transparent 0); background-size: 18px 18px;"></div>
      <div class="relative flex flex-col items-center gap-3">
        <div class="${size === "hero" ? "w-20 h-20 rounded-3xl" : "w-14 h-14 rounded-2xl"} bg-white border border-slate-200 shadow-sm flex items-center justify-center">
          <i data-lucide="${p.icon}" class="${size === "hero" ? "w-10 h-10" : "w-7 h-7"} text-brand-600"></i>
        </div>
        <span class="font-display font-semibold text-slate-700 ${size === "hero" ? "text-xl" : "text-base"}">${p.name}</span>
      </div>
    </div>`;

const FACTORY = PORTFOLIO.find((p) => p.slug === "software-factory");
const CLIENT_WORK = PORTFOLIO.filter((p) => p.group === "client");
const OWN_PRODUCTS = PORTFOLIO.filter((p) => p.group === "own");
/** The order the index page shows them in; "Next project" follows it too. */
const ORDER = [...CLIENT_WORK, ...OWN_PRODUCTS, ...(FACTORY ? [FACTORY] : [])];

const proofLabel = (p: PortfolioProject) => p.proofLabel ?? "Built on the factory";
const beforeFactory = (p: PortfolioProject) => proofLabel(p) === "Before the factory";

/** One card per project: who it is for, the name, what it does, and how the factory delivered it. */
export const portfolioCard = (p: PortfolioProject) => html`
  <a href="/portfolio/${p.slug}/" class="group flex flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden hover:border-slate-300 hover:-translate-y-0.5 transition-all">
    <div class="aspect-[16/10] border-b border-slate-100 bg-slate-50 overflow-hidden">${visual(p, "card")}</div>
    <div class="p-6 flex flex-col flex-1">
      <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">${p.eyebrow ?? p.client}</p>
      <h3 class="font-display font-semibold text-xl sm:text-2xl tracking-tight text-slate-900 mb-2">${p.name}</h3>
      <p class="text-slate-600 leading-relaxed mb-5">${p.summary}</p>
      ${p.quote ? html`
      <blockquote class="border-l-2 border-brand-300 pl-4 mb-5">
        <p class="text-sm text-slate-700 italic leading-relaxed">&ldquo;${p.quote.text}&rdquo;</p>
        <footer class="text-xs text-slate-500 mt-1.5">${p.quote.who}</footer>
      </blockquote>` : ""}
      ${p.proof ? html`
      <div class="flex items-start gap-3 rounded-xl ${beforeFactory(p) ? "bg-slate-50 border border-slate-200" : "bg-brand-50 border border-brand-100"} px-4 py-3 mb-5">
        <i data-lucide="${beforeFactory(p) ? "history" : "factory"}" class="w-4 h-4 ${beforeFactory(p) ? "text-slate-500" : "text-brand-600"} mt-0.5 shrink-0"></i>
        <p class="text-sm leading-snug"><span class="block text-[11px] font-bold uppercase tracking-wider ${beforeFactory(p) ? "text-slate-500" : "text-brand-600"} mb-0.5">${proofLabel(p)}</span><span class="font-semibold text-slate-800">${p.proof}</span></p>
      </div>` : ""}
      <p class="text-xs text-slate-400 mb-5">${p.stack.slice(0, 5).join(" · ")}</p>
      <span class="mt-auto inline-flex items-center gap-2 font-semibold text-slate-900 group-hover:gap-3 transition-all">Read the case study <i data-lucide="arrow-right" class="w-4 h-4"></i></span>
    </div>
  </a>`;

/** Closing call to action. A case study asks about a build; the factory's own page asks for a pilot. */
const cta = (kind: "project" | "factory") => kind === "factory" ? html`
  <section class="band py-20">
    <div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
      <h2 class="font-display font-semibold tracking-tight text-3xl md:text-4xl text-slate-900 mb-4">Run the factory on your own repos.</h2>
      <p class="text-slate-600 text-lg leading-relaxed mb-8">Open source under MIT, model-agnostic, and deployed in your VPC or on-prem. Start with a pilot on one real repository and one real ticket.</p>
      <div class="flex flex-col sm:flex-row gap-3 justify-center">
        <a href="${contact("pilot")}" class="px-7 py-3.5 rounded-full bg-slate-900 text-white font-semibold hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2">
          Book a factory pilot <i data-lucide="arrow-right" class="w-4 h-4"></i>
        </a>
        <a href="${GITHUB}" target="_blank" rel="noopener noreferrer" class="px-7 py-3.5 rounded-full border border-slate-300 bg-white text-slate-800 font-semibold hover:border-slate-400 transition-colors inline-flex items-center justify-center gap-2">
          <i data-lucide="github" class="w-4 h-4"></i> View on GitHub
        </a>
      </div>
    </div>
  </section>` : html`
  <section class="band py-20">
    <div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
      <h2 class="font-display font-semibold tracking-tight text-3xl md:text-4xl text-slate-900 mb-4">Have a process like this?</h2>
      <p class="text-slate-600 text-lg leading-relaxed mb-8">Tell us what is costing your team the most time. We will show you how we would scope it, build it on the factory and get it into production. Or run the factory yourself.</p>
      <div class="flex flex-col sm:flex-row gap-3 justify-center">
        <a href="${contact("project")}" class="px-7 py-3.5 rounded-full bg-slate-900 text-white font-semibold hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-2">
          Talk to us about a build <i data-lucide="arrow-right" class="w-4 h-4"></i>
        </a>
        <a href="${contact("pilot")}" class="px-7 py-3.5 rounded-full border border-slate-300 bg-white text-slate-800 font-semibold hover:border-slate-400 transition-colors inline-flex items-center justify-center gap-2">
          Pilot the factory for your team
        </a>
      </div>
    </div>
  </section>`;

/** A short bridge to the factory: the homepage tells the full story, so this only connects the proof to it. */
const factoryBridge = () => html`
  <section id="factory" class="band py-16 scroll-mt-24">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="rounded-3xl bg-slate-950 text-white p-6 sm:p-10 lg:p-12 grid lg:grid-cols-[1.2fr_1fr] gap-10 items-center">
        <div>
          <p class="text-xs font-semibold uppercase tracking-[0.14em] text-brand-300 mb-3">The factory behind every build</p>
          <h2 class="font-display font-semibold text-3xl sm:text-4xl tracking-tight leading-tight mb-4">One pipeline, from scope to QA.</h2>
          <p class="text-slate-300 text-lg leading-relaxed mb-8">The open-source, model-agnostic software factory that built the systems above. Agents work in isolated sandboxes on their own branches, tests and evals gate every pull request, and a person approves every verified change. It runs in your VPC or on-prem.</p>
          <div class="flex flex-col sm:flex-row sm:flex-wrap gap-3">
            <a href="/#pipeline" class="sm:whitespace-nowrap px-6 py-3 rounded-full bg-white text-slate-900 font-semibold hover:bg-slate-100 transition-colors inline-flex items-center justify-center gap-2">
              See how it works <i data-lucide="arrow-right" class="w-4 h-4"></i>
            </a>
            <a href="/portfolio/software-factory/" class="sm:whitespace-nowrap px-6 py-3 rounded-full border border-white/25 text-white font-semibold hover:border-white/60 transition-colors inline-flex items-center justify-center gap-2">
              The factory case study
            </a>
            <a href="${GITHUB}" target="_blank" rel="noopener noreferrer" class="sm:whitespace-nowrap px-6 py-3 rounded-full border border-white/25 text-white font-semibold hover:border-white/60 transition-colors inline-flex items-center justify-center gap-2">
              <i data-lucide="github" class="w-4 h-4"></i> GitHub
            </a>
          </div>
        </div>
        <ol class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          ${STAGES.map((s, n) => html`
            <li class="flex items-center gap-3 rounded-xl bg-white/5 border border-white/10 px-4 py-3 ${n === STAGES.length - 1 ? "sm:col-span-2" : ""}">
              <span class="w-7 h-7 rounded-lg bg-brand-600 font-display font-semibold text-sm flex items-center justify-center shrink-0">${n + 1}</span>
              <span class="font-medium">${s}</span>
            </li>`)}
        </ol>
      </div>
    </div>
  </section>`;

const group = (id: string, label: string, intro: string, list: PortfolioProject[]) => html`
  <div id="${id}" class="scroll-mt-24">
    <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 mb-6">
      <h2 class="font-display font-semibold tracking-tight text-2xl sm:text-3xl text-slate-900">${label}</h2>
      <p class="text-slate-500 sm:text-right sm:max-w-md">${intro}</p>
    </div>
    <div class="grid md:grid-cols-2 gap-6">${list.map(portfolioCard)}</div>
  </div>`;

export const PortfolioIndexPage = () => html`
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
<head>
${SiteHead({
  title: "Portfolio | Built on the LFG Software Factory",
  description: "Production systems built on LFG's open-source, model-agnostic software factory: client systems shipped from the first commit, and the products we run on it ourselves.",
  path: "/portfolio/",
})}
</head>
<body class="text-slate-900 font-sans selection:bg-brand-600 selection:text-white">

${SiteNav({ active: "portfolio" })}

<main>
  <section class="pt-28 sm:pt-36 pb-14 bg-[#FAFAFA]">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <p class="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600 mb-5">Portfolio</p>
      <h1 class="font-display font-semibold text-4xl sm:text-5xl lg:text-6xl leading-[1.05] tracking-tight text-slate-950 max-w-4xl">
        Production systems, <span class="text-brand-600">shipped on the factory.</span>
      </h1>
      <p class="text-lg text-slate-600 mt-6 max-w-2xl leading-relaxed">
        Client systems built on our open-source software factory from the first commit, and the products we run and keep improving with it. Each case study shows what was built and how the factory delivered it.
      </p>
      <div class="flex flex-wrap gap-2 mt-8">
        ${[["#clients", "briefcase", "Built for clients"], ["#own", "boxes", "Our own products"], ["#factory", "factory", "The factory"]].map(([href, icon, label]) => html`<a href="${href}" class="inline-flex items-center gap-1.5 text-sm font-medium px-3.5 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-slate-400 hover:text-slate-900 transition-colors"><i data-lucide="${icon}" class="w-3.5 h-3.5"></i>${label}</a>`)}
      </div>
    </div>
  </section>

  <section class="band-tint pt-12 pb-16">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
      ${group("clients", "Built for clients", "Built on the factory from the first commit, with the people who use them.", CLIENT_WORK)}
      ${group("own", "Our own products", "The platforms we run ourselves. KiteReach and Mags moved onto the factory as it matured; Easylogs predates it.", OWN_PRODUCTS)}
    </div>
  </section>

  ${factoryBridge()}

  <section class="band-tint py-16">
    <div class="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
      <p class="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600 mb-3">Who builds these</p>
      ${FounderCard()}
    </div>
  </section>

  <section class="band py-20">
    <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
      <h2 class="font-display font-semibold tracking-tight text-3xl md:text-4xl text-slate-900 mb-10 text-center">Two ways to work with us.</h2>
      <div class="grid md:grid-cols-2 gap-6">
        <a href="${contact("pilot")}" class="group rounded-3xl bg-slate-950 text-white p-8 flex flex-col hover:-translate-y-0.5 transition-all">
          <div class="w-12 h-12 rounded-2xl bg-brand-600 flex items-center justify-center mb-5"><i data-lucide="factory" class="w-6 h-6"></i></div>
          <h3 class="font-display font-semibold tracking-tight text-2xl mb-1">Deploy the factory for your team</h3>
          <p class="text-sm font-semibold text-brand-300 mb-3">For engineering teams and software services firms</p>
          <p class="text-slate-300 leading-relaxed mb-6">Open source, model-agnostic and running in your VPC or on-prem. We set it up on one real repository and one real ticket.</p>
          <span class="mt-auto inline-flex items-center gap-2 font-semibold group-hover:gap-3 transition-all">Book a factory pilot <i data-lucide="arrow-right" class="w-4 h-4"></i></span>
        </a>
        <a href="${contact("project")}" class="group rounded-3xl border border-slate-200 bg-white p-8 flex flex-col hover:border-slate-300 hover:-translate-y-0.5 transition-all">
          <div class="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mb-5"><i data-lucide="rocket" class="w-6 h-6 text-slate-900"></i></div>
          <h3 class="font-display font-semibold tracking-tight text-2xl text-slate-900 mb-1">Have us ship your first system</h3>
          <p class="text-sm font-semibold text-brand-600 mb-3">For operations teams who want an outcome, not a tool</p>
          <p class="text-slate-600 leading-relaxed mb-6">We scope it with your people, build it on the factory and take it all the way to production, like the client systems above.</p>
          <span class="mt-auto inline-flex items-center gap-2 font-semibold text-slate-900 group-hover:gap-3 transition-all">Talk to us about a build <i data-lucide="arrow-right" class="w-4 h-4"></i></span>
        </a>
      </div>
    </div>
  </section>
</main>

${SiteFooter()}

</body>
</html>
`;

/** "Delivery on the factory": the measured facts of the build, the stages it ran through, and what people held. */
const deliveryBlock = (p: PortfolioProject) => p.delivery ? html`
  <section class="band py-14">
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
      <p class="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600 mb-2">Delivery on the factory</p>
      <h2 class="font-display font-semibold tracking-tight text-2xl sm:text-3xl text-slate-900 mb-6">How the factory built it</h2>
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
        ${p.delivery.stats.map((s) => html`
          <div class="rounded-2xl border border-slate-200 bg-white p-5">
            <p class="font-display font-semibold text-3xl tracking-tight text-brand-600">${s.value}</p>
            <p class="text-sm text-slate-500 mt-1 leading-snug">${s.label}</p>
          </div>`)}
      </div>
      <ol class="flex flex-wrap items-center gap-x-1.5 gap-y-2 mb-8" aria-label="The factory's stages">
        ${STAGES.map((s, n) => html`
          <li class="inline-flex items-center gap-1.5">
            <span class="inline-flex items-center gap-1.5 rounded-full bg-slate-900 text-white text-xs font-semibold px-3 py-1.5"><i data-lucide="check" class="w-3 h-3 text-brand-300"></i>${s}</span>
            ${n < STAGES.length - 1 ? html`<i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-400"></i>` : ""}
          </li>`)}
      </ol>
      <ul class="space-y-3">
        ${p.delivery.points.map((pt) => html`
          <li class="flex gap-3 text-slate-700"><i data-lucide="factory" class="w-4 h-4 text-brand-600 mt-1 shrink-0"></i><span class="leading-relaxed">${pt}</span></li>`)}
      </ul>
    </div>
  </section>` : "";

export const PortfolioProjectPage = ({ project: p }: { project: PortfolioProject }) => {
  const i = ORDER.findIndex((x) => x.slug === p.slug);
  const next = ORDER[(i + 1) % ORDER.length];
  return html`
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
<head>
${SiteHead({
  title: `${p.name}: ${p.tagline} | LFG Portfolio`,
  description: p.summary,
  path: `/portfolio/${p.slug}/`,
  ...(p.image ? { image: p.image } : {}),
})}
</head>
<body class="text-slate-900 font-sans selection:bg-brand-600 selection:text-white">

${SiteNav({ active: "portfolio" })}

<main>
  <section class="pt-28 sm:pt-36 pb-12 bg-[#FAFAFA]">
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
      <a href="/portfolio/" class="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-brand-600 transition-colors mb-6">
        <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i> All work
      </a>
      ${p.group ? html`
      <a href="/portfolio/#factory" class="flex w-fit items-center gap-1.5 px-3 py-1 rounded-full ${beforeFactory(p) ? "bg-slate-100 border border-slate-200 text-slate-600" : "bg-brand-50 border border-brand-100 text-brand-700"} text-xs font-bold uppercase tracking-wider hover:border-slate-300 transition-colors mb-4">
        <i data-lucide="${beforeFactory(p) ? "history" : "factory"}" class="w-3.5 h-3.5"></i> ${p.group === "client" ? "Built on the Software Factory" : proofLabel(p)}
      </a>` : ""}
      <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-3">${p.tagline}</p>
      <h1 class="font-display font-semibold text-4xl sm:text-5xl leading-[1.05] tracking-tight text-slate-950">${p.name}</h1>
      <p class="text-base font-medium text-slate-500 mt-3">${p.client}</p>
      <p class="text-lg text-slate-600 mt-6 leading-relaxed">${p.overview}</p>
      ${p.quote ? html`
      <blockquote class="mt-6 border-l-4 border-brand-400 pl-5 max-w-3xl">
        <p class="text-lg text-slate-800 italic leading-relaxed">&ldquo;${p.quote.text}&rdquo;</p>
        <footer class="text-sm text-slate-500 mt-2">${p.quote.who}</footer>
      </blockquote>` : ""}
      ${p.url ? html`
        <a href="${p.url}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 mt-6 font-semibold text-brand-700 hover:gap-3 transition-all">
          Visit the live product <i data-lucide="arrow-up-right" class="w-4 h-4"></i>
        </a>` : ""}
    </div>
  </section>

  <section class="band py-12">
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="shot">
        <div class="shot-bar">
          <span class="shot-dot bg-red-400/70"></span><span class="shot-dot bg-amber-400/70"></span><span class="shot-dot bg-emerald-400/70"></span>
          <span class="ml-2 text-xs font-mono text-slate-400">${p.slug}</span>
        </div>
        <div class="aspect-[16/10]">${visual(p, "hero")}</div>
      </div>
    </div>
  </section>

  <section class="band-tint py-14">
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
      <h2 class="font-display font-bold text-2xl text-slate-900 mb-5">At a glance</h2>
      <dl class="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
        ${p.glance.map((g) => html`
          <div class="grid sm:grid-cols-[180px_1fr] gap-1 sm:gap-6 px-5 sm:px-6 py-4">
            <dt class="text-xs font-bold uppercase tracking-wider text-slate-500 sm:pt-0.5">${g.label}</dt>
            <dd class="text-slate-800 leading-relaxed">${g.value}</dd>
          </div>`)}
        <div class="grid sm:grid-cols-[180px_1fr] gap-1 sm:gap-6 px-5 sm:px-6 py-4">
          <dt class="text-xs font-bold uppercase tracking-wider text-slate-500 sm:pt-0.5">Stack</dt>
          <dd class="flex flex-wrap gap-1.5">${p.stack.map((s) => html`<span class="text-xs font-medium px-2.5 py-1 rounded-md bg-slate-100 text-slate-600">${s}</span>`)}</dd>
        </div>
      </dl>
    </div>
  </section>

  ${deliveryBlock(p)}

  <section class="band-tint py-16">
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
      <div>
        <h2 class="font-display font-bold text-2xl sm:text-3xl text-slate-900 mb-4">The challenge</h2>
        <p class="text-slate-600 text-lg leading-relaxed mb-6">${p.challengeIntro}</p>
        <div class="grid sm:grid-cols-2 gap-4">
          ${p.challenges.map((c) => html`
            <div class="rounded-xl border border-slate-200 bg-white p-5">
              <h3 class="font-semibold text-slate-900 mb-1.5">${c.title}</h3>
              <p class="text-sm text-slate-600 leading-relaxed">${c.text}</p>
            </div>`)}
        </div>
      </div>

      ${p.approach ? html`
      <div class="rounded-2xl bg-brand-50 border border-brand-100 p-6 sm:p-8">
        <h2 class="font-display font-bold text-2xl text-slate-900 mb-3">Our approach</h2>
        <p class="text-slate-700 text-lg leading-relaxed">${p.approach}</p>
      </div>` : ""}

      <div>
        <h2 class="font-display font-bold text-2xl sm:text-3xl text-slate-900 mb-6">What we built</h2>
        <div class="space-y-5">
          ${p.built.map((b, n) => html`
            <div class="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7">
              <div class="flex items-center gap-3 mb-4">
                <span class="w-8 h-8 rounded-lg bg-slate-900 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">${n + 1}</span>
                <h3 class="font-display font-bold text-lg text-slate-900">${b.title}</h3>
              </div>
              <ul class="space-y-2.5">
                ${b.points.map((pt) => html`
                  <li class="flex gap-3 text-slate-600"><i data-lucide="check" class="w-4 h-4 text-brand-600 mt-1 shrink-0"></i><span class="leading-relaxed">${pt}</span></li>`)}
              </ul>
            </div>`)}
        </div>
      </div>

      ${p.security.length ? html`
      <div>
        <h2 class="font-display font-bold text-2xl sm:text-3xl text-slate-900 mb-5">Security and operations</h2>
        <ul class="space-y-3">
          ${p.security.map((s) => html`
            <li class="flex gap-3 text-slate-600"><i data-lucide="shield-check" class="w-4 h-4 text-emerald-600 mt-1 shrink-0"></i><span class="leading-relaxed">${s}</span></li>`)}
        </ul>
      </div>` : ""}
    </div>
  </section>

  <section class="band py-16">
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
      <div>
        <h2 class="font-display font-bold text-2xl sm:text-3xl text-slate-900 mb-6">Results</h2>
        <div class="grid sm:grid-cols-2 gap-4">
          ${p.results.map((r) => html`
            <div class="rounded-xl border border-slate-200 bg-white p-5">
              <div class="flex items-center gap-2 mb-1.5">
                <i data-lucide="trending-up" class="w-4 h-4 text-brand-600 shrink-0"></i>
                <h3 class="font-semibold text-slate-900">${r.title}</h3>
              </div>
              <p class="text-sm text-slate-600 leading-relaxed">${r.text}</p>
            </div>`)}
        </div>
      </div>
      <div>
        <h2 class="font-display font-bold text-2xl sm:text-3xl text-slate-900 mb-6">Key takeaways</h2>
        <ol class="space-y-4">
          ${p.takeaways.map((t, n) => html`
            <li class="flex gap-4">
              <span class="font-display font-bold text-2xl text-brand-300 leading-none w-7 shrink-0">${n + 1}</span>
              <p class="text-slate-600 leading-relaxed"><strong class="text-slate-900">${t.title}.</strong> ${t.text}</p>
            </li>`)}
        </ol>
      </div>
    </div>
  </section>

  ${next && next.slug !== p.slug ? html`
  <section class="band-tint py-10">
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
      <a href="/portfolio/${next.slug}/" class="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 hover:border-brand-300 transition-colors">
        <span>
          <span class="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Next project</span>
          <span class="block font-display font-bold text-xl text-slate-900 group-hover:text-brand-700 transition-colors">${next.name}</span>
          <span class="block text-sm text-slate-500 mt-0.5">${next.tagline}</span>
        </span>
        <i data-lucide="arrow-right" class="w-5 h-5 text-brand-600 shrink-0 group-hover:translate-x-1 transition-transform"></i>
      </a>
    </div>
  </section>` : ""}

  ${cta(p.group ? "project" : "factory")}
</main>

${SiteFooter()}

</body>
</html>
`;
};
