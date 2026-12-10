/**
 * Runner hub: the server side of LFG Desktop runners.
 *
 * Tracks which runner devices are connected, offers each queued job ONLY to a
 * device owned by the job's user, and turns what the runner reports back into
 * ticket logs and ticket status. Shared data (tickets, logs, chat) stays on the
 * server; the coding itself happens on the person's own computer.
 *
 * Routing rule: a job carries the userId of the person who started it, and only
 * that person's devices ever see it. Nobody's Claude Code login works for anyone else.
 */

import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, inArray, isNotNull, isNull, like, ne } from "drizzle-orm";
import { db } from "../../config/db.ts";
import { runnerDevices, runnerJobs } from "../../db/schema/runners.ts";
import { projectTickets } from "../../db/schema/tickets.ts";
import { projects } from "../../db/schema/projects.ts";
import { addLog, attachLogOutput, formatToolUse } from "../ticket-logs.ts";
import { broadcastToUser } from "../../ws/connection-manager.ts";
import { emit } from "../../events/bus.ts";
import { localAgentUsage, recordLocalAgentUsage } from "./opt-in.ts";
import { AGENT_LABELS, RUNNER_PROTOCOL_VERSION, SIGNED_OUT_RE, isAgentKind, type AgentEvent, type AgentInfo, type AgentKind, type BuildCheck, type ChatTurnPayload, type ClaudeTaskPayload, type PreviewPayload, type PreviewDataPayload, type RunnerToServer, type ServerToRunner } from "./protocol.ts";

export interface RunnerConn {
  deviceId: string;
  userId: string;
  deviceName: string;
  send(message: ServerToRunner): void;
  close(code?: number, reason?: string): void;
}

/** How long a running job survives its runner dropping off before it is failed. */
export const LOST_RUNNER_GRACE_MS = 2 * 60_000;

const ACTIVE = ["offered", "running"] as const;
const conns = new Map<string, RunnerConn>();
const lostTimers = new Map<string, ReturnType<typeof setTimeout>>();
// `${jobId}:${toolUseId}` → the command log row, so a tool_result folds into it.
const toolRows = new Map<string, string>();

/** What happens to a job, for whoever is waiting on it in this process (a chat turn). */
export type JobUpdate =
  | { type: "offered"; deviceName: string }
  | { type: "accepted"; deviceName: string }
  | { type: "rejected"; reason?: string }
  /** The computer's agent is signed out: the job waits until they sign in again. */
  | { type: "signed_out"; deviceId: string; deviceName: string; agent: AgentKind }
  | { type: "event"; event: AgentEvent }
  | { type: "finished"; ok: boolean; summary?: string; error?: string; sessionId?: string };
const watchers = new Map<string, Set<(update: JobUpdate) => void>>();

/** Follow one job's progress. Returns the function that stops following. */
export function watchJob(jobId: string, fn: (update: JobUpdate) => void): () => void {
  if (!watchers.has(jobId)) watchers.set(jobId, new Set());
  watchers.get(jobId)!.add(fn);
  return () => { watchers.get(jobId)?.delete(fn); if (!watchers.get(jobId)?.size) watchers.delete(jobId); };
}
function notify(jobId: string, update: JobUpdate) {
  for (const fn of watchers.get(jobId) ?? []) { try { fn(update); } catch (e) { console.error("[runner] watcher failed:", e); } }
}
const agentLabel = (job: { agent: string | null }) => (isAgentKind(job.agent) ? AGENT_LABELS[job.agent] : "Claude Code");

// ── Agent sign-in ────────────────────────────────────────────────────
// A computer says whether each agent's CLI is signed in (LFG Desktop checks its login).
// While one is signed out, work for it waits instead of failing with the CLI's own error,
// and the person is told once, plainly, with a way to sign in. Signing in sends it on.

const agentState = new Map<string, AgentInfo[]>();
/** Jobs already told they're waiting for a sign-in (one notice each). */
const heldForSignIn = new Set<string>();

const cleanAgents = (list: unknown): AgentInfo[] => (Array.isArray(list) ? list : [])
  .filter(a => isAgentKind(a?.kind))
  .map(a => ({ kind: a.kind as AgentKind, version: String(a.version ?? "").slice(0, 80), ...(typeof a.signedIn === "boolean" ? { signedIn: a.signedIn } : {}) }));

/** Plain words for the person: which agent, on which computer, and that work is waiting. */
export function signedOutOn(agent: AgentKind, deviceName: string): string {
  return `${AGENT_LABELS[agent]} on ${deviceName} is signed out.`;
}

function agentSignedOut(deviceId: string, agent: AgentKind): boolean {
  return agentState.get(deviceId)?.find(a => a.kind === agent)?.signedIn === false;
}

/** The person's connected computer, when the given agent is signed out on it. */
export function signedOutComputer(userId: string, agent: AgentKind): { deviceId: string; deviceName: string } | null {
  const conn = connectedRunnerFor(userId);
  return conn && agentSignedOut(conn.deviceId, agent) ? { deviceId: conn.deviceId, deviceName: conn.deviceName } : null;
}

