/**
 * An Agent's dashboard: what it has collected, where it stands, and what it is waiting on.
 *
 * The agent writes it with two tools (ai/tools/agent-tools.ts):
 * - saveResults: rows it found or worked on (leads, companies, tickets), grouped in named
 *   datasets and updated in place by a key (an email, a URL), each with a status column.
 * - updateDashboard: a one-line summary, a few numbers, and what it needs from the person.
 * - arrangeDashboard: how it is laid out: tabs and the tables on each, table titles, which
 *   columns show and in what order, and removing tables.
 *
 * Stored in agents.state.dashboard (no schema change). GET /api/agents/:id/dashboard adds
 * the parts LFG already knows: the agent's status, its runs, its schedules and workflow.
 */
import { and, desc, eq } from "drizzle-orm";
import { db } from "../config/db.ts";
import { agents, agentSchedules, agentTaskRuns } from "../db/schema/agents.ts";
import { readWorkflow } from "./agent-workflow.ts";

export type Cell = string | number | boolean | null;
export type Row = Record<string, Cell>;

export interface Dataset {
  title: string;
  description?: string;
  columns: string[];
  keyField: string | null;
  rows: Row[];
  updatedAt: string;
  /** Columns shown, in order (others stay in the data and the CSV). Absent: all columns. */
  shownColumns?: string[];
}

/** A tab of its own, holding some tables. Tables on no tab show on the Overview. */
export interface DashboardTab { id: string; title: string; datasets: string[] }

export interface DashboardState {
  summary?: string;
  metrics?: Array<{ label: string; value: string }>;
  waitingOn?: Array<{ title: string; detail?: string; since: string }>;
  datasets?: Record<string, Dataset>;
  log?: Array<{ at: string; text: string }>;
  tabs?: DashboardTab[];
  updatedAt?: string;
}

const MAX_DATASETS = 12;
const MAX_ROWS = 1000;
const MAX_LOG = 60;
const KEY_GUESSES = ["email", "id", "url", "link", "domain", "website", "name"];

const slugOf = (name: string) => name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "results";

export function readDashboard(state: unknown): DashboardState {
  const d = (state && typeof state === "object" ? (state as Record<string, unknown>).dashboard : null) as DashboardState | null;
  return d && typeof d === "object" ? d : {};
}

async function loadState(agentRowId: string): Promise<Record<string, unknown>> {
  const [row] = await db.select({ state: agents.state }).from(agents).where(eq(agents.id, agentRowId)).limit(1);
  const state = row?.state;
  return state && typeof state === "object" ? { ...(state as Record<string, unknown>) } : {};
}

async function writeDashboard(agentRowId: string, change: (d: DashboardState) => DashboardState): Promise<DashboardState> {
  const state = await loadState(agentRowId);
  const next = change({ ...readDashboard(state) });
  next.updatedAt = new Date().toISOString();
  await db.update(agents).set({ state: { ...state, dashboard: next } as any, updatedAt: new Date() }).where(eq(agents.id, agentRowId));
  return next;
}

const clean = (v: unknown): Cell => {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v.slice(0, 2000);
  if (typeof v === "number" || typeof v === "boolean") return v;
  return JSON.stringify(v).slice(0, 2000);
};

function addLog(d: DashboardState, text: string): DashboardState {
  const log = [...(d.log ?? []), { at: new Date().toISOString(), text: text.slice(0, 300) }];
  return { ...d, log: log.slice(-MAX_LOG) };
}

export interface SaveResultsInput {
  dataset: string;
  title?: string;
  description?: string;
  rows: Array<Record<string, unknown>>;
  keyField?: string;
  replace?: boolean;
}

/** Add or update rows in a dataset; a row with the same key value is updated, not repeated. */
export async function saveResults(agentRowId: string, input: SaveResultsInput) {
  const id = slugOf(input.dataset);
  let added = 0, updated = 0;
  const result = await writeDashboard(agentRowId, (d) => {
    const datasets = { ...(d.datasets ?? {}) };
    if (!datasets[id] && Object.keys(datasets).length >= MAX_DATASETS) throw new Error(`This agent already has ${MAX_DATASETS} datasets; add to an existing one (${Object.keys(datasets).join(", ")}).`);
    const prev: Dataset = datasets[id] ?? { title: input.title || input.dataset, columns: [], keyField: null, rows: [], updatedAt: "" };
    const incoming = input.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [String(k).slice(0, 60), clean(v)])) as Row);
    const columns = [...(input.replace ? [] : prev.columns)];
    for (const r of incoming) for (const k of Object.keys(r)) if (!columns.includes(k)) columns.push(k);
    const keyField = input.keyField && columns.includes(input.keyField) ? input.keyField
      : prev.keyField && columns.includes(prev.keyField) ? prev.keyField
      : KEY_GUESSES.find((k) => columns.includes(k)) ?? null;
    const rows = input.replace ? [] : [...prev.rows];
    for (const r of incoming) {
      const key = keyField ? r[keyField] : null;
      const at = key !== null && key !== undefined && key !== "" ? rows.findIndex((x) => x[keyField!] === key) : -1;
      if (at >= 0) { rows[at] = { ...rows[at], ...r }; updated++; } else { rows.push(r); added++; }
    }
    datasets[id] = { title: input.title || prev.title, description: input.description ?? prev.description, columns, keyField, rows: rows.slice(-MAX_ROWS), updatedAt: new Date().toISOString() };
    return addLog({ ...d, datasets }, `${datasets[id].title}: ${added} added, ${updated} updated`);
  });
  const ds = result.datasets![id]!;
  return { dataset: id, title: ds.title, added, updated, total: ds.rows.length, keyField: ds.keyField };
}

