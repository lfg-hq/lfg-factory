// Steps of a run, shown on the workflow canvas: a chat run is created by its first step and
// finishes at the last block; a scheduled run keeps its own id; unknown blocks are refused.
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
  INSERT INTO agent(id, agent_id, user_id, name, workflow) VALUES ('row1', 'sdr', 'u1', 'Lead Finder', '{"version":1,"updatedAt":"2026-12-18T00:00:00Z","updatedBy":"agent","nodes":[{"id":"t","type":"trigger","title":"Daily 9am","x":0,"y":0},{"id":"p","type":"ai","title":"Pick 5 companies","x":0,"y":140},{"id":"s","type":"output","title":"Daily brief","x":0,"y":280}],"edges":[{"id":"e1","from":"t","to":"p"},{"id":"e2","from":"p","to":"s"}]}');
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

const steps = await import("../src/services/agent-run-steps.ts");
const runRow = (id: string) => sqlite.query("SELECT trigger_type, status, output_summary FROM agent_task_run WHERE id = ?").get(id) as any;

test("the first step from the chat starts a run; the last block finishes it", async () => {
  const a = await steps.reportStep({ agentRowId: "row1", stepId: "t", status: "done", note: "Started" });
  if ("error" in a) throw new Error(a.error);
  expect(runRow(a.runId)).toMatchObject({ trigger_type: "chat", status: "running" });

  const b = await steps.reportStep({ agentRowId: "row1", stepId: "p", status: "running" });
  if ("error" in b) throw new Error(b.error);
  expect(b.runId).toBe(a.runId);
  const b2 = await steps.reportStep({ agentRowId: "row1", stepId: "p", status: "done", note: "Picked 5", output: "Acme, Bolt, Corp, Dyn, Eon" });
  if ("error" in b2) throw new Error(b2.error);
  expect(b2.step.startedAt).toBe(b.step.startedAt);
  expect(b2.finished).toBe(false);

  const c = await steps.reportStep({ agentRowId: "row1", stepId: "s", status: "done", note: "Brief sent" });
  if ("error" in c) throw new Error(c.error);
  expect(c.finished).toBe(true);
  expect(runRow(a.runId)).toMatchObject({ status: "success", output_summary: "Started · Picked 5 · Brief sent" });

  const trace = await steps.runTrace("sdr", "u1");
  expect(trace!.run!.id).toBe(a.runId);
  expect(trace!.order).toEqual(["t", "p", "s"]);
  expect(trace!.steps.p).toMatchObject({ status: "done", output: "Acme, Bolt, Corp, Dyn, Eon" });
  expect(await steps.runTrace("sdr", "u2")).toBeNull();

  // The next step starts a new run.
  const d = await steps.reportStep({ agentRowId: "row1", stepId: "t", status: "running" });
  if ("error" in d) throw new Error(d.error);
  expect(d.runId).not.toBe(a.runId);
  const e = await steps.reportStep({ agentRowId: "row1", stepId: "p", status: "failed", note: "Pipeline file missing", finish: "error" });
  if ("error" in e) throw new Error(e.error);
  expect(runRow(d.runId).status).toBe("error");
});

test("a scheduled run keeps its own id and is not finished by a step", async () => {
  sqlite.exec("INSERT INTO agent_task_run(id, agent_id, trigger_type, status, started_at) VALUES ('sched1', 'row1', 'cron', 'running', unixepoch())");
  const r = await steps.reportStep({ agentRowId: "row1", runId: "sched1", stepId: "s", status: "done" });
  if ("error" in r) throw new Error(r.error);
  expect(r).toMatchObject({ runId: "sched1", finished: false });
  expect(runRow("sched1").status).toBe("running");
  expect(steps.runsWithSteps(JSON.parse((sqlite.query("SELECT state FROM agent WHERE id='row1'").get() as any).state)).has("sched1")).toBe(true);
});

test("an unknown block is refused with the real ids", async () => {
  const r = await steps.reportStep({ agentRowId: "row1", stepId: "nope", status: "done" });
  expect("error" in r && r.error).toContain("t (Daily 9am)");
});
