/**
 * What each agent card on the Agents tab (/projects?tab=agents) shows: a line on what it does,
 * the apps it uses, its workflow size, where it stands (working, needs you, scheduled, ready),
 * its next and last run, and how much it has collected. One query per table for all agents.
 */
import { desc, inArray } from "drizzle-orm";
import { db } from "../config/db.ts";
import { agents, agentSchedules, agentTaskRuns } from "../db/schema/agents.ts";
import { readDashboard } from "./agent-dashboard.ts";
import { readWorkflow } from "./agent-workflow.ts";

type AgentRow = typeof agents.$inferSelect;

export interface AgentCard {
  agentId: string;
  name: string;
  description: string | null;
  apps: string[];
  steps: number;
  state: "working" | "waiting" | "scheduled" | "ready" | "error";
  waiting: number;
  nextRunAt: string | null;
  lastRun: { status: string; at: string } | null;
  records: number;
  tables: number;
  updatedAt: string;
}

/** First sentence of what the agent is for, short enough for two lines on a card. */
function describe(a: AgentRow): string | null {
  const src = (a.personality || a.instructions || "").replace(/[#*_`>]/g, "").replace(/\s+/g, " ").trim();
  if (!src) return null;
  const first = src.split(/(?<=[.!?])\s/)[0] ?? src;
  return first.length > 160 ? first.slice(0, 157).trimEnd() + "…" : first;
}

export async function agentCards(rows: AgentRow[]): Promise<AgentCard[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [schedules, runs] = await Promise.all([
    db.select().from(agentSchedules).where(inArray(agentSchedules.agentId, ids)),
    db.select().from(agentTaskRuns).where(inArray(agentTaskRuns.agentId, ids)).orderBy(desc(agentTaskRuns.createdAt)).limit(ids.length * 20),
  ]);
  return rows.map((a) => {
    const wf = readWorkflow(a.workflow);
    const d = readDashboard(a.state);
    const mine = runs.filter((r) => r.agentId === a.id);
    const active = mine.find((r) => r.status === "running" || r.status === "queued");
    const last = mine.find((r) => r.status !== "running" && r.status !== "queued");
    const next = schedules
      .filter((s) => s.agentId === a.id && s.enabled && s.nextRunAt)
      .sort((x, y) => +new Date(x.nextRunAt!) - +new Date(y.nextRunAt!))[0];
    const apps = Array.from(new Set([...wf.nodes.map((n) => n.app).filter((x): x is string => !!x), ...(a.composioToolkits ?? [])].map((s) => s.toUpperCase()))).slice(0, 6);
    const datasets = Object.values(d.datasets ?? {});
    const waiting = d.waitingOn?.length ?? 0;
    const state: AgentCard["state"] = active ? "working" : waiting ? "waiting" : a.status === "error" ? "error" : next ? "scheduled" : "ready";
    return {
      agentId: a.agentId,
      name: a.name,
      description: describe(a),
      apps,
      steps: wf.nodes.length,
      state,
      waiting,
      nextRunAt: next?.nextRunAt ? new Date(next.nextRunAt).toISOString() : null,
      lastRun: last ? { status: last.status, at: new Date(last.finishedAt ?? last.createdAt).toISOString() } : null,
      records: datasets.reduce((n, ds) => n + ds.rows.length, 0),
      tables: datasets.length,
      updatedAt: new Date(a.updatedAt).toISOString(),
    };
  });
}
