/**
 * Where a ticket builds: on the person's own computer (LFG Desktop, in a git worktree
 * on their disk, with their Claude Code / Codex / Copilot login) or in an LFG cloud
 * sandbox. Started in LFG Desktop: the computer. Started on the web: the cloud.
 */

import { isAgentKind, type AgentKind } from "./protocol.ts";
import { localAiSettings } from "./opt-in.ts";
import { onDesktop } from "../surface.ts";

export type BuildWith = "cloud" | AgentKind;
/** The project's choice of where builds and previews run; null = each person's setting. */
export type ProjectRunOn = "cloud" | "computer" | null;
export function projectRunOn(v: unknown): ProjectRunOn {
  return v === "cloud" || v === "computer" ? v : null;
}
export type BuildTarget = { where: "computer"; agent: AgentKind } | { where: "cloud"; reason?: string };

/** The ticket's own choice, or null when it follows the person's setting. */
export function ticketBuildWith(details: unknown): BuildWith | null {
  const v = (details as { buildWith?: unknown } | null)?.buildWith;
  return v === "cloud" || isAgentKind(v) ? v : null;
}

export function isBuildWith(v: unknown): v is BuildWith {
  return v === "cloud" || isAgentKind(v);
}

/**
 * Where this build runs: on the person's computer when it was started in LFG Desktop, in
 * the cloud when it was started on the web (services/surface.ts). `stored` is the surface
 * saved with work that runs later (a build queue). A ticket's agent choice (Claude Code,
 * Codex, Copilot) still picks which agent runs on the computer.
 */
export async function resolveBuildTarget(actorId: string | null | undefined, details: unknown, stored?: unknown): Promise<BuildTarget> {
  if (!actorId || !onDesktop(stored)) return { where: "cloud" };
  const choice = ticketBuildWith(details);
  const settings = await localAiSettings(actorId);
  return { where: "computer", agent: choice && choice !== "cloud" ? choice : settings.agent };
}