/** Each of this person's connected computers with its agents' sign-in, for the web page. */
export function computersSignIn(userId: string): Array<{ deviceId: string; deviceName: string; agents: AgentInfo[] }> {
  return [...conns.values()].filter(c => c.userId === userId).map(c => ({ deviceId: c.deviceId, deviceName: c.deviceName, agents: agentState.get(c.deviceId) ?? [] }));
}

/** Open the agent's sign-in on the computer. False when it isn't connected or can't. */
export function requestSignIn(userId: string, deviceId: string, agent: AgentKind): boolean {
  const conn = conns.get(deviceId);
  if (!conn || conn.userId !== userId) return false;
  const info = agentState.get(deviceId)?.find(a => a.kind === agent);
  if (!info || !("signedIn" in info)) return false; // an older LFG Desktop can't open it
  conn.send({ type: "agent.sign_in", agent });
  return true;
}

async function setAgents(conn: RunnerConn, agents: AgentInfo[]): Promise<void> {
  const before = agentState.get(conn.deviceId);
  agentState.set(conn.deviceId, agents);
  const key = (list?: AgentInfo[]) => JSON.stringify((list ?? []).map(a => [a.kind, a.signedIn]));
  if (key(before) === key(agents)) return;
  await db.update(runnerDevices).set({ agents: JSON.stringify(agents) }).where(eq(runnerDevices.id, conn.deviceId));
  broadcastToUser(conn.userId, { type: "runner_agents", deviceId: conn.deviceId, deviceName: conn.deviceName, agents });
  const signedBackIn = agents.some(a => a.signedIn === true && before?.find(b => b.kind === a.kind)?.signedIn === false);
  if (signedBackIn) await dispatchQueued(conn.userId);
}

/** A job that has to wait for the person to sign in: tell whoever follows it, once. */
async function holdForSignIn(job: typeof runnerJobs.$inferSelect, conn: RunnerConn, agent: AgentKind): Promise<void> {
  if (heldForSignIn.has(job.id)) return;
  heldForSignIn.add(job.id);
  notify(job.id, { type: "signed_out", deviceId: conn.deviceId, deviceName: conn.deviceName, agent });
  await logToTicket(job, `On hold: ${signedOutOn(agent, conn.deviceName)} Sign in to ${AGENT_LABELS[agent]} there (LFG Desktop's menu → Sign in to ${AGENT_LABELS[agent]}, or Settings → Computers) and this build starts again by itself.`, "agent_progress");
}

// ── Device tokens ────────────────────────────────────────────────────

export const hashRunnerToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createRunnerDevice(userId: string, name: string): Promise<{ id: string; token: string }> {
  const token = `lfgr_${randomBytes(32).toString("base64url")}`;
  const [row] = await db.insert(runnerDevices).values({
    userId,
    name: name.trim().slice(0, 80) || "My computer",
    tokenHash: hashRunnerToken(token),
    tokenPrefix: token.slice(0, 10),
  }).returning({ id: runnerDevices.id });
  return { id: row!.id, token };
}

export async function authenticateRunnerToken(token: string | null | undefined) {
  if (!token || !token.startsWith("lfgr_")) return null;
  const [device] = await db.select().from(runnerDevices)
    .where(and(eq(runnerDevices.tokenHash, hashRunnerToken(token)), isNull(runnerDevices.revokedAt)))
    .limit(1);
  return device ?? null;
}

export async function revokeRunnerDevice(userId: string, deviceId: string): Promise<boolean> {
  const updated = await db.update(runnerDevices).set({ revokedAt: new Date() })
    .where(and(eq(runnerDevices.id, deviceId), eq(runnerDevices.userId, userId), isNull(runnerDevices.revokedAt)))
    .returning({ id: runnerDevices.id });
  conns.get(deviceId)?.close(4001, "Device revoked");
  if (updated.length) await endJobsOfRemovedDevices(userId);
  return updated.length > 0;
}

/**
 * A computer removed from LFG (unpaired, or paired again as a new one) never reports back,
 * so nothing it was given can finish by itself: a job still waiting goes back to the queue
 * for another computer, and one it was running ends, saying why. Otherwise a preview there
 * reads "Lost contact" forever.
 */
export async function endJobsOfRemovedDevices(userId: string): Promise<number> {
  const orphaned = await db.select({ id: runnerJobs.id, deviceId: runnerJobs.deviceId, status: runnerJobs.status, name: runnerDevices.name })
    .from(runnerJobs).innerJoin(runnerDevices, eq(runnerJobs.deviceId, runnerDevices.id))
    .where(and(eq(runnerJobs.userId, userId), inArray(runnerJobs.status, [...ACTIVE]), isNotNull(runnerDevices.revokedAt)));
  for (const job of orphaned) {
    if (job.status === "offered") {
      await db.update(runnerJobs).set({ status: "queued", deviceId: null })
        .where(and(eq(runnerJobs.id, job.id), eq(runnerJobs.status, "offered")));
      continue;
    }
    await finishJob(job.id, job.deviceId!, { ok: false, error: `Stopped: ${job.name} was removed from LFG, so this can't carry on there. Start it again.` });
  }
  if (orphaned.some(j => j.status === "offered")) await dispatchQueued(userId);
  return orphaned.length;
}

