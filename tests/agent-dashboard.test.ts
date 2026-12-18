// An Agent's Dashboard: results it saves (updated in place by key), its status line and what
// it waits on, the snapshot in its prompt, and the dashboard and CSV endpoints.
import { test, expect, mock } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";

const sqlite = new Database(":memory:");
sqlite.exec(`
  CREATE TABLE agent(id TEXT PRIMARY KEY, agent_id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, name TEXT NOT NULL DEFAULT 'New Agent',
    personality TEXT, instructions TEXT, status TEXT NOT NULL DEFAULT 'idle', sandbox_id TEXT, conversation_id TEXT, composio_toolkits TEXT,
    memory_content TEXT, memory_last_synced_at INTEGER, sandbox_url TEXT, cli_session_id TEXT, state TEXT, workflow TEXT, webhook_token TEXT,
    current_run_id TEXT, auto_stop_after_idle_ms INTEGER, last_activity_at INTEGER, run_timeout_ms INTEGER, metadata TEXT,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()), updated_at INTEGER NOT NULL DEFAULT (unixepoch()));
  INSERT INTO agent(id, agent_id, user_id, name) VALUES ('row1', 'sdr', 'u1', 'Lead Finder');
  CREATE TABLE agent_schedule(id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, name TEXT, cron_expression TEXT NOT NULL, command TEXT,
    enabled INTEGER NOT NULL DEFAULT 1, max_retries INTEGER, timezone TEXT, last_run_at INTEGER, next_run_at INTEGER,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()), updated_at INTEGER NOT NULL DEFAULT (unixepoch()));
  INSERT INTO agent_schedule(id, agent_id, name, cron_expression, next_run_at) VALUES ('s1', 'row1', 'Weekdays 9am', '0 9 * * 1-5', unixepoch() + 3600);
  CREATE TABLE agent_task_run(id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, schedule_id TEXT, trigger_type TEXT NOT NULL, status TEXT NOT NULL,
    queued INTEGER, prompt TEXT NOT NULL DEFAULT '', trigger_payload TEXT, started_at INTEGER, finished_at INTEGER, exit_code INTEGER,
    output_summary TEXT, error_message TEXT, retry_count INTEGER NOT NULL DEFAULT 0, parent_run_id TEXT, timeout_at INTEGER,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()));
  INSERT INTO agent_task_run(id, agent_id, trigger_type, status, started_at, finished_at, output_summary) VALUES ('r1', 'row1', 'cron', 'success', unixepoch() - 600, unixepoch() - 540, 'Found 5 leads');
`);
mock.module("../src/config/db.ts", () => ({ db: drizzle(sqlite) }));
mock.module("../src/auth/middleware.ts", () => ({ requireAuth: async (c: any, next: any) => { c.set("user", { id: "u1", name: "Priya" }); await next(); } }));

const dash = await import("../src/services/agent-dashboard.ts");

test("saveResults adds rows, then updates the same key in place", async () => {
  const first = await dash.saveResults("row1", { dataset: "Leads", title: "Fintech leads", rows: [
    { name: "Ana Ruiz", email: "ana@acme.test", status: "found", source: "https://acme.test/team" },
    { name: "Ben Ode", email: "ben@bolt.test", status: "found" },
  ] });
  expect(first).toMatchObject({ dataset: "leads", added: 2, updated: 0, total: 2, keyField: "email" });

  const second = await dash.saveResults("row1", { dataset: "leads", rows: [
    { email: "ana@acme.test", status: "verified" },
    { name: "Cy Lam", email: "cy@corp.test", status: "found", role: "COO" },
  ] });
  expect(second).toMatchObject({ added: 1, updated: 1, total: 3 });

  const data = await dash.buildDashboard("sdr", "u1");
  const leads = data!.datasets.find((d) => d.id === "leads")!;
  expect(leads.title).toBe("Fintech leads");
  expect(leads.columns).toEqual(["name", "email", "status", "source", "role"]);
  expect(leads.rows.find((r) => r.email === "ana@acme.test")).toMatchObject({ name: "Ana Ruiz", status: "verified", source: "https://acme.test/team" });
});

