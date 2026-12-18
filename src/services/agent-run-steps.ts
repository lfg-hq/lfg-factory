/**
 * Steps of a run, for showing a run on the workflow canvas (agent-workflow.js), n8n style:
 * which block the agent is on, which are done, failed or skipped, and what each produced.
 *
 * The agent reports each block with the reportStep tool as it works. A scheduled, webhook or
 * run-now run already has an agent_task_run row (agent-runner.ts passes its id). From the chat
 * there is none, so the first reportStep of a chat run creates one (trigger "chat") and the run
 * finishes when the agent says so or reaches a last block; the timeout sweeper closes one the
 * agent abandons. Steps are stored in agents.state.runSteps[runId] (no schema change), last 20 runs.
 */
import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "../config/db.ts";
import { agents, agentTaskRuns } from "../db/schema/agents.ts";
import { createRun, finishRun, markRunStarted } from "./agent-runs.ts";
import { readWorkflow } from "./agent-workflow.ts";

export type StepStatus = "running" | "done" | "failed" | "skipped" | "waiting";
export interface RunStep { status: StepStatus; note?: string; output?: string; at: string; startedAt?: string }
export interface RunTrace { steps: Record<string, RunStep>; order: string[]; updatedAt: string }

const KEEP_RUNS = 20;
const MAX_NOTE = 300;
const MAX_OUTPUT = 4000;
/** A chat run with no step reported for this long is not continued; the next step starts a new run. */
const CHAT_RUN_IDLE_MS = 30 * 60_000;

export function readTraces(state: unknown): Record<string, RunTrace> {
  const t = state && typeof state === "object" ? (state as Record<string, unknown>).runSteps : null;
  return t && typeof t === "object" ? (t as Record<string, RunTrace>) : {};
}

async function findOpenChatRun(agentRowId: string): Promise<string | null> {
  const since = new Date(Date.now() - CHAT_RUN_IDLE_MS);
  const [row] = await db
    .select({ id: agentTaskRuns.id })
    .from(agentTaskRuns)
    .where(and(eq(agentTaskRuns.agentId, agentRowId), eq(agentTaskRuns.triggerType, "chat"), eq(agentTaskRuns.status, "running"), gt(agentTaskRuns.startedAt, since)))
    .orderBy(desc(agentTaskRuns.startedAt))
    .limit(1);
  return row?.id ?? null;
}

export async function reportStep(input: {
  agentRowId: string;
  /** The run this turn belongs to (scheduled, webhook, run-now); absent in the chat. */
  runId?: string | null;
  stepId: string;
  status: StepStatus;
  note?: string;
  output?: string;
  /** End the run: the agent finished the workflow, or stopped on an error. Chat runs only. */
  finish?: "success" | "error";
}): Promise<{ runId: string; step: RunStep; stepTitle: string; finished: boolean } | { error: string }> {
  const [agent] = await db.select({ state: agents.state, workflow: agents.workflow }).from(agents).where(eq(agents.id, input.agentRowId)).limit(1);
  if (!agent) return { error: "Agent not found" };
  const wf = readWorkflow(agent.workflow);
  const node = wf.nodes.find((n) => n.id === input.stepId);
  if (!node) return { error: `No block with id "${input.stepId}". Block ids: ${wf.nodes.map((n) => `${n.id} (${n.title})`).join(", ") || "none, the workflow is empty"}.` };

  let runId = input.runId ?? null;
  const fromChat = !runId;
  if (!runId) runId = await findOpenChatRun(input.agentRowId);
  if (!runId) {
    const run = await createRun({ agentRowId: input.agentRowId, triggerType: "chat", prompt: "Workflow run from the chat" });
    await markRunStarted(run.id);
    runId = run.id;
  }

  const now = new Date().toISOString();
  const state = agent.state && typeof agent.state === "object" ? { ...(agent.state as Record<string, unknown>) } : {};
  const traces = { ...readTraces(state) };
  const trace: RunTrace = traces[runId] ? { steps: { ...traces[runId]!.steps }, order: [...traces[runId]!.order], updatedAt: now } : { steps: {}, order: [], updatedAt: now };
  const prev = trace.steps[input.stepId];
  const step: RunStep = {
    status: input.status,
    at: now,
    startedAt: prev?.startedAt ?? now,
    ...(input.note ? { note: input.note.slice(0, MAX_NOTE) } : prev?.note ? { note: prev.note } : {}),
    ...(input.output ? { output: input.output.slice(0, MAX_OUTPUT) } : prev?.output ? { output: prev.output } : {}),
  };
  trace.steps[input.stepId] = step;
  if (!trace.order.includes(input.stepId)) trace.order.push(input.stepId);
  traces[runId] = trace;
  // Keep the newest runs only.
  const ids = Object.keys(traces).sort((a, b) => (traces[b]!.updatedAt > traces[a]!.updatedAt ? 1 : -1));
  for (const id of ids.slice(KEEP_RUNS)) delete traces[id];
  await db.update(agents).set({ state: { ...state, runSteps: traces } as any, lastActivityAt: new Date() }).where(eq(agents.id, input.agentRowId));

  // A chat run ends when the agent says so, or when a last block (nothing after it) is done.
  let finished = false;
  if (fromChat) {
    const last = !wf.edges.some((e) => e.from === input.stepId);
    const outcome = input.finish ?? (input.status === "failed" ? null : last && input.status === "done" ? "success" : null);
    if (outcome) {
      const failed = Object.values(trace.steps).some((s) => s.status === "failed");
      const status = outcome === "error" || failed ? "error" : "success";
      const summary = trace.order.map((id) => trace.steps[id]?.note).filter(Boolean).slice(-3).join(" · ");
      await finishRun(runId, { status, outputSummary: summary || null, errorMessage: status === "error" ? (step.note ?? "A step failed") : null });
      finished = true;
    }
  }
  return { runId, step, stepTitle: node.title, finished };
}

/** Steps of one run, or of the newest run that has any. */
export async function runTrace(agentId: string, userId: string, runId?: string | null) {
  const [agent] = await db.select({ id: agents.id, state: agents.state }).from(agents).where(and(eq(agents.agentId, agentId), eq(agents.userId, userId))).limit(1);
  if (!agent) return null;
  const traces = readTraces(agent.state);
  let id = runId ?? null;
  if (!id) id = Object.keys(traces).sort((a, b) => (traces[b]!.updatedAt > traces[a]!.updatedAt ? 1 : -1))[0] ?? null;
  if (!id) return { run: null, steps: {}, order: [] };
  const [run] = await db.select().from(agentTaskRuns).where(and(eq(agentTaskRuns.id, id), eq(agentTaskRuns.agentId, agent.id))).limit(1);
  if (!run) return { run: null, steps: {}, order: [] };
  const t = traces[id];
  return {
    run: { id: run.id, trigger: run.triggerType, status: run.status, startedAt: run.startedAt, finishedAt: run.finishedAt, summary: run.outputSummary, error: run.errorMessage },
    steps: t?.steps ?? {},
    order: t?.order ?? [],
  };
}

/** Which runs have steps to show (for the Runs tab's "Show on workflow"). */
export function runsWithSteps(state: unknown): Set<string> {
  return new Set(Object.keys(readTraces(state)));
}