export const isDeviceConnected = (deviceId: string) => conns.has(deviceId);
export const userHasConnectedRunner = (userId: string) => [...conns.values()].some(c => c.userId === userId);

// The protocol each connected computer speaks (from its hello; older runners don't say: 2).
const connProtocol = new WeakMap<RunnerConn, number>();
const protocolOf = (conn: RunnerConn) => connProtocol.get(conn) ?? 2;
/** Jobs only some runners understand, and the protocol they need. */
const NEEDS_PROTOCOL: Record<string, number> = { preview: 3, preview_data: 4 };
const canRun = (conn: RunnerConn, type: string) => protocolOf(conn) >= (NEEDS_PROTOCOL[type] ?? 0);

/** The protocol a connected computer speaks, or null when it isn't connected. */
export function deviceProtocol(deviceId: string): number | null {
  const conn = conns.get(deviceId);
  return conn ? protocolOf(conn) : null;
}

/** This person's most recently connected computer that speaks at least `minProtocol`. */
export function connectedRunnerFor(userId: string, minProtocol = 0): RunnerConn | null {
  return [...conns.values()].filter(c => c.userId === userId && protocolOf(c) >= minProtocol).at(-1) ?? null;
}

// ── Connection lifecycle ─────────────────────────────────────────────

/** Pinged this often; a runner silent for RUNNER_SILENCE_MS is treated as gone. */
export const RUNNER_PING_MS = 25_000;
export const RUNNER_SILENCE_MS = 75_000;
const lastHeard = new WeakMap<RunnerConn, number>();
let heartbeat: ReturnType<typeof setInterval> | null = null;

/**
 * A laptop that sleeps or changes networks can leave a connection that looks open on
 * both ends but carries nothing. Pings keep proxies from idling it out, tell the
 * runner the server is alive (it reconnects when they stop), and let the server drop
 * runners that stopped answering so their jobs go back to the queue.
 */
export function runnerHeartbeat(now = Date.now()): void {
  for (const conn of [...conns.values()]) {
    if (now - (lastHeard.get(conn) ?? now) > RUNNER_SILENCE_MS) {
      try { conn.close(4003, "No answer to pings"); } catch { /* already gone */ }
      runnerClosed(conn);
      continue;
    }
    try { conn.send({ type: "ping" }); } catch { /* close handling follows */ }
  }
}

export async function runnerOpened(conn: RunnerConn): Promise<void> {
  conns.get(conn.deviceId)?.close(4002, "Replaced by a newer connection");
  conns.set(conn.deviceId, conn);
  lastHeard.set(conn, Date.now());
  if (!heartbeat) { heartbeat = setInterval(() => runnerHeartbeat(), RUNNER_PING_MS); heartbeat.unref?.(); }
  await db.update(runnerDevices).set({ lastSeenAt: new Date() }).where(eq(runnerDevices.id, conn.deviceId));
  conn.send({ type: "welcome", deviceId: conn.deviceId, deviceName: conn.deviceName, protocol: RUNNER_PROTOCOL_VERSION });
  broadcastToUser(conn.userId, { type: "runner_status", deviceId: conn.deviceId, connected: true });
}

export function runnerClosed(conn: RunnerConn): void {
  if (conns.get(conn.deviceId) !== conn) return; // an older, replaced connection
  conns.delete(conn.deviceId);
  agentState.delete(conn.deviceId);
  broadcastToUser(conn.userId, { type: "runner_status", deviceId: conn.deviceId, connected: false });
  void (async () => {
    // Not yet accepted: hand it back so another of this person's computers can take it.
    await db.update(runnerJobs).set({ status: "queued", deviceId: null })
      .where(and(eq(runnerJobs.deviceId, conn.deviceId), eq(runnerJobs.status, "offered")));
    // Already running: the laptop may just be switching networks. Give it a while.
    // A preview isn't failed for this: its app keeps running on the computer, which reports
    // it again when it reconnects (the hello below settles it if the computer restarted).
    const running = await db.select({ id: runnerJobs.id }).from(runnerJobs)
      .where(and(eq(runnerJobs.deviceId, conn.deviceId), eq(runnerJobs.status, "running"), ne(runnerJobs.type, "preview")));
    for (const { id } of running) {
      if (lostTimers.has(id)) continue;
      lostTimers.set(id, setTimeout(() => {
        lostTimers.delete(id);
        if (conns.has(conn.deviceId)) return;
        void finishJob(id, conn.deviceId, { ok: false, error: `Lost contact with ${conn.deviceName}.` });
      }, LOST_RUNNER_GRACE_MS));
    }
    await dispatchQueued(conn.userId);
  })().catch(e => console.error("[runner] close handling failed:", e));
}

// One computer's messages are handled strictly in order, so its log reads in order.
const inbox = new WeakMap<RunnerConn, Promise<void>>();

export function runnerMessage(conn: RunnerConn, raw: string | Buffer): Promise<void> {
  lastHeard.set(conn, Date.now());
  const next = (inbox.get(conn) ?? Promise.resolve()).then(() => handleRunnerMessage(conn, raw));
  inbox.set(conn, next.catch(() => {}));
  return next;
}

