/**
 * Who an eval suite belongs to, and who may use it.
 *
 * A suite is keyed by a scope string held in eval_suite.project_id. For a project it is the
 * PUBLIC project id (the AI agent the project is building). For one of the person's own
 * Agents it is "agent:<agentId>": that agent is the one under test, it uses its owner's
 * models (their API keys or ChatGPT subscription, as the agent chat does) and only its owner
 * can see or run it.
 */
import { and, eq } from "drizzle-orm";
import { db } from "../../config/db.ts";
import { getProjectAccess } from "../../auth/project-access.ts";

const AGENT_PREFIX = "agent:";

export const agentScope = (agentId: string) => AGENT_PREFIX + agentId;
export const isAgentScope = (scope: string) => scope.startsWith(AGENT_PREFIX);
/** The agent a scope names (empty when it names none), or null when the scope is a project. */
export const agentIdOf = (scope: string): string | null => (isAgentScope(scope) ? scope.slice(AGENT_PREFIX.length) : null);
/** The project id to bill and pick keys by: none for an agent's suites. */
export const projectOf = (scope: string): string | undefined => (isAgentScope(scope) ? undefined : scope);

export interface SuiteAccess {
  canRun: boolean;
  canEdit: boolean;
  /** The project, for a project's suites; null for an agent's (it uses its owner's own keys). */
  project: { id: string; projectId: string } | null;
  agentId: string | null;
}

/** What this person may do with the suites of a scope; null when they may not see them at all. */
export async function suiteAccess(scope: string, userId: string): Promise<SuiteAccess | null> {
  const agentId = agentIdOf(scope);
  if (agentId !== null) {
    if (!agentId) return null;
    const { agents } = await import("../../db/schema/agents.ts");
    const [agent] = await db.select({ id: agents.id }).from(agents).where(and(eq(agents.agentId, agentId), eq(agents.userId, userId))).limit(1);
    return agent ? { canRun: true, canEdit: true, project: null, agentId } : null;
  }
  const access = await getProjectAccess(scope, userId);
  if (!access) return null;
  const owner = access.role === "owner";
  return {
    // A run spends the project's model credit, like a chat turn does.
    canRun: owner || access.permissions.canChat,
    canEdit: owner || access.permissions.canEditFiles,
    project: { id: access.project.id, projectId: access.project.projectId },
    agentId: null,
  };
}
