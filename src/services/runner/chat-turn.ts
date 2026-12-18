/**
 * A chat turn answered by the agent on the person's own computer ("Use my computer for AI").
 *
 * The server keeps doing everything it does for a chat turn (history, instructions,
 * saving, the browser stream); only the model step moves. This sends the turn to the
 * person's LFG Desktop as a `chat_turn` job, gives their agent a one-turn MCP token so it
 * can use LFG's tools (src/routes/mcp-server.ts), and turns the agent's events back into
 * the same stream events the AI SDK produces. stream-handler.ts consumes it in place of
 * streamText(), so cards, document panels, the activity trail and saving all work as usual.
 */

import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "../../config/db.ts";
import { env } from "../../config/env.ts";
import { runnerJobs } from "../../db/schema/runners.ts";
import { projects } from "../../db/schema/projects.ts";
import { cancelJob, enqueueJob, signedOutComputer, signedOutOn, userHasConnectedRunner, watchJob, type JobUpdate } from "./hub.ts";
import { mintTurnToken, revokeTurnToken } from "./turn-tokens.ts";
import { AGENT_LABELS, RUNNER_PROTOCOL_VERSION, SIGNED_OUT_RE, type AgentEffort, type AgentEvent, type AgentKind } from "./protocol.ts";

export interface LocalChatTurnInput {
  userId: string;
  conversationId: string;
  /** Internal project id (projects.id), or null. */
  projectId: string | null;
  /** The user message being answered. */
  messageId?: string;
  agent: AgentKind;
  /** Model alias and effort for the agent; null/absent: its own default. */
  model?: string | null;
  effort?: AgentEffort | null;
  /** The chat's system prompt and context, for the agent's instructions. */
  instructions: string;
  userMessage: string;
  /** What the server adds for this turn (@ticket context, branch, notes, plan): rides on the message, as for the web chat. */
  turnContext?: string;
  /** Earlier messages, used when there's no agent session to continue. */
  history: Array<{ role: string; content: unknown }>;
  signal: AbortSignal;
  /** Plain-language progress for the person ("Waiting for your computer…"). */
  onStatus(text: string): void;
  onActivity?(): void;
  /** The agent condensed its own conversation (Claude Code's auto-compact). */
  onCompacted?(info: { trigger?: string; preTokens?: number }): void;
  /** Tests: the server origin the agent should call. */
  serverUrl?: string;
  /** The turn is one of the person's Agents: its work runs through LFG's tools (its cloud sandbox, apps), not this computer. */
  forAgent?: boolean;
}

/** How an Agent's turn on the person's computer uses LFG: its tools do the work, in the agent's own sandbox. */
const AGENT_TOOLS_NOTE = `This agent's tools are available through the MCP server named "lfg"; the tool names in these instructions refer to them (runInSandbox, runPython, webSearch, readUrl, the connected apps, updateWorkflow, saveResults, updateDashboard, arrangeDashboard, reportStep, createSchedule, updateMemory, requestSecret, requestConnectorAuth, the eval tools and the rest). Do the agent's work with those tools: code, files and API calls run in the agent's own cloud sandbox through runInSandbox and runPython, and apps are reached through the connected app tools. Do not use this computer's shell, files or browser for the agent's work, and never read, print or ask for API keys: ask for one with requestSecret, and refer to a stored key by its name ($APOLLO_API_KEY), never its value. The tools available can change between messages (an app is connected, a key is saved): if an earlier message says a tool was unavailable or failed, call it again now before telling the user you can't do something.`;

/** The subset of streamText()'s result that stream-handler.ts uses. */
export interface LocalChatStream {
  fullStream: AsyncIterable<any>;
  response: Promise<{ messages: any[] }>;
}

const START_TIMEOUT_MS = 10 * 60_000;

/** LFG's tools reach the agent as MCP tools; give them back their LFG names. */
export const lfgToolName = (name: string) => name.replace(/^mcp__lfg__/, "").replace(/^lfg[-_.:/]+/, "");

const textOf = (content: unknown): string =>
  typeof content === "string" ? content
  : Array.isArray(content) ? content.map(p => (p && typeof p === "object" && (p as any).type === "text" ? (p as any).text : "")).filter(Boolean).join("\n")
  : "";

/**
 * The conversation so far, as text, for an agent that has no session to continue. It
 * starts from LFG's saved summary of older turns when there is one (the same checkpoint
 * the web chat starts from), then the newest messages that fit.
 */
