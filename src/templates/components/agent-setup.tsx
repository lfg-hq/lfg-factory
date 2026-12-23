import { html } from "hono/html";
import type { AgentSetup } from "../../services/agent-setup.ts";
import { fresh } from "../pages/whiteboard.tsx";

const badge = (text: string) => html`<span class="agent-setup-badge"><i class="fas fa-check" aria-hidden="true"></i>${text}</span>`;
const logo = (name: "openai" | "claude") => html`<img class="agent-setup-logo ${name}" src="/public/images/models/${name}.svg" alt="" />`;

function webCards(setup: Extract<AgentSetup, { surface: "web" }>) {
  const { chatgpt, anthropicKey } = setup;
  return html`
    <section class="agent-setup-card" data-provider="openai">
      <header>${logo("openai")}<h3>OpenAI</h3>${chatgpt.connected ? badge("Connected") : ""}</header>
      <p>Use the ChatGPT plan you already pay for. Agents can work any time, including on a schedule.</p>
      ${chatgpt.connected ? "" : !chatgpt.allowed ? html`<p class="agent-setup-note">ChatGPT plans are turned off in this workspace. Ask its admin to allow them.</p>` : html`
        <button type="button" class="btn btn-primary" id="agent-openai-connect">Connect ChatGPT</button>
        <div id="agent-openai-flow" class="agent-setup-flow" hidden>
          <ol>
            <li>In <a href="https://chatgpt.com/#settings/Security" target="_blank" rel="noopener">ChatGPT security settings</a>, turn on <strong>Device code authorization</strong>.</li>
            <li>Open the sign-in page and enter this code:
              <div class="agent-setup-code">
                <button type="button" id="agent-openai-code" title="Copy the code"></button>
                <a id="agent-openai-link" class="btn btn-primary" href="https://auth.openai.com/codex/device" target="_blank" rel="noopener">Open sign-in page</a>
              </div>
            </li>
          </ol>
        </div>
        <p id="agent-openai-status" class="agent-setup-note" role="status" aria-live="polite"></p>`}
    </section>
    <section class="agent-setup-card" data-provider="claude">
      <header>${logo("claude")}<h3>Claude</h3>${anthropicKey.saved ? badge("Key saved") : ""}</header>
      <p><strong>Claude Code:</strong> open Agents in LFG Desktop and they run on the Claude Code you're signed in to on that computer.</p>
      ${anthropicKey.saved ? "" : anthropicKey.canAdd ? html`
        <form method="POST" action="/settings/save-key" class="agent-setup-key">
          <input type="hidden" name="provider" value="anthropic" />
          <input type="hidden" name="returnTo" value="/agents" />
          <label for="agent-anthropic-key"><strong>On the web:</strong> add an Anthropic API key. Usage is billed by Anthropic.</label>
          <div>
            <input id="agent-anthropic-key" type="password" name="key" class="input" required pattern="\\s*sk-ant-.+" title="An Anthropic API key starts with sk-ant-" placeholder="sk-ant-…" autocomplete="off" spellcheck="false" />
            <button type="submit" class="btn btn-secondary">Save key</button>
          </div>
        </form>` : html`<p class="agent-setup-note">On the web, Claude needs an Anthropic API key. Only a workspace admin can add one.</p>`}
    </section>`;
}

function desktopCards(setup: Extract<AgentSetup, { surface: "desktop" }>) {
  const command = { claude: "claude", codex: "codex", copilot: "copilot" } as const;
  return setup.agents.map((a) => html`
    <section class="agent-setup-card" data-provider="${a.kind}">
      <header>${logo(a.kind === "claude" ? "claude" : "openai")}<h3>${a.label}</h3>${a.device && a.kind === setup.selected ? badge("In use") : ""}</header>
      ${a.device
        ? html`<p>Found on ${a.device}. Your agents run with the sign-in you have there.</p>
          ${a.kind === setup.selected ? "" : html`<button type="button" class="btn btn-secondary" data-use-agent="${a.kind}">Use ${a.label}</button>`}`
        : html`<p>Not found on your computer. Install it, run <code>${command[a.kind]}</code> once in a terminal to sign in, then reopen LFG Desktop.</p>`}
    </section>`);
}

/** Top of the Agents tab until this person has a model connected and a first agent. */
export function AgentSetupPanel(setup: AgentSetup, hasAgents: boolean) {
  if (setup.ready && hasAgents) return "";
  return html`
    <div class="agent-setup" id="agent-setup">
      <h2>${setup.ready ? "You're connected. Create your first agent." : "Connect an AI account to run your agents"}</h2>
      <p class="agent-setup-lead">${setup.ready
        ? "Tell it what you want done in the chat. It sets up its own instructions and steps, and asks for the apps it needs."
        : "Pick one to start. You can add the other later in Settings."}</p>
      ${setup.ready ? html`<button type="button" class="btn btn-primary agent-setup-create" onclick="createNewAgent()"><i class="fas fa-plus" aria-hidden="true"></i> Create your first agent</button>` : ""}
      <div class="agent-setup-cards">${setup.surface === "web" ? webCards(setup) : desktopCards(setup)}</div>
      ${setup.surface === "desktop" ? html`<p class="agent-setup-note">Scheduled runs happen in the cloud, so they need a ChatGPT plan or an API key in <a href="/settings">Settings</a>.</p>` : ""}
      ${setup.ready || hasAgents ? "" : html`<p class="agent-setup-note">Want to look around first? <button type="button" class="agent-setup-skip" onclick="createNewAgent()">Create an agent now</button> and connect before you chat with it.</p>`}
    </div>
    <script src="${fresh("/public/js/agent-setup.js")}" defer></script>`;
}
