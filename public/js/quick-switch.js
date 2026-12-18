// Sidebar switcher between project chats and Agents (components/quick-switch.tsx).
// A trigger [data-qs="agents"|"projects"] opens a list fetched on first use; each row
// links straight to the agent or the project's chat, and can open in a new window.
(function () {
  var cache = {};
  var popover = null;
  var openFor = null;

  var KINDS = {
    agents: {
      title: "Agents",
      url: "/api/agent-switcher",
      items: function (data) { return (data.agents || []).map(function (a) { return { href: "/agents/" + encodeURIComponent(a.id), name: a.name || "Untitled agent", meta: a.status }; }); },
      all: { href: "/projects?tab=agents", label: "All agents" },
      fresh: { label: "New agent" },
      empty: "No agents yet.",
      windowName: "lfg-agents",
    },
    projects: {
      title: "Projects",
      url: "/api/project-switcher",
      items: function (data) { return (data.projects || []).map(function (p) { return { href: "/chat/project/" + encodeURIComponent(p.id), name: p.name || "Untitled project", meta: p.unread ? p.unread + " new" : "" }; }); },
      all: { href: "/projects", label: "All projects" },
      empty: "No projects yet.",
      windowName: "lfg-projects",
    },
  };

  function esc(s) { var d = document.createElement("div"); d.textContent = String(s == null ? "" : s); return d.innerHTML; }

  function openWindow(href, name) {
    // LFG Desktop opens this as a second app window; a browser opens a separate window.
    var w = window.open(href, name, "width=1280,height=860");
    if (w) w.focus(); else location.href = href;
  }

  function close() {
    if (popover) popover.remove();
    popover = null;
    if (openFor) openFor.setAttribute("aria-expanded", "false");
    openFor = null;
  }

  function place(trigger) {
    var r = trigger.getBoundingClientRect();
    var top = Math.min(r.top, window.innerHeight - popover.offsetHeight - 12);
    popover.style.top = Math.max(12, top) + "px";
    popover.style.left = (r.right + 8) + "px";
  }

  function render(kind, rows, filter) {
    var k = KINDS[kind];
    var list = popover.querySelector(".qs-list");
    var shown = rows.filter(function (r) { return !filter || r.name.toLowerCase().indexOf(filter) !== -1; });
    var here = location.pathname;
    list.innerHTML = shown.length ? shown.map(function (r) {
      var current = here === r.href || here.indexOf(r.href + "/") === 0;
      return '<div class="qs-row' + (current ? " current" : "") + '">' +
        '<a class="qs-link" href="' + esc(r.href) + '"><span class="qs-name">' + esc(r.name) + "</span>" + (r.meta ? '<span class="qs-meta">' + esc(r.meta) + "</span>" : "") + "</a>" +
        '<button type="button" class="qs-window" data-href="' + esc(r.href) + '" title="Open in a new window" aria-label="Open ' + esc(r.name) + ' in a new window"><i class="fas fa-up-right-from-square" aria-hidden="true"></i></button>' +
        "</div>";
    }).join("") : '<p class="qs-empty">' + esc(filter ? "Nothing matches." : k.empty) + "</p>";
    place(openFor);
  }

  async function open(trigger) {
    var kind = trigger.getAttribute("data-qs");
    var k = KINDS[kind];
    if (!k) return;
    close();
    openFor = trigger;
    trigger.setAttribute("aria-expanded", "true");
    popover = document.createElement("div");
    popover.className = "qs-popover";
    popover.setAttribute("role", "dialog");
    popover.setAttribute("aria-label", k.title);
    popover.innerHTML =
      '<div class="qs-head"><span>' + esc(k.title) + '</span>' +
      '<button type="button" class="qs-head-window" title="Open ' + esc(k.title) + ' in a new window"><i class="fas fa-window-restore" aria-hidden="true"></i> New window</button></div>' +
      '<input class="qs-search" type="search" placeholder="Search ' + esc(k.title.toLowerCase()) + '" aria-label="Search ' + esc(k.title.toLowerCase()) + '">' +
      '<div class="qs-list"><p class="qs-empty">Loading…</p></div>' +
      '<div class="qs-foot"><a href="' + esc(k.all.href) + '">' + esc(k.all.label) + "</a>" + (k.fresh ? '<button type="button" class="qs-new"><i class="fas fa-plus" aria-hidden="true"></i> ' + esc(k.fresh.label) + "</button>" : "") + "</div>";
    document.body.appendChild(popover);
    place(trigger);

    popover.querySelector(".qs-head-window").addEventListener("click", function () { close(); openWindow(k.all.href, k.windowName); });
    var newBtn = popover.querySelector(".qs-new");
    if (newBtn) newBtn.addEventListener("click", async function () {
      newBtn.disabled = true;
      try {
        var res = await fetch("/api/agents", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        var data = await res.json().catch(function () { return {}; });
        if (res.ok && data.agent) { location.href = "/agents/" + encodeURIComponent(data.agent.agentId); return; }
        alert(data.error || "Could not create an agent.");
      } catch (err) { alert("Network error: " + err.message); }
      newBtn.disabled = false;
    });
    popover.addEventListener("click", function (e) {
      var btn = e.target.closest(".qs-window");
      if (btn) { e.preventDefault(); close(); openWindow(btn.getAttribute("data-href"), k.windowName); }
    });

    var rows = cache[kind];
    if (!rows) {
      try {
        var res = await fetch(k.url, { credentials: "same-origin", cache: "no-store" });
        rows = cache[kind] = k.items(await res.json());
      } catch (_) {
        rows = [];
      }
    }
    if (openFor !== trigger) return;
    var search = popover.querySelector(".qs-search");
    search.hidden = rows.length < 7;
    search.addEventListener("input", function () { render(kind, rows, search.value.trim().toLowerCase()); });
    render(kind, rows, "");
    if (!search.hidden) search.focus();
  }

  document.addEventListener("click", function (e) {
    var trigger = e.target.closest && e.target.closest(".qs-trigger");
    if (trigger) { e.preventDefault(); if (openFor === trigger) close(); else open(trigger); return; }
    if (popover && !popover.contains(e.target)) close();
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
  window.addEventListener("resize", close);
})();
