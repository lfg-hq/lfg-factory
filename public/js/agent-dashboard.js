// Agent Dashboard (agent-detail.tsx): status, what the agent waits on, the next run, the
// records it collected (saveResults) and its recent runs. Data: GET /api/agents/:id/dashboard.
(function () {
  var root = document.getElementById("agent-dashboard");
  if (!root) return;
  var agentId = root.getAttribute("data-agent-id");
  var data = null;
  var openSets = {};
  var activeTab = "overview";
  var filters = {};

  function esc(s) { var d = document.createElement("div"); d.textContent = s == null ? "" : String(s); return d.innerHTML; }

  function ago(iso) {
    if (!iso) return "";
    var s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 45) return "just now";
    var m = Math.round(s / 60); if (m < 60) return m + " min ago";
    var h = Math.round(m / 60); if (h < 24) return h + " h ago";
    var d = Math.round(h / 24); return d + (d === 1 ? " day ago" : " days ago");
  }
  function until(iso) {
    var s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
    if (s <= 0) return "due now";
    var d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    if (d) return "in " + d + "d " + h + "h";
    if (h) return "in " + h + "h " + m + "m";
    if (m) return "in " + m + "m " + sec + "s";
    return "in " + sec + "s";
  }
  function when(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    return d.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit", month: "short", day: "numeric" });
  }
  function duration(a, b) {
    if (!a || !b) return "";
    var s = Math.round((new Date(b) - new Date(a)) / 1000);
    return s < 60 ? s + "s" : Math.floor(s / 60) + "m " + (s % 60) + "s";
  }

  var RUN_LABEL = { queued: "Queued", running: "Running", success: "Done", error: "Failed", timeout: "Timed out", cancelled: "Cancelled" };
  var TRIGGER_LABEL = { cron: "Schedule", manual: "Run now", webhook: "Webhook", start: "Start", chat: "Chat" };
  var STATUS_LABEL = { idle: "Ready", starting: "Starting", running: "Working", paused: "Paused", error: "Error", stopped: "Ready" };

  function statusTone(value) {
    var v = String(value || "").toLowerCase();
    // Most specific first: "unverified" and "not sent" must not read as done.
    if (/(fail|error|bounce|reject|lost|invalid)/.test(v)) return "bad";
    if (/(unverified|not |wait|pending|draft|review|likely|queued)/.test(v)) return "warn";
    if (/(skip|ignore|archived)/.test(v)) return "muted";
    if (/(sent|replied|done|complete|won|verified|approved|booked|success|confirmed)/.test(v)) return "good";
    return "info";
  }
  function isLink(v) { return typeof v === "string" && /^https?:\/\/\S+$/.test(v); }
  function isEmail(v) { return typeof v === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }
  function cellHtml(col, v) {
    if (v === null || v === undefined || v === "") return '<span class="ad-empty">–</span>';
    if (col === "status" || col === "stage") return '<span class="ad-chip ad-' + statusTone(v) + '">' + esc(v) + "</span>";
    if (isLink(v)) { var host = v.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]; return '<a href="' + esc(v) + '" target="_blank" rel="noopener">' + esc(host) + "</a>"; }
    if (isEmail(v)) return '<span class="ad-mono">' + esc(v) + "</span>";
    if (typeof v === "boolean") return v ? "Yes" : "No";
    return esc(v);
  }

  // ── Rendering ───────────────────────────────────────────────────────
  function card(label, value, sub, tone, icon) {
    return '<div class="ad-card' + (tone ? " ad-card-" + tone : "") + '">' +
      '<div class="ad-card-label"><i class="fas ' + icon + '" aria-hidden="true"></i>' + esc(label) + "</div>" +
      '<div class="ad-card-value">' + value + "</div>" +
      (sub ? '<div class="ad-card-sub">' + sub + "</div>" : "") + "</div>";
  }

  function renderTop(d) {
    var running = d.activeRun || d.agent.status === "running" || d.agent.status === "starting";
    var statusText = running ? "Working" : (STATUS_LABEL[d.agent.status] || "Ready");
    var statusSub = d.activeRun ? (TRIGGER_LABEL[d.activeRun.trigger] || d.activeRun.trigger) + " run, started " + esc(ago(d.activeRun.startedAt))
      : d.updatedAt ? "Last update " + esc(ago(d.updatedAt)) : "No work recorded yet";
    var next = d.nextRun
      ? card("Next run", '<span data-countdown="' + esc(d.nextRun.at) + '">' + esc(until(d.nextRun.at)) + "</span>", esc(when(d.nextRun.at)) + (d.nextRun.name ? " · " + esc(d.nextRun.name) : ""), "", "fa-clock")
      : card("Next run", "Not scheduled", d.schedules.length ? "All schedules are off" : '<button type="button" class="ad-link" data-action="schedules">Add a schedule</button>', "muted", "fa-clock");
    var last = d.runs.find(function (r) { return r.status !== "running" && r.status !== "queued"; });
    var lastCard = last
      ? card("Last run", esc(RUN_LABEL[last.status] || last.status), esc(ago(last.finishedAt || last.createdAt)) + (last.finishedAt && last.startedAt ? " · took " + esc(duration(last.startedAt, last.finishedAt)) : ""), last.status === "success" ? "good" : last.status === "error" || last.status === "timeout" ? "bad" : "", "fa-flag-checkered")
      : card("Last run", "None yet", "Runs from schedules and webhooks show here", "muted", "fa-flag-checkered");
    var waiting = d.waitingOn.length;
    return '<div class="ad-cards">' +
      card("Status", (running ? '<span class="ad-pulse" aria-hidden="true"></span>' : "") + esc(statusText), statusSub, running ? "live" : "", "fa-signal") +
      card("Waiting on you", waiting ? waiting + (waiting === 1 ? " item" : " items") : "Nothing", waiting ? "See below" : "The agent has everything it needs", waiting ? "warn" : "good", "fa-hand") +
      next + lastCard + "</div>";
  }

  function renderSummary(d) {
    if (!d.summary && !d.metrics.length) return "";
    return '<section class="ad-section ad-summary">' +
      (d.summary ? '<p class="ad-summary-text">' + esc(d.summary) + "</p>" : "") +
      (d.metrics.length ? '<div class="ad-metrics">' + d.metrics.map(function (m) {
        return '<div class="ad-metric"><div class="ad-metric-value">' + esc(m.value) + '</div><div class="ad-metric-label">' + esc(m.label) + "</div></div>";
      }).join("") + "</div>" : "") + "</section>";
  }

  function renderWaiting(d) {
    if (!d.waitingOn.length) return "";
    return '<section class="ad-section"><h3 class="ad-h">Waiting on you</h3><ul class="ad-waiting">' +
      d.waitingOn.map(function (w) {
        return '<li><i class="fas fa-circle-exclamation" aria-hidden="true"></i><div><div class="ad-waiting-title">' + esc(w.title) + "</div>" +
          (w.detail ? '<div class="ad-waiting-detail">' + esc(w.detail) + "</div>" : "") +
          '<div class="ad-waiting-since">Since ' + esc(ago(w.since)) + "</div></div>" +
          '<button type="button" class="ad-btn" data-action="reply" data-text="' + esc(w.title) + '">Reply in chat</button></li>';
      }).join("") + "</ul></section>";
  }

  function datasetRows(ds) {
    var q = (filters[ds.id] || "").toLowerCase();
    if (!q) return ds.rows;
    return ds.rows.filter(function (r) { return ds.columns.some(function (c) { return String(r[c] == null ? "" : r[c]).toLowerCase().indexOf(q) !== -1; }); });
  }

  function renderDatasets(d, list) {
    if (!d.datasets.length) {
      return '<section class="ad-section"><h3 class="ad-h">Results</h3><div class="ad-empty-state">' +
        '<i class="fas fa-table" aria-hidden="true"></i><p>Nothing collected yet. When the agent finds leads, companies or anything else, they show here as tables you can search and download.</p></div></section>';
    }
    return list.map(function (ds) {
      var open = openSets[ds.id] !== false;
      var counts = {};
      if (ds.columns.indexOf("status") !== -1) ds.rows.forEach(function (r) { var s = r.status == null || r.status === "" ? "no status" : String(r.status); counts[s] = (counts[s] || 0) + 1; });
      var chips = Object.keys(counts).map(function (s) { return '<span class="ad-chip ad-' + statusTone(s) + '">' + esc(s) + " " + counts[s] + "</span>"; }).join("");
      var rows = datasetRows(ds);
      // Status is what you scan for: show it second, after the row's name.
      // The agent's chosen columns keep its order.
      var cols = ds.shownColumns && ds.shownColumns.length ? ds.shownColumns.slice() : ds.columns.slice();
      var si = cols.indexOf("status");
      if (!ds.shownColumns && si > 1) { cols.splice(si, 1); cols.splice(1, 0, "status"); }
      return '<section class="ad-section ad-dataset" data-dataset="' + esc(ds.id) + '">' +
        '<div class="ad-dataset-head">' +
          '<button type="button" class="ad-dataset-toggle" data-action="toggle" data-id="' + esc(ds.id) + '" aria-expanded="' + open + '">' +
            '<i class="fas fa-chevron-' + (open ? "down" : "right") + '" aria-hidden="true"></i>' +
            '<span class="ad-h">' + esc(ds.title) + '</span><span class="ad-count">' + ds.rows.length + (ds.rows.length === 1 ? " row" : " rows") + "</span></button>" +
          '<div class="ad-dataset-tools">' +
            '<input type="search" class="ad-search" data-id="' + esc(ds.id) + '" placeholder="Search" value="' + esc(filters[ds.id] || "") + '" aria-label="Search ' + esc(ds.title) + '">' +
            '<a class="ad-btn" href="/api/agents/' + encodeURIComponent(agentId) + "/dashboard/datasets/" + encodeURIComponent(ds.id) + '/csv"><i class="fas fa-download" aria-hidden="true"></i> CSV</a>' +
            '<button type="button" class="ad-icon-btn" data-action="delete" data-id="' + esc(ds.id) + '" title="Delete this table" aria-label="Delete ' + esc(ds.title) + '"><i class="fas fa-trash" aria-hidden="true"></i></button>' +
          "</div></div>" +
        (ds.description ? '<p class="ad-dataset-desc">' + esc(ds.description) + "</p>" : "") +
        (chips ? '<div class="ad-chips">' + chips + "</div>" : "") +
        (open ? '<div class="ad-table-wrap"><table class="ad-table"><thead><tr>' + cols.map(function (c) { return "<th>" + esc(c.replace(/_/g, " ")) + "</th>"; }).join("") + "</tr></thead><tbody>" +
          (rows.length ? rows.map(function (r) { return "<tr>" + cols.map(function (c) { return "<td>" + cellHtml(c, r[c]) + "</td>"; }).join("") + "</tr>"; }).join("")
            : '<tr><td class="ad-empty" colspan="' + ds.columns.length + '">No rows match.</td></tr>') +
          "</tbody></table></div>" : "") +
        '<div class="ad-dataset-foot">Updated ' + esc(ago(ds.updatedAt)) + (ds.keyField ? " · one row per " + esc(ds.keyField) : "") + "</div>" +
        "</section>";
    }).join("");
  }

  function renderRuns(d) {
    var rows = d.runs.length ? d.runs.map(function (r) {
      var tone = r.status === "success" ? "good" : r.status === "error" || r.status === "timeout" ? "bad" : r.status === "running" || r.status === "queued" ? "info" : "muted";
      return "<tr><td>" + esc(when(r.startedAt || r.createdAt)) + "</td><td>" + esc(TRIGGER_LABEL[r.trigger] || r.trigger) + '</td><td><span class="ad-chip ad-' + tone + '">' + esc(RUN_LABEL[r.status] || r.status) + "</span></td><td>" + esc(duration(r.startedAt, r.finishedAt)) + '</td><td class="ad-run-summary">' + esc(r.error || r.summary || "") + "</td></tr>";
    }).join("") : '<tr><td class="ad-empty" colspan="5">No runs yet. Scheduled and webhook runs show here; chat replies are in the chat.</td></tr>';
    return '<section class="ad-section"><h3 class="ad-h">Recent runs</h3><div class="ad-table-wrap"><table class="ad-table ad-runs"><thead><tr><th>When</th><th>Trigger</th><th>Result</th><th>Took</th><th>Summary</th></tr></thead><tbody>' + rows + "</tbody></table></div></section>";
  }

  function renderSide(d) {
    var steps = d.workflow.steps.length ? '<ol class="ad-steps">' + d.workflow.steps.map(function (s) {
      return "<li><span>" + esc(s.title || s.type) + "</span>" + (s.app ? '<span class="ad-app">' + esc(s.app) + "</span>" : "") + "</li>";
    }).join("") + "</ol>" : '<p class="ad-muted">No workflow yet.</p>';
    var schedules = d.schedules.length ? '<ul class="ad-schedules">' + d.schedules.map(function (s) {
      return '<li><div><div class="ad-sched-name">' + esc(s.name || s.cron) + '</div><div class="ad-muted">' + (s.enabled ? (s.nextRunAt ? "Next " + esc(when(s.nextRunAt)) : "Waiting to be scheduled") : "Off") + (s.lastRunAt ? " · last " + esc(ago(s.lastRunAt)) : "") + "</div></div>" +
        '<span class="ad-chip ad-' + (s.enabled ? "good" : "muted") + '">' + (s.enabled ? "On" : "Off") + "</span></li>";
    }).join("") + "</ul>" : '<p class="ad-muted">No schedules. Ask the agent in chat, or use the Schedules tab.</p>';
    var log = d.log.length ? '<ul class="ad-log">' + d.log.slice(0, 15).map(function (l) {
      return '<li><span class="ad-log-at">' + esc(ago(l.at)) + "</span><span>" + esc(l.text) + "</span></li>";
    }).join("") + "</ul>" : '<p class="ad-muted">Nothing yet.</p>';
    return '<aside class="ad-side">' +
      '<section class="ad-section"><h3 class="ad-h">Activity</h3>' + log + "</section>" +
      '<section class="ad-section"><h3 class="ad-h">Schedules</h3>' + schedules + "</section>" +
      '<section class="ad-section"><h3 class="ad-h">Workflow <button type="button" class="ad-link" data-action="workflow">Open</button></h3>' + steps + "</section>" +
      "</aside>";
  }

  function render() {
    if (!data) { root.innerHTML = '<div class="ad-loading"><i class="fas fa-circle-notch fa-spin" aria-hidden="true"></i> Loading the dashboard…</div>'; return; }
    var focused = document.activeElement && document.activeElement.classList.contains("ad-search") ? document.activeElement.getAttribute("data-id") : null;
    var caret = focused ? document.activeElement.selectionStart : 0;
    // Tabs the agent arranged (arrangeDashboard); tables on no tab stay on the Overview.
    var tabs = data.tabs || [];
    if (activeTab !== "overview" && !tabs.some(function (t) { return t.id === activeTab; })) activeTab = "overview";
    var byId = {};
    data.datasets.forEach(function (ds) { byId[ds.id] = ds; });
    var placed = {};
    tabs.forEach(function (t) { t.datasets.forEach(function (id) { placed[id] = true; }); });
    var tabBar = tabs.length ? '<div class="ad-tabs" role="tablist">' + [{ id: "overview", title: "Overview", datasets: [] }].concat(tabs).map(function (t) {
      var n = t.id === "overview" ? 0 : t.datasets.reduce(function (sum, id) { return sum + (byId[id] ? byId[id].rows.length : 0); }, 0);
      return '<button type="button" role="tab" class="ad-tab' + (t.id === activeTab ? " active" : "") + '" aria-selected="' + (t.id === activeTab) + '" data-action="tab" data-id="' + esc(t.id) + '">' + esc(t.title) + (n ? '<span class="ad-tab-count">' + n + "</span>" : "") + "</button>";
    }).join("") + "</div>" : "";
    var body;
    if (activeTab === "overview") {
      var rest = data.datasets.filter(function (ds) { return !placed[ds.id]; });
      body = renderTop(data) +
        '<div class="ad-grid"><div class="ad-main">' + renderWaiting(data) + renderSummary(data) + (rest.length || !data.datasets.length ? renderDatasets(data, rest) : "") + renderRuns(data) + "</div>" + renderSide(data) + "</div>";
    } else {
      var tab = tabs.filter(function (t) { return t.id === activeTab; })[0];
      var list = tab.datasets.map(function (id) { return byId[id]; }).filter(Boolean);
      body = '<div class="ad-main">' + (list.length ? renderDatasets(data, list) : '<div class="ad-empty-state"><p>No tables on this tab yet.</p></div>') + "</div>";
    }
    root.innerHTML = '<div class="ad-inner">' +
      '<div class="ad-titlebar">' + (tabBar || '<span class="ad-muted">Updated ' + esc(ago(data.updatedAt) || "never") + "</span>") +
        '<button type="button" class="ad-icon-btn ad-refresh" data-action="refresh" title="Refresh' + (tabBar ? " (updated " + esc(ago(data.updatedAt) || "never") + ")" : "") + '" aria-label="Refresh"><i class="fas fa-rotate" aria-hidden="true"></i></button></div>' +
      body + "</div>";
    if (focused) {
      var el = root.querySelector('.ad-search[data-id="' + CSS.escape(focused) + '"]');
      if (el) { el.focus(); try { el.setSelectionRange(caret, caret); } catch (_) {} }
    }
  }

  function updateBadge() {
    var n = data ? data.waitingOn.length : 0;
    document.querySelectorAll("[data-waiting-badge]").forEach(function (badge) {
      badge.hidden = !n;
      badge.textContent = n ? String(n) : "";
      badge.title = n ? n + " waiting on you" : "";
    });
  }

  // Shown when the panel is open on the Dashboard tab.
  function isShown() {
    var panel = document.getElementById("artifacts-panel");
    var pane = document.getElementById("dashboard");
    return !!(panel && panel.classList.contains("expanded") && pane && pane.classList.contains("active"));
  }

  async function load() {
    try {
      var res = await fetch("/api/agents/" + encodeURIComponent(agentId) + "/dashboard", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      data = await res.json();
    } catch (err) {
      if (!data) root.innerHTML = '<div class="ad-loading">Could not load the dashboard. <button type="button" class="ad-link" data-action="refresh">Try again</button></div>';
      return;
    }
    updateBadge();
    render();
  }

  // Refresh every 15s while it is on screen; the countdown ticks every second.
  setInterval(function () { if (isShown() && !document.hidden) load(); }, 15000);
  setInterval(function () {
    if (!isShown()) return;
    root.querySelectorAll("[data-countdown]").forEach(function (el) { el.textContent = until(el.getAttribute("data-countdown")); });
  }, 1000);

  function openPanelOn(tab) {
    var panel = document.getElementById("artifacts-panel");
    if (panel && !panel.classList.contains("expanded")) document.getElementById("artifacts-button")?.click();
    if (typeof window.switchTab === "function") window.switchTab(tab);
  }
  window.showAgentDashboard = function () { openPanelOn("dashboard"); load(); };

  root.addEventListener("click", async function (e) {
    var el = e.target.closest("[data-action]");
    if (!el) return;
    var action = el.getAttribute("data-action");
    if (action === "refresh") load();
    else if (action === "tab") { activeTab = el.getAttribute("data-id"); render(); root.scrollTop = 0; }
    else if (action === "toggle") { var id = el.getAttribute("data-id"); openSets[id] = openSets[id] === false; render(); }
    else if (action === "reply") {
      if (typeof window.setAgentPanelFull === "function") window.setAgentPanelFull(false);
      var input = document.getElementById("chat-input");
      if (input) { input.value = "About \u201c" + el.getAttribute("data-text") + "\u201d: "; input.focus(); input.dispatchEvent(new Event("input", { bubbles: true })); }
    }
    else if (action === "schedules" || action === "workflow") openPanelOn(action);
    else if (action === "delete") {
      var dsId = el.getAttribute("data-id");
      var ds = data && data.datasets.find(function (x) { return x.id === dsId; });
      if (!ds || !confirm("Delete the table \u201c" + ds.title + "\u201d and its " + ds.rows.length + " rows? This can't be undone.")) return;
      var res = await fetch("/api/agents/" + encodeURIComponent(agentId) + "/dashboard/datasets/" + encodeURIComponent(dsId), { method: "DELETE", credentials: "same-origin" });
      if (res.ok) load(); else alert("Could not delete the table.");
    }
  });
  root.addEventListener("input", function (e) {
    if (!e.target.classList.contains("ad-search")) return;
    filters[e.target.getAttribute("data-id")] = e.target.value;
    render();
  });

  // The agent saved results or changed what it waits on: refresh (agent-tools.ts broadcasts this).
  var prevHandler = window.__handleAgentWsMessage__;
  window.__handleAgentWsMessage__ = function (msg) {
    if (msg && (msg.type === "agent_dashboard_updated" || msg.type === "agent_status") && (!msg.agent_id || msg.agent_id === agentId)) load();
    if (typeof prevHandler === "function") return prevHandler.apply(this, arguments);
  };

  document.addEventListener("agent-dashboard-shown", load);
  window.addEventListener("focus", function () { if (isShown()) load(); });
  load();
  if (location.hash === "#dashboard") window.showAgentDashboard();
})();