async function handleRunnerMessage(conn: RunnerConn, raw: string | Buffer): Promise<void> {
  let msg: RunnerToServer;
  try { msg = JSON.parse(typeof raw === "string" ? raw : raw.toString("utf8")); }
  catch { conn.send({ type: "error", message: "Invalid JSON" }); return; }

  if (msg.type === "pong") return;
  if (msg.type === "agents") { await setAgents(conn, cleanAgents(msg.agents)); return; }
  if (msg.type === "hello") {
    if (typeof msg.protocol === "number") connProtocol.set(conn, msg.protocol);
    await db.update(runnerDevices).set({
      lastSeenAt: new Date(),
      platform: msg.platform?.slice(0, 40) ?? null,
      appVersion: msg.appVersion?.slice(0, 40) ?? null,
      claudeVersion: msg.claudeVersion?.slice(0, 80) ?? null,
      agents: Array.isArray(msg.agents) ? JSON.stringify(cleanAgents(msg.agents)) : null,
    }).where(eq(runnerDevices.id, conn.deviceId));
    if (Array.isArray(msg.agents)) await setAgents(conn, cleanAgents(msg.agents));
    // Anything this device was running that it no longer knows about died with it.
    const active = new Set(msg.activeJobIds ?? []);
    // A preview given up for dead while the computer was away (older servers did that), which
    // the computer is in fact still running: take it back. The computer re-reports its state.
    if (active.size) {
      const revived = await db.update(runnerJobs).set({ status: "running", error: null, finishedAt: null })
        .where(and(eq(runnerJobs.deviceId, conn.deviceId), eq(runnerJobs.type, "preview"), eq(runnerJobs.status, "failed"),
          inArray(runnerJobs.id, [...active].filter(id => typeof id === "string").slice(0, 50)), like(runnerJobs.error, "Lost contact%")))
        .returning({ id: runnerJobs.id });
      if (revived.length) console.log(`[runner] ${conn.deviceName}: took back ${revived.length} preview(s) it kept running`);
      // Likewise a build given up on while the computer slept or was offline: it carried on.
      await resumeLostJobs(conn, [...active]);
    }
    // Work left on a computer since removed (this one paired again, say) can't come back.
    await endJobsOfRemovedDevices(conn.userId);
    const mine = await db.select({ id: runnerJobs.id }).from(runnerJobs)
      .where(and(eq(runnerJobs.deviceId, conn.deviceId), eq(runnerJobs.status, "running")));
    for (const { id } of mine) {
      if (active.has(id)) { clearTimeout(lostTimers.get(id)); lostTimers.delete(id); }
      else await finishJob(id, conn.deviceId, { ok: false, error: `${conn.deviceName} restarted while this job was running.` });
    }
    await dispatchQueued(conn.userId);
    return;
  }

  if (!("jobId" in msg) || typeof msg.jobId !== "string") return;
  const job = await jobForDevice(msg.jobId, conn.deviceId);
  if (!job) { conn.send({ type: "error", message: `Unknown job ${msg.jobId}` }); return; }

  switch (msg.type) {
    case "job.accepted": {
      if (job.status !== "offered") return;
      await db.update(runnerJobs).set({ status: "running", startedAt: new Date() }).where(eq(runnerJobs.id, job.id));
      notify(job.id, { type: "accepted", deviceName: conn.deviceName });
      if (job.type === "preview") { await (await previews()).previewJobChanged({ ...job, status: "running" }, { type: "accepted", deviceName: conn.deviceName }); return; }
      await ticketUpdate(job, { status: "in_progress", queueStatus: "executing" },
        `Running on ${conn.deviceName} with ${agentLabel(job)}.`);
      return;
    }
    case "job.rejected": {
      if (job.status !== "offered") return;
      await db.update(runnerJobs).set({ status: "rejected", error: msg.reason?.slice(0, 500) ?? null, finishedAt: new Date() })
        .where(eq(runnerJobs.id, job.id));
      notify(job.id, { type: "rejected", reason: msg.reason });
      if (job.type === "preview") { await (await previews()).previewJobChanged(job, { type: "rejected", reason: msg.reason }); return; }
      await ticketUpdate(job, { status: "open", queueStatus: "none" },
        `${conn.deviceName} declined this job${msg.reason ? `: ${msg.reason.slice(0, 300)}` : "."}`);
      return;
    }
    case "job.progress": {
      if (job.status === "running") await logToTicket(job, String(msg.text).slice(0, 1000), "agent_progress");
      return;
    }
    case "job.event": {
      if (job.status !== "running" || !msg.event || typeof msg.event !== "object") return;
      if (msg.event.type === "session" && typeof msg.event.id === "string") {
        await db.update(runnerJobs).set({ agentSession: msg.event.id.slice(0, 200) }).where(eq(runnerJobs.id, job.id));
      }
      notify(job.id, { type: "event", event: msg.event });
      if ((msg.event.type === "limits" || msg.event.type === "result") && isAgentKind(job.agent)) {
        const userId = job.userId;
        await recordLocalAgentUsage(userId, job.agent, msg.event)
          .then(async () => broadcastToUser(userId, { type: "local_agent_usage", usage: await localAgentUsage(userId) }))
          .catch(error => console.warn("[runner] usage not saved:", (error as Error).message));
      }
      await logNormalizedEvent(job, msg.event);
      return;
    }
    case "job.preview": {
      if (job.type === "preview" && msg.update && typeof msg.update === "object") await (await previews()).applyPreviewUpdate(job, msg.update);
      return;
    }
    case "job.agent_event": {
      if (job.status === "running" && msg.event && typeof msg.event === "object") await logAgentEvent(job, msg.event);
      return;
    }
    case "job.finished": {
      await finishJob(job.id, conn.deviceId, msg);
      return;
    }
  }
}