export function transcript(history: LocalChatTurnInput["history"], limit = 24_000): string {
  const summaryAt = history.findIndex(m => m.role === "assistant" && textOf(m.content).startsWith("Conversation handoff"));
  const summary = summaryAt >= 0 ? textOf(history[summaryAt]!.content).trim().slice(0, Math.floor(limit / 2)) : "";
  const lines: string[] = [];
  for (const m of history.slice(summaryAt + 1)) {
    if (m.role !== "user" && m.role !== "assistant") continue;
    const text = textOf(m.content).trim();
    if (text) lines.push(`${m.role === "user" ? "User" : "Assistant"}: ${text}`);
  }
  const room = limit - summary.length;
  let recent = lines.join("\n\n");
  if (recent.length > room) recent = "…" + recent.slice(recent.length - room);
  return [summary && `### Summary of earlier turns\n\n${summary}`, recent && `### Latest messages\n\n${recent}`].filter(Boolean).join("\n\n");
}

/** A tiny async queue: the job's watcher pushes, the chat handler's for-await pulls. */
/**
 * The agent on the person's computer is signed out. The chat shows one card with a way to
 * sign in there (computer_sign_in in the turn's final message), not the CLI's own error.
 */
export class ComputerSignInNeeded extends Error {
  constructor(readonly signIn: { deviceId: string; deviceName: string; agent: AgentKind }) {
    super(`${signedOutOn(signIn.agent, signIn.deviceName)} Sign in there, then send your message again.`);
  }
}

function eventQueue() {
  const items: any[] = [];
  let wake: (() => void) | null = null;
  let closed = false;
  return {
    push(item: any) { if (!closed) { items.push(item); wake?.(); } },
    close() { closed = true; wake?.(); },
    async *iterate() {
      for (;;) {
        if (items.length) { yield items.shift(); continue; }
        if (closed) return;
        await new Promise<void>(r => { wake = r; });
        wake = null;
      }
    },
  };
}

