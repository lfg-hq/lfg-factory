import { html } from "hono/html";

/**
 * Trust signals: the product walkthrough video and the founder behind LFG.
 *
 * Fill in the remaining TODO(founder) fields (walkthrough video, photo, LinkedIn,
 * Cal.com booking URL) and they wire in automatically across the homepage,
 * /how-it-works/, /services/ and /about/.
 */

/**
 * The 60 to 90 second walkthrough: ticket -> spec -> parallel sandbox run ->
 * red/green test flip -> live in-app preview.
 * TODO(founder): record a 60-90s Loom/MP4, save to public/videos/lfg-walkthrough.mp4, and set src.
 */
export const WALKTHROUGH: { src: string | null; poster: string; caption: string } = {
  src: null, // TODO(founder): "/public/videos/lfg-walkthrough.mp4"
  poster: "/public/images/screenshots/app/chat-tickets-light.webp",
  caption: "90 seconds: backlog ticket to spec, sandbox execution, tests that flip red to green, and the live branch preview.",
};

/** The walkthrough in a responsive 16:9 player with its poster. Nothing until there is a video. */
export const WalkthroughVideo = (opts: { heading?: boolean } = {}) => WALKTHROUGH.src ? html`
  <section class="h-top py-16" id="walkthrough">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      ${opts.heading === false ? "" : html`
      <div class="text-center max-w-2xl mx-auto mb-8">
        <p class="h-accent text-xs font-semibold uppercase tracking-[0.14em] mb-2">Watch it run</p>
        <h2 class="h-ink font-display font-semibold text-3xl md:text-4xl tracking-tight">90 seconds, ticket to verified preview.</h2>
      </div>`}
      <div class="appwin">
        <div class="relative aspect-video bg-slate-900">
          <video class="absolute inset-0 w-full h-full" controls preload="none" playsinline poster="${WALKTHROUGH.poster}">
            <source src="${WALKTHROUGH.src}" type="video/mp4" />
          </video>
        </div>
      </div>
      <p class="h-muted text-sm text-center mt-4">${WALKTHROUGH.caption}</p>
    </div>
  </section>` : "";

/**
 * Who's behind LFG.
 * TODO(founder): add your headshot (public/images/team/founder.jpg), LinkedIn URL,
 * and Cal.com / Calendly booking URL so "Book a 15-min call" opens your calendar directly.
 */
export const FOUNDER: {
  name: string;
  initials: string;
  role: string;
  photo: string | null;
  background: string;
  email: string;
  linkedin: string | null;
  github: string | null;
  bookingUrl: string | null;
} = {
  name: "Jitin Pillai",
  initials: "JP",
  role: "Founder & Principal Engineer",
  photo: null, // TODO(founder): "/public/images/team/founder.jpg"
  background:
    "I'm a solo founder and hands-on systems engineer. I built LFG, Mags (Firecracker microVM sandboxes & self-deploy), KiteReach, Easylogs, and production AI systems for clients across Australia, the US, and India. Every architecture call, factory setup, and merge gate is handled directly by me.",
  email: "hello@lfg.run",
  linkedin: null, // TODO(founder): "https://linkedin.com/in/..."
  github: "https://github.com/jitinp",
  bookingUrl: null, // TODO(founder): "https://cal.com/..."
};

const founderLinks = () => html`
  ${FOUNDER.github ? html`<a href="${FOUNDER.github}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:text-brand-800"><i data-lucide="github" class="w-4 h-4"></i>GitHub</a>` : ""}
  ${FOUNDER.linkedin ? html`<a href="${FOUNDER.linkedin}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:text-brand-800"><i data-lucide="linkedin" class="w-4 h-4"></i>LinkedIn</a>` : ""}
  <a href="mailto:${FOUNDER.email}" class="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:text-brand-800"><i data-lucide="mail" class="w-4 h-4"></i>${FOUNDER.email}</a>`;

/** The founder as a card: photo (or crisp monogram), name, background, links. */
export const FounderCard = () => html`
  <div class="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7 flex flex-col sm:flex-row gap-5 items-start">
    ${FOUNDER.photo
      ? html`<img src="${FOUNDER.photo}" alt="${FOUNDER.name}" class="w-20 h-20 rounded-2xl object-cover shrink-0 border border-slate-200" />`
      : html`<div class="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-900 text-white font-display font-semibold text-xl sm:text-2xl tracking-tight flex items-center justify-center shrink-0" aria-hidden="true">${FOUNDER.initials}</div>`}
    <div class="min-w-0">
      <p class="font-display font-bold text-lg text-slate-900">${FOUNDER.name}</p>
      <p class="text-sm text-brand-600 font-semibold mb-2.5">${FOUNDER.role}</p>
      <p class="text-slate-600 text-sm sm:text-base leading-relaxed mb-4">${FOUNDER.background}</p>
      <div class="flex flex-wrap gap-5">${founderLinks()}</div>
    </div>
  </div>`;

/** A compact "who's behind LFG" strip for the homepage and /services/. */
export const CredibilityStrip = () => html`
  <section id="founder" class="h-top band py-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="flex flex-col md:flex-row md:items-center gap-8 md:gap-12">
        <div class="md:w-72 shrink-0">
          <p class="h-accent text-xs font-semibold uppercase tracking-[0.14em] mb-3">Who you work with</p>
          <h2 class="h-ink font-display font-semibold text-2xl sm:text-3xl tracking-tight leading-tight">Direct to the builder. Zero handoffs.</h2>
          <p class="h-muted text-sm leading-relaxed mt-3">No account managers, no junior delegation. The person who built the factory sets it up with you and reviews every pull request.</p>
          <a href="/about/" class="h-ink group inline-flex items-center gap-1.5 text-sm font-semibold mt-4">More about how I work <i data-lucide="arrow-right" class="h-nudge w-4 h-4"></i></a>
        </div>
        <div class="flex-1 min-w-0">${FounderCard()}</div>
      </div>
    </div>
  </section>`;