// Loaded on first use: preview-job imports this module.
const previews = () => import("./preview-job.ts");

async function jobForDevice(jobId: string, deviceId: string) {
  const [job] = await db.select().from(runnerJobs).where(and(eq(runnerJobs.id, jobId), eq(runnerJobs.deviceId, deviceId))).limit(1);
  return job ?? null;
}

// ── Dispatch ─────────────────────────────────────────────────────────

export async function enqueueJob(input:
  | { userId: string; projectId: string; ticketId: string | null; type?: "claude_task"; payload: ClaudeTaskPayload }
  | { userId: string; projectId: string; ticketId?: null; conversationId: string; type: "chat_turn"; payload: ChatTurnPayload }
  | { userId: string; projectId: string; ticketId?: null; type: "preview"; payload: PreviewPayload }
  | { userId: string; projectId: string; ticketId?: null; type: "preview_data"; payload: PreviewDataPayload; deviceId: string }) {
  const [job] = await db.insert(runnerJobs).values({
    userId: input.userId,
    projectId: input.projectId,
    ticketId: input.ticketId ?? null,
    conversationId: "conversationId" in input ? input.conversationId : null,
    type: input.type ?? "claude_task",
    payload: JSON.stringify(input.payload),
    branch: "branch" in input.payload ? input.payload.branch : null,
    agent: "agent" in input.payload ? input.payload.agent ?? "claude" : null,
    // Pinned to one computer (a data operation goes to the one running the preview).
    ...("deviceId" in input ? { deviceId: input.deviceId } : {}),
  }).returning();
  await dispatchQueued(input.userId);
  const [fresh] = await db.select().from(runnerJobs).where(eq(runnerJobs.id, job!.id)).limit(1);
  return fresh!;
}

/** Offer this user's queued jobs, oldest first, to one of their connected devices. */
export async function dispatchQueued(userId: string): Promise<void> {
  if (!connectedRunnerFor(userId)) return;
  const queued = await db.select().from(runnerJobs)
    .where(and(eq(runnerJobs.userId, userId), eq(runnerJobs.status, "queued")))
    .orderBy(asc(runnerJobs.createdAt));
  for (const job of queued) {
    // A job some computers can't run (a preview on an older LFG Desktop) waits for one that can.
    const pinned = job.deviceId ? conns.get(job.deviceId) : undefined;
    if (job.deviceId && pinned?.userId !== userId) continue;
    const conn = pinned ?? connectedRunnerFor(userId, NEEDS_PROTOCOL[job.type] ?? 0);
    if (!conn || !canRun(conn, job.type)) continue;
    const agent = job.type === "claude_task" || job.type === "chat_turn" ? (isAgentKind(job.agent) ? job.agent : "claude") : null;
    if (agent && agentSignedOut(conn.deviceId, agent)) { await holdForSignIn(job, conn, agent); continue; }
    heldForSignIn.delete(job.id);
    const claimed = await db.update(runnerJobs).set({ status: "offered", deviceId: conn.deviceId })
      .where(and(eq(runnerJobs.id, job.id), eq(runnerJobs.status, "queued")))
      .returning({ id: runnerJobs.id });
    if (!claimed.length) continue;
    conn.send({ type: "job.offer", job: { id: job.id, type: job.type === "chat_turn" || job.type === "preview" || job.type === "preview_data" ? job.type : "claude_task", payload: JSON.parse(job.payload) } as never });
    notify(job.id, { type: "offered", deviceName: conn.deviceName });
    await logToTicket(job, `Sent to ${conn.deviceName}. Waiting for it to start.`, "agent_progress");
  }
}

/** Cancel one unfinished job (e.g. a chat turn the person stopped). */
export async function cancelJob(jobId: string): Promise<void> {
  const [job] = await db.update(runnerJobs).set({ status: "cancelled", finishedAt: new Date() })
    .where(and(eq(runnerJobs.id, jobId), inArray(runnerJobs.status, ["queued", ...ACTIVE]))).returning();
  if (job?.deviceId) conns.get(job.deviceId)?.send({ type: "job.cancel", jobId });
  clearTimeout(lostTimers.get(jobId)); lostTimers.delete(jobId);
}

/** Cancel every unfinished runner job on a ticket. Returns how many were active. */
export async function cancelTicketJobs(ticketId: string): Promise<number> {
  const jobs = await db.select().from(runnerJobs)
    .where(and(eq(runnerJobs.ticketId, ticketId), inArray(runnerJobs.status, ["queued", ...ACTIVE])));
  for (const job of jobs) {
    await db.update(runnerJobs).set({ status: "cancelled", finishedAt: new Date() }).where(eq(runnerJobs.id, job.id));
    if (job.deviceId) conns.get(job.deviceId)?.send({ type: "job.cancel", jobId: job.id });
    clearTimeout(lostTimers.get(job.id)); lostTimers.delete(job.id);
  }
  return jobs.length;
}

