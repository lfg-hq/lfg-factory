/**
 * The instructions an Agent is evaluated with: built from the agent as it is now, so a suite
 * always tests the current agent, not the one that existed when the suite was written.
 */
import { and, eq } from "drizzle-orm";
import { db } from "../../config/db.ts";
import { agents } from "../../db/schema/agents.ts";
import { getAgentEvalPrompt } from "../../ai/prompts/agent.ts";
import { readWorkflow } from "../agent-workflow.ts";
import { EvalError } from "./store.ts";

export async function agentEvalPrompt(agentId: string, userId: string): Promise<string> {
  const [agent] = await db
    .select({ name: agents.name, personality: agents.personality, instructions: agents.instructions, workflow: agents.workflow })
    .from(agents)
    .where(and(eq(agents.agentId, agentId), eq(agents.userId, userId)))
    .limit(1);
  if (!agent) throw new EvalError("Agent not found.");
  const graph = readWorkflow(agent.workflow);
  const workflow = graph.nodes.length ? graph : null;
  if (!agent.instructions?.trim() && !workflow) throw new EvalError("This agent has no instructions or workflow yet, so there is nothing to test. Describe its job in the chat first.");
  return getAgentEvalPrompt({ name: agent.name, personality: agent.personality, instructions: agent.instructions, workflow });
}
