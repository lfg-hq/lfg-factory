/**
 * What the Agents page needs to know before someone's agents can work: is there a model
 * behind them, and which ways to connect one are open to this person.
 *
 * On the web agents run on a ChatGPT subscription or a workspace API key. In LFG Desktop
 * they run on the coding agent signed in on that computer (services/surface.ts decides).
 * The cloud "Connect Claude Code" sign-in in Settings powers ticket builds only, so it is
 * deliberately not offered as a way to run an agent.
 */

import { eq } from "drizzle-orm";
import { db } from "../config/db.ts";
import { llmApiKeys } from "../db/schema/users.ts";
import { availableChatModels } from "./available-models.ts";
import { userLlmAccess } from "./llm-access.ts";
import { hasOpenAICodexCredentials } from "./openai-codex-auth.ts";
import { installedAgents, localAiSettings } from "./runner/opt-in.ts";
import type { AgentKind } from "./runner/protocol.ts";
import { teamAccess } from "./team-access.ts";

export type AgentSetup =
  | {
      surface: "web";
      /** Some model can answer right now. */
      ready: boolean;
      chatgpt: { allowed: boolean; connected: boolean };
      anthropicKey: { canAdd: boolean; saved: boolean };
    }
  | {
      surface: "desktop";
      ready: boolean;
      selected: AgentKind;
      agents: Array<{ kind: AgentKind; label: string; device: string | null }>;
    };

export async function agentSetup(userId: string): Promise<AgentSetup> {
  const local = await localAiSettings(userId);
  if (local.enabled) {
    const installed = new Map((await installedAgents(userId)).map((a) => [a.kind, a.device]));
    const agents: Array<{ kind: AgentKind; label: string; device: string | null }> = [
      { kind: "claude", label: "Claude Code", device: installed.get("claude") ?? null },
      { kind: "codex", label: "OpenAI Codex", device: installed.get("codex") ?? null },
    ];
    return { surface: "desktop", ready: installed.has(local.agent), selected: local.agent, agents };
  }

  const [access, team, connected, models] = await Promise.all([
    userLlmAccess(userId),
    teamAccess(userId),
    hasOpenAICodexCredentials(userId),
    availableChatModels(userId),
  ]);
  const [keys] = access.canUseKey
    ? await db.select({ anthropic: llmApiKeys.anthropicApiKey }).from(llmApiKeys).where(eq(llmApiKeys.userId, access.keyUserId)).limit(1)
    : [];
  return {
    surface: "web",
    ready: models.some((m) => m.available),
    chatgpt: { allowed: access.canUseSubscription, connected: access.canUseSubscription && connected },
    // Keys belong to the workspace, so only its admins can add one (settings.ts save-key).
    anthropicKey: { canAdd: team.isAdmin && access.canUseKey, saved: !!keys?.anthropic },
  };
}