/**
 * Ticket jobs this computer is still running that the server gave up on while it was out of
 * touch (asleep, offline). The computer kept them going, so take them back: running again,
 * the ticket building, and a run paused on them carrying on. Their finish lands as usual.
 */
export async function resumeLostJobs(conn: Pick<RunnerConn, "deviceId" | "deviceName">, activeJobIds: unknown[]): Promise<number> {
  const ids = activeJobIds.filter((id): id is string => typeof id === "string").slice(0, 50);
  if (!ids.length) return 0;
  const revived = await db.update(runnerJobs).set({ status: "running", error: null, finishedAt: null })
    .where(and(eq(runnerJobs.deviceId, conn.deviceId), eq(runnerJobs.type, "claude_task"), eq(runnerJobs.status, "failed"),
      inArray(runnerJobs.id, ids), like(runnerJobs.error, "Lost contact%")))
    .returning();
  for (const job of revived) {
    notify(job.id, { type: "accepted", deviceName: conn.deviceName });
    if (!job.ticketId) continue;
    await ticketUpdate(job, { status: "in_progress", queueStatus: "executing" },
      `Back in touch with ${conn.deviceName}. It kept building while it was away, so the build carries on.`);
    let build = false;
    try { build = !!(JSON.parse(job.payload) as { build?: boolean }).build; } catch { /* not a build */ }
    if (build) {
      const { ticketBuildResumed } = await import("../build-queue.ts");
      await ticketBuildResumed(job.ticketId).catch(e => console.warn("[runner] resuming the build run failed:", (e as Error).message));
    }
  }
  if (revived.length) console.log(`[runner] ${conn.deviceName}: took back ${revived.length} job(s) it kept running while away`);
  return revived.length;
}

async function finishJob(jobId: string, deviceId: string,
  result: { ok: boolean; branch?: string; commitSha?: string | null; summary?: string; error?: string; sessionId?: string; mergeSha?: string; mergeError?: string; checks?: BuildCheck[] }): Promise<void> {
  clearTimeout(lostTimers.get(jobId)); lostTimers.delete(jobId);
  // The agent's login ran out (an older LFG Desktop, or it ran out mid-run): not the
  // ticket's failure. A build goes back to wait for the sign-in; a chat says so plainly.
  if (!result.ok && result.error && SIGNED_OUT_RE.test(result.error) && result.error.length < 1500) {
    const conn = conns.get(deviceId);
    const [current] = await db.select().from(runnerJobs)
      .where(and(eq(runnerJobs.id, jobId), eq(runnerJobs.deviceId, deviceId), inArray(runnerJobs.status, [...ACTIVE]))).limit(1);
    if (conn && current && (current.type === "claude_task" || current.type === "chat_turn")) {
      const agent: AgentKind = isAgentKind(current.agent) ? current.agent : "claude";
      const known = agentState.get(deviceId) ?? [];
      agentState.set(deviceId, known.some(a => a.kind === agent) ? known.map(a => a.kind === agent ? { ...a, signedIn: false } : a) : [...known, { kind: agent, version: "", signedIn: false }]);
      broadcastToUser(conn.userId, { type: "runner_agents", deviceId, deviceName: conn.deviceName, agents: agentState.get(deviceId) });
      if (current.type === "claude_task") {
        const held = await db.update(runnerJobs).set({ status: "queued", deviceId: null, error: null })
          .where(and(eq(runnerJobs.id, jobId), inArray(runnerJobs.status, [...ACTIVE]))).returning();
        if (held[0]) { await holdForSignIn(held[0], conn, agent); return; }
      } else {
        notify(jobId, { type: "signed_out", deviceId, deviceName: conn.deviceName, agent });
        result = { ...result, error: signedOutOn(agent, conn.deviceName) };
      }
    }
  }
  const updated = await db.update(runnerJobs).set({
    status: result.ok ? "succeeded" : "failed",
    commitSha: result.commitSha?.slice(0, 64) ?? null,
    // A preview keeps its state in summary; a finish without a summary leaves it alone.
    ...(result.summary !== undefined ? { summary: result.summary.slice(0, 4000) } : {}),
    error: result.error?.slice(0, 2000) ?? null,
    ...(result.sessionId ? { agentSession: result.sessionId.slice(0, 200) } : {}),
    finishedAt: new Date(),
  }).where(and(eq(runnerJobs.id, jobId), eq(runnerJobs.deviceId, deviceId), inArray(runnerJobs.status, [...ACTIVE])))
    .returning();
  const job = updated[0];
  if (!job) return; // cancelled, or already finished
  for (const key of toolRows.keys()) if (key.startsWith(`${jobId}:`)) toolRows.delete(key);
  notify(jobId, { type: "finished", ok: result.ok, summary: result.summary, error: result.error, sessionId: result.sessionId ?? job.agentSession ?? undefined });
  if (job.type === "preview") { await (await previews()).previewJobChanged(job, { type: "finished", ok: result.ok, error: result.error }); return; }
  if (job.type === "preview_data") return; // its caller is watching; no ticket to update
  if (result.checks?.length) await recordChecks(job, result.checks, conns.get(deviceId)?.deviceName ?? "your computer");

  if (!result.ok) {
    await ticketUpdate(job, { status: "failed", queueStatus: "none" }, `Build on your computer failed: ${result.error ?? "unknown error"}`, "cli_error");
    buildFinished(job, "failed");
    return;
  }
  const pushed = !!result.commitSha;
  // Nothing new this time, but the branch's earlier work is on the epic branch: a retry that
  // found the ticket already built and checked it. That's done, not a failure that pauses the run.
  const alreadyBuilt = !pushed && !!result.mergeSha;
  await ticketUpdate(job,
    pushed
      ? { status: "review", queueStatus: "none", githubBranch: result.branch ?? job.branch, githubCommitSha: result.commitSha!, lastExecutionAt: new Date() }
      : alreadyBuilt
        ? { status: "review", queueStatus: "none", githubBranch: result.branch ?? job.branch, lastExecutionAt: new Date() }
        : { status: "open", queueStatus: "none", lastExecutionAt: new Date() },
    pushed
      ? `Pushed ${(result.commitSha ?? "").slice(0, 7)} to ${result.branch ?? job.branch}.`
      : alreadyBuilt
        ? `${agentLabel(job)} found the work already on ${result.branch ?? job.branch} from an earlier attempt, checked it, and changed nothing.`
        : `${agentLabel(job)} finished without changing any files.`);
  await recordMerge(job, result);
  buildFinished(job, pushed || alreadyBuilt ? "complete" : "failed");
}

