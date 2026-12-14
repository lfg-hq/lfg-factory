/**
 * Agent workflows — the visual, editable plan behind an agent.
 *
 * A workflow is a small directed graph of blocks ("nodes") and connections
 * ("edges"). It is edited from two places that must stay in step:
 *   - the chat, through the `updateWorkflow` tool (full-graph replacement), and
 *   - the drag-and-drop canvas on the agent page (PUT /api/agents/:id/workflow).
 * Every save bumps `version`; writers pass the version they started from so a
 * stale write is refused instead of silently dropping the other side's change.
 *
 * At run time the graph is rendered into the system prompt as a numbered plan
 * (workflowToPrompt), so the agent follows it with the tools it already has.
 */

export const BLOCK_TYPES = [
  "trigger", // how a run starts: manual, schedule, webhook
  "research", // web research (webSearch / readUrl)
  "read", // read documents, Data Room files or links
  "contacts", // find or pull people/companies (CRM, Apollo, CSV)
  "app", // an action in a connected app via Composio
  "ai", // think / write / score / summarise
  "condition", // branch; outgoing connections carry labels
  "approval", // pause for a human yes/no
  "wait", // delay, e.g. "3 days" before a follow-up
  "output", // deliver the result somewhere
] as const;

export type BlockType = (typeof BLOCK_TYPES)[number];

export interface WorkflowNode {
  id: string;
  type: BlockType;
  title: string;
  detail?: string;
  /** Composio toolkit slug (UPPERCASE), for app/contacts/output blocks. */
  app?: string;
  /** Cron expression, for schedule triggers. */
  schedule?: string;
  x: number;
  y: number;
}

export interface WorkflowEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface AgentWorkflow {
  version: number;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  updatedAt: string;
  updatedBy: "user" | "agent";
}

export const LIMITS = { nodes: 60, edges: 120, title: 80, detail: 1000, label: 40 } as const;

// Flow runs top to bottom (fits a tall side panel): steps go down, siblings go across.
const STEP_H = 120;
const LANE_W = 240;

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null;
}

function safeId(v: unknown): string {
  const s = str(v, 40).replace(/[^A-Za-z0-9_-]/g, "");
  return s;
}

export function emptyWorkflow(): AgentWorkflow {
  return { version: 0, nodes: [], edges: [], updatedAt: new Date(0).toISOString(), updatedBy: "user" };
}

/** Read whatever is stored (or null) into a well-formed workflow. */
export function readWorkflow(raw: unknown): AgentWorkflow {
  if (!raw || typeof raw !== "object") return emptyWorkflow();
  const r = raw as Record<string, unknown>;
  const { nodes, edges } = normalizeGraph(r.nodes, r.edges);
  return {
    version: num(r.version) ?? 0,
    nodes: nodes.map((n) => ({ ...n, x: n.x ?? 0, y: n.y ?? 0 })),
    edges,
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : new Date(0).toISOString(),
    updatedBy: r.updatedBy === "agent" ? "agent" : "user",
  };
}

type LooseNode = Omit<WorkflowNode, "x" | "y"> & { x: number | null; y: number | null };

/**
 * Validate an untrusted graph: known block types, bounded text, unique ids,
 * edges only between existing blocks, no self-loops or duplicate edges.
 * Positions may be missing (null) — layoutNew fills them.
 */
