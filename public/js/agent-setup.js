// Agents tab: connect ChatGPT without leaving the page, or pick the agent on this computer
// (templates/components/agent-setup.tsx). Sign-in is the same device flow as Settings.
(function () {
  var connect = document.getElementById("agent-openai-connect");
  var status = document.getElementById("agent-openai-status");
  var flow = document.getElementById("agent-openai-flow");
  var code = document.getElementById("agent-openai-code");
  var timer = null;

  function stop(message) {
    clearTimeout(timer);
    flow.hidden = true;
    connect.hidden = false;
    connect.disabled = false;
    connect.textContent = "Try again";
    status.textContent = message;
    status.classList.add("error");
  }

  async function poll() {
    try {
      var res = await fetch("/api/v1/openai-codex-auth/status", { credentials: "same-origin" });
      var data = await res.json();
      if (data.authenticated) {
        status.textContent = "Connected.";
        location.reload();
        return;
      }
      if (res.ok && !data.pending) return stop(data.error || "The sign-in expired before it finished.");
    } catch (_) { /* a dropped request: keep waiting */ }
    timer = setTimeout(poll, 2500);
  }

  if (connect) connect.addEventListener("click", async function () {
    connect.disabled = true;
    status.classList.remove("error");
    status.textContent = "Getting your sign-in code. This can take a minute.";
    try {
      var res = await fetch("/api/v1/openai-codex-auth/start", { method: "POST", credentials: "same-origin" });
      var data = await res.json();
      if (data.status === "already_authenticated") return location.reload();
      if (data.status !== "pending" || !data.userCode || !data.verificationUri) return stop(data.error || "Couldn't start the ChatGPT sign-in.");
      code.textContent = data.userCode;
      document.getElementById("agent-openai-link").href = data.verificationUri;
      connect.hidden = true;
      flow.hidden = false;
      status.textContent = "Waiting for you to finish signing in…";
      timer = setTimeout(poll, 2500);
    } catch (_) {
      stop("Couldn't reach LFG. Check your connection.");
    }
  });

  if (code) code.addEventListener("click", function () {
    navigator.clipboard.writeText(code.textContent).then(function () {
      status.textContent = "Code copied. Waiting for you to finish signing in…";
    }).catch(function () {});
  });

  document.querySelectorAll("[data-use-agent]").forEach(function (button) {
    button.addEventListener("click", async function () {
      button.disabled = true;
      try {
        var res = await fetch("/api/runner/settings", {
          method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ agent: button.dataset.useAgent }),
        });
        if (!res.ok) throw new Error();
        location.reload();
      } catch (_) {
        button.disabled = false;
        alert("Couldn't switch the agent. Please try again.");
      }
    });
  });
})();
