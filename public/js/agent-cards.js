// Agents tab cards (project-list.tsx): the ⋯ menu, opening in a new window, and deleting an agent.
(function () {
  var grid = document.querySelector(".agent-cards");
  if (!grid) return;

  function closeAll(except) {
    grid.querySelectorAll(".agent-card-pop").forEach(function (pop) {
      if (pop === except) return;
      pop.hidden = true;
      var btn = pop.parentNode.querySelector(".agent-card-more");
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
  }

  grid.addEventListener("click", async function (e) {
    var more = e.target.closest(".agent-card-more");
    if (more) {
      e.preventDefault();
      var pop = more.parentNode.querySelector(".agent-card-pop");
      var open = pop.hidden;
      closeAll(pop);
      pop.hidden = !open;
      more.setAttribute("aria-expanded", String(open));
      return;
    }
    var item = e.target.closest("[data-card-action]");
    if (!item) return;
    e.preventDefault();
    var card = item.closest(".agent-card");
    var id = card.getAttribute("data-agent-id");
    var name = card.querySelector("h3").textContent;
    closeAll();
    if (item.getAttribute("data-card-action") === "window") {
      window.open("/agents/" + encodeURIComponent(id), "lfg-agent-" + id, "width=1280,height=860");
      return;
    }
    if (!confirm("Delete \u201c" + name + "\u201d?\n\nIts chat, workflow, schedules, runs, dashboard and saved keys are deleted too. This can't be undone.")) return;
    card.classList.add("deleting");
    try {
      var res = await fetch("/api/agents/" + encodeURIComponent(id), { method: "DELETE", credentials: "same-origin" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      card.remove();
      document.querySelectorAll('a[href="/projects?tab=agents"] span').forEach(function (count) {
        if (/^\d+$/.test(count.textContent.trim())) count.textContent = String(Math.max(0, parseInt(count.textContent, 10) - 1));
      });
    } catch (err) {
      card.classList.remove("deleting");
      alert("Could not delete the agent. Please try again.");
    }
  });
  document.addEventListener("click", function (e) { if (!e.target.closest(".agent-card-menu")) closeAll(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeAll(); });
})();
