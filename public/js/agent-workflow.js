/**
 * Agent workflow canvas — the Workflow tab on the agent page.
 *
 * A small drag-and-drop flowchart editor (no framework):
 *   - add blocks from the "Add block" menu (click, or drag onto the canvas)
 *   - drag blocks to move them; drag from a block's right-hand dot to another
 *     block to connect them
 *   - click a block or connection to edit it; Delete removes the selection
 *   - drag the background to pan, pinch / ctrl+scroll to zoom, scroll to pan
 *
 * Every change saves (debounced) to PUT /api/agents/:id/workflow with the
 * version it started from. The agent edits the same graph from the chat via
 * its updateWorkflow tool; those saves arrive as `agent_workflow_updated`
 * WebSocket events and redraw the canvas.
 */
(function () {
  "use strict";

  var agentId = document.body.dataset.agentId;
  var pane = document.getElementById("workflow");
  if (!agentId || !pane) return;

  var NODE_W = 220;

  var TYPES = {
    trigger:   { label: "Trigger",        icon: "fa-bolt",            color: "#f59e0b", hint: "How a run starts: manually, on a schedule or by webhook" },
    research:  { label: "Web research",   icon: "fa-globe",           color: "#3b82f6", hint: "Search the web and read pages" },
    read:      { label: "Read docs/links",icon: "fa-file-lines",      color: "#06b6d4", hint: "Data Room files, documents or URLs" },
    contacts:  { label: "Contacts",       icon: "fa-address-book",    color: "#8b5cf6", hint: "Find or pull people and companies" },
    app:       { label: "App action",     icon: "fa-plug",            color: "#10b981", hint: "Do something in a connected app" },
    ai:        { label: "AI step",        icon: "fa-wand-magic-sparkles", color: "#ec4899", hint: "Think, write, score or summarise" },
    condition: { label: "Condition",      icon: "fa-code-branch",     color: "#eab308", hint: "Branch on a check; label the exits" },
    approval:  { label: "Approval",       icon: "fa-user-check",      color: "#f97316", hint: "Pause until a person says yes" },
    wait:      { label: "Wait",           icon: "fa-hourglass-half",  color: "#64748b", hint: "Delay before the next step" },
    output:    { label: "Output",         icon: "fa-paper-plane",     color: "#22c55e", hint: "Deliver the result somewhere" },
  };
  var ORDER = ["trigger", "research", "read", "contacts", "app", "ai", "condition", "approval", "wait", "output"];
  var APP_TYPES = { app: 1, contacts: 1, output: 1 };

  var SDR_TEMPLATE = {
    nodes: [
      { id: "start", type: "trigger", title: "Every weekday at 9am", schedule: "0 9 * * 1-5" },
      { id: "find_leads", type: "contacts", title: "Find 20 new leads matching our ICP", detail: "Pull people who match the ideal customer profile and haven't been contacted yet.", app: "APOLLO" },
      { id: "research", type: "research", title: "Research each company", detail: "Recent news, funding, hiring and product launches; one line on why they'd care." },
      { id: "draft", type: "ai", title: "Draft a personal first email", detail: "Short, specific to the research, one clear ask for a 20-minute call." },
      { id: "approve", type: "approval", title: "Approve the emails", detail: "Show all drafts; send only the approved ones." },
      { id: "send", type: "app", title: "Send from Gmail", app: "GMAIL" },
      { id: "log", type: "output", title: "Log contacts and emails in the CRM", app: "HUBSPOT" },
    ],
    edges: [
      { from: "start", to: "find_leads" }, { from: "find_leads", to: "research" }, { from: "research", to: "draft" },
      { from: "draft", to: "approve" }, { from: "approve", to: "send", label: "approved" }, { from: "send", to: "log" },
    ],
  };

  // ── State ──────────────────────────────────────────────────────────
  var wf = { version: 0, nodes: [], edges: [] };
  var enabledToolkits = [];
  var view = { x: 30, y: 30, k: 1 };
  var selected = null; // { kind: "node"|"edge", id }
  var saveTimer = null;
  var saving = false;
  var dirty = false;
  var loaded = false;
  var seq = 1;

  // ── DOM ────────────────────────────────────────────────────────────
  pane.innerHTML =
    '<div class="wf-toolbar">' +
      '<div class="wf-add"><button class="wf-btn primary" data-act="add"><i class="fas fa-plus"></i> Add block</button>' +
        '<div class="wf-palette" id="wf-palette"><div class="wf-palette-hint">Click to add after the selected block, or drag onto the canvas.</div></div></div>' +
      '<button class="wf-btn" data-act="tidy" title="Tidy layout"><i class="fas fa-sitemap"></i> Tidy</button>' +
      '<button class="wf-btn" data-act="run" title="Ask the agent to run this workflow in the chat"><i class="fas fa-play"></i> Run</button>' +
      '<span class="wf-spacer"></span>' +
      '<span class="wf-status" id="wf-status"></span>' +
      '<button class="wf-btn icon" data-act="expand" title="Widen the canvas"><i class="fas fa-up-right-and-down-left-from-center"></i></button>' +
    '</div>' +
    '<div class="wf-viewport" id="wf-viewport" tabindex="0">' +
      '<div class="wf-stage" id="wf-stage"><svg class="wf-edges" id="wf-edges" width="1" height="1"></svg></div>' +
      '<div class="wf-empty" id="wf-empty"><i class="fas fa-diagram-project"></i>' +
        '<p>No workflow yet. Describe the agent in the chat and it will draft one here, or add blocks yourself.</p>' +
        '<button class="wf-btn" data-act="template"><i class="fas fa-user-tie"></i> Start from an SDR template</button></div>' +
      '<div class="wf-zoom"><button class="wf-btn icon" data-act="zoom-out" title="Zoom out"><i class="fas fa-minus"></i></button>' +
        '<button class="wf-btn icon" data-act="fit" title="Fit to screen"><i class="fas fa-expand"></i></button>' +
        '<button class="wf-btn icon" data-act="zoom-in" title="Zoom in"><i class="fas fa-plus"></i></button></div>' +
      '<div class="wf-inspector" id="wf-inspector"></div>' +
    '</div>';

  var viewport = document.getElementById("wf-viewport");
  var stage = document.getElementById("wf-stage");
  var svg = document.getElementById("wf-edges");
  var emptyEl = document.getElementById("wf-empty");
  var inspector = document.getElementById("wf-inspector");
  var palette = document.getElementById("wf-palette");
  var statusEl = document.getElementById("wf-status");

  ORDER.forEach(function (t) {
    var b = document.createElement("button");
    b.className = "wf-palette-item";
    b.draggable = true;
    b.dataset.type = t;
    b.innerHTML = '<i class="fas ' + TYPES[t].icon + '" style="color:' + TYPES[t].color + ';width:16px;text-align:center;"></i>' +
      '<span>' + TYPES[t].label + '<small>' + esc(TYPES[t].hint) + '</small></span>';
    b.addEventListener("click", function () { palette.classList.remove("open"); addNode(t, null); });
    b.addEventListener("dragstart", function (e) {
      e.dataTransfer.setData("application/x-wf-type", t);
      e.dataTransfer.effectAllowed = "copy";
      setTimeout(function () { palette.classList.remove("open"); }, 0);
    });
    palette.appendChild(b);
  });

  // ── Helpers ────────────────────────────────────────────────────────
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function nodeById(id) { for (var i = 0; i < wf.nodes.length; i++) if (wf.nodes[i].id === id) return wf.nodes[i]; return null; }
  function edgeById(id) { for (var i = 0; i < wf.edges.length; i++) if (wf.edges[i].id === id) return wf.edges[i]; return null; }
  function newId(prefix) {
    var id;
    do { id = prefix + (seq++); } while (nodeById(id) || edgeById(id));
    return id;
  }
  function setStatus(text) { statusEl.textContent = text; }
  function toCanvas(clientX, clientY) {
    var r = viewport.getBoundingClientRect();
    return { x: (clientX - r.left - view.x) / view.k, y: (clientY - r.top - view.y) / view.k };
  }
  function applyView() { stage.style.transform = "translate(" + view.x + "px," + view.y + "px) scale(" + view.k + ")"; }
  function nodeEl(id) { return stage.querySelector('.wf-node[data-id="' + CSS.escape(id) + '"]'); }
  function nodeHeight(id) { var el = nodeEl(id); return el ? el.offsetHeight : 64; }

  // ── Rendering ──────────────────────────────────────────────────────
  function render() {
    stage.querySelectorAll(".wf-node").forEach(function (el) { el.remove(); });
    wf.nodes.forEach(function (n) { stage.appendChild(buildNode(n)); });
    emptyEl.style.display = wf.nodes.length ? "none" : "flex";
    renderEdges();
    renderInspector();
  }

  function buildNode(n) {
    var t = TYPES[n.type] || TYPES.ai;
    var el = document.createElement("div");
    el.className = "wf-node" + (selected && selected.kind === "node" && selected.id === n.id ? " selected" : "");
    el.dataset.id = n.id;
    el.style.left = n.x + "px";
    el.style.top = n.y + "px";
    el.style.setProperty("--wf-color", t.color);
    var meta = "";
    if (n.app) meta += '<span class="wf-chip">' + esc(n.app) + "</span>";
    if (n.schedule) meta += '<span class="wf-chip">' + esc(n.schedule) + "</span>";
    el.innerHTML =
      '<div class="wf-node-type"><i class="fas ' + t.icon + '"></i>' + esc(t.label) + "</div>" +
      '<div class="wf-node-title">' + esc(n.title) + "</div>" +
      (meta ? '<div class="wf-node-meta">' + meta + "</div>" : "") +
      '<div class="wf-port in"></div><div class="wf-port out" title="Drag to connect"></div>';
    if (n.detail) el.title = n.detail;
    return el;
  }

  // Flow runs top to bottom: leave a block from its bottom dot, enter at its top dot.
  function edgePath(x1, y1, x2, y2) {
    var dy = Math.max(30, Math.abs(y2 - y1) / 2);
    return "M" + x1 + "," + y1 + " C" + x1 + "," + (y1 + dy) + " " + x2 + "," + (y2 - dy) + " " + x2 + "," + y2;
  }
  function outPoint(n) { return { x: n.x + NODE_W / 2, y: n.y + nodeHeight(n.id) }; }
  function inPoint(n) { return { x: n.x + NODE_W / 2, y: n.y }; }

  function renderEdges() {
    var parts = [];
    wf.edges.forEach(function (e) {
      var a = nodeById(e.from), b = nodeById(e.to);
      if (!a || !b) return;
      var o = outPoint(a), i = inPoint(b);
      var x1 = o.x, y1 = o.y, x2 = i.x, y2 = i.y;
      var d = edgePath(x1, y1, x2, y2);
      var sel = selected && selected.kind === "edge" && selected.id === e.id;
      parts.push('<path class="wf-edge' + (sel ? " selected" : "") + '" d="' + d + '" marker-end="url(#wf-arrow' + (sel ? "-sel" : "") + ')"/>');
      parts.push('<path class="wf-edge-hit" data-edge="' + esc(e.id) + '" d="' + d + '"/>');
      if (e.label) {
        var mx = (x1 + x2) / 2, my = (y1 + y2) / 2, w = e.label.length * 6.4 + 12;
        parts.push('<g class="wf-edge-label" data-edge="' + esc(e.id) + '" style="pointer-events:all;cursor:pointer"><rect x="' + (mx - w / 2) + '" y="' + (my - 9) +
          '" width="' + w + '" height="18" rx="9"/><text x="' + mx + '" y="' + (my + 4) + '" text-anchor="middle">' + esc(e.label) + "</text></g>");
      }
    });
    svg.innerHTML =
      '<defs><marker id="wf-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
      '<path d="M0,0 L10,5 L0,10 z" fill="var(--text-secondary)"/></marker>' +
      '<marker id="wf-arrow-sel" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
      '<path d="M0,0 L10,5 L0,10 z" fill="var(--primary-color)"/></marker></defs>' + parts.join("") +
      '<path class="wf-edge-temp" id="wf-temp" d="" style="display:none"/>';
  }

  function renderInspector() {
    if (!selected) { inspector.classList.remove("open"); inspector.innerHTML = ""; return; }
    if (selected.kind === "edge") {
      var e = edgeById(selected.id);
      if (!e) { selected = null; return renderInspector(); }
      var a = nodeById(e.from), b = nodeById(e.to);
      inspector.innerHTML =
        '<h4>Connection<button class="wf-btn icon" data-act="close" title="Close"><i class="fas fa-xmark"></i></button></h4>' +
        '<div class="wf-hint">' + esc(a ? a.title : "?") + " → " + esc(b ? b.title : "?") + "</div>" +
        '<label>Label</label><input data-field="label" maxlength="40" placeholder="e.g. yes, no, replied" value="' + esc(e.label || "") + '"/>' +
        '<div class="wf-hint">Use labels for the exits of a condition or approval block.</div>' +
        '<button class="wf-btn wf-danger" data-act="delete"><i class="fas fa-trash"></i> Delete connection</button>';
    } else {
      var n = nodeById(selected.id);
      if (!n) { selected = null; return renderInspector(); }
      var opts = ORDER.map(function (t) { return '<option value="' + t + '"' + (t === n.type ? " selected" : "") + ">" + TYPES[t].label + "</option>"; }).join("");
      var html =
        '<h4>Block<button class="wf-btn icon" data-act="close" title="Close"><i class="fas fa-xmark"></i></button></h4>' +
        '<label>Type</label><select data-field="type">' + opts + "</select>" +
        '<label>Title</label><input data-field="title" maxlength="80" value="' + esc(n.title) + '"/>' +
        '<label>What it does</label><textarea data-field="detail" maxlength="1000" placeholder="Describe this step for the agent">' + esc(n.detail || "") + "</textarea>";
      if (APP_TYPES[n.type]) {
        var list = enabledToolkits.map(function (s) { return '<option value="' + esc(s) + '"></option>'; }).join("");
        html += '<label>App</label><input data-field="app" list="wf-apps" placeholder="e.g. GMAIL, HUBSPOT, APOLLO" value="' + esc(n.app || "") + '"/>' +
          '<datalist id="wf-apps">' + list + "</datalist>" +
          '<div class="wf-hint">Composio app. If it isn\'t connected yet, the agent asks you to connect it when it gets here.</div>';
      }
      if (n.type === "trigger") {
        html += '<label>Schedule (cron)</label><input data-field="schedule" placeholder="0 9 * * 1-5 — leave empty for manual" value="' + esc(n.schedule || "") + '"/>' +
          '<div class="wf-hint">Ask the agent in chat to set up the schedule so it actually fires.</div>';
      }
      html += '<button class="wf-btn wf-danger" data-act="delete"><i class="fas fa-trash"></i> Delete block</button>';
      inspector.innerHTML = html;
    }
    inspector.classList.add("open");
  }

  function select(sel) {
    selected = sel;
    stage.querySelectorAll(".wf-node.selected").forEach(function (el) { el.classList.remove("selected"); });
    if (sel && sel.kind === "node") { var el = nodeEl(sel.id); if (el) el.classList.add("selected"); }
    renderEdges();
    renderInspector();
  }

  // ── Editing ────────────────────────────────────────────────────────
  function addNode(type, at) {
    var from = selected && selected.kind === "node" ? nodeById(selected.id) : null;
    var pos;
    if (at) pos = { x: at.x - NODE_W / 2, y: at.y - 30 };
    else if (from) pos = { x: from.x, y: from.y + 120 };
    else {
      var r = viewport.getBoundingClientRect();
      pos = toCanvas(r.left + r.width / 2 - (NODE_W / 2) * view.k, r.top + r.height / 3);
    }
    // Step down past any block already there.
    var guard = 0;
    while (guard++ < 40 && wf.nodes.some(function (n) { return Math.abs(n.x - pos.x) < 210 && Math.abs(n.y - pos.y) < 90; })) pos.x += 240;
    var n = { id: newId(type + "_"), type: type, title: defaultTitle(type), x: Math.round(pos.x), y: Math.round(pos.y) };
    wf.nodes.push(n);
    if (from && !at) wf.edges.push({ id: newId("e"), from: from.id, to: n.id });
    render();
    select({ kind: "node", id: n.id });
    ensureVisible(n);
    changed();
    var input = inspector.querySelector('[data-field="title"]');
    if (input) { input.focus(); input.select(); }
  }

  function defaultTitle(t) {
    return { trigger: "Start", research: "Research", read: "Read documents", contacts: "Find contacts", app: "App action",
      ai: "AI step", condition: "Check", approval: "Ask for approval", wait: "Wait", output: "Deliver result" }[t];
  }

  function deleteSelected() {
    if (!selected) return;
    if (selected.kind === "node") {
      var id = selected.id;
      wf.nodes = wf.nodes.filter(function (n) { return n.id !== id; });
      wf.edges = wf.edges.filter(function (e) { return e.from !== id && e.to !== id; });
    } else {
      var eid = selected.id;
      wf.edges = wf.edges.filter(function (e) { return e.id !== eid; });
    }
    selected = null;
    render();
    changed();
  }

  function connect(from, to) {
    if (from === to) return;
    if (wf.edges.some(function (e) { return e.from === from && e.to === to; })) return;
    var e = { id: newId("e"), from: from, to: to };
    wf.edges.push(e);
    renderEdges();
    changed();
  }

  inspector.addEventListener("input", function (ev) {
    var f = ev.target.dataset.field;
    if (!f || !selected) return;
    var v = ev.target.value;
    if (selected.kind === "edge") {
      var e = edgeById(selected.id);
      if (!e) return;
      if (v.trim()) e.label = v; else delete e.label;
      renderEdges();
    } else {
      var n = nodeById(selected.id);
      if (!n) return;
      if (f === "type") { n.type = v; if (!APP_TYPES[v]) delete n.app; if (v !== "trigger") delete n.schedule; }
      else if (f === "app") { var a = v.toUpperCase().replace(/[^A-Z0-9_]/g, ""); if (a) n.app = a; else delete n.app; }
      else if (v.trim() || f === "title") n[f] = v; else delete n[f];
      var old = nodeEl(n.id);
      if (old) old.replaceWith(buildNode(n));
      renderEdges();
      if (f === "type") renderInspector();
    }
    changed();
  });

  // ── Persistence ────────────────────────────────────────────────────
  function changed() {
    dirty = true;
    setStatus("Unsaved…");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 600);
  }

  function payload() {
    return {
      base_version: wf.version,
      nodes: wf.nodes.map(function (n) {
        var o = { id: n.id, type: n.type, title: (n.title || "").trim() || defaultTitle(n.type), x: Math.round(n.x), y: Math.round(n.y) };
        if (n.detail) o.detail = n.detail;
        if (n.app) o.app = n.app;
        if (n.schedule) o.schedule = n.schedule;
        return o;
      }),
      edges: wf.edges.map(function (e) { var o = { id: e.id, from: e.from, to: e.to }; if (e.label) o.label = e.label.trim(); return o; }),
    };
  }

  async function save() {
    if (saving) { clearTimeout(saveTimer); saveTimer = setTimeout(save, 300); return; }
    saving = true;
    dirty = false;
    setStatus("Saving…");
    try {
      var res = await fetch("/api/agents/" + agentId + "/workflow", {
        method: "PUT", headers: { "Content-Type": "application/json" }, credentials: "include",
        body: JSON.stringify(payload()),
      });
      var data = await res.json().catch(function () { return {}; });
      if (res.status === 409 && data.workflow) {
        adopt(data.workflow, false);
        toast("The agent changed the workflow while you were editing. Showing its version; your last edit wasn't saved.");
      } else if (!res.ok) {
        dirty = true;
        setStatus("Not saved");
        toast(data.error || "Couldn't save the workflow");
      } else if (data.workflow) {
        wf.version = data.workflow.version;
        if (!dirty) setStatus(statusText());
      }
    } catch (err) {
      dirty = true;
      setStatus("Not saved — offline?");
    } finally {
      saving = false;
    }
  }

  function statusText() {
    if (!wf.version) return "";
    return "Saved · v" + wf.version;
  }

  function adopt(next, flash) {
    var before = {};
    wf.nodes.forEach(function (n) { before[n.id] = JSON.stringify([n.type, n.title, n.detail, n.app, n.schedule]); });
    wf = { version: next.version || 0, nodes: (next.nodes || []).map(function (n) { return Object.assign({}, n); }), edges: (next.edges || []).map(function (e) { return Object.assign({}, e); }) };
    if (selected && !(selected.kind === "node" ? nodeById(selected.id) : edgeById(selected.id))) selected = null;
    render();
    setStatus(statusText());
    if (flash) {
      wf.nodes.forEach(function (n) {
        if (before[n.id] !== JSON.stringify([n.type, n.title, n.detail, n.app, n.schedule])) {
          var el = nodeEl(n.id);
          if (el) el.classList.add("flash");
        }
      });
    }
  }

  // Fetch again when you come back to it (tab shown, window focused, socket back), in case a
  // live update was missed; an unsaved edit of yours is never replaced.
  async function refreshIfChanged() {
    if (!loaded || dirty || drag) return;
    try {
      var res = await fetch("/api/agents/" + agentId + "/workflow", { credentials: "include", cache: "no-store" });
      if (!res.ok) return;
      var data = await res.json();
      enabledToolkits = data.enabled_toolkits || enabledToolkits;
      if (data.workflow && (data.workflow.version || 0) > wf.version && !dirty) { adopt(data.workflow, true); setTimeout(fit, 60); }
    } catch (err) { /* offline: keep what is shown */ }
  }
  function shown() { var p = document.getElementById("workflow"); return !!(p && p.classList.contains("active")); }
  window.addEventListener("focus", function () { if (shown()) refreshIfChanged(); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden && shown()) refreshIfChanged(); });
  document.addEventListener("agent-tab-shown", function (e) { if (e.detail === "workflow") refreshIfChanged(); });

  async function load() {
    try {
      var res = await fetch("/api/agents/" + agentId + "/workflow", { credentials: "include" });
      if (!res.ok) return;
      var data = await res.json();
      enabledToolkits = data.enabled_toolkits || [];
      adopt(data.workflow || {}, false);
      loaded = true;
      requestAnimationFrame(fit);
    } catch (err) { /* keep empty state */ }
  }

  function toast(msg) {
    var t = document.createElement("div");
    t.textContent = msg;
    t.style.cssText = "position:fixed;bottom:1.5rem;right:1.5rem;max-width:360px;background:var(--primary-color);color:#fff;padding:0.625rem 1rem;border-radius:8px;font-size:0.8125rem;z-index:9999;";
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 4000);
  }

  // ── View: fit, zoom, tidy, expand ──────────────────────────────────
  function fit() {
    if (!wf.nodes.length) { view = { x: 30, y: 30, k: 1 }; applyView(); return; }
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    wf.nodes.forEach(function (n) {
      minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + NODE_W); maxY = Math.max(maxY, n.y + nodeHeight(n.id));
    });
    var r = viewport.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var pad = 40;
    var k = Math.min(1.1, (r.width - pad * 2) / (maxX - minX), (r.height - pad * 2) / (maxY - minY));
    // Keep blocks readable: a long chain does not shrink below 0.9, it starts at the top and scrolls.
    var tall = k < 0.9;
    k = Math.max(0.9, k);
    view.k = k;
    view.x = (r.width - (maxX - minX) * k) / 2 - minX * k;
    view.y = tall ? pad - minY * k : (r.height - (maxY - minY) * k) / 2 - minY * k;
    applyView();
  }

  // Pan so a block sits in the visible area (left of the open editor panel).
  function ensureVisible(n) {
    var r = viewport.getBoundingClientRect();
    var right = r.width - (inspector.classList.contains("open") ? inspector.offsetWidth + 20 : 0);
    var sx = n.x * view.k + view.x, sy = n.y * view.k + view.y;
    var w = NODE_W * view.k, h = nodeHeight(n.id) * view.k, pad = 24;
    if (sx + w > right - pad) view.x -= sx + w - (right - pad);
    if (sx < pad) view.x += pad - sx;
    if (sy + h > r.height - pad) view.y -= sy + h - (r.height - pad);
    if (sy < pad) view.y += pad - sy;
    applyView();
  }

  function zoomAt(factor, cx, cy) {
    var r = viewport.getBoundingClientRect();
    if (cx == null) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
    var k = Math.max(0.25, Math.min(2, view.k * factor));
    var px = cx - r.left, py = cy - r.top;
    view.x = px - (px - view.x) * (k / view.k);
    view.y = py - (py - view.y) * (k / view.k);
    view.k = k;
    applyView();
  }

  function tidy() {
    // Same longest-path steps as the server's autoLayout: steps go down, siblings across.
    var indeg = {}, out = {}, layer = {};
    wf.nodes.forEach(function (n) { indeg[n.id] = 0; out[n.id] = []; });
    wf.edges.forEach(function (e) { if (out[e.from] && indeg[e.to] != null) { out[e.from].push(e.to); indeg[e.to]++; } });
    var queue = wf.nodes.filter(function (n) { return indeg[n.id] === 0; }).map(function (n) { return n.id; });
    queue.forEach(function (id) { layer[id] = 0; });
    var rem = Object.assign({}, indeg);
    while (queue.length) {
      var id = queue.shift();
      out[id].forEach(function (to) {
        layer[to] = Math.max(layer[to] || 0, (layer[id] || 0) + 1);
        if (--rem[to] === 0) queue.push(to);
      });
    }
    var lanes = {};
    var sorted = wf.nodes.slice().sort(function (a, b) { return (layer[a.id] || 0) - (layer[b.id] || 0) || a.x - b.x; });
    sorted.forEach(function (n) {
      var step = layer[n.id] || 0;
      var lane = lanes[step] || 0;
      lanes[step] = lane + 1;
      n.x = 40 + lane * 280;
      n.y = 40 + step * 140;
    });
    render();
    fit();
    changed();
  }

  var panel = document.getElementById("artifacts-panel");
  var appContainer = document.querySelector(".app-container");
  var wide = false;
  function openPanel() {
    if (panel && !panel.classList.contains("expanded")) {
      panel.classList.add("expanded");
      if (appContainer) appContainer.classList.add("artifacts-expanded");
    }
  }
  function setWide(on) {
    wide = on;
    var stored = parseInt(localStorage.getItem("agent_panel_width") || "0", 10);
    // Widen as far as possible while leaving the chat ~480px beside it.
    var sidebar = document.getElementById("sidebar");
    var left = sidebar ? Math.max(0, sidebar.getBoundingClientRect().right) : 0;
    var w = on ? Math.max(420, Math.floor(window.innerWidth - left - 480)) : (stored >= 320 ? stored : 350);
    document.documentElement.style.setProperty("--agent-panel-width", w + "px");
    document.documentElement.classList.toggle("wf-wide", on);
    var icon = pane.querySelector('[data-act="expand"] i');
    if (icon) icon.className = "fas " + (on ? "fa-down-left-and-up-right-to-center" : "fa-up-right-and-down-left-from-center");
    setTimeout(fit, 260);
  }

  function runInChat() {
    var input = document.getElementById("chat-input");
    var form = document.getElementById("chat-form");
    if (!input || !form) return;
    input.value = "Run the workflow now, step by step.";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
  }

  // ── Toolbar ────────────────────────────────────────────────────────
  pane.addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-act]");
    if (!btn) return;
    var act = btn.dataset.act;
    if (act === "add") { palette.classList.toggle("open"); ev.stopPropagation(); }
    else if (act === "tidy") tidy();
    else if (act === "fit") fit();
    else if (act === "zoom-in") zoomAt(1.2);
    else if (act === "zoom-out") zoomAt(1 / 1.2);
    else if (act === "expand") {
      if (typeof window.setAgentPanelFull === "function") { window.setAgentPanelFull(!window.isAgentPanelFull()); setTimeout(fit, 260); }
      else { openPanel(); setWide(!wide); }
    }
    else if (act === "run") runInChat();
    else if (act === "close") select(null);
    else if (act === "delete") deleteSelected();
    else if (act === "template") {
      wf.nodes = SDR_TEMPLATE.nodes.map(function (n) { return Object.assign({ x: 0, y: 0 }, n); });
      wf.edges = SDR_TEMPLATE.edges.map(function (e, i) { return Object.assign({ id: "e" + (i + 1) }, e); });
      render();
      tidy();
    }
  });
  document.addEventListener("click", function (ev) {
    if (!ev.target.closest(".wf-add")) palette.classList.remove("open");
  });

  // ── Pointer: drag nodes, connect ports, pan ────────────────────────
  var drag = null;

  viewport.addEventListener("mousedown", function (ev) {
    if (ev.button !== 0) return;
    if (ev.target.closest(".wf-inspector, .wf-zoom, .wf-empty .wf-btn")) return;
    var port = ev.target.closest(".wf-port.out");
    var nodeDiv = ev.target.closest(".wf-node");
    var edgeHit = ev.target.closest("[data-edge]");
    var p = toCanvas(ev.clientX, ev.clientY);
    if (port && nodeDiv) {
      drag = { kind: "connect", from: nodeDiv.dataset.id };
      viewport.classList.add("wf-connecting");
    } else if (nodeDiv) {
      var n = nodeById(nodeDiv.dataset.id);
      drag = { kind: "node", id: n.id, el: nodeDiv, dx: p.x - n.x, dy: p.y - n.y, moved: false };
    } else if (edgeHit) {
      select({ kind: "edge", id: edgeHit.dataset.edge });
      return;
    } else {
      drag = { kind: "pan", sx: ev.clientX, sy: ev.clientY, vx: view.x, vy: view.y, moved: false };
      viewport.classList.add("panning");
    }
    viewport.focus({ preventScroll: true });
    ev.preventDefault();
  });

  document.addEventListener("mousemove", function (ev) {
    if (!drag) return;
    if (drag.kind === "pan") {
      view.x = drag.vx + ev.clientX - drag.sx;
      view.y = drag.vy + ev.clientY - drag.sy;
      if (Math.abs(ev.clientX - drag.sx) + Math.abs(ev.clientY - drag.sy) > 3) drag.moved = true;
      applyView();
    } else if (drag.kind === "node") {
      var p = toCanvas(ev.clientX, ev.clientY);
      var n = nodeById(drag.id);
      if (!n) return;
      var nx = Math.round(p.x - drag.dx), ny = Math.round(p.y - drag.dy);
      if (!drag.moved && Math.abs(nx - n.x) + Math.abs(ny - n.y) < 3) return;
      drag.moved = true;
      drag.el.classList.add("dragging");
      n.x = nx; n.y = ny;
      drag.el.style.left = nx + "px";
      drag.el.style.top = ny + "px";
      renderEdges();
    } else if (drag.kind === "connect") {
      var a = nodeById(drag.from);
      var q = toCanvas(ev.clientX, ev.clientY);
      var temp = document.getElementById("wf-temp");
      if (a && temp) {
        temp.style.display = "";
        var o = outPoint(a);
        temp.setAttribute("d", edgePath(o.x, o.y, q.x, q.y));
      }
    }
  });

  document.addEventListener("mouseup", function (ev) {
    if (!drag) return;
    var d = drag;
    drag = null;
    viewport.classList.remove("panning", "wf-connecting");
    if (d.kind === "pan") { if (!d.moved) select(null); }
    else if (d.kind === "node") {
      d.el.classList.remove("dragging");
      if (d.moved) changed(); else select({ kind: "node", id: d.id });
    } else if (d.kind === "connect") {
      var temp = document.getElementById("wf-temp");
      if (temp) temp.style.display = "none";
      var target = document.elementFromPoint(ev.clientX, ev.clientY);
      var targetNode = target && target.closest && target.closest(".wf-node");
      if (targetNode) connect(d.from, targetNode.dataset.id);
    }
  });

  viewport.addEventListener("wheel", function (ev) {
    if (ev.target.closest(".wf-inspector")) return;
    ev.preventDefault();
    if (ev.ctrlKey || ev.metaKey) zoomAt(Math.exp(-ev.deltaY * 0.01), ev.clientX, ev.clientY);
    else { view.x -= ev.deltaX; view.y -= ev.deltaY; applyView(); }
  }, { passive: false });

  viewport.addEventListener("keydown", function (ev) {
    if (ev.target.closest("input, textarea, select")) return;
    if ((ev.key === "Delete" || ev.key === "Backspace") && selected) { deleteSelected(); ev.preventDefault(); }
    else if (ev.key === "Escape") select(null);
  });

  // Drag a block type from the palette onto the canvas.
  viewport.addEventListener("dragover", function (ev) {
    if (Array.prototype.indexOf.call(ev.dataTransfer.types, "application/x-wf-type") === -1) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "copy";
    viewport.classList.add("drop-target");
  });
  viewport.addEventListener("dragleave", function () { viewport.classList.remove("drop-target"); });
  viewport.addEventListener("drop", function (ev) {
    viewport.classList.remove("drop-target");
    var t = ev.dataTransfer.getData("application/x-wf-type");
    if (!t || !TYPES[t]) return;
    ev.preventDefault();
    addNode(t, toCanvas(ev.clientX, ev.clientY));
  });

  // ── Live updates from the agent (chat) ─────────────────────────────
  var prevHandler = window.__handleAgentWsMessage__;
  window.__handleAgentWsMessage__ = function (data) {
    if (data && data.type === "agent_workflow_updated" && data.agent_id === agentId && data.workflow) {
      if ((data.workflow.version || 0) > wf.version) {
        var first = wf.nodes.length === 0;
        clearTimeout(saveTimer);
        dirty = false;
        adopt(data.workflow, data.source === "agent");
        if (data.source === "agent") {
          if (first) {
            openPanel();
            if (typeof window.switchTab === "function") window.switchTab("workflow");
          }
          setTimeout(fit, 60);
        }
      }
      return;
    }
    if (typeof prevHandler === "function") prevHandler(data);
  };

  // Refit when the tab becomes visible (the pane has no size while hidden).
  var prevSwitch = window.switchTab;
  window.switchTab = function (name) {
    if (typeof prevSwitch === "function") prevSwitch(name);
    if (name === "workflow") { if (!loaded) load(); else setTimeout(fit, 30); }
  };
  if (window.ResizeObserver) {
    var lastW = 0;
    new ResizeObserver(function (entries) {
      var w = entries[0].contentRect.width;
      if (w && !lastW && wf.nodes.length) fit();
      lastW = w;
    }).observe(viewport);
  }

  applyView();
  load();
})();
