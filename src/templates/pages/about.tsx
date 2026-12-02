import { html } from "hono/html";
import { SiteHead, SiteNav, SiteFooter, CONTACT_HREF } from "../components/site.tsx";
import { FounderCard, FOUNDER } from "../components/trust.tsx";
import { PORTFOLIO } from "../../data/portfolio.ts";

/**
 * /about/ — who's behind LFG and how we work.
 *
 * Buyers handing over a production system want to know who holds the approval gate.
 * The founder block comes from FOUNDER in components/trust.tsx and appears once it is
 * filled in (TODO(founder) there); everything else here is already true.
 */

const CLIENTS = PORTFOLIO.filter((p) => p.group === "client");
const OWN = PORTFOLIO.filter((p) => p.group === "own");

const PRINCIPLES: Array<[icon: string, title: string, body: string]> = [
  ["user-check", "A person approves every change", "Agents propose; an engineer reviews a complete, running, tested change before it merges. That gate is the part we are least interested in automating."],
  ["badge-check", "Nothing is called verified until it ran", "A design is a proposal and a diagram is intended behaviour. Only code that has run, with tests that failed before the change and pass after it, counts as done."],
  ["git-branch", "Your code, your repositories", "We work on branches in your GitHub or GitLab, under your branch protection, and hand over everything we build."],
  ["unlock", "Open at the core", "The factory's core is open source under MIT, runs on the Claude and ChatGPT plans you already pay for, and can run on your own infrastructure."],
];

export const AboutPage = () => html`
<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
<head>
${SiteHead({
  title: "About LFG | Who builds the software factory",
  description: "LFG builds the LFG Software Factory, an agentic delivery pipeline, and uses it to ship production software for clients and for our own products. Who we are and how we work.",
  path: "/about/",
})}
</head>
<body class="text-slate-900 font-sans selection:bg-brand-600 selection:text-white">

${SiteNav({ active: "about" })}

<main>
  <section class="relative pt-28 sm:pt-36 pb-16 overflow-hidden mesh">
    <div class="absolute -top-10 right-[8%] w-72 h-72 rounded-full bg-brand-100 blur-3xl animate-drift"></div>
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
      <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full glass shadow-sm mb-7 animate-fade-up">
        <span class="w-2 h-2 rounded-full bg-brand-500 animate-pulse"></span>
        <span class="text-xs font-bold text-slate-600 uppercase tracking-wider">About LFG</span>
      </div>
      <h1 class="font-display font-semibold text-4xl sm:text-5xl leading-[1.08] tracking-tight text-slate-900 animate-fade-up">
        We build software with a factory
        <span class="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-pink-500">we built for ourselves first.</span>
      </h1>
      <p class="text-lg text-slate-600 mt-6 leading-relaxed animate-fade-up">
        LFG makes the Software Factory: a pipeline that scopes the work, settles the architecture, breaks it into tickets, runs coding agents across them in parallel sandboxes and proves each change works before a person reviews it. We use it every day to deliver for clients and to run our own products, and we set it up for engineering teams that want to run it themselves.
      </p>
    </div>
  </section>

  ${FOUNDER.name ? html`
  <section class="band py-16">
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
      <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Who's behind LFG</p>
      <h2 class="font-display font-bold text-3xl text-slate-900 mb-8">The people holding the approval gate.</h2>
      ${FounderCard()}
    </div>
  </section>` : ""}

  <section class="band-tint py-16">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">How we work</p>
      <h2 class="font-display font-bold text-3xl text-slate-900 mb-8">Four things we don't compromise on.</h2>
      <div class="grid sm:grid-cols-2 gap-5">
        ${PRINCIPLES.map(([icon, title, body]) => html`
        <div class="rounded-2xl border border-slate-200 bg-white p-6">
          <div class="w-10 h-10 rounded-xl bg-indigo-100 text-brand-700 flex items-center justify-center mb-4"><i data-lucide="${icon}" class="w-5 h-5"></i></div>
          <h3 class="font-display font-bold text-slate-900 mb-1.5">${title}</h3>
          <p class="text-sm text-slate-600 leading-relaxed">${body}</p>
        </div>`)}
      </div>
    </div>
  </section>

  <section class="band py-16">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Track record</p>
      <h2 class="font-display font-bold text-3xl text-slate-900 mb-8">What the factory has shipped.</h2>
      <div class="grid md:grid-cols-2 gap-8">
        <div>
          <h3 class="font-semibold text-slate-900 mb-3">For clients</h3>
          <ul class="space-y-3">
            ${CLIENTS.map((p) => html`<li><a href="/portfolio/${p.slug}/" class="block rounded-xl border border-slate-200 bg-white px-4 py-3 hover:border-brand-300 transition-colors"><span class="block font-semibold text-slate-900">${p.name}</span><span class="block text-sm text-slate-500">${p.client}${p.proof ? html` &middot; ${p.proof}` : ""}</span></a></li>`)}
          </ul>
        </div>
        <div>
          <h3 class="font-semibold text-slate-900 mb-3">Our own products</h3>
          <ul class="space-y-3">
            ${OWN.map((p) => html`<li><a href="/portfolio/${p.slug}/" class="block rounded-xl border border-slate-200 bg-white px-4 py-3 hover:border-brand-300 transition-colors"><span class="block font-semibold text-slate-900">${p.name}</span><span class="block text-sm text-slate-500">${p.tagline}</span></a></li>`)}
          </ul>
        </div>
      </div>
    </div>
  </section>

  <section class="bg-slate-900 py-16">
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
      <h2 class="font-display font-bold text-3xl text-white mb-4">Have something to build, or a team to equip?</h2>
      <p class="text-slate-300 text-lg mb-8">Tell us about it and you'll hear back from an engineer, not a sales sequence.</p>
      <div class="flex flex-col sm:flex-row gap-3 justify-center">
        <a href="${CONTACT_HREF}" class="px-7 py-3.5 rounded-full bg-white text-slate-900 font-semibold hover:bg-slate-100 transition-colors inline-flex items-center justify-center gap-2">Book a pilot <i data-lucide="arrow-right" class="w-4 h-4"></i></a>
        <a href="https://github.com/lfg-hq/lfg" target="_blank" rel="noopener noreferrer" class="px-7 py-3.5 rounded-full border border-white/25 text-white font-semibold hover:border-white/50 transition-colors inline-flex items-center justify-center gap-2">The code on GitHub</a>
      </div>
    </div>
  </section>
</main>

${SiteFooter()}

</body>
</html>
`;