test("updateDashboard sets the summary, numbers and what the agent waits on", async () => {
  await dash.updateDashboard("row1", { summary: "3 leads found, 1 verified.", metrics: [{ label: "Leads", value: 3 }], waitingOn: [{ title: "Connect Hunter", detail: "To verify 2 emails" }], note: "Verified 1 email" });
  let data = await dash.buildDashboard("sdr", "u1");
  expect(data).toMatchObject({ summary: "3 leads found, 1 verified.", metrics: [{ label: "Leads", value: "3" }], waitingOn: [{ title: "Connect Hunter", detail: "To verify 2 emails" }] });
  const since = data!.waitingOn[0]!.since;
  expect(data!.log[0]!.text).toBe("Verified 1 email");
  expect(data!.nextRun).toMatchObject({ name: "Weekdays 9am", cron: "0 9 * * 1-5" });
  expect(data!.runs[0]).toMatchObject({ trigger: "cron", status: "success", summary: "Found 5 leads" });

  // The same item keeps its "since"; an empty list clears it; other fields stay.
  await dash.updateDashboard("row1", { waitingOn: [{ title: "Connect Hunter" }] });
  expect((await dash.buildDashboard("sdr", "u1"))!.waitingOn[0]!.since).toBe(since);
  await dash.updateDashboard("row1", { waitingOn: [] });
  data = await dash.buildDashboard("sdr", "u1");
  expect(data!.waitingOn).toEqual([]);
  expect(data!.summary).toBe("3 leads found, 1 verified.");

  // Someone else's agent: nothing.
  expect(await dash.buildDashboard("sdr", "u2")).toBeNull();
});

test("the prompt snapshot lists each table with its row count and statuses", async () => {
  const [row] = sqlite.query("SELECT state FROM agent WHERE id = 'row1'").all() as any[];
  const text = dash.dashboardContext(JSON.parse(row.state));
  expect(text).toContain('Dataset "leads" (Fintech leads): 3 rows');
  expect(text).toContain("keyed by email");
  expect(text).toContain("2 found");
  expect(text).toContain("1 verified");
  expect(dash.dashboardContext({})).toBe("");
});

test("arrangeDashboard puts tables on tabs, picks columns, renames and removes", async () => {
  await dash.saveResults("row1", { dataset: "UAE companies", rows: [{ name: "Amber", domain: "amber.test", size: "$20M", status: "picked" }] });
  const r = await dash.arrangeDashboard("row1", {
    tabs: [{ title: "Companies", datasets: ["UAE companies"] }],
    tables: [{ dataset: "Fintech leads", title: "Outreach", columns: ["name", "status", "email", "nope"] }],
  });
  expect(r.tabs).toEqual([{ title: "Overview", tables: ["leads"] }, { title: "Companies", tables: ["uae_companies"] }]);
  expect(r.notes).toEqual(["leads: no column nope (columns: name, email, status, source, role)"]);
  let data = await dash.buildDashboard("sdr", "u1");
  expect(data!.tabs).toEqual([{ id: "companies", title: "Companies", datasets: ["uae_companies"] }]);
  expect(data!.datasets.find((d) => d.id === "leads")).toMatchObject({ title: "Outreach", shownColumns: ["name", "status", "email"] });
  const [row] = sqlite.query("SELECT state FROM agent WHERE id = 'row1'").all() as any[];
  expect(dash.dashboardContext(JSON.parse(row.state))).toContain('on the "Companies" tab');

  await expect(dash.arrangeDashboard("row1", { tabs: [{ title: "X", datasets: ["missing"] }] })).rejects.toThrow("No table \"missing\"");
  await dash.arrangeDashboard("row1", { removeTables: ["uae_companies"], tables: [{ dataset: "leads", columns: [] }] });
  data = await dash.buildDashboard("sdr", "u1");
  expect(data!.datasets.map((d) => d.id)).toEqual(["leads"]);
  expect(data!.tabs).toEqual([{ id: "companies", title: "Companies", datasets: [] }]);
  expect(data!.datasets[0]!.shownColumns).toBeUndefined();
  await dash.arrangeDashboard("row1", { tabs: [] });
  expect((await dash.buildDashboard("sdr", "u1"))!.tabs).toEqual([]);
});

test("the API serves the dashboard and a spreadsheet-safe CSV", async () => {
  const { default: api } = await import("../src/routes/api/agents.ts");
  const res = await api.request("/sdr/dashboard");
  expect(res.status).toBe(200);
  expect((await res.json()).datasets[0].rows.length).toBe(3);

  await dash.saveResults("row1", { dataset: "leads", rows: [{ email: "eve@x.test", name: "=HYPERLINK(\"bad\")", status: "found, maybe" }] });
  const csv = await api.request("/sdr/dashboard/datasets/leads/csv");
  expect(csv.headers.get("content-type")).toContain("text/csv");
  const body = await csv.text();
  expect(body.split("\r\n")[0]).toBe("name,email,status,source,role");
  expect(body).toContain(`"'=HYPERLINK(""bad"")",eve@x.test,"found, maybe",,`);

  expect((await api.request("/sdr/dashboard/datasets/leads", { method: "DELETE" })).status).toBe(200);
  expect((await (await api.request("/sdr/dashboard")).json()).datasets).toEqual([]);
  expect((await api.request("/nope/dashboard")).status).toBe(404);
});
