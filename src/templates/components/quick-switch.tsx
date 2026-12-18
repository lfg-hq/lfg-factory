import { html } from "hono/html";
import { fresh } from "../pages/whiteboard.tsx";

/**
 * Jump from a project chat to an Agent (and between agents) without leaving the page; the
 * sidebar's "Switch project" (public/js/project-switcher.js) goes the other way. A sidebar item that
 * opens a short list (public/js/quick-switch.js), with "Open in a new window" so Agents
 * can live in a window of their own (LFG Desktop opens it as a second app window).
 */
export const QuickSwitchNav = (kind: "agents" | "projects", opts: { active?: boolean } = {}) => html`<button type="button" class="nav-link qs-trigger${opts.active ? " active" : ""}" data-qs="${kind}" aria-haspopup="dialog" aria-expanded="false" title="${kind === "agents" ? "Switch to an agent" : "Switch to a project"}">
  <i class="fas ${kind === "agents" ? "fa-robot" : "fa-folder"}" aria-hidden="true"></i>
  <span class="nav-text">${kind === "agents" ? "Agents" : "Projects"}</span>
</button>`;

export const QuickSwitchAssets = () => html`<link rel="stylesheet" href="${fresh("/public/css/quick-switch.css")}" />
<script src="${fresh("/public/js/quick-switch.js")}" defer></script>`;