export interface UpdateDashboardInput {
  summary?: string;
  metrics?: Array<{ label: string; value: string | number }>;
  waitingOn?: Array<{ title: string; detail?: string }>;
  note?: string;
}

/** Set the summary, numbers and what the agent waits on (each replaces its old value when given). */
export async function updateDashboard(agentRowId: string, input: UpdateDashboardInput) {
  const next = await writeDashboard(agentRowId, (d) => {
    let out: DashboardState = { ...d };
    if (input.summary !== undefined) out.summary = input.summary.slice(0, 600);
    if (input.metrics) out.metrics = input.metrics.slice(0, 8).map((m) => ({ label: String(m.label).slice(0, 40), value: String(m.value).slice(0, 40) }));
    if (input.waitingOn) {
      const before = new Map((d.waitingOn ?? []).map((w) => [w.title, w.since]));
      out.waitingOn = input.waitingOn.slice(0, 10).map((w) => ({ title: String(w.title).slice(0, 160), detail: w.detail ? String(w.detail).slice(0, 400) : undefined, since: before.get(String(w.title).slice(0, 160)) ?? new Date().toISOString() }));
    }
    if (input.note) out = addLog(out, input.note);
    return out;
  });
  return { saved: true, waitingOn: next.waitingOn?.length ?? 0 };
}

export interface ArrangeDashboardInput {
  tabs?: Array<{ title: string; datasets: string[] }>;
  tables?: Array<{ dataset: string; title?: string; description?: string; columns?: string[] }>;
  removeTables?: string[];
}

/**
 * Lay the dashboard out: tabs (each replaces the old set; [] puts everything back on the
 * Overview), table titles and descriptions, the columns shown and their order, removing tables.
 */
export async function arrangeDashboard(agentRowId: string, input: ArrangeDashboardInput) {
  const notes: string[] = [];
  const next = await writeDashboard(agentRowId, (d) => {
    const datasets = { ...(d.datasets ?? {}) };
    const ids = () => Object.keys(datasets);
    const known = (name: string) => {
      const id = datasets[name] ? name : slugOf(name);
      if (datasets[id]) return id;
      const byTitle = ids().find((k) => datasets[k]!.title.toLowerCase() === name.toLowerCase());
      if (byTitle) return byTitle;
      throw new Error(`No table "${name}". Tables: ${ids().map((k) => `${k} (${datasets[k]!.title})`).join(", ") || "none yet"}.`);
    };
    for (const name of input.removeTables ?? []) { const id = known(name); delete datasets[id]; notes.push(`removed ${id}`); }
    for (const t of input.tables ?? []) {
      const id = known(t.dataset);
      const ds = { ...datasets[id]! };
      if (t.title) ds.title = t.title.slice(0, 80);
      if (t.description !== undefined) ds.description = t.description.slice(0, 300) || undefined;
      if (t.columns) {
        const missing = t.columns.filter((c) => !ds.columns.includes(c));
        if (missing.length) notes.push(`${id}: no column ${missing.join(", ")} (columns: ${ds.columns.join(", ")})`);
        const shown = t.columns.filter((c) => ds.columns.includes(c));
        ds.shownColumns = shown.length ? shown : undefined;
      }
      datasets[id] = ds;
    }
    let tabs = d.tabs ?? [];
    if (input.tabs) {
      const seen = new Set<string>();
      tabs = input.tabs.slice(0, 8).map((t) => {
        let id = slugOf(t.title);
        while (seen.has(id)) id += "_2";
        seen.add(id);
        return { id, title: t.title.slice(0, 40), datasets: Array.from(new Set(t.datasets.map(known))) };
      });
    }
    // Drop removed tables from tabs.
    tabs = tabs.map((t) => ({ ...t, datasets: t.datasets.filter((x) => datasets[x]) }));
    return addLog({ ...d, datasets, tabs }, "Rearranged the dashboard");
  });
  return {
    saved: true,
    tabs: [{ title: "Overview", tables: Object.keys(next.datasets ?? {}).filter((id) => !(next.tabs ?? []).some((t) => t.datasets.includes(id))) }, ...(next.tabs ?? []).map((t) => ({ title: t.title, tables: t.datasets }))],
    ...(notes.length ? { notes } : {}),
  };
}