export function normalizeGraph(rawNodes: unknown, rawEdges: unknown): { nodes: LooseNode[]; edges: WorkflowEdge[] } {
  const nodes: LooseNode[] = [];
  const seen = new Set<string>();
  let auto = 1;
  for (const raw of Array.isArray(rawNodes) ? rawNodes : []) {
    if (nodes.length >= LIMITS.nodes) break;
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const type = (BLOCK_TYPES as readonly string[]).includes(r.type as string) ? (r.type as BlockType) : "ai";
    let id = safeId(r.id);
    while (!id || seen.has(id)) id = `n${auto++}`;
    seen.add(id);
    const node: LooseNode = {
      id,
      type,
      title: str(r.title, LIMITS.title) || defaultTitle(type),
      x: num(r.x),
      y: num(r.y),
    };
    const detail = str(r.detail, LIMITS.detail);
    if (detail) node.detail = detail;
    const app = str(r.app, 60).toUpperCase().replace(/[^A-Z0-9_]/g, "");
    if (app) node.app = app;
    const schedule = str(r.schedule, 100);
    if (schedule && type === "trigger") node.schedule = schedule;
    nodes.push(node);
  }

  const edges: WorkflowEdge[] = [];
  const pairs = new Set<string>();
  const edgeIds = new Set<string>();
  let autoE = 1;
  for (const raw of Array.isArray(rawEdges) ? rawEdges : []) {
    if (edges.length >= LIMITS.edges) break;
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const from = safeId(r.from);
    const to = safeId(r.to);
    if (!seen.has(from) || !seen.has(to) || from === to) continue;
    if (pairs.has(`${from}>${to}`)) continue;
    pairs.add(`${from}>${to}`);
    let id = safeId(r.id);
    while (!id || edgeIds.has(id)) id = `e${autoE++}`;
    edgeIds.add(id);
    const edge: WorkflowEdge = { id, from, to };
    const label = str(r.label, LIMITS.label);
    if (label) edge.label = label;
    edges.push(edge);
  }
  return { nodes, edges };
}

export function defaultTitle(type: BlockType): string {
  return {
    trigger: "Start",
    research: "Research",
    read: "Read documents",
    contacts: "Find contacts",
    app: "App action",
    ai: "AI step",
    condition: "Check",
    approval: "Ask for approval",
    wait: "Wait",
    output: "Deliver result",
  }[type];
}

/** Column of each node = longest path from a root (cycles are cut). */
function layers(nodes: { id: string }[], edges: WorkflowEdge[]): Map<string, number> {
  const out = new Map<string, string[]>();
  const indeg = new Map<string, number>();
  for (const n of nodes) { out.set(n.id, []); indeg.set(n.id, 0); }
  for (const e of edges) { out.get(e.from)!.push(e.to); indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1); }
  const layer = new Map<string, number>();
  const queue = nodes.filter((n) => indeg.get(n.id) === 0).map((n) => n.id);
  for (const id of queue) layer.set(id, 0);
  const remaining = new Map(indeg);
  while (queue.length) {
    const id = queue.shift()!;
    for (const to of out.get(id)!) {
      layer.set(to, Math.max(layer.get(to) ?? 0, (layer.get(id) ?? 0) + 1));
      remaining.set(to, remaining.get(to)! - 1);
      if (remaining.get(to) === 0) queue.push(to);
    }
  }
  // Nodes only reachable through a cycle: place after their deepest placed parent.
  for (const n of nodes) if (!layer.has(n.id)) layer.set(n.id, 0);
  return layer;
}

/** Tidy top-to-bottom layout of the whole graph. */
export function autoLayout(nodes: LooseNode[] | WorkflowNode[], edges: WorkflowEdge[]): WorkflowNode[] {
  const layer = layers(nodes, edges);
  const lanes = new Map<number, number>();
  return nodes.map((n) => {
    const step = layer.get(n.id) ?? 0;
    const lane = lanes.get(step) ?? 0;
    lanes.set(step, lane + 1);
    return { ...n, x: 40 + lane * LANE_W, y: 40 + step * STEP_H } as WorkflowNode;
  });
}

/**
 * Give positions to nodes that have none, keeping every placed node where the
 * user put it. A new node goes below its first placed parent, moved right
 * until it no longer overlaps; with no placed parent it uses the
 * auto-layout position. With nothing placed at all, lay out the whole graph.
 */
