// Settings → Integrations → Computers: pair, list and revoke LFG Desktop runners.
(function () {
  const list = document.getElementById("runner-device-list");
  const pairing = document.getElementById("runner-pairing");
  const connectBtn = document.getElementById("runner-connect-btn");
  const toggle = document.getElementById("runner-enabled");
  const body = document.getElementById("runner-body");
  const agentSelect = document.getElementById("runner-agent");
  const agentNote = document.getElementById("runner-agent-note");
  if (!list || !pairing || !connectBtn || !toggle || !body || !agentSelect || !agentNote) return;
  let enabled = false;

  function el(tag, style, text) {
    const node = document.createElement(tag);
    if (style) node.style.cssText = style;
    if (text != null) node.textContent = text;
    return node;
  }
  function ago(value) {
    if (!value) return "never";
    const s = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
    if (s < 90) return "just now";
    if (s < 3600) return Math.round(s / 60) + " min ago";
    if (s < 86400) return Math.round(s / 3600) + " h ago";
    return Math.round(s / 86400) + " days ago";
  }
  function copyRow(label, value, secret) {
    const row = el("div", "display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;");
    row.appendChild(el("span", "font-size:.8125rem;color:var(--text-secondary);min-width:6.5rem;", label));
    const code = el("code", "flex:1;min-width:0;overflow-wrap:anywhere;font-size:.8125rem;padding:.35rem .5rem;border-radius:6px;background:rgba(127,127,127,.12);", value);
    row.appendChild(code);
    const btn = el("button", "border-radius:7px;padding:.35rem .7rem;", "Copy");
    btn.type = "button";
    btn.className = "llm-btn-save";
    btn.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(value); btn.textContent = "Copied"; setTimeout(() => { btn.textContent = "Copy"; }, 1500); }
      catch (_) { btn.textContent = "Select and copy"; }
    });
    row.appendChild(btn);
    if (secret) code.setAttribute("data-secret", "true");
    return row;
  }

  async function load() {
    try {
      const r = await fetch("/api/runner/devices", { credentials: "same-origin" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      render((await r.json()).devices || []);
    } catch (e) {
      list.replaceChildren(el("div", "", "Couldn't load your computers: " + (e.message || e)));
      list.firstChild.className = "byok-desc";
    }
  }

  function render(devices) {
    if (!devices.length) {
      const empty = el("div", "", "No computers yet. Install LFG Desktop and sign in: that connects the computer.");
      empty.className = "byok-desc";
      list.replaceChildren(empty);
      return;
    }
    list.replaceChildren(...devices.map((d) => {
      const row = el("div", "display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:.25rem 0;");
      const left = el("div", "display:flex;align-items:center;gap:.625rem;min-width:0;flex:1;");
      const dot = el("span", "width:8px;height:8px;border-radius:50%;flex:none;background:" + (d.connected ? "#34d399" : "rgba(127,127,127,.5)") + ";");
      dot.title = d.connected ? "Connected" : "Offline";
      left.appendChild(dot);
      const text = el("div", "min-width:0;");
      text.appendChild(el("div", "font-weight:600;color:var(--text-color,#f0f0f0);", d.name));
      const meta = [d.connected ? "Connected" : "Last seen " + ago(d.lastSeenAt), d.platform, d.claudeVersion ? "Claude Code " + d.claudeVersion.replace(/\s*\(Claude Code\)/, "") : (d.lastSeenAt ? "Claude Code not found" : null), d.tokenPrefix + "…"].filter(Boolean).join(" · ");
      const metaEl = el("div", "font-size:.75rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;", meta);
      metaEl.title = meta;
      metaEl.className = "byok-desc";
      text.appendChild(metaEl);
      left.appendChild(text);
      row.appendChild(left);
      const revoke = el("button", "border-radius:7px;border:1px solid rgba(239,68,68,0.3);padding:.4rem .8rem;flex:none;", "Revoke");
      revoke.type = "button";
      revoke.className = "llm-btn-remove";
      revoke.addEventListener("click", async () => {
        if (!window.confirm("Revoke " + d.name + "? It disconnects now and can't run builds until you pair it again.")) return;
        revoke.disabled = true;
        await fetch("/api/runner/devices/" + encodeURIComponent(d.id), { method: "DELETE", credentials: "same-origin" }).catch(() => {});
        load();
      });
      row.appendChild(revoke);
      // An agent whose login ran out on this computer: say so, with a way to sign in.
      const out = (d.agents || []).filter((a) => a.signedIn === false);
      if (!d.connected || !out.length || !window.ComputerSignIn) return row;
      const wrap = el("div", "display:flex;flex-direction:column;gap:.5rem;padding:.25rem 0;");
      wrap.appendChild(row);
      for (const a of out) wrap.appendChild(window.ComputerSignIn.card({ deviceId: d.id, deviceName: d.name, agent: a.kind }));
      return wrap;
    }));
  }

  connectBtn.addEventListener("click", async () => {
    const name = window.prompt("Name the machine this headless runner is on", "Build box");
    if (name === null) return;
    connectBtn.disabled = true;
    try {
      const r = await fetch("/api/runner/devices", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
      const server = j.serverUrl || window.location.origin;
      const intro = el("div", "", "For the headless runner (lfg-runner) on a machine without the desktop app. LFG Desktop doesn't need this: signing in connects it. The token is shown only once.");
      intro.className = "byok-desc";
      const headless = el("div", "font-size:.75rem;", "No desktop app (for example on a Linux box)? Run: lfg-runner --server " + server + " --token <token> --auto-approve");
      headless.className = "byok-desc";
      const done = el("button", "align-self:flex-start;border-radius:7px;padding:.4rem .8rem;", "Done");
      done.type = "button";
      done.className = "llm-btn-save";
      done.addEventListener("click", () => { pairing.style.display = "none"; pairing.replaceChildren(); });
      pairing.replaceChildren(intro, copyRow("LFG address", server), copyRow("Computer token", j.token, true), headless, done);
      pairing.style.display = "flex";
      load();
    } catch (e) {
      window.alert("Couldn't create a token: " + (e.message || e));
    } finally {
      connectBtn.disabled = false;
    }
  });

  function show(settings) {
    enabled = !!settings.enabled;
    toggle.checked = enabled;
    body.hidden = !enabled;
    renderAgents(settings);
    if (enabled) load();
  }

  // Agent choice: every agent LFG supports, marked with whether a computer of yours has it.
  function renderAgents(settings) {
    const installed = new Map((settings.agents || []).map((a) => [a.kind, a]));
    agentSelect.replaceChildren(...(settings.agentChoices || []).map((choice) => {
      const option = document.createElement("option");
      const found = installed.get(choice.kind);
      option.value = choice.kind;
      option.textContent = choice.label + (found ? "" : " (not found on your computers)");
      option.selected = choice.kind === settings.agent;
      return option;
    }));
    const current = installed.get(settings.agent);
    agentNote.textContent = current
      ? current.label + " " + current.version.replace(/\s*\(.*\)$/, "") + " on " + current.device + ", with your own sign-in."
      : (settings.agents || []).length
        ? "Not found on your computers yet. Install it and run it once to sign in, then reopen LFG Desktop."
        : "Open LFG Desktop on your computer to see which agents it has.";
  }

  async function save(change) {
    const r = await fetch("/api/runner/settings", { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "HTTP " + r.status);
    show(await r.json());
  }

  agentSelect.addEventListener("change", async () => {
    agentSelect.disabled = true;
    try { await save({ agent: agentSelect.value }); }
    catch (e) { window.alert("Couldn't change the agent: " + (e.message || e)); }
    finally { agentSelect.disabled = false; }
  });

  // The opt-in switch: off hides "Build on my computer" on tickets and refuses local builds.
  toggle.addEventListener("change", async () => {
    const want = toggle.checked;
    toggle.disabled = true;
    try {
      await save({ enabled: want });
    } catch (e) {
      toggle.checked = !want;
      window.alert("Couldn't change this setting: " + (e.message || e));
    } finally {
      toggle.disabled = false;
    }
  });

  fetch("/api/runner/settings", { credentials: "same-origin" })
    .then((r) => (r.ok ? r.json() : { enabled: false }))
    .then((j) => { show(j); toggle.disabled = false; })
    .catch(() => { toggle.disabled = false; });
  // Pick up a computer coming online without a reload.
  setInterval(() => { if (enabled && !document.hidden) load(); }, 15000);
})();
