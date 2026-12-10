// When a coding agent on the person's computer is signed out (its login ran out), LFG holds
// that computer's builds and chats. This says so in plain words, with one button that opens
// the agent's own sign-in on that computer, and clears itself once they've signed in.
//
//   ComputerSignIn.show({deviceId, deviceName, agent}, anchor)  a card above the chat box
//   ComputerSignIn.onAgents(msg)                                 a runner_agents socket message
//   ComputerSignIn.init()                                        load the state once (page start)
(function () {
  var LABELS = { claude: "Claude Code", codex: "OpenAI Codex", copilot: "GitHub Copilot" };
  var COMMANDS = { claude: "claude auth login", codex: "codex login", copilot: "copilot" };
  var state = {}; // deviceId -> { deviceName, agents: [{kind, signedIn}] }
  var dismissed = {};

  function css() {
    if (document.getElementById("computer-signin-css")) return;
    var s = document.createElement("style");
    s.id = "computer-signin-css";
    s.textContent = [
      ".csi-card{display:flex;gap:12px;align-items:flex-start;margin:0 0 10px;padding:12px 14px;border:1px solid rgba(217,119,6,.45);border-left:4px solid #d97706;border-radius:10px;background:rgba(217,119,6,.08);color:var(--text-color,#e2e8f0);font-size:13.5px;line-height:1.5}",
      ".csi-card[data-state=done]{border-color:rgba(22,163,74,.45);border-left-color:#16a34a;background:rgba(22,163,74,.08)}",
      ".csi-icon{flex:none;font-size:16px;line-height:1.3;color:#d97706}.csi-card[data-state=done] .csi-icon{color:#16a34a}",
      ".csi-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}",
      ".csi-title{font-weight:600}",
      ".csi-text{color:var(--text-secondary,#9ca3af)}",
      ".csi-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}",
      ".csi-btn{font:inherit;font-size:13px;font-weight:600;padding:6px 12px;border-radius:8px;border:0;background:#7c3aed;color:#fff;cursor:pointer}",
      ".csi-btn:disabled{opacity:.6;cursor:default}",
      ".csi-link{font:inherit;font-size:12.5px;background:none;border:0;padding:0;color:var(--text-secondary,#9ca3af);text-decoration:underline;cursor:pointer}",
      ".csi-manual{font-size:12.5px;color:var(--text-secondary,#9ca3af)}",
      ".csi-manual code{padding:1px 6px;border-radius:4px;background:rgba(148,163,184,.16);color:var(--text-color,#e2e8f0)}",
      ".csi-close{flex:none;background:none;border:0;color:var(--text-secondary,#9ca3af);font-size:18px;line-height:1;cursor:pointer;padding:0 2px}",
      ".csi-notice{position:fixed;right:16px;bottom:16px;z-index:9999;max-width:420px;box-shadow:0 10px 30px rgba(0,0,0,.35);background:var(--card-bg,#141414)}",
      ".csi-notice.csi-card{background:linear-gradient(rgba(217,119,6,.1),rgba(217,119,6,.1)),var(--card-bg,#141414)}",
    ].join("\n");
    document.head.appendChild(s);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function isSignedOut(deviceId, agent) {
    var d = state[deviceId];
    var a = d && (d.agents || []).find(function (x) { return x.kind === agent; });
    return !!a && a.signedIn === false;
  }

  // One card: what's wrong, what it means, and the one thing to do.
  function card(info, opts) {
    css();
    opts = opts || {};
    var label = LABELS[info.agent] || "The agent";
    var command = COMMANDS[info.agent] || "claude auth login";
    var root = el("div", "csi-card" + (opts.notice ? " csi-notice" : ""));
    root.dataset.deviceId = info.deviceId;
    root.dataset.agent = info.agent;
    root.setAttribute("role", "status");
    var icon = el("span", "csi-icon", "⚠");
    icon.setAttribute("aria-hidden", "true");
    var body = el("div", "csi-body");
    var title = el("div", "csi-title", label + " on " + info.deviceName + " is signed out");
    var text = el("div", "csi-text", opts.notice
      ? "Its sign-in expired. Builds and chats on that computer are on hold, and start again by themselves once you sign in."
      : "Its sign-in expired, so it couldn't answer. Sign in again, then send your message again. Builds waiting on that computer start by themselves.");
    var actions = el("div", "csi-actions");
    var btn = el("button", "csi-btn", "Sign in on " + info.deviceName);
    btn.type = "button";
    var other = el("button", "csi-link", "Other ways to sign in");
    other.type = "button";
    var manual = el("div", "csi-manual");
    manual.hidden = true;
    manual.append("In a terminal on " + info.deviceName + ", run ", el("code", null, command), " and follow the steps in your browser.");
    other.onclick = function () { manual.hidden = !manual.hidden; };
    btn.onclick = async function () {
      btn.disabled = true;
      btn.textContent = "Opening…";
      try {
        var r = await fetch("/api/runner/devices/" + encodeURIComponent(info.deviceId) + "/sign-in", {
          method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agent: info.agent }),
        });
        if (!r.ok) throw new Error("not opened");
        btn.textContent = "Waiting for you to sign in…";
        text.textContent = "A Terminal window opened on " + info.deviceName + ". Finish signing in in the browser page it opens. This updates by itself when you're done.";
      } catch (_) {
        btn.disabled = false;
        btn.textContent = "Sign in on " + info.deviceName;
        manual.hidden = false;
        text.textContent = "LFG couldn't open the sign-in on " + info.deviceName + " from here.";
      }
    };
    actions.append(btn, other);
    body.append(title, text, actions, manual);
    var close = el("button", "csi-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Dismiss");
    close.onclick = function () { if (opts.notice) dismissed[info.deviceId + ":" + info.agent] = true; root.remove(); };
    root.append(icon, body, close);
    root._signedIn = function () {
      root.dataset.state = "done";
      icon.textContent = "✓";
      title.textContent = label + " on " + info.deviceName + " is signed in";
      text.textContent = opts.notice ? "Work on hold there is starting again." : "Send your message again to continue.";
      actions.remove();
      manual.remove();
      if (opts.notice) setTimeout(function () { root.remove(); }, 6000);
    };
    return root;
  }

  // In the chat: above the message box, replacing an earlier card for the same computer.
  function show(info, anchor) {
    if (!info || !info.deviceId) return;
    var form = anchor || document.querySelector("#chat-form");
    if (!form) return;
    document.querySelectorAll('.csi-card:not(.csi-notice)[data-device-id="' + info.deviceId + '"]').forEach(function (n) { n.remove(); });
    hideNotice(info.deviceId, info.agent); // the card says it already
    form.before(card(info));
    remember(info.deviceId, info.deviceName, [{ kind: info.agent, signedIn: false }]);
  }

  function remember(deviceId, deviceName, agents) {
    var d = state[deviceId] || (state[deviceId] = { deviceName: deviceName, agents: [] });
    d.deviceName = deviceName || d.deviceName;
    agents.forEach(function (a) {
      var i = d.agents.findIndex(function (x) { return x.kind === a.kind; });
      if (i >= 0) d.agents[i] = a; else d.agents.push(a);
    });
  }

  function hideNotice(deviceId, agent) {
    document.querySelectorAll('.csi-notice[data-device-id="' + deviceId + '"][data-agent="' + agent + '"]').forEach(function (n) { n.remove(); });
  }

  // Elsewhere: a small notice in the corner while a computer's agent is signed out.
  function refreshNotices() {
    Object.keys(state).forEach(function (deviceId) {
      var d = state[deviceId];
      (d.agents || []).forEach(function (a) {
        var existing = document.querySelector('.csi-notice[data-device-id="' + deviceId + '"][data-agent="' + a.kind + '"]');
        var inChat = document.querySelector('.csi-card:not(.csi-notice)[data-device-id="' + deviceId + '"][data-agent="' + a.kind + '"]');
        if (a.signedIn === false && !existing && !inChat && !dismissed[deviceId + ":" + a.kind]) {
          document.body.appendChild(card({ deviceId: deviceId, deviceName: d.deviceName, agent: a.kind }, { notice: true }));
        }
      });
    });
  }

  function onAgents(msg) {
    if (!msg || !msg.deviceId || !Array.isArray(msg.agents)) return;
    var before = state[msg.deviceId];
    msg.agents.forEach(function (a) {
      var was = before && (before.agents || []).find(function (x) { return x.kind === a.kind; });
      if (a.signedIn === true && (!was || was.signedIn === false)) {
        document.querySelectorAll('.csi-card[data-device-id="' + msg.deviceId + '"][data-agent="' + a.kind + '"]').forEach(function (n) { if (n._signedIn) n._signedIn(); });
        delete dismissed[msg.deviceId + ":" + a.kind];
      }
    });
    remember(msg.deviceId, msg.deviceName, msg.agents);
    refreshNotices();
  }

  var started = false;
  async function init() {
    if (started) return;
    started = true;
    try {
      var r = await fetch("/api/runner/devices", { credentials: "same-origin" });
      if (!r.ok) return;
      ((await r.json()).devices || []).forEach(function (d) {
        if (d.connected && Array.isArray(d.agents)) remember(d.id, d.name, d.agents);
      });
      refreshNotices();
    } catch (_) { /* no computers, or signed out of LFG */ }
  }

  window.ComputerSignIn = { show: show, onAgents: onAgents, init: init, isSignedOut: isSignedOut, card: card };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