export function layoutNew(nodes: LooseNode[], edges: WorkflowEdge[]): WorkflowNode[] {
  if (nodes.every((n) => n.x === null || n.y === null)) return autoLayout(nodes, edges);
  const auto = new Map(autoLayout(nodes, edges).map((n) => [n.id, n]));
  const placed: WorkflowNode[] = [];
  const byId = new Map<string, WorkflowNode>();
  for (const n of nodes) if (n.x !== null && n.y !== null) { const p = n as WorkflowNode; placed.push(p); byId.set(p.id, p); }
  const overlaps = (x: number, y: number) => placed.some((p) => Math.abs(p.x - x) < 220 && Math.abs(p.y - y) < 100);
  // Visit in layer order so a chain of new nodes lines up behind its parent.
  const layer = layers(nodes, edges);
  const pending = nodes.filter((n) => n.x === null || n.y === null).sort((a, b) => layer.get(a.id)! - layer.get(b.id)!);
  for (const n of pending) {
    const parentEdge = edges.find((e) => e.to === n.id && byId.has(e.from));
    let x: number, y: number;
    if (parentEdge) { const p = byId.get(parentEdge.from)!; x = p.x; y = p.y + STEP_H; }
    else { const a = auto.get(n.id)!; x = a.x; y = a.y; }
    let guard = 0;
    while (overlaps(x, y) && guard++ < 50) x += LANE_W;
    const p = { ...n, x, y } as WorkflowNode;
    placed.push(p);
    byId.set(p.id, p);
  }
  return nodes.map((n) => byId.get(n.id)!);
}

/**
 * Build the next stored workflow from an incoming graph. Positions sent with
 * the graph win; otherwise a block keeps its previous position by id; anything
 * still unplaced is laid out next to its parent.
 */
export function nextWorkflow(
  prev: AgentWorkflow,
  rawNodes: unknown,
  rawEdges: unknown,
  by: "user" | "agent",
): AgentWorkflow {
  const { nodes, edges } = normalizeGraph(rawNodes, rawEdges);
  const prevPos = new Map(prev.nodes.map((n) => [n.id, n]));
  for (const n of nodes) {
    if (n.x === null || n.y === null) {
      const p = prevPos.get(n.id);
      if (p) { n.x = p.x; n.y = p.y; }
    }
  }
  return {
    version: prev.version + 1,
    nodes: layoutNew(nodes, edges),
    edges,
    updatedAt: new Date().toISOString(),
    updatedBy: by,
  };
}

const TYPE_LABEL: Record<BlockType, string> = {
  trigger: "Trigger",
  research: "Web research",
  read: "Read docs/links",
  contacts: "Contacts",
  app: "App action",
  ai: "AI step",
  condition: "Condition",
  approval: "Human approval",
  wait: "Wait",
  output: "Output",
};

/** Topological order (roots first, then by position) for numbering steps. */
export function orderedNodes(wf: AgentWorkflow): WorkflowNode[] {
  const layer = layers(wf.nodes, wf.edges);
  return [...wf.nodes].sort((a, b) => (layer.get(a.id)! - layer.get(b.id)!) || a.y - b.y || a.x - b.x);
}

/** The workflow as a numbered plan for the system prompt. Empty string if none. */
export function workflowToPrompt(wf: AgentWorkflow): string {
  if (!wf.nodes.length) return "";
  const ordered = orderedNodes(wf);
  const step = new Map(ordered.map((n, i) => [n.id, i + 1]));
  const lines = ordered.map((n) => {
    const bits = [`${step.get(n.id)}. **${n.title}** — ${TYPE_LABEL[n.type]} (id: \`${n.id}\`)`];
    if (n.app) bits.push(`app: ${n.app}`);
    if (n.schedule) bits.push(`schedule: \`${n.schedule}\``);
    let line = bits.join(", ");
    if (n.detail) line += `\n   ${n.detail.replace(/\n+/g, "\n   ")}`;
    const outs = wf.edges.filter((e) => e.from === n.id);
    if (outs.length) {
      line += `\n   → ${outs.map((e) => `step ${step.get(e.to)}${e.label ? ` if "${e.label}"` : ""}`).join("; ")}`;
    }
    return line;
  });
  return lines.join("\n");
}

/** Plain JSON copy the model can echo back into updateWorkflow (no positions). */
export function workflowForModel(wf: AgentWorkflow) {
  return {
    nodes: wf.nodes.map(({ x: _x, y: _y, ...n }) => n),
    edges: wf.edges.map(({ id: _id, ...e }) => e),
  };
}