/**
 * The checks the build ran on the computer (tests, typecheck, lint, build), as the ticket's
 * Validation step: one row each, then the outcome. A check that fails the same way without
 * the ticket is shown as already failing, not as this ticket's failure.
 */
export function checksMessages(checks: BuildCheck[], deviceName: string): string[] {
  const icon = { passed: "✓", failed: "✕", preexisting: "⚠" } as const;
  const rows = checks.map(c => `[Validation] Validation check: ${icon[c.status]} ${c.name}${c.command ? ` (\`${c.command.slice(0, 120)}\`)` : ""}: ${c.status === "preexisting" ? "fails the same way without this ticket" : c.status}${c.detail ? ` — ${c.detail}` : ""}`);
  const failed = checks.filter(c => c.status === "failed");
  const already = checks.filter(c => c.status === "preexisting");
  rows.push(failed.length
    ? `[Validation] ❌ Checks failed on ${deviceName}: ${failed.map(c => c.name).join(", ")}.`
    : `[Validation] ✅ Validation passed on ${deviceName}: ${checks.length - already.length} of ${checks.length} checks passed${already.length ? `; ${already.map(c => c.name).join(", ")} already failed before this ticket` : ""}.`);
  return rows;
}

async function recordChecks(job: typeof runnerJobs.$inferSelect, checks: BuildCheck[], deviceName: string) {
  for (const text of checksMessages(checks, deviceName)) await logToTicket(job, text, text.includes("❌") ? "cli_error" : "agent_progress");
}

/** The computer merged (or couldn't merge) the ticket branch into its epic branch. */
async function recordMerge(job: typeof runnerJobs.$inferSelect, result: { mergeSha?: string; mergeError?: string }) {
  if (!job.ticketId || (!result.mergeSha && !result.mergeError)) return;
  let target = "the epic branch";
  try { target = (JSON.parse(job.payload) as { mergeInto?: string }).mergeInto ?? target; } catch { /* keep the default */ }
  if (result.mergeSha) {
    await db.update(projectTickets).set({ githubMergeStatus: "merged", githubMergeCommitSha: result.mergeSha.slice(0, 64), updatedAt: new Date() })
      .where(eq(projectTickets.id, job.ticketId));
    await logToTicket(job, `Merged into ${target} (${result.mergeSha.slice(0, 7)}).`, "command");
    const [ticket] = await db.select({ epicId: projectTickets.epicId }).from(projectTickets).where(eq(projectTickets.id, job.ticketId)).limit(1);
    if (ticket?.epicId) {
      const { maybeSubmitEpicForReview } = await import("../epics.ts");
      await maybeSubmitEpicForReview(ticket.epicId).catch(e => console.warn("[runner] epic review hand-off failed:", (e as Error).message));
    }
  } else {
    await db.update(projectTickets).set({ githubMergeStatus: "merge_failed", updatedAt: new Date() }).where(eq(projectTickets.id, job.ticketId));
    await logToTicket(job, `${result.mergeError} The ticket's work is saved on its branch; use Push & Merge on the ticket to try again.`, "cli_error");
  }
  const ownerId = await projectOwner(job.projectId);
  for (const userId of new Set([ownerId, job.userId].filter(Boolean) as string[])) {
    broadcastToUser(userId, { type: "ticket_status", ticketId: job.ticketId, mergeStatus: result.mergeSha ? "merged" : "merge_failed" });
  }
}