/** A few lines for the agent's prompt: what it already has, so it updates rather than repeats. */
export function dashboardContext(state: unknown): string {
  const d = readDashboard(state);
  const sets = Object.entries(d.datasets ?? {});
  if (!sets.length && !d.summary && !d.waitingOn?.length) return "";
  const lines = ["## Your dashboard now"];
  if (d.summary) lines.push(`Summary: ${d.summary}`);
  for (const [id, ds] of sets) {
    const statuses = ds.columns.includes("status") ? Object.entries(ds.rows.reduce<Record<string, number>>((acc, r) => { const s = String(r.status ?? "none"); acc[s] = (acc[s] ?? 0) + 1; return acc; }, {})).map(([s, n]) => `${n} ${s}`).join(", ") : "";
    const tab = d.tabs?.find((t) => t.datasets.includes(id));
    lines.push(`- Dataset "${id}" (${ds.title}): ${ds.rows.length} rows, columns ${ds.columns.join(", ")}${ds.shownColumns ? ` (showing ${ds.shownColumns.join(", ")})` : ""}${ds.keyField ? `, keyed by ${ds.keyField}` : ""}${statuses ? `; ${statuses}` : ""}; on the ${tab ? `"${tab.title}"` : "Overview"} tab`);
  }
  if (d.tabs?.length) lines.push(`Tabs: Overview, ${d.tabs.map((t) => t.title).join(", ")}`);
  if (d.waitingOn?.length) lines.push(`Waiting on the user: ${d.waitingOn.map((w) => w.title).join("; ")}`);
  return lines.join("\n");
}

/** Everything the Dashboard view shows. */
export async function buildDashboard(agentId: string, userId: string) {
  const [agent] = await db.select().from(agents).where(and(eq(agents.agentId, agentId), eq(agents.userId, userId))).limit(1);
  if (!agent) return null;
  const [schedules, runs] = await Promise.all([
    db.select().from(agentSchedules).where(eq(agentSchedules.agentId, agent.id)).orderBy(desc(agentSchedules.createdAt)),
    db.select().from(agentTaskRuns).where(eq(agentTaskRuns.agentId, agent.id)).orderBy(desc(agentTaskRuns.createdAt)).limit(15),
  ]);
  const d = readDashboard(agent.state);
  const workflow = readWorkflow(agent.workflow);
  const upcoming = schedules.filter((s) => s.enabled && s.nextRunAt).sort((a, b) => +new Date(a.nextRunAt!) - +new Date(b.nextRunAt!));
  const active = runs.find((r) => r.status === "running" || r.status === "queued") ?? null;
  return {
    agent: { id: agent.agentId, name: agent.name, status: agent.status },
    summary: d.summary ?? null,
    metrics: d.metrics ?? [],
    waitingOn: d.waitingOn ?? [],
    datasets: Object.entries(d.datasets ?? {}).map(([id, ds]) => ({ id, ...ds })),
    tabs: (d.tabs ?? []).map((t) => ({ ...t, datasets: t.datasets.filter((x) => d.datasets?.[x]) })),
    log: [...(d.log ?? [])].reverse(),
    updatedAt: d.updatedAt ?? null,
    nextRun: upcoming[0] ? { at: upcoming[0].nextRunAt, name: upcoming[0].name, cron: upcoming[0].cronExpression } : null,
    schedules: schedules.map((s) => ({ id: s.id, name: s.name, cron: s.cronExpression, enabled: s.enabled, lastRunAt: s.lastRunAt, nextRunAt: s.nextRunAt })),
    activeRun: active ? { id: active.id, status: active.status, trigger: active.triggerType, startedAt: active.startedAt ?? active.createdAt } : null,
    runs: runs.map((r) => ({ id: r.id, trigger: r.triggerType, status: r.status, startedAt: r.startedAt, finishedAt: r.finishedAt, summary: r.outputSummary, error: r.errorMessage, createdAt: r.createdAt })),
    workflow: { version: workflow.version ?? 0, steps: workflow.nodes.map((n: any) => ({ id: n.id, type: n.type, title: n.title, app: n.app ?? null })) },
  };
}
