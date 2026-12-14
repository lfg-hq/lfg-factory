import { html } from "hono/html";

// Mission view: the venture dashboard as a game, and the main venture page.
// One venture is one mission: a seven-stage map, whose move it is, the analyst's
// verdict and full report, quests, fuel (tokens), the deal, trophies, and the
// analyst chat in a side panel. Reviewers also get every founder's missions.
// It reads the same /api/venture data as the classic dashboard and adds no
// state of its own on the server; public/venture/mission.js derives the rest.
export const VentureMissionPage = () => html`<!doctype html>
<html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Mission | LFG Ventures</title><meta name="robots" content="noindex">
<link rel="icon" type="image/x-icon" href="/public/images/favicon.ico">
<script>if (localStorage.getItem('lfg-theme') === 'dark') document.documentElement.classList.add('dark');</script>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/public/venture/dashboard.css?v=20261126-todos">
<link rel="stylesheet" href="/public/venture/analyst.css?v=20261214-panel2">
<link rel="stylesheet" href="/public/venture/mission.css?v=20261214-panel2">
<script defer src="/public/js/marked.min.js"></script>
<script defer src="/public/venture/markdown.js"></script>
<script defer src="/public/venture/mission.js?v=20261214-panel2"></script></head>
<body class="vd-body vg-body">
<header class="vd-bar vg-bar">
<a class="vd-brand" href="/"><span class="vd-logo" aria-hidden="true">${rocket}</span>LFG</a>
<span class="vd-sep" aria-hidden="true">/</span><a class="vd-crumb" href="/venture/mission">Ventures</a>
<button id="vg-level" class="vg-level" type="button" hidden aria-label="Your founder level"></button>
<nav class="vd-bar-right" aria-label="Account"><a class="vd-ghost" href="/venture/dashboard" id="vg-classic">Classic view</a><span id="vd-user" class="vd-user" hidden></span><button id="vd-signout" class="vd-ghost" type="button" hidden>Sign out</button></nav>
</header>
<main class="vg" id="vg" aria-live="polite"></main>
<div id="vg-toasts" class="vg-toasts" aria-live="polite"></div>
</body></html>`;

const rocket = html`<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/></svg>`;