export async function startLocalChatTurn(input: LocalChatTurnInput): Promise<LocalChatStream> {
  const label = AGENT_LABELS[input.agent];
  // Known to be signed out: say so now rather than send a turn that can only fail.
  const signedOut = signedOutComputer(input.userId, input.agent);
  if (signedOut) throw new ComputerSignInNeeded({ ...signedOut, agent: input.agent });
  const [previous] = await db.select({ session: runnerJobs.agentSession }).from(runnerJobs)
    .where(and(eq(runnerJobs.conversationId, input.conversationId), eq(runnerJobs.userId, input.userId),
      eq(runnerJobs.agent, input.agent), isNotNull(runnerJobs.agentSession)))
    .orderBy(desc(runnerJobs.createdAt)).limit(1);
  const sessionId = previous?.session ?? undefined;
  const message = input.turnContext?.trim() ? `${input.userMessage}\n\n${input.turnContext.trim()}` : input.userMessage;
  // Without a session on that computer (first turn there, another computer, an expired
  // session) the agent starts from LFG's summary plus the latest messages.
  const earlier = transcript(input.history.slice(0, -1));
  const freshPrompt = earlier ? `## The conversation so far\n\n${earlier}\n\n## The user's new message\n\n${message}` : message;
  const prompt = sessionId ? message : freshPrompt;

  // Previews on the computer are keyed by the project's public id (preview-job.ts).
  const [project] = input.projectId ? await db.select({ publicId: projects.projectId }).from(projects).where(eq(projects.id, input.projectId)).limit(1) : [];
  const previewProjectId = input.projectId ? project?.publicId ?? input.projectId : undefined;
  const { turnId, token } = await mintTurnToken({ userId: input.userId, conversationId: input.conversationId, projectId: input.projectId, messageId: input.messageId });
  const origin = (input.serverUrl ?? (env.APP_URL || env.BETTER_AUTH_URL)).replace(/\/+$/, "");
  const job = await enqueueJob({
    userId: input.userId, projectId: input.projectId ?? "", conversationId: input.conversationId, type: "chat_turn",
    payload: {
      protocol: RUNNER_PROTOCOL_VERSION, agent: input.agent, conversationId: input.conversationId,
      ...(previewProjectId ? { projectId: previewProjectId } : {}),
      prompt, sessionId, ...(sessionId ? { freshPrompt } : {}),
      // LFG's prompt is the whole system prompt where the CLI allows it (Claude Code), so a
      // chat answers as it does on the web rather than as a coding assistant.
      instructionsMode: "replace",
      ...(input.model ? { model: input.model } : {}),
      ...(input.effort ? { effort: input.effort } : {}),
      instructions: input.forAgent ? `${input.instructions}\n\n${AGENT_TOOLS_NOTE}` : `${input.instructions}\n\nLFG's tools are available through the MCP server named "lfg"; the tool names in these instructions refer to them. Use them for anything that should be saved or shared (documents, tickets, epics, notes): that is how your work reaches the user's team. The tools available can change between messages (LFG is updated, a connection is restored): if an earlier message in this conversation says a tool was unavailable or failed, call it again now before telling the user you can't do something. When your working folder is a checkout of the project's repository, read its files directly for questions about the code or what the app does. When the project's preview runs on the user's computer, the MCP server named "preview" has a browser tool for it: use it to sign in, click through a feature and look at screenshots when asked to test or check something in the app, and say what you saw rather than what the code suggests. The preview's code is readable too (its folder is added to your workspace), but that folder holds whichever branch the preview is running, which can be a ticket's or a demo's branch rather than the latest code. Read it for questions about what the preview shows. If the turn's context says the preview is serving a branch other than the default, then for what the app does and for planning new work, read the latest code on the default branch with queryCodebase (no branch or ticket) instead of the preview's folder. If no preview is running there, the tool says so: ask the user to start it in the Preview tab.`,
      mcp: { url: `${origin}/mcp/turn/${turnId}`, token },
    },
  });

  const queue = eventQueue();
  const toolNames = new Map<string, { name: string; input: unknown }>();
  let textBlock = 0;
  let started = false;
  let settle!: () => void;
  const response = new Promise<{ messages: any[] }>((resolve) => { settle = () => resolve({ messages: [] }); });

  let finished = false;
  const finish = (error?: Error) => {
    if (finished) return;
    finished = true;
    if (error) { console.warn(`[local-chat] turn ${job.id} failed: ${error.message.slice(0, 300)}`); queue.push({ type: "error", error }); }
    queue.close();
    clearTimeout(startTimer);
    stopWatching();
    input.signal.removeEventListener("abort", onAbort);
    void revokeTurnToken(turnId).catch(() => {});
    settle();
  };
  const onAbort = () => { void cancelJob(job.id); finish(); };
  const startTimer = setTimeout(() => {
    if (started) return;
    void cancelJob(job.id);
    finish(new Error(`Your computer didn't pick this up. Open LFG Desktop and make sure it's connected, then send your message again.`));
  }, START_TIMEOUT_MS);

  const onEvent = (event: AgentEvent) => {
    input.onActivity?.();
    switch (event.type) {
      case "text": {
        // An older LFG Desktop passes Claude Code's "Failed to authenticate…" on as its answer.
        if (event.text.length < 600 && SIGNED_OUT_RE.test(event.text)) return;
        const id = `local-text-${textBlock++}`;
        queue.push({ type: "text-start", id });
        queue.push({ type: "text-delta", id, text: event.text });
        queue.push({ type: "text-end", id });
        return;
      }
      case "tool_start": {
        const toolName = lfgToolName(event.name);
        const id = event.id || `local-tool-${toolNames.size}`;
        const toolInput = event.input ?? {};
        toolNames.set(id, { name: toolName, input: toolInput });
        queue.push({ type: "tool-input-start", id, toolName });
        queue.push({ type: "tool-input-delta", id, delta: JSON.stringify(toolInput) });
        queue.push({ type: "tool-input-end", id });
        queue.push({ type: "tool-call", toolCallId: id, toolName, input: toolInput });
        return;
      }
      case "tool_result": {
        const tool = toolNames.get(event.id) ?? { name: "tool", input: {} };
        if (event.isError) { queue.push({ type: "tool-error", toolCallId: event.id, toolName: tool.name, input: tool.input, error: event.output }); return; }
        let output: unknown = event.output;
        try { output = JSON.parse(event.output); } catch { /* plain text */ }
        queue.push({ type: "tool-result", toolCallId: event.id, toolName: tool.name, input: tool.input, output });
        return;
      }
      case "compacted": input.onCompacted?.({ trigger: event.trigger, preTokens: event.preTokens }); return;
      default: return; // session, result, limits: the job's finish and the hub carry what matters
    }
  };

  const stopWatching = watchJob(job.id, (update: JobUpdate) => {
    switch (update.type) {
      case "offered": input.onStatus(`Sent to your computer…`); return;
      case "accepted": started = true; input.onStatus(`${label} is working…`); return;
      case "rejected": finish(new Error(`Your computer declined this: ${update.reason ?? "no reason given"}`)); return;
      case "signed_out": void cancelJob(job.id); finish(new ComputerSignInNeeded({ deviceId: update.deviceId, deviceName: update.deviceName, agent: update.agent })); return;
      case "event": onEvent(update.event); return;
      case "finished": finish(update.ok ? undefined : new Error(update.error || `${label} on your computer stopped with an error.`)); return;
    }
  });
  input.signal.addEventListener("abort", onAbort, { once: true });
  if (input.signal.aborted) onAbort();
  else if (!userHasConnectedRunner(input.userId)) input.onStatus("Waiting for your computer. Open LFG Desktop to continue.");

  return { fullStream: queue.iterate(), response };
}