/** A ticket build on a computer finished: report it like a cloud build, so a build run moves on. */
function buildFinished(job: typeof runnerJobs.$inferSelect, status: "complete" | "failed") {
  if (!job.ticketId || job.type === "chat_turn") return;
  let build = false;
  try { build = !!(JSON.parse(job.payload) as { build?: boolean }).build; } catch { /* not a build */ }
  if (!build) return;
  const durationMs = job.startedAt ? Date.now() - job.startedAt.getTime() : undefined;
  emit({ type: "ticket.execution_finished", ticketId: job.ticketId, projectId: job.projectId, status, exitCode: status === "complete" ? 0 : 1, durationMs });
}

// ── Ticket side effects ──────────────────────────────────────────────

type TicketPatch = Partial<typeof projectTickets.$inferInsert>;

async function projectOwner(projectId: string): Promise<string | undefined> {
  const [row] = await db.select({ ownerId: projects.ownerId }).from(projects).where(eq(projects.id, projectId)).limit(1);
  return row?.ownerId;
}

async function ticketUpdate(job: typeof runnerJobs.$inferSelect, patch: TicketPatch, message: string,
  logType: "agent_progress" | "cli_error" = "agent_progress") {
  if (!job.ticketId) return;
  await db.update(projectTickets).set({ ...patch, updatedAt: new Date() }).where(eq(projectTickets.id, job.ticketId));
  const ownerId = await projectOwner(job.projectId);
  await addLog(job.ticketId, message, logType, ownerId);
  for (const userId of new Set([ownerId, job.userId].filter(Boolean) as string[])) {
    broadcastToUser(userId, { type: "ticket_status", ticketId: job.ticketId, status: patch.status, queueStatus: patch.queueStatus });
  }
}

async function logToTicket(job: typeof runnerJobs.$inferSelect, text: string,
  type: "agent_progress" | "ai_response" | "command" | "cli_error") {
  if (!job.ticketId || !text.trim()) return;
  await addLog(job.ticketId, text, type, await projectOwner(job.projectId));
}

/** Any agent's normalized events → ticket log rows (text, tool calls, tool output folded in). */
async function logNormalizedEvent(job: typeof runnerJobs.$inferSelect, event: AgentEvent) {
  if (!job.ticketId) return;
  const ownerId = await projectOwner(job.projectId);
  switch (event.type) {
    case "text":
      if (event.text.trim()) await addLog(job.ticketId, event.text, "ai_response", ownerId);
      return;
    case "tool_start": {
      const label = event.summary || formatToolUse(event.name, event.input ?? {});
      const logId = await addLog(job.ticketId, label, "command", ownerId);
      if (event.id && logId) toolRows.set(`${job.id}:${event.id}`, logId);
      return;
    }
    case "tool_result": {
      const key = `${job.id}:${event.id}`;
      const logId = toolRows.get(key);
      if (logId) { await attachLogOutput(logId, event.output, job.ticketId, ownerId); toolRows.delete(key); }
      return;
    }
    case "result":
      if (event.isError) await addLog(job.ticketId, `Agent error: ${event.text ?? "unknown"}`.slice(0, 1000), "cli_error", ownerId);
      return;
  }
}

/** Claude Code stream-json → ticket log rows (protocol 1 runners). */
async function logAgentEvent(job: typeof runnerJobs.$inferSelect, event: Record<string, unknown>) {
  if (!job.ticketId) return;
  const ownerId = await projectOwner(job.projectId);
  const message = event.message as { content?: unknown } | undefined;
  const blocks = Array.isArray(message?.content) ? message!.content as Array<Record<string, any>> : [];
  if (event.type === "assistant") {
    for (const block of blocks) {
      if (block.type === "text" && typeof block.text === "string" && block.text.trim()) {
        await addLog(job.ticketId, block.text, "ai_response", ownerId);
      } else if (block.type === "tool_use" && typeof block.name === "string") {
        const logId = await addLog(job.ticketId, formatToolUse(block.name, block.input ?? {}), "command", ownerId);
        if (block.id && logId) toolRows.set(`${job.id}:${block.id}`, logId);
      }
    }
  } else if (event.type === "user") {
    for (const block of blocks) {
      if (block.type !== "tool_result") continue;
      const text = typeof block.content === "string" ? block.content
        : Array.isArray(block.content) ? block.content.map((b: { text?: string }) => b.text ?? "").join("\n") : "";
      const key = `${job.id}:${block.tool_use_id ?? ""}`;
      const logId = toolRows.get(key);
      if (logId) { await attachLogOutput(logId, text, job.ticketId, ownerId); toolRows.delete(key); }
    }
  } else if (event.type === "result" && event.is_error) {
    await addLog(job.ticketId, `Claude Code error: ${String(event.result ?? event.subtype ?? "unknown")}`.slice(0, 1000), "cli_error", ownerId);
  }
}

/** Test hook: when a runner was last heard from. */
export function _setRunnerLastHeardForTests(conn: RunnerConn, at: number) { lastHeard.set(conn, at); }

/** Test hook: forget connections and timers between test cases. */
export function _resetRunnerHubForTests() {
  conns.clear();
  if (heartbeat) { clearInterval(heartbeat); heartbeat = null; }
  for (const t of lostTimers.values()) clearTimeout(t);
  lostTimers.clear();
  toolRows.clear();
  agentState.clear();
  heldForSignIn.clear();
}
