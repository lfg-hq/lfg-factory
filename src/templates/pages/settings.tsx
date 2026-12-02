import { WorkspacePicker, type WorkspaceContext } from '../components/workspace-picker.ts';
import { html } from "hono/html";

interface SettingsPageProps {
  workspaceContext?: WorkspaceContext;
  user: { id: string; name: string; email: string };
  teamAccess?: { isAdmin: boolean; role: string; team: { name: string; tokensEnabled: boolean; subscriptionsEnabled: boolean } };
  teamContent?: ReturnType<typeof html>;
  apiKeys: {
    openai: boolean;
    anthropic: boolean;
    google: boolean;
    xai: boolean;
    kimi: boolean;
    deepseek: boolean;
    glm: boolean;
    usePersonalKeys: boolean;
  };
  claudeCode?: {
    authenticated: boolean;
    hasCredentials: boolean;
    cliApiKey: string | null;
  };
  openaiCodex?: {
    connected: boolean;
  };
  github?: {
    connected: boolean;
    username: string | null;
    avatarUrl: string | null;
  };
  boards?: {
    linear: BoardRowProps;
    jira: BoardRowProps;
  };
  gitlab?: {
    connected: boolean;
    username: string | null;
    avatarUrl: string | null;
  };
  telegram?: {
    connected: boolean;
    botUsername: string | null;
    enabled: boolean;
    active: boolean;
  };
  composio?: {
    configured: boolean;
    toolkits: Array<{ id: string; toolkit: string; enabled: boolean }>;
  };
  activeSection?: "llm-keys" | "integrations" | "team";
  error?: string;
  success?: string;
}

/** One issue-tracker row. `configured` is separate from `connected` on purpose: a
 *  missing client id is an operator problem, and the row must say so rather than
 *  offering a Connect button that dead-ends at an error redirect. */
interface BoardRowProps {
  configured: boolean;
  connected: boolean;
  accountName?: string | null;
  accountEmail?: string | null;
  siteUrl?: string | null;
}

