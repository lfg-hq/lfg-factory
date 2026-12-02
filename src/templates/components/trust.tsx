import { html } from "hono/html";

/**
 * Trust signals that need the founder's input: the product walkthrough video and who's
 * behind LFG. Each renders nothing until its data is filled in, so the live site never
 * shows a placeholder. Fill in the TODOs below and the sections appear on the homepage,
 * /how-it-works/, /services/ and /about/.
 */

/**
 * The 60 to 90 second walkthrough: requirement → sequence diagram → parallel sandbox run →
 * red/green test flip → live in-app preview.
 * TODO(founder): record it, put the files in public/videos/, and set src (MP4, H.264) and poster.
 */
export const WALKTHROUGH: { src: string | null; poster: string; caption: string } = {
  src: null, // TODO(founder): "/public/videos/lfg-walkthrough.mp4"
  poster: "/public/images/screenshots/app/chat-tickets-light.webp",
  caption: "Requirement to sequence diagram, parallel sandboxes, tests that flip red to green, and the change running in the preview.",
};

/** The walkthrough in a responsive 16:9 player with its poster. Nothing until there is a video. */
export const WalkthroughVideo = (opts: { heading?: boolean } = {}) => WALKTHROUGH.src ? html`
  <section class="band py-16" id="walkthrough">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      ${opts.heading === false ? "" : html`
      <div class="text-center max-w-2xl mx-auto mb-8">
        <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">See it run</p>
        <h2 class="font-display font-bold text-3xl md:text-4xl text-slate-900">90 seconds, requirement to running software.</h2>
      </div>`}
      <div class="appwin">
        <div class="relative aspect-video bg-slate-900">
          <video class="absolute inset-0 w-full h-full" controls preload="none" playsinline poster="${WALKTHROUGH.poster}">
            <source src="${WALKTHROUGH.src}" type="video/mp4" />
          </video>
        </div>
      </div>
      <p class="text-sm text-slate-500 text-center mt-4">${WALKTHROUGH.caption}</p>
    </div>
  </section>` : "";

/**
 * Who's behind LFG.
 * TODO(founder): name, photo (square, in public/images/team/), a one-line background
 * (e.g. 15+ years of distributed systems, Firecracker and backend engineering), LinkedIn and GitHub.
 */
export const FOUNDER: { name: string | null; role: string; photo: string | null; background: string | null; linkedin: string | null; github: string | null } = {
  name: null,       // TODO(founder)
  role: "Founder",
  photo: null,      // TODO(founder): "/public/images/team/founder.jpg"
  background: null, // TODO(founder): one or two sentences on engineering background
  linkedin: null,   // TODO(founder)
  github: null,     // TODO(founder)
};

const founderLinks = () => html`
  ${FOUNDER.linkedin ? html`<a href="${FOUNDER.linkedin}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:text-brand-800"><i data-lucide="linkedin" class="w-4 h-4"></i>LinkedIn</a>` : ""}
  ${FOUNDER.github ? html`<a href="${FOUNDER.github}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:text-brand-800"><i data-lucide="github" class="w-4 h-4"></i>GitHub</a>` : ""}`;

/** The founder as a card: photo, name, background, links. */
export const FounderCard = () => FOUNDER.name ? html`
  <div class="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row gap-5 items-start">
    ${FOUNDER.photo ? html`<img src="${FOUNDER.photo}" alt="${FOUNDER.name}" class="w-20 h-20 rounded-2xl object-cover shrink-0" />` : ""}
    <div>
      <p class="font-display font-bold text-lg text-slate-900">${FOUNDER.name}</p>
      <p class="text-sm text-brand-600 font-semibold mb-2">${FOUNDER.role}</p>
      ${FOUNDER.background ? html`<p class="text-slate-600 leading-relaxed mb-3">${FOUNDER.background}</p>` : ""}
      <div class="flex gap-4">${founderLinks()}</div>
    </div>
  </div>` : "";

/** A compact "who's behind LFG" strip for the homepage and /services/. */
export const CredibilityStrip = () => FOUNDER.name ? html`
  <section class="band py-12">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="flex flex-col md:flex-row md:items-center gap-6 md:gap-10">
        <div class="md:w-64 shrink-0">
          <p class="text-xs font-bold text-brand-600 uppercase tracking-wider mb-2">Who's behind LFG</p>
          <p class="text-slate-600 text-sm leading-relaxed">An engineer holds the approval gate on every change we ship.</p>
          <a href="/about/" class="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 mt-3">About us <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i></a>
        </div>
        <div class="flex-1">${FounderCard()}</div>
      </div>
    </div>
  </section>` : "";
