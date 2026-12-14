import { test, expect } from "bun:test";
import {
  normalizeGraph,
  nextWorkflow,
  readWorkflow,
  emptyWorkflow,
  workflowToPrompt,
  orderedNodes,
} from "../src/services/agent-workflow.ts";
import { getAgentSystemPrompt } from "../src/ai/prompts/agent.ts";

const sdr = {
  nodes: [
    { id: "start", type: "trigger", title: "Weekdays 9am", schedule: "0 9 * * 1-5" },
    { id: "find", type: "contacts", title: "Find 20 fintech heads of ops", app: "apollo" },
    { id: "research", type: "research", title: "Research each company" },
    { id: "draft", type: "ai", title: "Draft personal email" },
    { id: "ok", type: "approval", title: "Approve emails" },
    { id: "send", type: "app", title: "Send via Gmail", app: "GMAIL" },
    { id: "log", type: "output", title: "Log in HubSpot", app: "HUBSPOT" },
  ],
  edges: [
    { from: "start", to: "find" },
    { from: "find", to: "research" },
    { from: "research", to: "draft" },
    { from: "draft", to: "ok" },
    { from: "ok", to: "send", label: "yes" },
    { from: "ok", to: "log", label: "no" },
    { from: "send", to: "log" },
  ],
};

test("normalizeGraph drops bad edges, dedupes ids, fixes unknown types and app slugs", () => {
  const { nodes, edges } = normalizeGraph(
    [
      { id: "a", type: "trigger", title: "Go" },
      { id: "a", type: "bogus", title: "" },
      { id: "b c!", type: "app", app: "google drive" },
    ],
    [
      { from: "a", to: "bc" },
      { from: "a", to: "bc" },
      { from: "a", to: "a" },
      { from: "a", to: "missing" },
    ],
  );
  expect(nodes.map((n) => n.id)).toEqual(["a", "n1", "bc"]);
  expect(nodes[1]!.type).toBe("ai");
  expect(nodes[1]!.title).toBe("AI step");
  expect(nodes[2]!.app).toBe("GOOGLEDRIVE");
  expect(edges).toHaveLength(1);
  expect(edges[0]).toMatchObject({ from: "a", to: "bc" });
});

test("a fresh graph is laid out top to bottom by step", () => {
  const wf = nextWorkflow(emptyWorkflow(), sdr.nodes, sdr.edges, "agent");
  expect(wf.version).toBe(1);
  const y = Object.fromEntries(wf.nodes.map((n) => [n.id, n.y]));
  expect(y.start).toBeLessThan(y.find!);
  expect(y.find).toBeLessThan(y.research!);
  expect(y.ok).toBeLessThan(y.send!);
  expect(y.send).toBeLessThan(y.log!); // longest path puts log after send
});

test("existing blocks keep their positions; a new block lands below its parent without overlap", () => {
  const v1 = nextWorkflow(emptyWorkflow(), sdr.nodes, sdr.edges, "agent");
  const moved = v1.nodes.map((n) => (n.id === "draft" ? { ...n, x: 900, y: 600 } : n));
  const v2 = nextWorkflow(v1, moved, v1.edges, "user");
  // Agent adds a follow-up after send, without positions.
  const v3 = nextWorkflow(
    v2,
    [...v2.nodes.map(({ x, y, ...n }) => n), { id: "wait", type: "wait", title: "Wait 3 days" }],
    [...v2.edges, { from: "send", to: "wait" }],
    "agent",
  );
  const byId = Object.fromEntries(v3.nodes.map((n) => [n.id, n]));
  expect(byId.draft).toMatchObject({ x: 900, y: 600 });
  expect(byId.wait!.y).toBe(byId.send!.y + 120);
  expect(byId.wait!.x).toBeGreaterThan(byId.send!.x); // log sits right below send, so it shifts across
  for (const n of v3.nodes) {
    if (n.id === "wait") continue;
    expect(Math.abs(n.x - byId.wait!.x) < 220 && Math.abs(n.y - byId.wait!.y) < 100).toBe(false);
  }
  expect(v3.version).toBe(3);
});

test("workflowToPrompt numbers steps in flow order and shows branches", () => {
  const wf = nextWorkflow(emptyWorkflow(), sdr.nodes, sdr.edges, "agent");
  const plan = workflowToPrompt(wf);
  expect(orderedNodes(wf)[0]!.id).toBe("start");
  expect(plan).toContain("1. **Weekdays 9am** — Trigger (id: `start`), schedule: `0 9 * * 1-5`");
  expect(plan).toContain("app: APOLLO");
  expect(plan).toMatch(/Approve emails.*\n\s+→ step 6 if "yes"; step 7 if "no"/);
  expect(workflowToPrompt(emptyWorkflow())).toBe("");
});

test("cycles don't hang layout or ordering", () => {
  const wf = nextWorkflow(
    emptyWorkflow(),
    [{ id: "a", type: "ai" }, { id: "b", type: "ai" }],
    [{ from: "a", to: "b" }, { from: "b", to: "a" }],
    "user",
  );
  expect(wf.nodes).toHaveLength(2);
  expect(workflowToPrompt(wf)).toContain("step");
});

test("readWorkflow tolerates null and junk", () => {
  expect(readWorkflow(null).nodes).toEqual([]);
  expect(readWorkflow({ nodes: "x", version: 4 }).version).toBe(4);
});

test("the agent prompt carries the workflow and its version", () => {
  const wf = nextWorkflow(emptyWorkflow(), sdr.nodes, sdr.edges, "agent");
  const base = { name: "SDR", personality: null, instructions: "Book meetings", memoryContent: null, connectedToolkits: [], enabledToolkits: [] };
  const withWf = getAgentSystemPrompt({ ...base, workflow: wf });
  expect(withWf).toContain("## Workflow (version 1)");
  expect(withWf).toContain("Find 20 fintech heads of ops");
  const without = getAgentSystemPrompt(base);
  expect(without).toContain("No workflow yet (base_version 0)");
});