export function SettingsPage({ workspaceContext, teamAccess, teamContent, user, apiKeys, claudeCode, openaiCodex, github, gitlab, boards, telegram, composio, activeSection = "llm-keys", error, success }: SettingsPageProps) {
  const avatarLetter = (user.name?.[0] ?? user.email?.[0] ?? "?").toUpperCase();

  return html`<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" type="image/x-icon" href="/public/images/favicon.ico" />
  <title>Settings — LFG</title>
  <link rel="stylesheet" href="/public/css/theme-variables.css" />
  <link rel="stylesheet" href="/public/css/common.css" />
  <link rel="stylesheet" href="/public/css/sidebar.css?v=20261118-rail" />
  <link rel="stylesheet" href="/public/css/polish.css" />
  <link rel="stylesheet" href="/public/css/light/light-mode.css?v=20261118-ink" />
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/css/all.min.css" />
  <script src="/public/js/theme-switcher.js"></script>
  <style>

    /* ── Layout ─────────────────────────────────────────────── */
    .settings-main {
      margin-left: 260px;
      min-height: 100vh;
      background: var(--body-bg, #0d0d0d);
      transition: margin-left 0.2s ease;
    }
    .app-container.sidebar-minimized .settings-main { margin-left: 60px; }

    .settings-page-header {
      padding: 2rem 2.5rem 1.5rem;
      border-bottom: 1px solid rgba(255,255,255,0.07);
    }
    .settings-page-title {
      font-size: 1.75rem;
      font-weight: 700;
      color: var(--text-color, #f0f0f0);
      margin: 0;
      display: flex;
      align-items: center;
      gap: 0.625rem;
    }

    .settings-wrapper {
      display: flex;
      gap: 2rem;
      padding: 2rem 2.5rem;
    }

    /* ── Secondary nav ───────────────────────────────────────── */
    .settings-sidebar { width: 220px; flex-shrink: 0; }
    .settings-nav {
      background: rgba(255,255,255,0.04);
      border: 1px solid rgba(255,255,255,0.07);
      border-radius: 10px;
      padding: 0.5rem;
    }
    .settings-nav-item {
      display: flex;
      align-items: center;
      gap: 0.625rem;
      padding: 0.6rem 0.875rem;
      border-radius: 7px;
      color: rgba(255,255,255,0.5);
      text-decoration: none;
      font-size: 0.875rem;
      font-weight: 500;
      transition: all 0.15s;
    }
    .settings-nav-item:hover { background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.85); }
    .settings-nav-item.active {
      background: rgba(139,92,246,0.15);
      color: #c4b5fd;
    }
    .settings-nav-item.disabled { opacity: 0.35; pointer-events: none; }
    .settings-nav-item i { width: 15px; text-align: center; font-size: 0.8125rem; }

    /* ── Content area ────────────────────────────────────────── */
    .settings-content { flex: 1; min-width: 0; }

    /* ── BYOK label/desc (used inside the unified card row) ─── */
    .byok-label {
      font-size: 0.75rem;
      font-weight: 700;
      color: var(--text-color, #f0f0f0);
      text-transform: uppercase;
      letter-spacing: 0.08em;
      margin-bottom: 0.3rem;
    }
    .byok-desc { font-size: 0.8125rem; color: rgba(255,255,255,0.45); line-height: 1.5; }

    /* ── Toggle ──────────────────────────────────────────────── */
    .toggle-switch {
      position: relative;
      display: inline-block;
      width: 52px;
      height: 28px;
      flex-shrink: 0;
    }
    .toggle-switch input { opacity: 0; width: 0; height: 0; position: absolute; }
    .toggle-slider {
      position: absolute; cursor: pointer;
      top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(255,255,255,0.12);
      border: 1px solid rgba(255,255,255,0.18);
      border-radius: 28px;
      transition: 0.3s;
    }
    .toggle-slider:before {
      content: "";
      position: absolute;
      width: 20px; height: 20px;
      left: 3px; bottom: 3px;
      background: rgba(255,255,255,0.6);
      border-radius: 50%;
      transition: 0.3s;
    }
    .toggle-switch input:checked + .toggle-slider {
      background: linear-gradient(135deg, #8B5CF6, #A855F7);
      border-color: #A855F7;
    }
    .toggle-switch input:checked + .toggle-slider:before {
      transform: translateX(24px);
      background: white;
    }

    /* ── LLM keys table — ONE card ───────────────────────────── */
    .llm-keys-table {
      background: rgba(255,255,255,0.04);
      border: 1px solid rgba(255,255,255,0.09);
      border-radius: 10px;
      overflow: hidden;
    }
    .llm-keys-row {
      display: flex;
      align-items: center;
      gap: 1.5rem;
      padding: 1.125rem 1.375rem;
      border-bottom: 1px solid rgba(255,255,255,0.07);
    }
    .llm-keys-row:last-child { border-bottom: none; }

    /* Left: logo + info */
    .llm-row-label {
      display: flex;
      align-items: center;
      gap: 0.875rem;
      width: 220px;
      flex-shrink: 0;
    }
    .llm-logo-wrap {
      width: 38px; height: 38px;
      border-radius: 8px;
      display: flex; align-items: center; justify-content: center;
      flex-shrink: 0;
    }
    .llm-logo-wrap { background: rgba(255,255,255,0.07); }
    .llm-logo-wrap svg, .llm-logo-wrap img { width: 22px; height: 22px; display: block; object-fit: contain; }
    /* Single-colour marks ship black; flip them so they read on the dark theme. */
    .llm-logo-mono { filter: invert(1); }

    .llm-row-name {
      font-size: 0.9375rem;
      font-weight: 600;
      color: var(--text-color, #f0f0f0);
      margin-bottom: 0.15rem;
      display: flex; align-items: center; gap: 6px;
    }
    .llm-row-sub { font-size: 0.75rem; color: rgba(255,255,255,0.38); }

    .help-circle {
      display: inline-flex; align-items: center; justify-content: center;
      width: 17px; height: 17px; border-radius: 50%;
      border: 1px solid rgba(148,163,184,0.4);
      color: rgba(203,213,245,0.7); font-size: 10px;
      text-decoration: none; transition: all 0.2s; line-height: 1;
    }
    .help-circle:hover { border-color: rgba(167,139,250,0.7); color: #f0f0f0; }

    /* Right: input group */
    .llm-row-right {
      flex: 1;
      display: flex;
      justify-content: flex-end;
    }
    .llm-input-group {
      display: flex;
      align-items: center;
      width: 100%;
      max-width: 420px;
      margin: 0;
    }
    .llm-input-group input {
      flex: 1;
      padding: 0.5625rem 0.875rem;
      background: rgba(0,0,0,0.35);
      border: 1px solid rgba(255,255,255,0.1);
      border-right: none;
      border-radius: 7px 0 0 7px;
      color: var(--text-color, #f0f0f0);
      font-size: 0.875rem;
      outline: none;
      transition: border-color 0.15s;
    }
    .llm-input-group input::placeholder { color: rgba(255,255,255,0.25); }
    .llm-input-group input:focus { border-color: rgba(139,92,246,0.6); }
    .llm-input-group input:disabled { opacity: 0.6; cursor: default; font-family: monospace; letter-spacing: 0.1em; }
    .llm-btn-save {
      padding: 0.5625rem 0.875rem;
      background: linear-gradient(135deg, #8B5CF6, #A855F7);
      color: white; border: none;
      border-radius: 0 7px 7px 0;
      cursor: pointer; font-size: 0.875rem; font-weight: 500;
      transition: opacity 0.15s; white-space: nowrap;
      display: flex; align-items: center; gap: 5px;
    }
    .llm-btn-save:hover { opacity: 0.88; }
    .llm-btn-remove {
      padding: 0.5625rem 0.75rem;
      background: rgba(239,68,68,0.12);
      color: #f87171;
      border: 1px solid rgba(239,68,68,0.25);
      border-left: none;
      border-radius: 0 7px 7px 0;
      cursor: pointer; font-size: 0.875rem;
      transition: background 0.15s;
      display: flex; align-items: center;
    }
    .llm-btn-remove:hover { background: rgba(239,68,68,0.2); }

    /* ── OAuth flow elements ────────────────────────────── */
    .cc-copy-btn {
      background: rgba(255,255,255,0.06);
      border: 1px solid rgba(255,255,255,0.12);
      color: rgba(255,255,255,0.6);
    }
    .cc-copy-btn:hover { background: rgba(255,255,255,0.12); color: rgba(255,255,255,0.85); }
    .cc-code-input {
      background: rgba(255,255,255,0.06);
      border: 1px solid rgba(255,255,255,0.12);
      color: var(--text-color, #f0f0f0);
    }
    .cc-code-input:focus { border-color: #a78bfa; box-shadow: 0 0 0 2px rgba(139,92,246,0.15); }
    .provider-logo-openai { filter: invert(1); }

    /* ── Light theme overrides ──────────────────────────── */
    [data-theme="light"] .settings-main { background: var(--body-bg, #f8fafc); }
    [data-theme="light"] .settings-page-header { border-bottom-color: #e2e8f0; }
    [data-theme="light"] .settings-nav { background: rgba(0,0,0,0.02); border-color: #e2e8f0; }
    [data-theme="light"] .settings-nav-item { color: #64748b; }
    [data-theme="light"] .settings-nav-item:hover { background: rgba(0,0,0,0.04); color: #1e293b; }
    [data-theme="light"] .settings-nav-item.active { background: rgba(139,92,246,0.08); color: #7c3aed; }
    [data-theme="light"] .llm-keys-table { background: #ffffff; border-color: #e2e8f0; }
    [data-theme="light"] .llm-keys-row { border-bottom-color: #f1f5f9; }
    [data-theme="light"] .llm-row-sub { color: #94a3b8; }
    [data-theme="light"] .byok-desc { color: #64748b; }
    [data-theme="light"] .toggle-slider { background: #e2e8f0; border-color: #cbd5e1; }
    [data-theme="light"] .toggle-slider:before { background: #94a3b8; }
    [data-theme="light"] .cc-copy-btn { background: #f1f5f9; border-color: #e2e8f0; color: #475569; }
    [data-theme="light"] .cc-copy-btn:hover { background: #e2e8f0; color: #1e293b; }
    [data-theme="light"] .cc-code-input { background: #ffffff; border-color: #e2e8f0; color: #1e293b; }
    [data-theme="light"] .cc-code-input:focus { border-color: #a78bfa; }
    [data-theme="light"] .provider-logo-openai { filter: none; }
    [data-theme="light"] .llm-logo-wrap { background: #f1f5f9; }
    [data-theme="light"] .llm-logo-mono { filter: none; }
    [data-theme="light"] .cc-status-badge { background: #f1f5f9 !important; color: #64748b !important; border-color: #e2e8f0 !important; }
    /* The global light-theme anchor rule otherwise overrides the white text on
       primary links, producing purple-on-purple for the OpenAI sign-in button. */
    [data-theme="light"] a.llm-btn-save { color: #ffffff !important; }
    [data-theme="light"] a.llm-btn-save:hover { color: #ffffff !important; }
    [data-theme="light"] .oc-user-code {
      background: #f5f3ff !important;
      border-color: #8b5cf6 !important;
      color: #6d28d9 !important;
    }
    [data-theme="light"] .oc-prereq {
      background: #f8fafc !important;
      border-color: #cbd5e1 !important;
    }
    @media (max-width: 900px) {
      .settings-main, .app-container.sidebar-minimized .settings-main { margin-left:0; }
      .settings-page-header { padding:1.25rem; }
      .settings-wrapper { flex-direction:column; padding:1.25rem; gap:1.25rem; }
      .settings-sidebar { width:100%; }
      .settings-nav { display:flex; flex-wrap:wrap; gap:.25rem; }
      .settings-content, .team-settings { min-width:0; width:100%; }
      .team-settings input, .team-settings select { box-sizing:border-box; }
      .team-settings .llm-keys-row > div { min-width:0; overflow-wrap:anywhere; }
      .team-settings form { max-width:100%; }
    }
  </style>
  <link rel="stylesheet" href="/public/css/team-settings.css" />
<link rel="stylesheet" href="/public/css/workspace-picker.css" />
  <link rel="stylesheet" href="/public/css/calm.css?v=5" />
</head>
<body data-user-id="${user.id}" data-user-name="${user.name}">
<div class="app-container">

  <!-- Sidebar -->
  <div class="sidebar" id="sidebar">
    <div class="sidebar-top-content">
      <div class="sidebar-header">
        <div class="logo-section">
          <span class="logo-icon">🚀</span>
          <span class="logo-text">LFG</span>
        </div>
        <button id="minimize-btn" class="icon-btn" title="Collapse Sidebar">
          <i class="fas fa-chevron-left"></i>
        </button>
      </div>
      <div class="project-selector-section">
        <a href="/projects" class="project-dropdown-trigger">
          <i class="fas fa-folder"></i>
          <span class="project-name-text">Projects</span>
        </a>
      </div>
    </div>
    <div class="sidebar-bottom-content">
      <div class="sidebar-nav bottom-nav">
        <button class="nav-link theme-toggle-sidebar" data-theme-toggle>
          <i class="fas fa-sun theme-icon-light"></i>
          <i class="fas fa-moon theme-icon-dark"></i>
          <span class="nav-text theme-text">Light Mode</span>
        </button>
      </div>
      <div class="user-info" id="user-info">
        <button class="user-info-button" id="user-info-button">
          <div class="user-avatar"><div class="avatar-text">${avatarLetter}</div></div>
          <div class="user-details"><span class="username">${user.name}</span></div>
          <i class="fas fa-chevron-down dropdown-icon"></i>
        </button>
        <div class="user-dropdown" id="user-dropdown">
          <a href="/settings" class="dropdown-item"><i class="fas fa-cog"></i><span>Settings</span></a>
          <div class="dropdown-divider"></div>
          <form method="POST" action="/auth/logout" style="margin:0;">
            <button type="submit" class="dropdown-item" style="width:100%;text-align:left;background:none;border:none;cursor:pointer;">
              <i class="fas fa-sign-out-alt"></i><span>Logout</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  </div>

  <!-- Main -->
  <div class="settings-main team-page">
    <div class="settings-page-header">
      ${error ? html`<div style="margin-bottom:.875rem;padding:.7rem 1rem;background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.25);border-radius:8px;color:#f87171;font-size:.875rem;">${error}</div>` : ""}
      ${success ? html`<div style="margin-bottom:.875rem;padding:.7rem 1rem;background:rgba(34,197,94,.1);border:1px solid rgba(34,197,94,.25);border-radius:8px;color:#4ade80;font-size:.875rem;">${success}</div>` : ""}
      <h1 class="settings-page-title"><i class="fas fa-cog"></i> Settings</h1>
      ${WorkspacePicker(workspaceContext, activeSection === "llm-keys" ? "/settings" : activeSection === "integrations" ? "/settings/integrations" : "/settings/team")}
    </div>

    <div class="settings-wrapper">

      <!-- Secondary nav -->
      <div class="settings-sidebar">
        <nav class="settings-nav">
          ${teamAccess?.isAdmin !== false ? html`<a href="/settings" class="settings-nav-item ${activeSection === "llm-keys" ? "active" : ""}">
            <i class="fas fa-key"></i> LLM Keys
          </a>` : ""}
          <a href="/settings/team" class="settings-nav-item ${activeSection === "team" ? "active" : ""}"><i class="fas fa-users" aria-hidden="true"></i> People &amp; access</a>
          <a href="/settings/integrations" class="settings-nav-item ${activeSection === "integrations" ? "active" : ""}">
            <i class="fas fa-plug"></i> Integrations
          </a>
        </nav>
      </div>

      <!-- Content -->
      <div class="settings-content">
      ${activeSection !== "team" ? html`<header class="settings-section-heading"><div class="tm-eyebrow">WORKSPACE SETTINGS</div><h2>${activeSection === "llm-keys" ? "LLM Keys" : "Integrations"}</h2><p>${activeSection === "llm-keys" ? "Manage the API keys your team uses to connect to AI." : "Connect your accounts and the tools your team works with."}</p></header>` : ""}

      ${activeSection === "team" ? html`<div class="team-settings">${teamContent}</div>` : activeSection === "integrations" ? html`

        <!-- LFG Desktop: opt-in, per person. On: this person's AI runs on their own computer. -->
        <div class="llm-keys-table" id="runner-computers" style="margin-bottom:1.5rem;">
          <div class="llm-keys-row" style="padding:1rem 1.375rem;justify-content:space-between;gap:1rem;">
            <div>
              <h3 style="margin:0;font-size:0.9375rem;font-weight:700;color:var(--text-color,#f0f0f0);display:flex;align-items:center;gap:.5rem;">
                <i class="fas fa-laptop-code" style="color:#8b5cf6;"></i>
                Use my computer for AI
              </h3>
              <div class="byok-desc" style="margin-top:.25rem;">Your chats, builds and ticket follow-ups run on your own computer, through LFG Desktop and the coding agent you sign in to there. Documents, tickets and logs still save to LFG for your team. Only you are affected.</div>
            </div>
            <label class="toggle-switch" style="flex-shrink:0;"><input id="runner-enabled" type="checkbox" role="switch" aria-label="Use my computer for AI" disabled><span class="toggle-slider"></span></label>
          </div>
          <div id="runner-body" hidden>
            <div class="llm-keys-row" style="border-top:1px solid var(--border-color, rgba(255,255,255,0.07));justify-content:space-between;gap:1rem;flex-wrap:wrap;">
              <div>
                <label for="runner-agent" style="font-weight:600;color:var(--text-color,#f0f0f0);font-size:.875rem;">Agent</label>
                <div class="byok-desc" id="runner-agent-note" style="margin-top:.15rem;">The coding agent on your computer that does the work, with your own sign-in.</div>
              </div>
              <select id="runner-agent" style="min-width:12rem;padding:.45rem .6rem;border-radius:7px;background:var(--input-bg, rgba(255,255,255,.04));color:var(--text-color,#f0f0f0);border:1px solid var(--border-color, rgba(255,255,255,.12));font:inherit;font-size:.85rem;"></select>
            </div>
            <div class="llm-keys-row" style="border-top:1px solid var(--border-color, rgba(255,255,255,0.07));justify-content:space-between;gap:1rem;flex-wrap:wrap;">
              <div class="byok-desc">Your computers. Signing in to LFG Desktop connects that computer.</div>
              <button id="runner-connect-btn" type="button" class="llm-btn-save" style="border-radius:7px;padding:.45rem .875rem;flex-shrink:0;">
                <i class="fas fa-plus"></i>&nbsp; Headless runner token
              </button>
            </div>
            <div id="runner-pairing" class="llm-keys-row" style="display:none;flex-direction:column;align-items:stretch;gap:.625rem;border-top:1px solid var(--border-color, rgba(255,255,255,0.07));"></div>
            <div id="runner-device-list" class="llm-keys-row" style="flex-direction:column;align-items:stretch;gap:.5rem;border-top:1px solid var(--border-color, rgba(255,255,255,0.07));">
              <div class="byok-desc">Loading…</div>
            </div>
          </div>
        </div>
        <script src="/public/js/computer-signin.js?v=20261202" defer></script>
        <script src="/public/js/runner-computers.js?v=20261202-signin" defer></script>

        <!-- Coding agent account connections -->
        <div class="llm-keys-table" style="margin-bottom:1.5rem;">
          <div class="llm-keys-row" style="border-bottom:1px solid var(--border-color, rgba(255,255,255,0.07));padding:1rem 1.375rem;justify-content:space-between;">
            <div>
              <h3 style="margin:0;font-size:0.9375rem;font-weight:700;color:var(--text-color,#f0f0f0);display:flex;align-items:center;gap:.5rem;">
                <i class="fas fa-terminal" style="color:#8b5cf6;"></i>
                Coding agent accounts
              </h3>
              <div class="byok-desc" style="margin-top:.25rem;">Connect your accounts to power coding agents and Instant builds.</div>
            </div>
            <span style="font-size:.75rem;color:var(--text-secondary);">${Number(Boolean(claudeCode?.hasCredentials && claudeCode?.authenticated)) + Number(Boolean(openaiCodex?.connected))} connected</span>
          </div>

          <!-- Claude provider -->
          ${teamAccess?.isAdmin !== false && teamAccess?.team.tokensEnabled !== false ? html`
          <div class="llm-keys-row coding-agent-provider-header" style="border-bottom:1px solid var(--border-color, rgba(255,255,255,0.07));padding:1rem 1.375rem;justify-content:space-between;">
            <h3 style="margin:0;font-size:0.9375rem;font-weight:700;color:var(--text-color,#f0f0f0);display:flex;align-items:center;gap:.5rem;">
              <img src="/public/images/models/claude.svg" alt="" style="width:18px;height:18px;object-fit:contain;" />
              Claude Code
            </h3>
            ${claudeCode?.hasCredentials && claudeCode?.authenticated ? html`
              <span style="font-size:.75rem;padding:.25rem .625rem;background:rgba(52,211,153,.1);color:#34d399;border:1px solid rgba(52,211,153,.25);border-radius:20px;">
                <i class="fas fa-check-circle" style="margin-right:.25rem;"></i>Connected
              </span>
            ` : html`
              <span class="cc-status-badge" style="font-size:.75rem;padding:.25rem .625rem;background:rgba(255,255,255,.06);color:rgba(255,255,255,.4);border:1px solid rgba(255,255,255,.1);border-radius:20px;">
                Not connected
              </span>
            `}
          </div>

          <!-- Status + connect/disconnect -->
          <div class="llm-keys-row coding-agent-provider-body" style="flex-direction:column;align-items:stretch;gap:1rem;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
              <div>

                <div class="byok-desc">
                  ${claudeCode?.hasCredentials && claudeCode?.authenticated
                    ? "Coding Agent builds use this account when you select a Claude model."
                    : "Connect your Claude account to use Claude models in Coding Agent builds."}
                </div>
              </div>
              <div style="display:flex;gap:.5rem;flex-shrink:0;">
                ${claudeCode?.hasCredentials && claudeCode?.authenticated ? html`
                  <button id="cc-disconnect-btn" onclick="claudeCodeDisconnect()"
                    class="llm-btn-remove" style="border-radius:7px;border:1px solid rgba(239,68,68,0.3);padding:.45rem .875rem;">
                    <i class="fas fa-unlink"></i>&nbsp; Disconnect
                  </button>
                ` : html`
                  <button id="cc-connect-btn" onclick="claudeCodeStartAuth()"
                    class="llm-btn-save" style="border-radius:7px;padding:.45rem .875rem;">
                    <i class="fas fa-plug"></i>&nbsp; Connect Claude Code
                  </button>
                `}
              </div>
            </div>

            <!-- OAuth Flow Panel (shown dynamically) -->
            <div id="cc-flow-panel" style="display:none;border-top:1px solid var(--border-color, rgba(255,255,255,.07));padding-top:1rem;">

              <!-- Step 1: Provisioning -->
              <div id="cc-step-provisioning" style="display:none;">
                <div style="display:flex;align-items:center;gap:.75rem;color:var(--text-secondary, rgba(255,255,255,.6));font-size:.875rem;">
                  <div class="cc-spinner"></div>
                  <span id="cc-provisioning-msg">Preparing secure environment…</span>
                </div>
              </div>

              <!-- Step 2: OAuth URL -->
              <div id="cc-step-oauth" style="display:none;">
                <!-- Step 1: open link -->
                <div style="display:flex;gap:.75rem;margin-bottom:1rem;align-items:flex-start;">
                  <div style="flex-shrink:0;width:22px;height:22px;border-radius:50%;background:rgba(139,92,246,.25);border:1px solid rgba(139,92,246,.5);display:flex;align-items:center;justify-content:center;font-size:.7rem;font-weight:700;color:#c4b5fd;margin-top:1px;">1</div>
                  <div style="flex:1;min-width:0;">
                    <p style="font-size:.875rem;color:var(--text-secondary, rgba(255,255,255,.75));margin:0 0 .5rem;">Open this link in your browser and sign in to Claude:</p>
                    <div style="display:flex;gap:.5rem;align-items:center;">
                      <div class="cc-oauth-url-box" style="flex:1;min-width:0;display:flex;align-items:center;gap:.625rem;padding:.45rem .75rem;background:rgba(139,92,246,.08);border:1px solid rgba(139,92,246,.25);border-radius:8px;overflow:hidden;">
                        <i class="fas fa-link" style="color:#a78bfa;font-size:.7rem;flex-shrink:0;"></i>
                        <a id="cc-oauth-url" href="#" target="_blank" rel="noopener"
                          style="flex:1;min-width:0;color:var(--primary-color, #c4b5fd);font-size:.8rem;text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;">
                        </a>
                      </div>
                      <button onclick="copyOAuthUrl()" id="cc-copy-btn"
                        class="cc-copy-btn" style="flex-shrink:0;padding:.45rem .75rem;border-radius:8px;cursor:pointer;font-size:.8rem;white-space:nowrap;transition:all .15s;">
                        <i class="fas fa-copy"></i> Copy
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Step 2: paste code -->
                <div style="display:flex;gap:.75rem;align-items:flex-start;">
                  <div style="flex-shrink:0;width:22px;height:22px;border-radius:50%;background:rgba(139,92,246,.25);border:1px solid rgba(139,92,246,.5);display:flex;align-items:center;justify-content:center;font-size:.7rem;font-weight:700;color:#c4b5fd;margin-top:1px;">2</div>
                  <div style="flex:1;min-width:0;">
                    <p style="font-size:.875rem;color:var(--text-secondary, rgba(255,255,255,.75));margin:0 0 .5rem;">Paste the authorization code you receive:</p>
                    <div style="display:flex;gap:.5rem;">
                      <input id="cc-code-input" type="text" placeholder="Paste authorization code…"
                        class="cc-code-input" style="flex:1;min-width:0;padding:.45rem .75rem;border-radius:8px;font-size:.875rem;outline:none;"
                        onkeydown="if(event.key==='Enter') claudeCodeSubmitCode()" />
                      <button onclick="claudeCodeSubmitCode()" id="cc-submit-btn"
                        class="llm-btn-save" style="flex-shrink:0;border-radius:8px;padding:.45rem 1rem;white-space:nowrap;">
                        Verify
                      </button>
                    </div>
                    <div id="cc-code-error" style="display:none;margin-top:.4rem;font-size:.8rem;color:#f87171;"></div>
                  </div>
                </div>
              </div>

              <!-- Step 3: Verifying -->
              <div id="cc-step-verifying" style="display:none;">
                <div style="display:flex;align-items:center;gap:.75rem;color:var(--text-secondary, rgba(255,255,255,.6));font-size:.875rem;">
                  <div class="cc-spinner"></div>
                  <span>Verifying and saving credentials…</span>
                </div>
              </div>

              <!-- Step 4: Done -->
              <div id="cc-step-done" style="display:none;">
                <div style="display:flex;align-items:center;gap:.75rem;color:#34d399;font-size:.875rem;">
                  <i class="fas fa-check-circle" style="font-size:1.1rem;"></i>
                  <span>Claude Code connected successfully! Reloading…</span>
                </div>
              </div>

              <!-- Error state -->
              <div id="cc-step-error" style="display:none;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
                  <div style="display:flex;align-items:center;gap:.6rem;color:#f87171;font-size:.875rem;">
                    <i class="fas fa-exclamation-circle"></i>
                    <span id="cc-error-msg">Something went wrong.</span>
                  </div>
                  <button onclick="claudeCodeStartAuth()"
                    style="padding:.4rem .75rem;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:7px;color:rgba(255,255,255,.7);cursor:pointer;font-size:.8125rem;">
                    Try again
                  </button>
                </div>
              </div>
            </div>
          </div>

        <style>
          .cc-spinner {
            width: 16px; height: 16px; border-radius: 50%;
            border: 2px solid rgba(255,255,255,.15);
            border-top-color: #a78bfa;
            animation: cc-spin .7s linear infinite;
            flex-shrink: 0;
          }
          @keyframes cc-spin { to { transform: rotate(360deg); } }
        </style>
        <script>
          function ccShowStep(name) {
            ['provisioning','oauth','verifying','done','error'].forEach(s => {
              document.getElementById('cc-step-' + s).style.display = 'none';
            });
            if (name) document.getElementById('cc-step-' + name).style.display = 'block';
            document.getElementById('cc-flow-panel').style.display = name ? 'block' : 'none';
          }

          async function claudeCodeStartAuth() {
            const btn = document.getElementById('cc-connect-btn');
            if (btn) { btn.disabled = true; btn.innerHTML = '<div class="cc-spinner" style="display:inline-block;margin-right:.4rem;"></div> Starting…'; }
            ccShowStep('provisioning');

            try {
              const res = await fetch('/api/v1/claude-auth/start', { method: 'POST' });
              const data = await res.json();

              if (data.status === 'already_authenticated') {
                ccShowStep('done');
                setTimeout(() => location.reload(), 1500);
                return;
              }

              if (data.status === 'pending' && data.oauthUrl) {
                document.getElementById('cc-oauth-url').href = data.oauthUrl;
                document.getElementById('cc-oauth-url').textContent = data.oauthUrl;
                ccShowStep('oauth');
                return;
              }

              ccShowStep('error');
              document.getElementById('cc-error-msg').textContent = data.error || 'Failed to start authentication.';
            } catch (err) {
              ccShowStep('error');
              document.getElementById('cc-error-msg').textContent = 'Network error: ' + err.message;
            } finally {
              if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-plug"></i>&nbsp; Connect Claude Code'; }
            }
          }

          async function claudeCodeSubmitCode() {
            const input = document.getElementById('cc-code-input');
            const code = input.value.trim();
            if (!code) {
              document.getElementById('cc-code-error').textContent = 'Please paste the authorization code.';
              document.getElementById('cc-code-error').style.display = 'block';
              return;
            }
            document.getElementById('cc-code-error').style.display = 'none';
            document.getElementById('cc-submit-btn').disabled = true;
            ccShowStep('verifying');

            try {
              const res = await fetch('/api/v1/claude-auth/submit-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code }),
              });
              const data = await res.json();

              if (data.status === 'success') {
                ccShowStep('done');
                setTimeout(() => location.reload(), 1500);
              } else {
                ccShowStep('oauth');
                document.getElementById('cc-code-error').textContent = data.error || 'Verification failed.';
                document.getElementById('cc-code-error').style.display = 'block';
                document.getElementById('cc-submit-btn').disabled = false;
              }
            } catch (err) {
              ccShowStep('error');
              document.getElementById('cc-error-msg').textContent = 'Network error: ' + err.message;
            }
          }

          async function claudeCodeDisconnect() {
            if (!confirm('Disconnect Claude Code? This will remove your stored credentials.')) return;
            const btn = document.getElementById('cc-disconnect-btn');
            if (btn) { btn.disabled = true; btn.textContent = 'Disconnecting…'; }
            try {
              await fetch('/api/v1/claude-auth/disconnect', { method: 'POST' });
              location.reload();
            } catch {
              if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-unlink"></i>&nbsp; Disconnect'; }
            }
          }

          function copyOAuthUrl() {
            const url = document.getElementById('cc-oauth-url').href;
            navigator.clipboard.writeText(url).then(() => {
              const btn = document.getElementById('cc-copy-btn');
              if (btn) {
                btn.innerHTML = '<i class="fas fa-check"></i> Copied';
                btn.style.color = '#4ade80';
                btn.style.borderColor = 'rgba(74,222,128,.3)';
                setTimeout(() => {
                  btn.innerHTML = '<i class="fas fa-copy"></i> Copy';
                  btn.style.color = '';
                  btn.style.borderColor = '';
                }, 2000);
              }
            }).catch(() => {});
          }
        </script>

          ` : ""}
          ${teamAccess?.team.subscriptionsEnabled !== false ? html`
          <!-- OpenAI provider -->
          <div class="llm-keys-row coding-agent-provider-header" style="border-top:1px solid var(--border-color, rgba(255,255,255,0.07));border-bottom:1px solid var(--border-color, rgba(255,255,255,0.07));padding:1rem 1.375rem;justify-content:space-between;">
            <h3 style="margin:0;font-size:0.9375rem;font-weight:700;color:var(--text-color,#f0f0f0);display:flex;align-items:center;gap:.5rem;">
              <img src="/public/images/models/openai.svg" alt="" class="provider-logo-openai" style="width:19px;height:19px;object-fit:contain;" />
              ChatGPT subscription
            </h3>
            ${openaiCodex?.connected ? html`
              <span style="font-size:.75rem;padding:.25rem .625rem;background:rgba(52,211,153,.1);color:#34d399;border:1px solid rgba(52,211,153,.25);border-radius:20px;">
                <i class="fas fa-check-circle" style="margin-right:.25rem;"></i>Connected
              </span>
            ` : html`
              <span class="cc-status-badge" style="font-size:.75rem;padding:.25rem .625rem;background:rgba(255,255,255,.06);color:rgba(255,255,255,.4);border:1px solid rgba(255,255,255,.1);border-radius:20px;">Not connected</span>
            `}
          </div>
          <div class="llm-keys-row coding-agent-provider-body" style="flex-direction:column;align-items:stretch;gap:1rem;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
              <div style="max-width:680px;">

                <div class="byok-desc">
                  ${openaiCodex?.connected
                    ? "Your ChatGPT subscription is connected for coding agents."
                    : "Use your personal ChatGPT subscription for coding agents."}
                  <details class="integration-details"><summary>How model access works</summary><p>In chat, choose a model under “ChatGPT subscription”. OpenAI API models use your team’s API tokens and separate billing. Subscription limits apply.</p></details>
                </div>
              </div>
              ${openaiCodex?.connected ? html`
                <button id="oc-disconnect-btn" onclick="openAICodexDisconnect()" class="llm-btn-remove"
                  style="border-radius:7px;border:1px solid rgba(239,68,68,0.3);padding:.45rem .875rem;">
                  <i class="fas fa-unlink"></i>&nbsp; Disconnect
                </button>
              ` : html`
                <button id="oc-connect-btn" onclick="openAICodexStart()" class="llm-btn-save" style="border-radius:7px;padding:.45rem .875rem;">
                  <i class="fas fa-plug"></i>&nbsp; Connect OpenAI
                </button>
              `}
            </div>

            <div id="oc-flow-panel" style="display:none;border-top:1px solid var(--border-color, rgba(255,255,255,.07));padding-top:1rem;">
              <div id="oc-prereq" class="oc-prereq" style="display:none;padding:.875rem 1rem;border:1px solid rgba(139,92,246,.25);background:rgba(139,92,246,.06);border-radius:9px;">
                <div style="font-size:.875rem;font-weight:700;color:var(--text-color);margin-bottom:.35rem;">First, allow device-code authorization in ChatGPT</div>
                <div class="byok-desc" style="margin-bottom:.75rem;">
                  Open ChatGPT Settings → Security and enable <strong>Device code authorization</strong>.
                  For a managed ChatGPT workspace, a workspace administrator may need to enable it in workspace permissions.
                </div>
                <div style="display:flex;align-items:center;gap:.625rem;flex-wrap:wrap;">
                  <a href="https://chatgpt.com/#settings/Security" target="_blank" rel="noopener"
                    style="display:inline-flex;align-items:center;gap:.4rem;padding:.45rem .8rem;border:1px solid rgba(139,92,246,.4);border-radius:7px;color:#8b5cf6;text-decoration:none;font-size:.8125rem;font-weight:600;">
                    <i class="fas fa-shield-alt"></i> Open ChatGPT Security
                  </a>
                  <button onclick="openAICodexBeginAuth()" class="llm-btn-save" style="border-radius:7px;padding:.45rem .8rem;">
                    I’ve enabled it — continue
                  </button>
                  <a href="https://developers.openai.com/codex/auth#preferred-device-code-authentication-beta" target="_blank" rel="noopener"
                    style="font-size:.78rem;">OpenAI instructions</a>
                </div>
              </div>
              <div id="oc-loading" style="display:none;align-items:center;gap:.75rem;color:var(--text-secondary);font-size:.875rem;">
                <div class="cc-spinner"></div><span>Preparing a secure sign-in session…</span>
              </div>
              <div id="oc-device" style="display:none;">
                <p style="margin:0 0 .75rem;color:var(--text-secondary);font-size:.875rem;">Open the OpenAI device page, enter this one-time code, and finish signing in:</p>
                <div style="display:flex;align-items:center;gap:.75rem;flex-wrap:wrap;">
                  <a id="oc-device-link" href="https://auth.openai.com/codex/device" target="_blank" rel="noopener" class="llm-btn-save" style="text-decoration:none;border-radius:7px;padding:.5rem .875rem;">Open OpenAI sign-in</a>
                  <button id="oc-user-code" class="oc-user-code" onclick="copyOpenAICodexCode()" style="font-family:monospace;font-size:1rem;letter-spacing:.12em;padding:.45rem .8rem;border-radius:7px;border:1px solid rgba(139,92,246,.35);background:rgba(139,92,246,.1);color:#c4b5fd;cursor:pointer;"></button>
                  <span id="oc-status" style="font-size:.8125rem;color:var(--text-secondary);">Waiting for authorization…</span>
                  <button onclick="openAICodexBeginAuth()" style="padding:.4rem .65rem;border:1px solid var(--border-color);border-radius:7px;background:transparent;color:var(--text-secondary);cursor:pointer;font-size:.78rem;">Restart sign-in</button>
                </div>
                <div class="byok-desc" style="margin-top:.65rem;">
                  If OpenAI says device-code authorization is disabled, enable it in ChatGPT Security Settings, then restart this connection.
                </div>
              </div>
              <div id="oc-error" style="display:none;color:#f87171;font-size:.875rem;"></div>
            </div>
          </div>
          ` : html`<p style="padding:1rem;">Personal ChatGPT subscriptions are disabled by your team admin.</p>`}
        </div>

        <script>
          let openAICodexPollTimer = null;

          function showOpenAICodexError(message) {
            document.getElementById('oc-prereq').style.display = 'none';
            document.getElementById('oc-loading').style.display = 'none';
            document.getElementById('oc-device').style.display = 'none';
            const error = document.getElementById('oc-error');
            error.textContent = message || 'OpenAI sign-in failed.';
            error.style.display = 'block';
          }

          function openAICodexStart() {
            document.getElementById('oc-flow-panel').style.display = 'block';
            document.getElementById('oc-prereq').style.display = 'block';
            document.getElementById('oc-loading').style.display = 'none';
            document.getElementById('oc-device').style.display = 'none';
            document.getElementById('oc-error').style.display = 'none';
          }

          async function openAICodexBeginAuth() {
            if (openAICodexPollTimer) clearInterval(openAICodexPollTimer);
            openAICodexPollTimer = null;
            const btn = document.getElementById('oc-connect-btn');
            if (btn) { btn.disabled = true; btn.textContent = 'Preparing…'; }
            document.getElementById('oc-flow-panel').style.display = 'block';
            document.getElementById('oc-prereq').style.display = 'none';
            document.getElementById('oc-loading').style.display = 'flex';
            document.getElementById('oc-device').style.display = 'none';
            document.getElementById('oc-error').style.display = 'none';
            try {
              const response = await fetch('/api/v1/openai-codex-auth/start', { method: 'POST' });
              const data = await response.json();
              if (data.status === 'already_authenticated') { location.reload(); return; }
              if (data.status !== 'pending' || !data.verificationUri || !data.userCode) {
                showOpenAICodexError(data.error || 'Could not start OpenAI sign-in.');
                return;
              }
              document.getElementById('oc-loading').style.display = 'none';
              document.getElementById('oc-device').style.display = 'block';
              document.getElementById('oc-device-link').href = data.verificationUri;
              document.getElementById('oc-user-code').textContent = data.userCode;
              openAICodexPollTimer = setInterval(openAICodexPoll, 2000);
              window.open(data.verificationUri, '_blank', 'noopener');
            } catch (error) {
              showOpenAICodexError('Network error: ' + error.message);
            } finally {
              if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-plug"></i>&nbsp; Connect OpenAI'; }
            }
          }

          async function openAICodexPoll() {
            try {
              const response = await fetch('/api/v1/openai-codex-auth/status');
              const data = await response.json();
              if (data.authenticated) {
                clearInterval(openAICodexPollTimer);
                document.getElementById('oc-status').textContent = 'Connected. Reloading…';
                document.getElementById('oc-status').style.color = '#34d399';
                setTimeout(() => location.reload(), 700);
              } else if (!data.pending && data.error) {
                clearInterval(openAICodexPollTimer);
                showOpenAICodexError(data.error);
              }
            } catch (_) {}
          }

          function copyOpenAICodexCode() {
            const code = document.getElementById('oc-user-code').textContent;
            navigator.clipboard.writeText(code).catch(() => {});
          }

          async function openAICodexDisconnect() {
            if (!confirm('Disconnect OpenAI Codex? Stored subscription credentials will be removed.')) return;
            const btn = document.getElementById('oc-disconnect-btn');
            if (btn) { btn.disabled = true; btn.textContent = 'Disconnecting…'; }
            const response = await fetch('/api/v1/openai-codex-auth/disconnect', { method: 'POST' });
            if (response.ok) location.reload();
            else if (btn) { btn.disabled = false; btn.textContent = 'Disconnect'; }
          }
        </script>

        <!-- Source Control (GitHub + GitLab) -->
        <div class="llm-keys-table">
          <div class="llm-keys-row" style="border-bottom:1px solid rgba(255,255,255,0.07);padding:1rem 1.375rem;">
            <h3 style="margin:0;font-size:0.9375rem;font-weight:700;color:var(--text-color,#f0f0f0);">Source Control</h3>
          </div>

          <!-- GitHub row -->
          <div class="llm-keys-row" style="border-bottom:1px solid rgba(255,255,255,0.07);">
            <div style="flex:1;display:flex;align-items:center;gap:.875rem;">
              ${github?.avatarUrl ? html`<img src="${github.avatarUrl}" style="width:36px;height:36px;border-radius:50%;" />` : html`<div style="width:36px;height:36px;border-radius:50%;background:rgba(148,163,184,.14);display:flex;align-items:center;justify-content:center;"><i class="fab fa-github" style="font-size:1.25rem;color:var(--text-secondary);"></i></div>`}
              <div>
                <div class="byok-label" style="margin-bottom:.15rem;display:flex;align-items:center;gap:.4rem;">
                  <span>GitHub</span>
                  ${github?.connected ? html`<span style="font-weight:400;color:var(--text-secondary);font-size:.8125rem;">@${github.username}</span>` : ""}
                </div>
                <div class="byok-desc">Used for creating branches and pull requests during ticket execution.</div>
              </div>
            </div>
            <div>
              ${github?.connected ? html`
                <div style="display:flex;align-items:center;gap:.5rem;">
                  <span style="padding:.4rem .875rem;background:rgba(16,185,129,.1);color:#34d399;border:1px solid rgba(16,185,129,.25);border-radius:7px;font-size:.8125rem;line-height:1.2;display:inline-flex;align-items:center;gap:.35rem;">
                    <i class="fas fa-check"></i> Connected
                  </span>
                  <form method="POST" action="/settings/github/disconnect" style="margin:0;">
                    <button type="submit" style="padding:.4rem .875rem;background:rgba(239,68,68,.08);color:#f87171;border:1px solid rgba(239,68,68,.2);border-radius:7px;font-size:.8125rem;line-height:1.2;cursor:pointer;">
                      Disconnect
                    </button>
                  </form>
                </div>
              ` : html`
                <a href="/accounts/github-connect" class="llm-btn-save" style="color:#fff;border-radius:7px;padding:.45rem .875rem;font-size:.8125rem;text-decoration:none;display:inline-flex;align-items:center;gap:.4rem;">
                  <i class="fab fa-github"></i> Connect GitHub
                </a>
              `}
            </div>
          </div>

          <!-- GitLab row -->
          <div class="llm-keys-row">
            <div style="flex:1;display:flex;align-items:center;gap:.875rem;">
              ${gitlab?.avatarUrl ? html`<img src="${gitlab.avatarUrl}" style="width:36px;height:36px;border-radius:50%;" />` : html`<div style="width:36px;height:36px;border-radius:50%;background:rgba(252,109,38,.12);display:flex;align-items:center;justify-content:center;"><i class="fab fa-gitlab" style="font-size:1.25rem;color:#fc6d26;"></i></div>`}
              <div>
                <div class="byok-label" style="margin-bottom:.15rem;display:flex;align-items:center;gap:.4rem;">
                  <span>GitLab</span>
                  ${gitlab?.connected ? html`<span style="font-weight:400;color:var(--text-secondary);font-size:.8125rem;">@${gitlab.username}</span>` : ""}
                </div>
                <div class="byok-desc">Used for creating branches and merge requests during ticket execution.</div>
              </div>
            </div>
            <div>
              ${gitlab?.connected ? html`
                <div style="display:flex;align-items:center;gap:.5rem;">
                  <span style="padding:.4rem .875rem;background:rgba(16,185,129,.1);color:#34d399;border:1px solid rgba(16,185,129,.25);border-radius:7px;font-size:.8125rem;line-height:1.2;display:inline-flex;align-items:center;gap:.35rem;">
                    <i class="fas fa-check"></i> Connected
                  </span>
                  <form method="POST" action="/settings/gitlab/disconnect" style="margin:0;">
                    <button type="submit" style="padding:.4rem .875rem;background:rgba(239,68,68,.08);color:#f87171;border:1px solid rgba(239,68,68,.2);border-radius:7px;font-size:.8125rem;line-height:1.2;cursor:pointer;">
                      Disconnect
                    </button>
                  </form>
                </div>
              ` : html`
                <a href="/accounts/gitlab-connect" class="llm-btn-save" style="color:#fff;border-radius:7px;padding:.45rem .875rem;font-size:.8125rem;text-decoration:none;display:inline-flex;align-items:center;gap:.4rem;">
                  <i class="fab fa-gitlab"></i> Connect GitLab
                </a>
              `}
            </div>
          </div>
        </div>

        <!-- Issue trackers: Jira + Linear -->
        <div class="llm-keys-table" style="margin-top:1.5rem;">
          <div class="llm-keys-row" style="border-bottom:1px solid rgba(255,255,255,0.07);padding:1rem 1.375rem;">
            <h3 style="margin:0;font-size:0.9375rem;font-weight:700;color:var(--text-color,#f0f0f0);display:flex;align-items:center;gap:.5rem;">
              <i class="fas fa-list-check" style="font-size:1rem;color:#8b5cf6;"></i>
              Issue trackers
            </h3>
            <div class="byok-desc" style="margin-left:auto;">Link a board per project, then sync tickets both ways.</div>
          </div>

          ${[
            { key: "linear", name: "Linear", icon: "fas fa-diagram-project", color: "#5e6ad2",
              desc: "Sync a project's tickets with a Linear team \u2014 issues in, status and branches out.",
              row: boards?.linear,
              setup: "Create an OAuth application at linear.app/settings/api/applications, then set LINEAR_CLIENT_ID and LINEAR_CLIENT_SECRET." },
            { key: "jira", name: "Jira", icon: "fab fa-jira", color: "#2684ff",
              desc: "Sync a project's tickets with a Jira project \u2014 issues in, status and branches out.",
              row: boards?.jira,
              setup: "Create an OAuth 2.0 (3LO) app at developer.atlassian.com, add the Jira API with read:jira-work, write:jira-work and offline_access, then set JIRA_CLIENT_ID and JIRA_CLIENT_SECRET." },
          ].map((b) => html`
            <div class="llm-keys-row tracker-row">
              <div class="tracker-identity">
                <div class="tracker-icon" style="color:${b.color};background:${b.color}14;">
                  ${b.key === "linear" ? html`<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="currentColor"/><path d="m4 8 12 12M3 12l9 9M7 4l13 13" stroke="var(--tm-surface)" stroke-width="1.5"/></svg>` : html`<i class="${b.icon}" aria-hidden="true"></i>`}
                </div>
                <div>
                  <div class="byok-label" style="margin-bottom:.15rem;display:flex;align-items:center;gap:.4rem;">
                    <span>${b.name}</span>
                    ${b.row?.connected && b.row.accountName
                      ? html`<span style="font-weight:400;color:var(--text-secondary);font-size:.8125rem;">${b.row.accountName}${b.row.siteUrl ? html` \u00b7 ${b.row.siteUrl.replace(/^https?:\/\//, "")}` : ""}</span>`
                      : ""}
                  </div>
                  <div class="byok-desc">${b.key === "linear" ? "Sync project tickets and statuses with Linear." : "Sync project tickets and statuses with Jira."}</div>
                  ${b.row?.configured === false ? (teamAccess?.isAdmin !== false ? html`<details class="integration-details"><summary>Setup instructions</summary><p>${b.setup}</p></details>` : html`<p class="byok-desc">Ask an admin to enable this integration.</p>`) : ""}
                </div>
              </div>
              <div>
                ${b.row?.connected ? html`
                  <div style="display:flex;align-items:center;gap:.5rem;">
                    <span style="padding:.4rem .875rem;background:rgba(16,185,129,.1);color:#34d399;border:1px solid rgba(16,185,129,.25);border-radius:7px;font-size:.8125rem;line-height:1.2;display:inline-flex;align-items:center;gap:.35rem;">
                      <i class="fas fa-check"></i> Connected
                    </span>
                    <form method="POST" action="/settings/${b.key}/disconnect" style="margin:0;">
                      <button type="submit" style="padding:.4rem .875rem;background:rgba(239,68,68,.08);color:#f87171;border:1px solid rgba(239,68,68,.2);border-radius:7px;font-size:.8125rem;line-height:1.2;cursor:pointer;">
                        Disconnect
                      </button>
                    </form>
                  </div>
                ` : b.row?.configured === false ? html`
                  <span class="integration-status">
                    Setup required
                  </span>
                ` : html`
                  <a href="/accounts/${b.key}-connect" class="llm-btn-save" style="color:#fff;border-radius:7px;padding:.45rem .875rem;font-size:.8125rem;text-decoration:none;display:inline-flex;align-items:center;gap:.4rem;">
                    <i class="${b.icon}"></i> Connect ${b.name}
                  </a>
                `}
              </div>
            </div>
          `)}
        </div>

        <!-- Telegram Card -->
        <div class="llm-keys-table" style="margin-top:1.5rem;">
          <div class="llm-keys-row" style="border-bottom:1px solid rgba(255,255,255,0.07);padding:1rem 1.375rem;justify-content:space-between;">
            <h3 style="margin:0;font-size:0.9375rem;font-weight:700;color:var(--text-color,#f0f0f0);display:flex;align-items:center;gap:.5rem;">
              <i class="fab fa-telegram" style="font-size:1.1rem;color:#26A5E4;"></i>
              Telegram Bot
            </h3>
            ${telegram?.connected ? html`
              <span style="font-size:.75rem;padding:.25rem .625rem;background:rgba(52,211,153,.1);color:#34d399;border:1px solid rgba(52,211,153,.25);border-radius:20px;">
                <i class="fas fa-check-circle" style="margin-right:.25rem;"></i>@${telegram.botUsername}
              </span>
            ` : html`
              <span class="cc-status-badge" style="font-size:.75rem;padding:.25rem .625rem;background:rgba(255,255,255,.06);color:rgba(255,255,255,.4);border:1px solid rgba(255,255,255,.1);border-radius:20px;">
                Not connected
              </span>
            `}
          </div>

          <div class="llm-keys-row coding-agent-provider-body" style="flex-direction:column;align-items:stretch;gap:1rem;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
              <div>
                <div class="byok-label">Your Personal Bot</div>
                <div class="byok-desc">
                  ${telegram?.connected
                    ? `Chat with your product analyst agent via @${telegram.botUsername} on Telegram.`
                    : "Connect your own Telegram bot to chat with your product analyst from Telegram."}
                </div>
              </div>
              <div style="display:flex;gap:.5rem;flex-shrink:0;">
                ${telegram?.connected ? html`
                  <button id="tg-disconnect-btn" onclick="telegramDisconnect()"
                    class="llm-btn-remove" style="border-radius:7px;border:1px solid rgba(239,68,68,0.3);padding:.45rem .875rem;">
                    <i class="fas fa-unlink"></i>&nbsp; Disconnect
                  </button>
                ` : html`
                  <button id="tg-connect-btn" onclick="telegramShowSetup()"
                    class="llm-btn-save" style="border-radius:7px;padding:.45rem .875rem;">
                    <i class="fab fa-telegram"></i>&nbsp; Connect Bot
                  </button>
                `}
              </div>
            </div>

            <!-- Setup panel -->
            <div id="tg-setup-panel" style="display:none;border-top:1px solid var(--border-color, rgba(255,255,255,.07));padding-top:1rem;">
              <!-- Instructions -->
              <div style="display:flex;gap:.75rem;margin-bottom:1rem;align-items:flex-start;">
                <div style="flex-shrink:0;width:22px;height:22px;border-radius:50%;background:rgba(38,165,228,.25);border:1px solid rgba(38,165,228,.5);display:flex;align-items:center;justify-content:center;font-size:.7rem;font-weight:700;color:#26A5E4;margin-top:1px;">1</div>
                <div style="flex:1;min-width:0;">
                  <p style="font-size:.875rem;color:var(--text-secondary, rgba(255,255,255,.75));margin:0;">
                    Open Telegram, message <strong>@BotFather</strong>, and send <code>/newbot</code>. Follow the prompts to create your bot and copy the token.
                  </p>
                </div>
              </div>

              <div style="display:flex;gap:.75rem;align-items:flex-start;">
                <div style="flex-shrink:0;width:22px;height:22px;border-radius:50%;background:rgba(38,165,228,.25);border:1px solid rgba(38,165,228,.5);display:flex;align-items:center;justify-content:center;font-size:.7rem;font-weight:700;color:#26A5E4;margin-top:1px;">2</div>
                <div style="flex:1;min-width:0;">
                  <p style="font-size:.875rem;color:var(--text-secondary, rgba(255,255,255,.75));margin:0 0 .5rem;">Paste your bot token below:</p>
                  <div style="display:flex;gap:.5rem;">
                    <input id="tg-token-input" type="password" placeholder="123456789:ABCdefGhIjK..."
                      class="cc-code-input" style="flex:1;min-width:0;padding:.45rem .75rem;border-radius:8px;font-size:.875rem;outline:none;"
                      onkeydown="if(event.key==='Enter') telegramConnect()" />
                    <button onclick="telegramConnect()" id="tg-submit-btn"
                      class="llm-btn-save" style="flex-shrink:0;border-radius:8px;padding:.45rem 1rem;white-space:nowrap;">
                      Connect
                    </button>
                  </div>
                  <div id="tg-error" style="display:none;margin-top:.4rem;font-size:.8rem;color:#f87171;"></div>
                  <div id="tg-success" style="display:none;margin-top:.4rem;font-size:.8rem;color:#4ade80;"></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <script>
          function telegramShowSetup() {
            document.getElementById('tg-setup-panel').style.display = 'block';
          }

          async function telegramConnect() {
            const input = document.getElementById('tg-token-input');
            const token = input.value.trim();
            const errorEl = document.getElementById('tg-error');
            const successEl = document.getElementById('tg-success');
            const btn = document.getElementById('tg-submit-btn');

            errorEl.style.display = 'none';
            successEl.style.display = 'none';

            if (!token) {
              errorEl.textContent = 'Please paste your bot token.';
              errorEl.style.display = 'block';
              return;
            }

            btn.disabled = true;
            btn.innerHTML = '<div class="cc-spinner" style="display:inline-block;margin-right:.4rem;"></div> Connecting…';

            try {
              const res = await fetch('/api/settings/telegram/connect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token }),
              });
              const data = await res.json();

              if (data.success) {
                successEl.textContent = 'Connected as @' + data.botUsername + '! Reloading…';
                successEl.style.display = 'block';
                setTimeout(() => location.reload(), 1500);
              } else {
                errorEl.textContent = data.error || 'Failed to connect.';
                errorEl.style.display = 'block';
                btn.disabled = false;
                btn.textContent = 'Connect';
              }
            } catch (err) {
              errorEl.textContent = 'Network error: ' + err.message;
              errorEl.style.display = 'block';
              btn.disabled = false;
              btn.textContent = 'Connect';
            }
          }

          async function telegramDisconnect() {
            if (!confirm('Disconnect your Telegram bot? You can reconnect anytime.')) return;
            const btn = document.getElementById('tg-disconnect-btn');
            if (btn) { btn.disabled = true; btn.textContent = 'Disconnecting…'; }
            try {
              await fetch('/api/settings/telegram/disconnect', { method: 'POST' });
              location.reload();
            } catch {
              if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-unlink"></i>&nbsp; Disconnect'; }
            }
          }
        </script>

        <!-- Documentation sync: publish project documents to connected knowledge bases -->
        <section class="llm-keys-table doc-sync-card" id="doc-sync-card" data-configured="${composio?.configured ? "1" : "0"}" style="margin-top:1.5rem;">
          <div class="llm-keys-row doc-sync-heading">
            <div>
              <h3 style="margin:0;display:flex;align-items:center;gap:.5rem;"><i class="fas fa-book-open" style="color:#8b5cf6;" aria-hidden="true"></i> Documentation sync</h3>
              <p class="byok-desc" style="margin:5px 0 0;">Publish your project documents to the knowledge bases your team already uses. Connect a source, choose where documents go, then sync manually or automatically.</p>
            </div>
            <span class="integration-status" id="doc-sync-summary">${composio?.configured ? "Loading…" : "Setup required"}</span>
          </div>
          ${composio?.configured ? html`
            <div id="doc-sync-list" class="doc-sync-list" aria-live="polite"><div class="doc-sync-loading">Checking your connections…</div></div>
          ` : html`<div class="composio-empty"><strong>Documentation sync uses Composio connections</strong><p class="byok-desc">Notion, Google Docs, Google Drive, Confluence, SharePoint, OneDrive and Coda connect through Composio.</p>${teamAccess?.isAdmin !== false ? html`<details class="integration-details"><summary>Setup instructions</summary><p>Add <code>COMPOSIO_API_KEY</code> to your server environment. Get a key from the <a href="https://platform.composio.dev" target="_blank" rel="noopener">Composio dashboard ↗</a>.</p></details>` : html`<p class="byok-desc">Ask an admin to enable this integration.</p>`}</div>`}
        </section>
        <link rel="stylesheet" href="/public/css/document-sync.css?v=20261024b" />
        <script src="/public/js/document-sync.js?v=20261024" defer></script>

        <!-- Composio Connectors Card -->
        <section class="llm-keys-table composio-card" style="margin:24px 0;">
          <div class="llm-keys-row" style="justify-content:space-between;">
            <div><h3 style="margin:0;">Composio connectors</h3><p class="byok-desc" style="margin:5px 0 0;">Give your AI access to the apps you work with.</p></div>
            <span class="integration-status">${composio?.configured ? "Ready" : "Setup required"}</span>
          </div>
          ${composio?.configured ? html`
            <div id="composio-toolkit-list">
              ${(composio.toolkits ?? []).length ? composio.toolkits.map(t => html`
                <div class="composio-connector">
                  <span class="composio-avatar" aria-hidden="true">${t.toolkit.slice(0, 2).toUpperCase()}</span>
                  <div class="composio-identity"><strong>${t.toolkit.charAt(0).toUpperCase() + t.toolkit.slice(1).toLowerCase()}</strong><span>${t.enabled ? "Available to your AI" : "Disabled"}</span></div>
                  <label class="toggle-switch"><input type="checkbox" role="switch" aria-label="Enable ${t.toolkit}" ${t.enabled ? "checked" : ""} onchange="window.__composioToggle('${t.id}', this.checked)"><span class="toggle-slider"></span></label>
                  <button type="button" class="composio-remove" onclick="window.__composioRemove('${t.id}')" aria-label="Remove ${t.toolkit}" title="Remove connector">×</button>
                </div>`)
                : html`<div class="composio-empty"><strong>No connectors yet</strong><p class="byok-desc">Add an app to make its tools available in chat and agent conversations.</p></div>`}
            </div>
            <div class="composio-add">
              <label for="composio-toolkit-input">Add a connector</label>
              <form id="composio-add-form" onsubmit="window.__composioAdd(event); return false;">
                <input type="text" id="composio-toolkit-input" placeholder="App name, e.g. GMAIL or SLACK" required autocomplete="off">
                <button type="submit" class="llm-btn-save">Add connector</button>
              </form>
              <p class="byok-desc">Find the app name in the <a href="https://composio.dev/tools" target="_blank" rel="noopener">connector directory ↗</a></p>
            </div>
          ` : html`<div class="composio-empty"><strong>Connect your apps through Composio</strong><p class="byok-desc">Enable Composio to add tools for chat and agent conversations.</p>${teamAccess?.isAdmin !== false ? html`<details class="integration-details"><summary>Setup instructions</summary><p>Add <code>COMPOSIO_API_KEY</code> to your server environment. Get a key from the <a href="https://platform.composio.dev" target="_blank" rel="noopener">Composio dashboard ↗</a>.</p></details>` : html`<p class="byok-desc">Ask an admin to enable this integration.</p>`}</div>`}
        </section>

        <script>
          window.__composioToggle = async function(id, enabled) {
            await fetch('/api/composio/toolkits/' + id, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({ enabled: enabled }),
            });
            location.reload();
          };
          window.__composioRemove = async function(id) {
            if (!confirm('Remove this connector?')) return;
            await fetch('/api/composio/toolkits/' + id, {
              method: 'DELETE',
              credentials: 'include',
            });
            location.reload();
          };
          window.__composioAdd = async function(e) {
            e.preventDefault();
            var input = document.getElementById('composio-toolkit-input');
            var toolkit = (input.value || '').trim().toUpperCase();
            if (!toolkit) return false;
            await fetch('/api/composio/toolkits', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({ toolkit: toolkit }),
            });
            location.reload();
            return false;
          };
        </script>

      ` : html`

        <!-- One large card containing heading + BYOK + all providers -->
        <div class="llm-keys-table">

          <!-- Card heading row -->
          <div class="llm-keys-row" style="border-bottom:1px solid rgba(255,255,255,0.07);padding:1rem 1.375rem;">
            <h3 style="margin:0;font-size:0.9375rem;font-weight:700;color:var(--text-color,#f0f0f0);letter-spacing:0.01em;">AI Model API Keys</h3>
          </div>

          <!-- BYOK row -->
          <div class="llm-keys-row" style="background:rgba(255,255,255,0.02);">
            <div style="flex:1;">
              <div class="byok-label">Enable LLM API tokens</div>
              <div class="byok-desc">Allow permitted team members to use the providers configured below. Only admins can manage these tokens.</div>
            </div>
            <form method="POST" action="/settings/toggle-byok">
              <label class="toggle-switch">
                <input type="checkbox" name="enabled" ${apiKeys.usePersonalKeys ? "checked" : ""} onchange="this.form.submit()">
                <span class="toggle-slider"></span>
              </label>
            </form>
          </div>

          <!-- OpenAI -->
          <div class="llm-keys-row">
            <div class="llm-row-label">
              <div class="llm-logo-wrap openai">
                <img src="/public/images/models/openai.svg" alt="OpenAI" class="llm-logo-mono" />
              </div>
              <div>
                <div class="llm-row-name">OpenAI <a href="https://platform.openai.com/api-keys" target="_blank" class="help-circle">?</a></div>
                <div class="llm-row-sub">Bring your OpenAI API key</div>
              </div>
            </div>
            <div class="llm-row-right">
              ${apiKeys.openai ? html`
                <form method="POST" action="/settings/remove-key" class="llm-input-group">
                  <input type="hidden" name="provider" value="openai" />
                  <input type="password" value="••••••••••••" disabled />
                  <button type="submit" class="llm-btn-remove"><i class="fas fa-times"></i></button>
                </form>
              ` : html`
                <form method="POST" action="/settings/save-key" class="llm-input-group">
                  <input type="hidden" name="provider" value="openai" />
                  <input type="password" name="key" placeholder="sk-..." autocomplete="off" />
                  <button type="submit" class="llm-btn-save">Save</button>
                </form>
              `}
            </div>
          </div>

          <!-- Anthropic -->
          <div class="llm-keys-row">
            <div class="llm-row-label">
              <div class="llm-logo-wrap anthropic">
                <img src="/public/images/models/claude.svg" alt="Anthropic" />
              </div>
              <div>
                <div class="llm-row-name">Anthropic <a href="https://console.anthropic.com/settings/keys" target="_blank" class="help-circle">?</a></div>
                <div class="llm-row-sub">Bring your Claude API key</div>
              </div>
            </div>
            <div class="llm-row-right">
              ${apiKeys.anthropic ? html`
                <form method="POST" action="/settings/remove-key" class="llm-input-group">
                  <input type="hidden" name="provider" value="anthropic" />
                  <input type="password" value="••••••••••••" disabled />
                  <button type="submit" class="llm-btn-remove"><i class="fas fa-times"></i></button>
                </form>
              ` : html`
                <form method="POST" action="/settings/save-key" class="llm-input-group">
                  <input type="hidden" name="provider" value="anthropic" />
                  <input type="password" name="key" placeholder="sk-ant-..." autocomplete="off" />
                  <button type="submit" class="llm-btn-save">Save</button>
                </form>
              `}
            </div>
          </div>

          <!-- Google Gemini -->
          <div class="llm-keys-row">
            <div class="llm-row-label">
              <div class="llm-logo-wrap gemini">
                <img src="/public/images/models/gemini.svg" alt="Google Gemini" />
              </div>
              <div>
                <div class="llm-row-name">Google Gemini <a href="https://makersuite.google.com/app/apikey" target="_blank" class="help-circle">?</a></div>
                <div class="llm-row-sub">Bring your Gemini API key</div>
              </div>
            </div>
            <div class="llm-row-right">
              ${apiKeys.google ? html`
                <form method="POST" action="/settings/remove-key" class="llm-input-group">
                  <input type="hidden" name="provider" value="google" />
                  <input type="password" value="••••••••••••" disabled />
                  <button type="submit" class="llm-btn-remove"><i class="fas fa-times"></i></button>
                </form>
              ` : html`
                <form method="POST" action="/settings/save-key" class="llm-input-group">
                  <input type="hidden" name="provider" value="google" />
                  <input type="password" name="key" placeholder="AIza..." autocomplete="off" />
                  <button type="submit" class="llm-btn-save">Save</button>
                </form>
              `}
            </div>
          </div>

          <!-- Kimi -->
          <div class="llm-keys-row">
            <div class="llm-row-label">
              <div class="llm-logo-wrap kimi">
                <img src="/public/images/models/kimi.svg" alt="Kimi" class="llm-logo-mono" />
              </div>
              <div>
                <div class="llm-row-name">Kimi <a href="https://platform.moonshot.cn/console/api-keys" target="_blank" class="help-circle">?</a></div>
                <div class="llm-row-sub">Bring your Kimi (Moonshot) API key</div>
              </div>
            </div>
            <div class="llm-row-right">
              ${apiKeys.kimi ? html`
                <form method="POST" action="/settings/remove-key" class="llm-input-group">
                  <input type="hidden" name="provider" value="kimi" />
                  <input type="password" value="••••••••••••" disabled />
                  <button type="submit" class="llm-btn-remove"><i class="fas fa-times"></i></button>
                </form>
              ` : html`
                <form method="POST" action="/settings/save-key" class="llm-input-group">
                  <input type="hidden" name="provider" value="kimi" />
                  <input type="password" name="key" placeholder="sk-..." autocomplete="off" />
                  <button type="submit" class="llm-btn-save">Save</button>
                </form>
              `}
            </div>
          </div>

          <!-- DeepSeek -->
          <div class="llm-keys-row">
            <div class="llm-row-label">
              <div class="llm-logo-wrap deepseek">
                <img src="/public/images/models/deepseek.svg" alt="DeepSeek" />
              </div>
              <div>
                <div class="llm-row-name">DeepSeek <a href="https://platform.deepseek.com/api_keys" target="_blank" class="help-circle">?</a></div>
                <div class="llm-row-sub">Bring your DeepSeek API key</div>
              </div>
            </div>
            <div class="llm-row-right">
              ${apiKeys.deepseek ? html`
                <form method="POST" action="/settings/remove-key" class="llm-input-group">
                  <input type="hidden" name="provider" value="deepseek" />
                  <input type="password" value="••••••••••••" disabled />
                  <button type="submit" class="llm-btn-remove"><i class="fas fa-times"></i></button>
                </form>
              ` : html`
                <form method="POST" action="/settings/save-key" class="llm-input-group">
                  <input type="hidden" name="provider" value="deepseek" />
                  <input type="password" name="key" placeholder="sk-..." autocomplete="off" />
                  <button type="submit" class="llm-btn-save">Save</button>
                </form>
              `}
            </div>
          </div>

          <!-- GLM (Z.ai) -->
          <div class="llm-keys-row">
            <div class="llm-row-label">
              <div class="llm-logo-wrap glm">
                <img src="/public/images/models/glm.svg" alt="GLM" class="llm-logo-mono" />
              </div>
              <div>
                <div class="llm-row-name">GLM (Z.ai) <a href="https://docs.z.ai/guides/llm/glm-5.2" target="_blank" class="help-circle">?</a></div>
                <div class="llm-row-sub">Bring your Z.ai API key (GLM 5.2)</div>
              </div>
            </div>
            <div class="llm-row-right">
              ${apiKeys.glm ? html`
                <form method="POST" action="/settings/remove-key" class="llm-input-group">
                  <input type="hidden" name="provider" value="glm" />
                  <input type="password" value="••••••••••••" disabled />
                  <button type="submit" class="llm-btn-remove"><i class="fas fa-times"></i></button>
                </form>
              ` : html`
                <form method="POST" action="/settings/save-key" class="llm-input-group">
                  <input type="hidden" name="provider" value="glm" />
                  <input type="password" name="key" placeholder="Your Z.ai API key" autocomplete="off" />
                  <button type="submit" class="llm-btn-save">Save</button>
                </form>
              `}
            </div>
          </div>

        </div><!-- /llm-keys-table -->

      `}<!-- /activeSection conditional -->
      </div><!-- /settings-content -->
    </div><!-- /settings-wrapper -->
  </div><!-- /settings-main -->
</div>

<script src="/public/js/sidebar.js?v=20261118-peek"></script>
</body>
</html>`;
}
