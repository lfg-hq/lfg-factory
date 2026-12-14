/**
 * Loading and saving an agent's workflow, shared by the chat tool and the
 * canvas API so both apply the same version check and broadcast.
 */

import { eq } from "drizzle-orm";
import { db } from "../config/db.ts";
import { agents } from "../db/schema/agents.ts";
import { broadcastToUser } from "../ws/connection-manager.ts";
import { nextWorkflow, readWorkflow, type AgentWorkflow } from "./agent-workflow.ts";

export type SaveResult =
  | { ok: true; workflow: AgentWorkflow }
  | { ok: false; reason: "conflict"; workflow: AgentWorkflow }
  | { ok: false; reason: "not_found" };

export async function loadAgentWorkflow(agentId: string): Promise<AgentWorkflow | null> {
  const [row] = await db.select({ workflow: agents.workflow }).from(agents).where(eq(agents.agentId, agentId)).limit(1);
  return row ? readWorkflow(row.workflow) : null;
}

/**
 * Replace the agent's workflow with the given graph.
 * `baseVersion` is the version the writer started from; if the stored workflow
 * has moved on since, nothing is saved and the current workflow comes back.
 * Pass `baseVersion: null` to skip the check.
 */
export async function saveAgentWorkflow(params: {
  agentId: string; // public agent id (agents.agentId)
  userId: string;
  baseVersion: number | null;
  nodes: unknown;
  edges: unknown;
  by: "user" | "agent";
}): Promise<SaveResult> {
  const [row] = await db
    .select({ id: agents.id, userId: agents.userId, workflow: agents.workflow })
    .from(agents)
    .where(eq(agents.agentId, params.agentId))
    .limit(1);
  if (!row || row.userId !== params.userId) return { ok: false, reason: "not_found" };

  const prev = readWorkflow(row.workflow);
  if (params.baseVersion !== null && params.baseVersion !== prev.version) {
    return { ok: false, reason: "conflict", workflow: prev };
  }

  const workflow = nextWorkflow(prev, params.nodes, params.edges, params.by);
  await db
    .update(agents)
    .set({ workflow: workflow as unknown as Record<string, unknown>, updatedAt: new Date() })
    .where(eq(agents.id, row.id));

  broadcastToUser(params.userId, {
    type: "agent_workflow_updated",
    agent_id: params.agentId,
    workflow,
    source: params.by,
  });
  return { ok: true, workflow };
}
