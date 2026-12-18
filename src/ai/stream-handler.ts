import { savedChatArtifact } from "./chat-artifacts.ts";
import { providerErrorMessage, safeErrorReason } from './provider-error.ts';
import { wrapGraphConnectorTools } from "../services/document-graph-connectors.ts";
import { withChatDiagnostics, chatStage, chatDiagnostic, chatConversation } from './chat-diagnostics.ts';
import { abortable, cancellableStream, trackTurnTools } from './stream-cancellation.ts';
import { compactContext, estimateContextTokens, handoffInstruction, summaryLimit, type CompactionStage } from './context-compaction.ts';
import { contextProfile, recordTokenScale, tokenScale } from './context-profile.ts';
import { loadConversationHandoff, saveConversationCheckpoint } from './conversation-handoff.ts';
import { planTools, planContext, planProgress } from './tools/plan-tools.ts';
import { isContextOverflow, turnContextBlock, appendToLastUser, LENGTH_NUDGE, STEP_LIMIT_NUDGE, CONTEXT_INSTRUCTIONS, PLAN_INSTRUCTIONS } from './turn-context.ts';
import { HIDDEN_USER_ROLES } from '../services/build-summary-turn.ts';
import {compactToolSteps} from './history-budget.ts';
import { emptyTurnContent, shouldContinuePromise, shouldAskWithCard, continuationMessages } from './turn-completion.ts';
export { endsOnUnkeptPromise } from './turn-completion.ts';
import {linkTicketDocumentsTool} from "./tools/ticket-document-tools.ts";
import { previewActionTool } from './tools/preview-action-tools.ts';
import { chatDocumentContext } from '../services/chat-document-text.ts';
import { withConversationContext } from "./tools/conversation-context.ts";
import { currentUsage, withUsage, withUsageOperation } from "./usage-context.ts";
import { availableChatModels } from "../services/available-models.ts";
import { streamText, stepCountIs, generateText, asSchema, type LanguageModel } from "ai";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { db } from "../config/db.ts";
import { getChatAccess } from "../services/chat-access.ts";
import { messages, conversations, modelSelections, agentRoles, chatFiles } from "../db/schema/chat.ts";
import { llmApiKeys } from "../db/schema/users.ts";
import { projects } from "../db/schema/projects.ts";
import { resolveLlmGrants, llmKeyUserId, userLlmAccess } from "../services/llm-access.ts";
import { projectFiles } from "../db/schema/documents.ts";
import { readingTools, READING_INSTRUCTIONS } from './reading-policy.ts';
import { projectTickets, ticketLogs, ticketAddenda } from "../db/schema/tickets.ts";
import { projectEnvironments } from "../db/schema/project-environments.ts";
import { eq, and, desc, inArray, sql } from "drizzle-orm";
import { getModel, getModelWithSearch, getProviderName, getLiteModel, getGoogleVisionModel, DEFAULT_MODEL_KEY } from "./provider.ts";
import { withCaching } from "./prompt-cache.ts";
import { toolsProduct, toolsTurbo } from "./tools/index.ts";
import { createInstantTools } from "./tools/instant-tools.ts";
import { setDocumentWsBroadcast, setTicketWsBroadcast } from "./tools/index.ts";
import { setMiscWsBroadcast } from "./tools/index.ts";
import { getProductSystemPrompt } from "./prompts/product.ts";
import { normalizeAskUserQuestions } from "./tools/misc-tools.ts";
import { getInstantSystemPrompt } from "./prompts/instant.ts";
import { getAgentSystemPrompt } from "./prompts/agent.ts";
import { readWorkflow } from "../services/agent-workflow.ts";
import { getAgentByConversation } from "../services/agent-manager.ts";
import { createAgentTools, createWebResearchTools } from "./tools/agent-tools.ts";
import { broadcastToUser, getConnection } from "../ws/connection-manager.ts";
import { getComposioTools, listConnectors } from "../services/composio-manager.ts";
import { downloadBinary } from "../services/s3.ts";
import { createPreviewInspectTool, createPreviewRunTool } from "../services/dev-preview.ts";
import type { ServerWebSocket } from "bun";
import type { WsData } from "../ws/types.ts";
import { withUserSubscription } from "../services/subscription-execution.ts";
import { withoutSubscription } from "./subscription-context.ts";
import { currentSubscription } from "./subscription-context.ts";

// Rows loaded per turn. Normally only the ~20-40 since the saved checkpoint matter; the
// margin above OVERDUE_ROWS (80) means a backlog is condensed before any row falls outside.
const MAX_HISTORY = 120;
const MAX_STEPS = 80;
const FLUSH_CHARS = 80;
const FLUSH_MS = 80;

// ── Tool names whose arguments should be streamed to the right panel ──────────
const DOCUMENT_STREAM_TOOLS = new Set([
  "streamDocumentContent",
]);

// ── Instant-mode "card" tools that OWN the rest of the turn ──────────────────
// The card UI is the final output; any assistant text emitted AFTER one of these
// renders below the card, out of order (DeepSeek often ignores the "no text after
// the tool call" rule). Suppress trailing text once one fires — display + DB.
const TURN_CLOSING_TOOLS = new Set([
  "propose_plan",
  "propose_design",
  "create_instant_app",
]);

// ── Web search tool names (provider-specific) — notify user immediately ──────
const WEB_SEARCH_TOOLS = new Set([
  "web_search",           // OpenAI & Anthropic
  "google_search",        // Google
  "web_search_20250305",  // Anthropic alternate name
]);

// ── Strip web-search citation artifacts from AI responses ────────────────────
// OpenAI web search injects various citation markers:
//   【cite†turn0search0】  (unicode brackets)
//   ≡cite≡turn0search0≡   (triple-bar variant)
//   citeturn0search0       (bare, no delimiters)
//   (domain.com)(domain.com) trailing URL noise
const CITATION_PATTERNS = [
  /\u3010cite\u2020[^\u3011]*\u3011/g,          // 【cite†...】
  /\u2261cite\u2261[^\u2261]*\u2261/g,           // ≡cite≡...≡
  /\bcite(?:turn\d+search\d+)+\b/g,              // bare citeturn0search0...
  /\(https?:\/\/[^)]*\?utm_source=openai\)/g,    // (url?utm_source=openai)
];
/** Sent ONLY inside the retry pass when the reply ended with questions written as text. */
const ASK_WITH_CARD_NUDGE =
  "Your reply ended with questions for the user written as text. Call askUser now with those same " +
  "questions (up to 4), each with 2-4 short suggested options. Write no other text.";

/** Sent as a user turn ONLY inside the retry pass — never stored in the transcript. */
const CONTINUE_NUDGE =
  "You ended your turn describing what you were about to do, but you didn't do it — " +
  "Earlier tool calls do not complete the next action you explicitly promised. " +
  "Continue only work already authorized by the user. Reuse the tool results below; do not repeat completed writes. If the next action needs missing input or approval, ask for it instead. " +
  "Do not restate the plan, do not apologise, and do not end another turn without either " +
  "calling a tool or giving the complete answer.";


function stripCitations(text: string): string {
  let cleaned = text;
  for (const re of CITATION_PATTERNS) {
    cleaned = cleaned.replace(re, "");
  }
  return cleaned;
}

function toolFileType(_toolName: string, accumulated: string): string {
  // streamDocumentContent carries fileType in args
  const m = accumulated.match(/"fileType"\s*:\s*"([^"\\]*)"/);
  return m?.[1] ?? "document";
}

// State for extracting "content" field value from streaming JSON args
interface DocStreamState {
  toolName: string;
  accumulated: string;
  contentStartPos: number | null; // position AFTER the opening quote of content value
  lastSentPos: number;
  panelOpened: boolean; // whether we've sent the initial file_stream notification
}

// Advance through `state.accumulated` starting at `lastSentPos`, decode JSON
// escapes, and return any newly available content characters.
function drainContentDelta(state: DocStreamState): string {
  if (state.contentStartPos === null) return "";
  const slice = state.accumulated.slice(state.lastSentPos);
  let out = "";
  let i = 0;
  while (i < slice.length) {
    const ch = slice[i];
    if (ch === '"') { i++; break; }            // end of JSON string value
    if (ch !== "\\") { out += ch; i++; continue; }
    if (i + 1 >= slice.length) break;           // incomplete escape — wait
    const esc = slice[i + 1]!;
    if (esc === "u") {
      if (i + 5 >= slice.length) break;         // incomplete unicode — wait
      out += String.fromCharCode(parseInt(slice.slice(i + 2, i + 6), 16));
      i += 6;
    } else {
      const MAP: Record<string, string> = {
        '"': '"', "\\": "\\", n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", "/": "/",
      };
      out += MAP[esc] ?? esc;
      i += 2;
    }
  }
  state.lastSentPos += i;
  return out;
}

// Wire up the WS broadcaster for streaming tools
const wsBroadcast = (userId: string, data: object) => broadcastToUser(userId, data);
setDocumentWsBroadcast(wsBroadcast);
setTicketWsBroadcast(wsBroadcast);
setMiscWsBroadcast(wsBroadcast);

export interface StreamRequest {
  ws: ServerWebSocket<WsData>;
  userId: string;
  userMessage: string;
  /** The user dictated this message — recorded so history can show the mic. */
  isVoice?: boolean;
  conversationId?: string;
  projectId?: string;
  turboMode?: boolean;
  instantMode?: boolean;
  userRole?: string;
  file?: { id?: string; name?: string; type?: string; size?: number } | null;
  /** All attachments on this message (multi-file). `file` is kept as the first, for compat. */
  files?: Array<{ id?: string; name?: string; type?: string; size?: number }>;
  /** Tickets referenced via @ticket — their context is injected into the model. */
  mentionedTickets?: Array<{ id: string; key?: string; name?: string; branch?: string }>;
  abortController: AbortController;
  /** Why the abort fired, if it did — only the caller knows whether the socket
   *  closed, the user pressed Stop, or the idle watchdog gave up. */
  abortReason?: () => string | undefined;
  /** Called on every stream event (chunk / tool call / step) — lets the caller's
   *  watchdog treat this as an IDLE timer (fires only when the model truly goes
   *  silent) instead of killing a long-but-active agentic run at a fixed wall clock. */
  onActivity?: () => void;
  onAssistantMessageId?: (id: string) => void;
}

// Providers whose configured models can view images directly (multimodal) — these get
// the image attached natively; text-only models (DeepSeek/Kimi/GLM) go through the
// Google-only vision pre-pass (analyzeImage) instead.
const VISION_NATIVE = new Set(["anthropic", "openai", "google"]);

// Read/inspect tools — grouped under a persistent "Gathering information…" status so the
// user sees ONE steady indicator (not a flicker) with the SPECIFIC action beneath it.
export const INVESTIGATION_TOOLS = new Set([
  "queryCodebase", "compareBranches", "inspectPreview", "getFileContent", "getFileList", "getDocumentComments", "getDocumentChanges",
  "getRecentActivities", "getTicketDetails", "getPendingTickets", "getProjectContext",
]);

/** A short, human line describing WHAT a tool call is actually doing, from its args —
 *  so the status pill can say "Reading src/foo.ts on feature/cal-7" instead of a bare
 *  "Inspect preview". Returns "" when there's nothing specific to add. */
/** What a long tool input is, for the "Writing …" progress line. */
const TOOL_INPUT_LABELS: Record<string, string> = {
  createTickets: "the ticket", updateTicketDetails: "the ticket update", quickChange: "the change request",
  sendTicketMessage: "the change for the ticket", runInPreview: "the check", saveNote: "the note", drawOnWhiteboard: "the drawing", saveEvalSuite: "the evals",
};

/**
 * A readable name for any tool, used when toolActionDetail has nothing specific to say.
 *
 * Without this the saved trail only kept the handful of tools that produce a detail
 * string, so a turn the user watched run nine steps replayed as one after a refresh.
 */
const TOOL_LABELS: Record<string, string> = {
  loadSkill: "Loading skill",
  updatePlan: "Updating the plan",
  getProjectDashboard: "Loading project dashboard",
  getFileList: "Listing the project files",
  getFileContent: "Reading a file",
  queryCodebase: "Reading the codebase",
  compareBranches: "Comparing branches on GitHub",
  getPreviewDiagnostics: "Reading app and worker logs",
  inspectPreview: "Inspecting the live preview",
  handlePreview: "Restarting the preview app",
  streamDocumentContent: "Writing a document",
  patchFileContent: "Editing a document",
  updateFileContent: "Updating a document",
  previewPage: "Generating preview page",
  createTickets: "Creating tickets",
  updateTicket: "Updating a ticket",
  updateTicketDetails: "Updating ticket details",
  getPendingTickets: "Checking pending tickets",
  getTicketDetails: "Loading ticket details",
  getNextTicket: "Finding the next ticket",
  scheduleTickets: "Scheduling the build",
  queueTicketExecution: "Queueing a build",
  retryTicket: "Retrying a ticket",
  sendTicketMessage: "Sending instructions to the ticket agent",
  startEpic: "Starting an epic",
  addToEpic: "Adding to the epic",
  checkEpicOverlap: "Checking for overlapping work",
  getEpicStatus: "Checking epic status",
  listTicketsForEpic: "Listing the epic's tickets",
  getRecentActivities: "Checking recent activity",
  lookupTechnologySpecs: "Researching technology",
  setProjectStack: "Recording the stack",
  captureProjectName: "Naming the project",
  getProjectEnvVars: "Reading environment variables",
  registerRequiredEnvVars: "Registering environment variables",
  setEnvVar: "Setting an environment variable",
  listWhiteboards: "Looking at the whiteboards",
  readWhiteboard: "Reading the whiteboard",
  createWhiteboard: "Creating a whiteboard",
  drawOnWhiteboard: "Drawing on the whiteboard",
  listEvalSuites: "Looking at the evals",
  readEvalSuite: "Reading the evals",
  saveEvalSuite: "Writing the evals",
  runEvals: "Starting the evals",
  readEvalResults: "Reading the eval results",
};

export function toolLabel(toolName: string): string {
  if (TOOL_LABELS[toolName]) return TOOL_LABELS[toolName]!;
  // camelCase → "Camel case", so an unmapped tool still reads as something.
  const words = toolName.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function toolActionDetail(toolName: string, input: unknown): string {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  const clip = (v: string, n = 72) => (v.length > n ? v.slice(0, n).trimEnd() + "…" : v);
  try {
    switch (toolName) {
      case "loadSkill": return `Loading skill: ${clip(s(o.id) || "unknown", 72)}`;
      case "queryCodebase": {
        const q = clip(s(o.question), 64);
        const br = s(o.branch) || (o.ticketId ? `ticket ${clip(s(o.ticketId), 10)}` : "");
        return `Reading the codebase${br ? ` on ${br}` : ""}${q ? ` — ${q}` : ""}`;
      }
      case "inspectPreview": {
        const reason = clip(s(o.reason), 64);
        const cmd = clip(s(o.command), 56);
        const where = s(o.workdir) && s(o.workdir) !== "preview" ? ` [${clip(s(o.workdir), 24)}]` : "";
        if (reason) return `Inspecting the live preview${where} — ${reason}`;
        return cmd ? `Inspecting the preview${where}: ${cmd}` : "Inspecting the live preview";
      }
      case "getFileContent": return `Reading ${clip(s(o.path) || s(o.filename) || s(o.fileName) || s(o.name) || "a file", 60)}`;
      case "getFileList": return "Listing the project files";
      case "getTicketDetails": return "Loading ticket details";
      case "getRecentActivities": return "Checking recent activity";
      case "createTickets": {
        const arr = Array.isArray(o.tickets) ? (o.tickets as unknown[]) : [];
        return arr.length ? `Creating ${arr.length} ticket${arr.length > 1 ? "s" : ""}` : "";
      }
      default: return "";
    }
  } catch { return ""; }
}

/**
 * Build a system-context block describing the @ticket-referenced tickets: each
 * ticket's spec, git branch, acceptance criteria, pending addenda, and a short
 * "what's been done" history — so the chat model answers in the ticket's context.
 */
async function buildTicketMentionContext(ticketIds: string[]): Promise<string> {
  const ids = [...new Set(ticketIds.filter(Boolean))].slice(0, 4);
  if (!ids.length) return "";
  const tickets = await db.select().from(projectTickets).where(inArray(projectTickets.id, ids)).catch(() => []);
  if (!tickets.length) return "";
  const parts: string[] = [];
  for (const t of tickets) {
    const branch = t.githubBranch || `feature/ticket-${t.id}`;
    const ac = (t.acceptanceCriteria as string[] | null) ?? [];
    const [addenda, done] = await Promise.all([
      db.select({ d: ticketAddenda.description }).from(ticketAddenda)
        .where(and(eq(ticketAddenda.ticketId, t.id), eq(ticketAddenda.status, "pending"))).catch(() => []),
      db.select({ m: ticketLogs.command }).from(ticketLogs)
        .where(and(eq(ticketLogs.ticketId, t.id), eq(ticketLogs.logType, "ai_response")))
        .orderBy(desc(ticketLogs.createdAt)).limit(2).catch(() => []),
    ]);
    parts.push(
      `### ${t.ticketKey ? t.ticketKey + " — " : ""}${t.name}\n` +
      `- Status: ${t.status} · Branch: \`${branch}\` (ticket branch; mentioning it does not change the selected Preview)\n` +
      (t.description ? `- Spec: ${String(t.description).replace(/\s+/g, " ").slice(0, 1200)}\n` : "") +
      (ac.length ? `- Acceptance criteria: ${ac.map((c) => `(${c})`).join(" ")}\n` : "") +
      (addenda.length ? `- Pending change requests: ${addenda.map((a) => a.d).join(" | ")}\n` : "") +
      (done.length ? `- Recently done: ${done.map((x) => (x.m ?? "").replace(/\s+/g, " ").slice(0, 200)).join(" || ")}\n` : "")
    );
  }
  return `The user is asking about the following ticket(s). Answer in this context. Ticket mentions do not select a preview; inspect the current preview state before making claims about it.\n\n${parts.join("\n")}`;
}

/** If the live Preview is serving a ticket's branch, return a system note pinning the
 *  model to it — so it reads the RIGHT branch for a screenshot/bug question (the preview's
 *  worktree via inspectPreview, the feature branch via queryCodebase). "" when the preview
 *  is idle or on the default branch (nothing to disambiguate). */
async function buildPreviewBranchContext(projectId: string): Promise<string> {
  const [env] = await db.select({ branch: projectEnvironments.previewBranch, status: projectEnvironments.previewStatus })
    .from(projectEnvironments).where(eq(projectEnvironments.projectId, projectId)).limit(1).catch(() => [] as any[]);
  const branch = env?.branch;
  if (!branch || branch === "(default)" || env?.status !== "running") return "";
  const [tk] = await db.select({ id: projectTickets.id, key: projectTickets.ticketKey, name: projectTickets.name })
    .from(projectTickets).where(and(eq(projectTickets.projectId, projectId), eq(projectTickets.githubBranch, branch))).limit(1).catch(() => [] as any[]);
  const who = tk ? `${tk.key ? tk.key + " — " : ""}${tk.name}` : "";
  return `The LIVE Preview the user is looking at is currently serving branch \`${branch}\`${who ? ` (ticket ${who})` : ""} — NOT the default branch. When the user's message or a screenshot is about what they see in the preview:\n` +
    `- inspectPreview already runs in THIS checkout (the branch's worktree), so use it to see the running app.\n` +
    `- For code questions about it, call queryCodebase with ${tk ? `ticketId "${tk.id}" (or ` : ""}branch \`${branch}\`${tk ? ")" : ""} so you read THIS branch — reading the default branch would show different code and lead you to the wrong conclusion.\n` +
    `Everything else — what the app does, planning a new feature, a requirements or analysis doc — is about the latest code on the default branch, not this preview: read it with queryCodebase without a branch, and do not read the preview's folder for it. Mention this branch only if it changes the answer.`;
}

/** Describe an image using GOOGLE (Gemini) ONLY — the cheapest vision option and, per
 *  product decision, the only provider we use for the text-only-model image pre-pass.
 *  Uses the user's Google key if present, else the server env key. Returns the text
 *  description, or null if no key is configured / it fails. */
export async function analyzeImage(bytes: Uint8Array, mediaType: string, userApiKeys: any): Promise<string | null> {
  try {
    const model = getGoogleVisionModel(userApiKeys, { allowEnvFallback: true });
    const { text } = await generateText({
      model,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: "Describe this screenshot/image in precise detail for another AI that CANNOT see it. Extract ALL visible text verbatim, name the page/section, describe the UI layout and any data, charts, errors, or code. Be factual — do not guess." },
          { type: "image", image: bytes, mediaType },
        ],
      }],
      maxOutputTokens: 1000,
    });
    const out = text?.trim() || null;
    if (out) { console.log(`[vision] described image via google (${out.length} chars)`); return out; }
  } catch (e) {
    console.warn(`[vision] google describe failed:`, (e as Error).message?.slice(0, 200));
  }
  return null;
}

/** Read an uploaded chat file's raw bytes (S3 or local disk). */
export async function readImageBytes(fileId: string): Promise<Uint8Array | null> {
  try {
    const [cf] = await db.select().from(chatFiles).where(eq(chatFiles.id, fileId));
    if (cf?.filePath?.startsWith("s3:")) { const { body } = await downloadBinary(cf.filePath.slice(3)); return new Uint8Array(body); }
    if (cf?.filePath) return new Uint8Array(await fs.readFile(path.resolve(cf.filePath)));
  } catch (e) { console.warn(`[vision] could not read uploaded image:`, (e as Error).message?.slice(0, 120)); }
  return null;
}

/** Describe any IMAGE attachments as text via the Gemini pre-pass, so a text-only agent
 *  (e.g. the @preview shell agent) can "see" a screenshot. Returns "" if none/failed. */
export async function describeAttachedImages(
  files: Array<{ id?: string; name?: string; type?: string }> | undefined,
  userApiKeys?: any,
): Promise<string> {
  const imgs = (files || []).filter((f) => f.id && (f.type || "").startsWith("image/"));
  if (!imgs.length) return "";
  const parts = await Promise.all(imgs.map(async (f) => {
    const bytes = await readImageBytes(f.id!);
    if (!bytes) return "";
    const desc = await analyzeImage(bytes, f.type || "image/png", userApiKeys);
    return desc ? `[Attached image "${f.name || f.id}" — a vision model's description of it, treat as ground truth:\n${desc}]` : "";
  }));
  return parts.filter(Boolean).join("\n\n");
}

export async function handleStream(req: StreamRequest): Promise<{ conversationId: string }> {
  return withChatDiagnostics({conversationId:req.conversationId, projectId:req.projectId, signal:req.abortController.signal}, () => withUsage({ userId: req.userId, operation: "chat" }, async () =>
    // A turn answered on the person's computer needs no server model or subscription.
    await answersOnTheirComputer(req)
      ? withoutSubscription(() => handleStreamInternal(req))
      : withUserSubscription(req.userId, req.projectId, () => handleStreamInternal(req))));
}

/** Same rule as handleStreamInternal's useLocal: a chat (an Agent's included) of someone with local AI on. */
async function answersOnTheirComputer(req: StreamRequest): Promise<boolean> {
  if (req.instantMode) return false;
  const { localAiSettings } = await import("../services/runner/opt-in.ts");
  return (await localAiSettings(req.userId)).enabled;
}

async function handleStreamInternal(req: StreamRequest): Promise<{ conversationId: string }> {
  const { ws, userId, projectId, turboMode, instantMode, abortController, isVoice } = req;
  // An Agent chat message loses any pasted API key before it is saved or sent (step 1b).
  let userMessage = req.userMessage;

  chatStage('conversation_setup');
  // ── 1. Resolve or create conversation ───────────────────────────────────────
  let convId = req.conversationId;
  // Whether this turn is an owner/admin continuing SOMEONE ELSE's shared chat.
  // Their messages get attributed so the transcript doesn't silently mix voices.
  let writingAsGuest = false;
  if (convId) {
    // Verify the conversation actually exists — stale URLs can reference deleted conversations
    const [existing] = await db.select({ id: conversations.id }).from(conversations).where(eq(conversations.id, convId)).limit(1);
    if (!existing) {
      console.log(`[stream] Conversation ${convId} not found in DB, creating new one`);
      convId = undefined;
    } else {
      // Existence is NOT permission. Without this, any caller holding a conversation
      // id could post into it — including across projects they aren't a member of.
      const access = await getChatAccess(convId, userId);
      if (!access.canWrite) {
        console.warn(`[stream] user ${userId} denied write on conversation ${convId}`);
        ws.send(JSON.stringify({
          type: "error",
          error: access.canRead
            ? "This chat belongs to a teammate. You can read it, but only its author (or a project admin) can continue it."
            : "You don't have access to this conversation.",
        }));
        return { conversationId: convId };
      }
      writingAsGuest = access.actingAsGuest;
    }
  }
  if (!convId) {
    const [conv] = await db
      .insert(conversations)
      .values({ userId, projectId: projectId ?? null, title: (userMessage || "New conversation").slice(0, 50) })
      .returning();
    convId = conv!.id;
    // Notify client of new conversation
    ws.send(JSON.stringify({ type: "conversation_created", conversationId: convId }));
  }

  // Bind THIS connection to the conversation as early as possible so conversation-scoped
  // broadcasts (instant build status/notifications) that fire during this turn reach the
  // owning tab — and ONLY the owning tab. Without this, a brand-new instant tab isn't
  // bound yet when its first build broadcasts, and the messages leak to other tabs.
  const _conn = getConnection(ws);
  if (_conn) _conn.conversationId = convId;

  chatConversation(convId!);
  chatStage('history_and_context');
  // ── 1b. Detect agent conversation ────────────────────────────────────────────
  const agentRecord = convId ? await getAgentByConversation(convId) : null;

  // ── 1c. Keys pasted into an Agent chat ───────────────────────────────────────
  // Stored as the agent's encrypted Secrets; the message keeps "[secret NAME]" in their place,
  // so the key is never saved as chat text or sent to a model (services/secret-guard.ts).
  let pastedSecrets: string[] = [];
  if (agentRecord && userMessage) {
    const captured = await (await import("../services/secret-guard.ts")).capturePastedSecrets(userMessage, agentRecord)
      .catch((error) => { console.error("[stream] could not store a pasted key:", (error as Error).message); return null; });
    if (captured?.saved.length) {
      userMessage = captured.text;
      pastedSecrets = captured.saved;
      ws.send(JSON.stringify({ type: "user_message_redacted", agent_id: agentRecord.agentId, content: userMessage, keys: pastedSecrets }));
    }
  }

  // ── 2. Save user message ─────────────────────────────────────────────────────
  if (currentUsage()) currentUsage()!.conversationId = convId;
  const [userMsgRow] = await db.insert(messages).values({
    conversationId: convId,
    role: "user",
    content: userMessage,
    isVoice: !!isVoice,
    ...(req.userRole && HIDDEN_USER_ROLES.includes(req.userRole) ? { userRole: req.userRole } : {}),
    // Only stamped when someone OTHER than the conversation's author wrote it.
    authorId: writingAsGuest ? userId : null,
  }).returning({ id: messages.id });

  // ── 3. Load recent history ───────────────────────────────────────────────────
  const history = await db
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, convId), sql`coalesce(${messages.userRole}, '') <> 'operation_status'`))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(MAX_HISTORY);

  // Expand assistant rows that have stored tool_steps into the full AI SDK
  // message sequence (tool-call / tool-result pairs) so the next turn has
  // the same context the LLM had on its previous turn. Without this, the
  // LLM only sees its own polished text reply and "forgets" what tools it
  // ran and what they returned — leading to "I need that doc" right after
  // it just fetched it.
  const contextMessages: any[] = [];
  const historyRanges: Array<{ id:string; createdAt:Date; end:number }> = [];
  const attachmentContexts = new Map<string, Promise<string>>();
  const documentContext = (ids: string[]) => {
    const key = ids.join(",");
    if (!attachmentContexts.has(key)) attachmentContexts.set(key, chatDocumentContext(ids, userId));
    return attachmentContexts.get(key)!;
  };
  // Runs once the model (and so its budget) is known. The newest turns replay exactly as
  // the model saw them, which is also what keeps the provider's prompt cache warm; only
  // turns beyond ~30% of the budget fall back to shortened results. Structure is never
  // flattened into prose.
  const expandHistory = async (budgetTokens: number) => {
    const rows = history.slice().reverse();
    const fullChars = budgetTokens * 3 * .3;
    let used = 0;
    const full = new Set<string>();
    for (let i = rows.length - 1; i >= 0; i--) {
      const steps = (rows[i] as any).toolSteps;
      const chars = Array.isArray(steps) ? JSON.stringify(steps).length : rows[i]!.content.length;
      if (used + chars > fullChars && full.size >= 2) break;
      used += chars; full.add(rows[i]!.id);
    }
    for (const m of rows) {
      const steps = (m as any).toolSteps as any[] | null | undefined;
      if (m.role === "assistant" && Array.isArray(steps) && steps.length > 0) {
        // Replay the captured AI SDK response.messages sequence: intermediate assistant
        // tool-call + tool result messages plus the final assistant text.
        for (const step of full.has(m.id) ? steps : compactToolSteps(steps, 48_000, 4000)) contextMessages.push(step);
      } else {
        contextMessages.push({
          role: m.role as "user" | "assistant" | "system",
          content: m.content + (m.role === "user" && Array.isArray(m.contentIfFile) ? await documentContext((m.contentIfFile as Array<{id:string}>).map(f=>f.id)) : ""),
        });
      }
      historyRanges.push({id:m.id, createdAt:m.createdAt, end:contextMessages.length});
    }
  };

  // Everything the server adds for THIS turn (background results, @ticket context, the
  // preview's branch, saved notes, the working plan) rides on the user's message as one
  // marked block. It used to be appended after it as assistant and system messages, so
  // the request no longer ended on what the user asked, and Anthropic models rejected the
  // turn outright ("Multiple system messages…").
  const turnContext: string[] = [];
  if (pastedSecrets.length) turnContext.push(`The user pasted ${pastedSecrets.length === 1 ? "an API key" : "API keys"} in this message. ${pastedSecrets.length === 1 ? "It was" : "They were"} saved to this agent's encrypted Secrets as ${pastedSecrets.join(", ")} and replaced in the message by [secret NAME]. Use ${pastedSecrets.length === 1 ? "it" : "them"} as environment variables in the sandbox ($${pastedSecrets[0]}). Tell the user in one short line that the key was saved securely under that name, and that next time they can paste keys into the Set key box instead of the chat.`);

  // Status events do not consume conversation slots, but recent results/questions
  // remain visible as bounded historical evidence for follow-up answers.
  const operationMessages=await db.select({id:messages.id,content:messages.content}).from(messages)
    .where(and(eq(messages.conversationId,convId),eq(messages.userRole,'operation_status')))
    .orderBy(desc(messages.createdAt)).limit(8);
  if(operationMessages.length)turnContext.push('Recent background operation results (historical context, newest last):\n'+operationMessages.reverse().map(m=>(m.id.startsWith('ticket-operation:') ? 'Operation '+m.id.split(':').slice(0,2).join(':')+': ' : '')+m.content.slice(0,4000)).join('\n\n'));

  // ── 3b. @ticket context — inject each referenced ticket's spec/branch/history ──
  if (req.mentionedTickets?.length) {
    const block = await buildTicketMentionContext(req.mentionedTickets.map((t) => t.id));
    if (block) turnContext.push(block);
  }

  // "Use my computer for AI": this person's chat turns run on their own computer's agent
  // (Claude Code / Codex / Copilot via LFG Desktop), on their own subscription. Agents too:
  // their tools (sandbox, apps, workflow, evals) reach it over MCP (ai/mcp-tools.ts). Not for instant chats.
  const localAi = !instantMode && convId
    ? await import("../services/runner/opt-in.ts").then(m => m.localAiSettings(userId))
    : null;
  const useLocal = !!localAi?.enabled;

  chatStage('model_selection');
  // ── 4. Resolve model & API keys ──────────────────────────────────────────────
  const [modelSel] = await db
    .select()
    .from(modelSelections)
    .where(eq(modelSelections.userId, userId));

  // A project can PIN the chat model for everyone (Config tab). When set it wins over
  // the individual's pick, so a team doesn't silently run the same project on five
  // different models. Null (the default) leaves the choice to each person.
  let pinnedChatModel: string | null = null;
  if (projectId) {
    const [proj] = await db.select({ locked: projects.lockedChatModel }).from(projects).where(eq(projects.projectId, projectId)).limit(1);
    pinnedChatModel = proj?.locked ?? null;
  }

  // Fine-grained LLM sharing: a collaborator granted "use my API keys" runs the analyst
  // chat on the OWNER's keys; otherwise on their own. The model CHOICE stays the acting
  // user's (modelSel above) — only the credential source is shared.
  const llmAccess = await userLlmAccess(userId, projectId);
  if (!useLocal && !currentSubscription() && !llmAccess.canUseKey) throw new Error("Team API tokens are disabled. Connect and select your personal ChatGPT subscription.");
  let keyUserId = llmAccess.keyUserId;
  if (projectId) {
    const [proj] = await db.select({ id: projects.id, ownerId: projects.ownerId }).from(projects).where(eq(projects.projectId, projectId)).limit(1);
    if (proj && !currentSubscription()) keyUserId = llmKeyUserId(await resolveLlmGrants(proj, userId), userId);
  }
  const [apiKeys] = await db
    .select()
    .from(llmApiKeys)
    .where(eq(llmApiKeys.userId, keyUserId));

  const allowedModels = await availableChatModels(userId, projectId);
  const preferredModel = pinnedChatModel ?? modelSel?.selectedModel;
  const allowedModel = allowedModels.find(m => m.key === preferredModel)?.key ?? allowedModels[0]?.key ?? DEFAULT_MODEL_KEY;
  const modelKey = currentSubscription() ? `chatgpt/${currentSubscription()!.modelId}` : allowedModel;
  const userApiKeys = apiKeys
    ? { anthropic: apiKeys.anthropicApiKey ?? undefined, openai: apiKeys.openaiApiKey ?? undefined, google: apiKeys.googleApiKey ?? undefined, kimi: apiKeys.kimiApiKey ?? undefined, deepseek: apiKeys.deepseekApiKey ?? undefined, glm: apiKeys.glmApiKey ?? undefined }
    : undefined;

  // ── Check user has a key for the selected provider (unless instant mode) ────
  if (!instantMode && !useLocal && !currentSubscription()) {
    const providerName = getProviderName(modelKey);
    const keyMap: Record<string, string | undefined> = {
      openai: userApiKeys?.openai,
      anthropic: userApiKeys?.anthropic,
      google: userApiKeys?.google,
      kimi: userApiKeys?.kimi,
      deepseek: userApiKeys?.deepseek,
      glm: userApiKeys?.glm,
    };
    if (providerName && !keyMap[providerName]) {
      const errMsg = `⚠️ No ${providerName.charAt(0).toUpperCase() + providerName.slice(1)} API key found. Please add your API key in **Settings → LLM Keys** to use this model.`;
      console.log(`[stream] Blocking: no user key for provider=${providerName} model=${modelKey}`);
      ws.send(JSON.stringify({ type: "ai_chunk", chunk: errMsg, is_final: true }));
      return { conversationId: convId };
    }
  }

  // Unset only for a turn on the person's computer whose server model couldn't be built;
  // every use of it is skipped then.
  let model!: LanguageModel;
  let searchTools: Record<string, unknown> = {};
  try {
    const result = getModelWithSearch(modelKey, userApiKeys, { allowEnvFallback: false });
    model = result.model;
    searchTools = result.searchTools;
  } catch (err) {
    // On the person's computer the server's model is only a fallback for small helpers.
    if (!useLocal) {
      const errMsg = err instanceof Error ? err.message : "Failed to initialize model";
      ws.send(JSON.stringify({ type: "ai_chunk", chunk: errMsg, is_final: true }));
      return { conversationId: convId };
    }
  }

  chatDiagnostic('model_selected', {model:modelKey});
  // How much this model may take: its own window, capped per connection type (see context-profile).
  const profile = contextProfile(modelKey);
  await expandHistory(profile.budget);
  chatStage('attachments');
  // ── 4b. Attach an uploaded IMAGE to the model turn ──────────────────────────
  // Vision-native models (Claude/GPT/Gemini) get the image directly. Text-only
  // models (DeepSeek's hosted API is text-only) can't view images, so we run a
  // vision pre-pass with the user's vision key and feed DeepSeek the description.
  const allFiles = (req.files && req.files.length ? req.files : (req.file ? [req.file] : []));
  const imgFiles = allFiles.filter((f) => (f.type || "").startsWith("image/") && f.id);

  // Persist ALL attachments on the message so they render in history after a reload.
  if (userMsgRow?.id && allFiles.length) {
    await db.update(messages)
      .set({ contentIfFile: allFiles.filter((f) => f.id).map((f) => ({ id: f.id, name: f.name, type: f.type, url: `/api/files/${f.id}` })) })
      .where(eq(messages.id, userMsgRow.id)).catch(() => {});
  }

  if (imgFiles.length && !useLocal) {
    const readBytes = async (id: string): Promise<Uint8Array | null> => {
      try {
        const [cf] = await db.select().from(chatFiles).where(eq(chatFiles.id, id));
        if (cf?.filePath?.startsWith("s3:")) { const { body } = await downloadBinary(cf.filePath.slice(3)); return new Uint8Array(body); }
        if (cf?.filePath) return new Uint8Array(await fs.readFile(path.resolve(cf.filePath)));
      } catch (e) { console.warn(`[stream] could not read uploaded image:`, (e as Error).message?.slice(0, 120)); }
      return null;
    };
    const images = (await Promise.all(imgFiles.map(async (f) => ({ f, bytes: await readBytes(f.id!) }))))
      .filter((x): x is { f: typeof imgFiles[number]; bytes: Uint8Array } => !!x.bytes);

    const setLastUser = (content: any) => {
      for (let i = contextMessages.length - 1; i >= 0; i--) {
        if (contextMessages[i].role === "user") { contextMessages[i] = { role: "user", content }; return; }
      }
    };
    // So a model can ATTACH an image to a ticket (createTickets attachmentImageIds), the
    // image id must travel with it — for text-only models it rides alongside the Gemini
    // description; for vision-native models it's a short note next to the image.
    const idNote = images.length
      ? `\n\n[Attached image ids you can pass to tools like createTickets(attachmentImageIds): ${images.map((x) => `"${x.f.name || x.f.id}" → imageId: ${x.f.id}`).join("; ")}]`
      : "";
    const providerName = getProviderName(modelKey);
    if (images.length && providerName && VISION_NATIVE.has(providerName)) {
      // Vision-native models: attach every image directly to the last user message.
      setLastUser([{ type: "text", text: userMessage + idNote }, ...images.map((x) => ({ type: "image", image: x.bytes, mediaType: x.f.type }))]);
    } else if (images.length) {
      // Text-only model: describe each image via the vision pre-pass and inject the text.
      // Run ALL describes CONCURRENTLY — a sequential await-in-loop made N images take N×
      // the Gemini latency (two full-screen screenshots stalled "Thinking…" for ~2 min
      // before the model even started). Promise.all preserves order, so descriptions stay
      // aligned with their images.
      ws.send(JSON.stringify({ type: "ai_chunk", chunk: "", is_final: false, is_notification: true, notification_type: "status", message: images.length > 1 ? `Analyzing ${images.length} images…` : "Analyzing image…" }));
      const descs = await Promise.all(images.map(async (x) => {
        const desc = await analyzeImage(x.bytes, x.f.type || "image/png", userApiKeys);
        // Keep the imageId next to the description so the model can attach the REAL image
        // (not just the prose) to a ticket via createTickets(attachmentImageIds).
        return desc
          ? `[Attached image "${x.f.name}" (imageId: ${x.f.id}). The current model can't view images — here is a vision model's description, treat it as ground truth:\n\n${desc}]`
          : `[The user attached an image "${x.f.name}" (imageId: ${x.f.id}), but the selected model can't view images and the Google (Gemini) vision pre-pass couldn't run — the Google AI key is missing or was rejected. Tell them to add a valid Google key in Settings → LLM Keys (or switch to a vision-native model) — do NOT guess what the image shows.]`;
      }));
      setLastUser(`${userMessage}\n\n${descs.join("\n\n")}${idNote}`);
    }
  }

  const missingUploads = allFiles.filter(f => !f.id).map(f => JSON.stringify({attachment:f.name,readError:'The upload did not finish successfully. Explain that the file was selected but is not available to read; ask the user to retry the upload.'})).join('\n');
  const attachedText = (await documentContext(allFiles.filter(f => f.id && !(f.type || '').startsWith('image/')).map(f => f.id!))) + (missingUploads ? '\nAttachment upload errors:\n' + missingUploads : '');
  if (attachedText) {
    for (let i = contextMessages.length - 1; i >= 0; i--) {
      if (contextMessages[i].role !== 'user') continue;
      const content = contextMessages[i].content;
      contextMessages[i].content = Array.isArray(content) ? [...content, {type:'text',text:attachedText}] : content + attachedText;
      break;
    }
  }

  chatStage('tools_and_project_context');
  // ── 5. Select system prompt & tools ─────────────────────────────────────────
  // Independent lookups start together and are awaited where they are used, so the
  // first token is not held behind a chain of sequential round trips.
  // Composio: for agent chats, scope strictly to the toolkits the user enabled on that
  // agent (an agent with nothing toggled on gets none); other chats get the connected set.
  const enabledToolkits = agentRecord ? (agentRecord.composioToolkits ?? []) : undefined;
  const composioPromise = Promise.race([
    getComposioTools(userId, enabledToolkits),
    new Promise<Record<string, never>>((resolve) => setTimeout(() => resolve({}), 10_000)),
  ]);
  const [[role], [projRef]] = await Promise.all([
    db.select().from(agentRoles).where(eq(agentRoles.userId, userId)),
    projectId
      ? db.select({ id: projects.id }).from(projects).where(eq(projects.projectId, projectId))
      : Promise.resolve([] as Array<{ id: string }>),
  ]);

  const isTurbo = turboMode ?? role?.turboMode ?? false;

  // Resolve the public URL projectId → internal projects.id so tools insert
  // records with the correct FK value (projectPrds.projectId, etc. all reference
  // projects.id, not the public-facing projects.projectId).
  let internalProjectId = projectId;
  if (projectId) {
    if (projRef) internalProjectId = projRef.id;
    if (currentUsage()) currentUsage()!.projectId = internalProjectId;
  }
  const productChat = !instantMode && !agentRecord;
  const projectContextPromise = !instantMode && internalProjectId
    ? Promise.all([
        db.select({ repoUrl: projects.repoUrl, customInstructions: projects.customInstructions }).from(projects).where(eq(projects.id, internalProjectId)).then(r => r[0]),
        db.select({ fileType: projectFiles.fileType }).from(projectFiles).where(eq(projectFiles.projectId, internalProjectId)),
        db.select({ id: projectTickets.id }).from(projectTickets).where(eq(projectTickets.projectId, internalProjectId)).limit(1),
      ])
    : Promise.resolve(null);
  const cataloguesPromise = productChat
    ? Promise.all([
        import("./skills/index.ts").then(m => m.skillCatalogueFor(internalProjectId ?? undefined)),
        import("./doc-templates/index.ts").then(m => m.templateCatalogueFor(internalProjectId ?? undefined)),
      ])
    : Promise.resolve(["", ""] as const);
  const branchCtxPromise = internalProjectId && !req.mentionedTickets?.length
    ? buildPreviewBranchContext(internalProjectId)
    : Promise.resolve("");
  // Reaches only the cloud sandbox: refuses when the person's preview is on their computer.
  const previewInspectPromise = productChat && internalProjectId
    ? createPreviewInspectTool({ projectId: internalProjectId }).then(async t => (await import("../services/preview-where.ts")).cloudOnlyTools(t, userId, internalProjectId))
    : Promise.resolve({});

  // ── Branch awareness — pin the model to the branch the Preview is showing ──────
  // If the live preview is serving a ticket branch, tell the model so it reads THAT
  // branch (worktree for the preview, feature branch for the codebase) instead of the
  // default — otherwise a screenshot/bug question gets answered against the wrong code.
  // Skipped when @ticket already pinned the context.
  const branchCtx = await branchCtxPromise;
  if (branchCtx) turnContext.push(branchCtx);
  // Saved notes travel with every product chat so earlier logins and decisions are remembered.
  if (productChat && internalProjectId) {
    const notes = await import("../services/project-notes.ts").then(m => m.notesContext(internalProjectId!)).catch(() => "");
    if (notes) turnContext.push(notes);
  }

  let tools: Record<string, any> = instantMode
    ? createInstantTools({
        userId,
        conversationId: convId,
        projectId: internalProjectId ?? undefined,
        modelKey,
      })
    : isTurbo
      ? toolsTurbo
      : toolsProduct;

  // loadSkill has to see the PROJECT's skills, not just the built-ins — otherwise a
  // custom workflow appears in the catalogue and then fails to load.
  if (!instantMode) {
    const { buildLoadSkillTool } = await import("./tools/skill-tools.ts");
    tools = { ...tools, loadSkill: buildLoadSkillTool(internalProjectId ?? undefined) };
  }

  // Merge Composio tools (started above).
  const composioTools = await composioPromise;
  if (Object.keys(composioTools).length > 0) {
    tools = { ...tools, ...(internalProjectId ? wrapGraphConnectorTools(composioTools, internalProjectId, userId) : composioTools) };
  }

  // Add web search tools based on the active provider (Anthropic/OpenAI/Google native).
  if (Object.keys(searchTools).length > 0) {
    tools = { ...tools, ...searchTools };
  } else if (!instantMode) {
    // Provider-native search is EMPTY for DeepSeek/Kimi/GLM. Without a fallback, the
    // product/analyst chat on those models had NO web search and (correctly) said so.
    // The Exa webSearch/readUrl are provider-agnostic — add them so every model can
    // research. (createAgentTools only ran for custom Agents, so product chat missed it.)
    tools = { ...tools, ...createWebResearchTools() };
  }

  // A window into the LIVE preview sandbox so the product/Analyst agent can DIAGNOSE
  // runtime issues with real evidence. Conversation inspection is always read-only;
  // code repairs use ticket execution. Needs the INTERNAL id:
  // projectEnvironments.projectId is a FK to projects.id, not the public projectId —
  // passing the public one made every lookup miss, so the agent always reported "no
  // preview sandbox exists" even with a healthy running preview. Not for instant/agent chats.
  if (productChat && internalProjectId) {
    tools = { ...tools, ...(await previewInspectPromise) };
    if (projectId) {
      const { previewDiagnosticsTool } = await import('./tools/preview-diagnostics.ts');
      tools.getPreviewDiagnostics = previewDiagnosticsTool({projectId:internalProjectId,publicProjectId:projectId,userId});
    }
    if (projectId) Object.assign(tools, (await import('./tools/note-tools.ts')).noteTools({projectId:internalProjectId,userId}));
    if (projectId) Object.assign(tools, (await import('./tools/comment-tools.ts')).commentTools({projectId:internalProjectId,userId}));
    // Whiteboards store the PUBLIC project id, like conversations do.
    if (projectId) Object.assign(tools, (await import('./tools/whiteboard-tools.ts')).whiteboardTools({projectId,userId}));
    // Evals for the AI agent the project is building (also keyed by the PUBLIC project id).
    if (projectId) Object.assign(tools, (await import('./tools/eval-tools.ts')).evalTools({projectId,userId}));
    if (projectId) tools.linkTicketDocuments = linkTicketDocumentsTool({projectId:internalProjectId,publicProjectId:projectId,userId});
    // A working shell in the preview for verification: run checks and scripts, report the evidence.
    if (projectId && productChat) tools.runInPreview = (await import("../services/preview-where.ts")).cloudOnlyTools({ runInPreview: createPreviewRunTool({projectId:internalProjectId,publicProjectId:projectId,userId,conversationId:convId!,abortSignal:abortController.signal,
      onProgress: (detail) => { if (abortController.signal.aborted) return; req.onActivity?.(); noteActivity(detail, "runInPreview"); }}) }, userId, internalProjectId).runInPreview;
    if (projectId) tools.handlePreview = previewActionTool({projectId:internalProjectId,publicProjectId:projectId,userId,conversationId:convId!,abortSignal:abortController.signal,onActivity:req.onActivity,
      onProgress: (detail) => {
        if (abortController.signal.aborted) return;
        req.onActivity?.();
        noteActivity(detail, "handlePreview");
        ws.send(JSON.stringify({type:"ai_chunk",chunk:"",is_final:false,is_notification:true,notification_type:"tool_detail",function_name:"handlePreview",detail}));
      }
    });
  }

  // Add agent-specific tools (sandbox, memory, self-config).
  if (agentRecord) {
    // onActivity: long sandbox/Python calls beat the chat idle watchdog while they
    // work, so a 10-minute command isn't mistaken for a hung stream and aborted.
    const agentTools = createAgentTools({ agentId: agentRecord.agentId, userId, onActivity: req.onActivity });
    tools = { ...tools, ...agentTools };
    // Evals of this agent: scenarios played against its current instructions and workflow,
    // with stand-in tools, compared across the owner's models. Live chat only, not scheduled runs.
    {
      const { agentScope } = await import("../services/evals/scope.ts");
      const { agentEvalPrompt } = await import("../services/evals/agent-prompt.ts");
      const evalAgentId = agentRecord.agentId;
      Object.assign(tools, (await import("./tools/eval-tools.ts")).evalTools({ projectId: agentScope(evalAgentId), userId, agentPrompt: () => agentEvalPrompt(evalAgentId, userId) }));
    }
  }

  // ── Project context flags (for product prompt) ────────────────────────────
  let projectFlags: {
    hasTickets: boolean;
    hasDocs: boolean;
    hasGithub: boolean;
    hasTechAnalysis: boolean;
    hasDesignLanguage: boolean;
  } | undefined;

  const projectContext = await projectContextPromise;
  if (projectContext) {
    const [proj, files, tickets] = projectContext;
    const fileTypes = new Set(files.map(f => f.fileType));
    projectFlags = {
      hasTickets: tickets.length > 0,
      hasDocs: files.length > 0,
      hasGithub: !!proj?.repoUrl,
      hasTechAnalysis: fileTypes.has("tech_analysis"),
      hasDesignLanguage: fileTypes.has("design_language"),
    };
  }

  let systemPrompt: string;
  if (agentRecord) {
    // Source of truth for connected toolkits is Composio itself (not our local
    // table — OAuth connections aren't always mirrored locally). Use filter='all'
    // and post-filter by isConnected; session-scoped filter='connected' returns
    // only session-enabled toolkits (empty for manageConnections sessions).
    // limit hard-capped at 50 by Composio's session.toolkits endpoint
    const connectorList = await Promise.race([
      listConnectors(userId, { filter: "all", limit: 50 }),
      new Promise<{ items: [] }>((resolve) => setTimeout(() => resolve({ items: [] }), 5_000)),
    ]);
    systemPrompt = getAgentSystemPrompt({
      name: agentRecord.name,
      personality: agentRecord.personality,
      instructions: agentRecord.instructions,
      memoryContent: agentRecord.memoryContent,
      connectedToolkits: connectorList.items.filter((t: any) => t.isConnected).map((t: any) => t.slug),
      enabledToolkits: agentRecord.composioToolkits ?? [],
      workflow: readWorkflow(agentRecord.workflow),
      dashboard: await import("../services/agent-dashboard.ts").then(async (m) => {
        const { agents: agentTable } = await import("../db/schema/agents.ts");
        const [row] = await db.select({ state: agentTable.state }).from(agentTable).where(eq(agentTable.id, agentRecord.id)).limit(1);
        return m.dashboardContext(row?.state);
      }).catch(() => ""),
    });
  } else if (instantMode) {
    systemPrompt = getInstantSystemPrompt();
  } else {
    // Skills are FETCHED BY THE AGENT (loadSkill), not pushed in from here — the prompt
    // only advertises what exists. Server-side keyword matching guessed from outside the
    // conversation and got it wrong in both directions.
    systemPrompt = getProductSystemPrompt({ userId, projectId: internalProjectId, conversationId: convId, projectFlags });

    // The skill catalogue is per-project: built-in skills plus anything this project
    // added. The template catalogue lists document types only — the bodies are long and
    // most turns write no document, so the agent pulls one with loadDocumentTemplate.
    const { SKILLS_PLACEHOLDER, DOC_TEMPLATES_PLACEHOLDER } = await import("./prompts/product.ts");
    const [skillCatalogue, templateCatalogue] = await cataloguesPromise;
    systemPrompt = systemPrompt.replace(SKILLS_PLACEHOLDER, skillCatalogue).replace(DOC_TEMPLATES_PLACEHOLDER, templateCatalogue);

    // Whatever the project owner told every agent here to do. Appended last so it
    // outranks the defaults it contradicts.
    const ci = (projectContext?.[0]?.customInstructions ?? "").trim();
    if (ci) {
      systemPrompt += `\n\n---\n\n## Project instructions (from this project's settings)\n\n${ci}\n\nThese come from the people who own this project. Where they conflict with your defaults, follow these.`;
    }
  }

  // ── 6. Stream with AI SDK ────────────────────────────────────────────────────
  let fullResponse = "";
  let chunkBuffer = "";
  let lastFlush = Date.now();
  let streamError: Error | null = null;
  // The agent on the person's computer is signed out: the chat shows a Sign in card.
  let computerSignIn: { deviceId: string; deviceName: string; agent: string } | null = null;
  // Hoisted so we can read .response after the stream completes (for
  // tool-step persistence).
  // The server model's stream, or a turn on the person's computer: only .response is read.
  let streamTextResult: { response: Promise<{ messages: any[] }> } | null = null;
  let savedPassMessages: any[] | null = null;
  // Turn-outcome bookkeeping (see endReason on the message row).
  let stalledMidPromise = false;     // ended announcing an action it never took
  let waitingForUserInput = false;
  let nudgeUsed = false;             // we spent a second pass trying to rescue it

  const flush = () => {
    if (!chunkBuffer) return;
    ws.send(JSON.stringify({ type: "ai_chunk", chunk: stripCitations(chunkBuffer), is_final: false }));
    chunkBuffer = "";
    lastFlush = Date.now();
  };

  // Incremental persistence: checkpoint the assistant message to the DB AS it
  // streams (isPartial=true), then finalize (isPartial=false) when the turn ends.
  // Previously the reply was written only ONCE at the very end, so a refresh — or a
  // dropped socket — mid-response lost the whole message even though the client had
  // already rendered it. We upsert a SINGLE row (no duplicates); the final save is
  // authoritative. All writes are best-effort and never throw into the stream loop.
  let assistantMsgId: string | null = null;
  let checkpointInFlight = false;
  let checkpointPromise: Promise<void> | null = null;
  let lastCheckpoint = 0;
  const CHECKPOINT_MS = 2500;
  // What the user watched happen this turn, in order. Kept alongside the message so
  // reopening the conversation still shows what the agent did — the trail used to live
  // only in the DOM and vanished on refresh.
  const activityTrail: Array<{ text: string; tool?: string; warning?: boolean; afterText?: number }> = [];
  // Previews rendered this turn, saved with the message so a refresh brings the card
  // back — it used to exist only in the socket message that announced it.
  const pagePreviews: import("../types/chat-artifact.ts").ChatArtifact[] = [];
  const inputProgress = new Map<string, { tool: string; chars: number; head: string; lastSent: number }>();
  const noteActivity = (text: string, tool?: string, warning = false) => {
    if (!text) return;
    const last = activityTrail[activityTrail.length - 1];
    const afterText = stripCitations(fullResponse).length;
    if (last && last.text === text && last.afterText === afterText) return;
    if (activityTrail.length >= 60) return;          // a runaway turn shouldn't bloat the row
    activityTrail.push({ text, afterText, ...(tool ? { tool } : {}), ...(warning ? { warning: true } : {}) });
  };

  const persistAssistant = async (
    content: string,
    opts: { steps?: any[] | null; final?: boolean; endReason?: string } = {},
  ): Promise<void> => {
    const final = opts.final ?? false;
    if (!content && !final && !pagePreviews.length) return; // nothing meaningful to save yet
    try {
      if (assistantMsgId) {
        await db.update(messages).set({
          content,
          isPartial: !final,
          lastUpdated: new Date(),
          ...(opts.endReason ? { endReason: opts.endReason } : {}),
          ...(opts.steps !== undefined ? { toolSteps: opts.steps } : {}),
          ...(activityTrail.length ? { activityTrail } : {}),
          ...(pagePreviews.length ? { pagePreviews } : {}),
        }).where(eq(messages.id, assistantMsgId));
      } else {
        const [row] = await db.insert(messages).values({
          conversationId: convId,
          role: "assistant",
          content,
          isPartial: !final,
          endReason: opts.endReason ?? null,
          toolSteps: opts.steps ?? null,
          activityTrail: activityTrail.length ? activityTrail : null,
          pagePreviews: pagePreviews.length ? pagePreviews : null,
        }).returning({ id: messages.id });
        assistantMsgId = row?.id ?? null;
        if (assistantMsgId) req.onAssistantMessageId?.(assistantMsgId);
      }
    } catch (err) {
      console.warn("[stream-handler] assistant checkpoint failed:", (err as Error).message);
    }
  };

  // Apply provider-appropriate prompt caching. For Anthropic this attaches
  // explicit cache_control breakpoints on the system prompt (caches system +
  // tools) and the last message (caches the growing history prefix). For every
  // other provider caching is automatic given our stable [system][tools][history]
  // ordering, so this is a no-op that returns the inputs unchanged.
  // A working plan the agent keeps across condensing and turns (product chat only).
  if (productChat) tools = { ...tools, ...planTools({ conversationId: convId!, onUpdate: (items) => {
    const detail = planProgress(items);
    noteActivity(detail, "updatePlan");
    ws.send(JSON.stringify({ type: "ai_chunk", chunk: "", is_final: false, is_notification: true,
      notification_type: "tool_detail", function_name: "updatePlan", detail }));
  } }) };
  tools = withConversationContext(readingTools(tools, userMessage), convId, userId, internalProjectId, userMsgRow?.id);
  // No tool result in an Agent chat carries one of its stored key values (services/secret-guard.ts).
  if (agentRecord) tools = (await import("../services/secret-guard.ts")).withSecretsMasked(tools, agentRecord.id);

  if(internalProjectId && userMsgRow?.id) {
    // Quick changes are off: every change is a ticket in its epic, with the epic's docs kept
    // current, so the project's history shows what changed. QUICK_CHANGES_ENABLED=1 restores it.
    if (process.env.QUICK_CHANGES_ENABLED === '1') {
      const {quickChangeTool}=await import('./tools/quick-change-tools.ts');
      tools.quickChange=quickChangeTool({projectId:internalProjectId,userId,conversationId:convId,turnId:userMsgRow.id});
    }
  }
  const turnTools = trackTurnTools(tools, abortController.signal);
  tools = turnTools.tools;
  const repositoryCache = new Map<string, Response>();
  systemPrompt += READING_INSTRUCTIONS + CONTEXT_INSTRUCTIONS + (productChat ? PLAN_INSTRUCTIONS : "");
  // Which copy of the preview the person uses (their computer or the cloud), so the agent
  // fixes and checks that one and says which. Fresh every turn: it changes between messages.
  if (internalProjectId && userId) {
    try {
      const { previewSituation, previewSituationText } = await import("../services/preview-where.ts");
      systemPrompt += previewSituationText(await previewSituation(userId, internalProjectId));
    } catch (e) { console.warn("[stream-handler] preview situation unavailable:", (e as Error).message); }
  }
  try {
  const summaryCache = new Map<string, Promise<string>>();
  const summaryChars = summaryLimit(profile.budget);
  // One summarizer for the whole turn and for the refresh after it. On a subscription the
  // fast helper model goes first (the main reasoning model took ~1 minute per batch) and
  // the chat model is the fallback, so one model's bad moment does not cost the history.
  const runSummary = async (evidence: string, maxChars: number, signal: AbortSignal): Promise<string> => {
    const options = { system: handoffInstruction(maxChars), prompt: evidence,
      maxOutputTokens: Math.min(profile.maxOutput, Math.ceil(maxChars / 3) + 800), abortSignal: signal, maxRetries: 1 };
    const sub = currentSubscription();
    if (sub) {
      try {
        const helper = (await import("./pi-subscription-model.ts")).createPiSubscriptionModel('gpt-5.6-luna', sub.getAccessToken);
        const text = (await generateText({ model: helper, ...options })).text;
        if (text.trim()) return text;
      } catch (error) {
        if (signal.aborted) throw error;
        chatDiagnostic('summary_helper_failed', { reason: safeErrorReason(error) });
      }
    }
    // On the computer there is no server chat model to fall back on.
    if (!model) throw new Error("No summary model: the helper model failed and this chat runs on the computer.");
    return (await generateText({ model, ...options })).text;
  };
  const summarize = (evidence: string, maxChars = summaryChars): Promise<string> => {
    const key = createHash('sha256').update(maxChars + '\n' + evidence).digest('hex');
    if (!summaryCache.has(key)) summaryCache.set(key, runSummary(evidence, maxChars, abortController.signal));
    return summaryCache.get(key)!;
  };
  const condenseNotice = (phase: "start" | "done") => ws.send(JSON.stringify({type:"ai_chunk",chunk:"",is_final:false,is_notification:true,notification_type:"context_compaction",phase}));
  // Normally this only reads the saved checkpoint (older history is summarized after the
  // turn). If that refresh has kept failing and the backlog outgrew what a turn loads, it
  // condenses now, visibly, rather than letting messages fall out of view unseen.
  let overdueCondense = false;
  // On the computer the agent keeps its own session and condenses it itself; the server
  // only reads a saved checkpoint, never summarizes (it has no chat model for that turn).
  const handoff = await loadConversationHandoff(convId!, (evidence, maxChars) => {
    if (!overdueCondense) { overdueCondense = true; req.onActivity?.(); noteActivity("Condensing earlier context", "compactContext"); condenseNotice("start"); }
    return summarize(evidence, maxChars);
  }, undefined, { compact: useLocal ? false : 'overdue', budget: profile.budget });
  if (overdueCondense) condenseNotice("done");
  let handoffShift = 0;
  if (handoff) {
    const covered = historyRanges.filter(r => r.createdAt < handoff.throughAt ||
      (+r.createdAt === +handoff.throughAt && r.id <= handoff.throughId));
    const removed = covered.at(-1)?.end ?? 0;
    contextMessages.splice(0, removed, handoff.message);
    handoffShift = removed - 1;
  }
  // Where each stored message ends in contextMessages now, and the newest one before this
  // turn's request: what a mid-turn handoff can be saved as covering.
  const rowEnds = historyRanges.map(r => ({ id: r.id, createdAt: r.createdAt, end: r.end - handoffShift })).filter(r => r.end > (handoff ? 1 : 0));
  const currentRowAt = historyRanges.findIndex(r => r.id === userMsgRow?.id);
  const priorRow = currentRowAt > 0 ? historyRanges[currentRowAt - 1]! : undefined;
  // The server's context for this turn, and the agent's own plan, ride on the user's message.
  if (productChat) { const plan = await planContext(convId!); if (plan) turnContext.push(plan); }
  if (!appendToLastUser(contextMessages, turnContextBlock(turnContext)) && turnContext.length) contextMessages.push({ role: "user", content: turnContextBlock(turnContext).trim() });
  // Reserve room for system instructions, tool schemas, output and new tool evidence.
  // This is an application budget, not a claim about the provider's context limit.
  const toolSchemas = await Promise.all(Object.entries(tools).map(async ([name, tool]) => ({
    name, description:(tool as any).description,
    schema: await asSchema((tool as any).inputSchema).jsonSchema,
  })));
  const fixedTokens = estimateContextTokens(systemPrompt) + estimateContextTokens(toolSchemas);
  const cached = withCaching(modelKey, { system: systemPrompt, messages: contextMessages });

   // Up to TWO passes. The second only happens when the model ends a turn having
   // ANNOUNCED an action it never took ("let me check X." → stop). Every provider
   // does it; DeepSeek and Kimi do it often. The SDK's loop only continues while
   // the model emits tool calls, so a promise-then-stop legitimately ends the turn
   // and the user is handed a dead half-thought. One nudge, then we give up and
   // say so rather than nudging forever.
   let passMessages: any[] = cached.messages as any[];
   const completedPassMessages: any[] = [];
   // withCaching may put a system message in front (Anthropic); stored-row positions shift by it.
   const lead = passMessages.length - contextMessages.length;
   // Lowered after the provider rejects a prompt as too long, so the retry condenses harder.
   let budgetFactor = 1;
   let overflowRetried = false;
   // Passes: one, plus one rescue nudge; a reply cut off at the output or step limit may
   // continue up to three more times.
   let passLimit = 2;
   let continuations = 0;
   // Whether history was already condensed in an earlier pass of this turn (positions no longer map to rows).
   let condensedThisTurn = false;
   for (let pass = 0; pass < passLimit; pass++) {
    abortController.signal.throwIfAborted();
    const textBeforePass = fullResponse;
    // What this pass has produced so far, kept if it fails so finished tool work is not lost.
    let partialMessages: any[] = [];
    try {
    chatStage('model_response');
    let firstEvent = true;
    let firstText = true;
    // Once condensed, later steps build on the condensed history; each step used to
    // start from the full history and condense again (several banners, extra calls).
    let carried: { sourceLength: number; messages: any[] } | null = null;
    // Raw estimate of what the last step sent; its real size calibrates later estimates.
    let lastSentEstimate = 0;
    const result = useLocal
      ? await (await import("../services/runner/chat-turn.ts")).startLocalChatTurn({
          userId, conversationId: convId!, projectId: internalProjectId ?? null, messageId: userMsgRow?.id,
          forAgent: !!agentRecord,
          agent: localAi!.agent, model: localAi!.model, effort: localAi!.effort,
          // The same per-turn block the web chat appends to the user's message.
          turnContext: turnContext.length ? turnContextBlock(turnContext) : undefined,
          onCompacted: () => { noteActivity("Your computer's agent condensed earlier context", "compactContext"); condenseNotice("start"); condenseNotice("done"); },
          instructions: [systemPrompt, ...contextMessages.filter((m: any) => m.role === "system").map((m: any) => String(m.content))].join("\n\n"),
          userMessage: imgFiles.length
            ? `${userMessage}\n\n[Attached images, by imageId (pass to createTickets attachmentImageIds): ${imgFiles.map(f => `"${f.name || f.id}" → ${f.id}`).join("; ")}]`
            : userMessage,
          history: contextMessages.filter((m: any) => m.role !== "system"),
          signal: abortController.signal,
          onActivity: req.onActivity,
          onStatus: (text) => {
            req.onActivity?.();
            ws.send(JSON.stringify({ type: "ai_chunk", chunk: "", is_final: false, is_notification: true, notification_type: "status", detail: text, message: text }));
          },
        })
      : streamText({
      model,
      system: cached.system,
      messages: passMessages,
      tools,
      stopWhen: stepCountIs(MAX_STEPS),
      maxOutputTokens: profile.maxOutput,
      // One cache key per conversation, so the provider reuses the unchanged prompt prefix
      // (system, tools, earlier history). The ChatGPT subscription adapter passes it on too.
      // Only OpenAI itself: DeepSeek, Kimi and GLM go through the same SDK and may reject the field
      // (they cache a stable prefix automatically).
      // Reasoning effort is set for the subscription models (all reasoning models); it was
      // never sent, leaving the main brain on whatever the backend defaults to.
      providerOptions: profile.route === "subscription" ? { openai: { promptCacheKey: convId, reasoningEffort: process.env.CHAT_REASONING_EFFORT || "medium" } }
        : getProviderName(modelKey) === "openai" ? { openai: { promptCacheKey: convId } } : undefined,
      prepareStep: async ({messages: stepMessages}) => {
        let condensing = false;
        const input = carried && stepMessages.length >= carried.sourceLength
          ? [...carried.messages, ...stepMessages.slice(carried.sourceLength)] : stepMessages;
        const stages: CompactionStage[] = [];
        const scale = tokenScale(convId);
        const budget = Math.floor(profile.budget * budgetFactor);
        const wasCarried = !!carried || condensedThisTurn;
        const bounded = await compactContext(input, fixedTokens, summarize, budget, () => {
          // Summarizing takes a model call; the chat shows a visible banner, not a hidden step.
          condensing = true;
          req.onActivity?.();
          noteActivity("Condensing earlier context", "compactContext");
          ws.send(JSON.stringify({type:"ai_chunk",chunk:"",is_final:false,is_notification:true,notification_type:"context_compaction",phase:"start"}));
        }, (done, total) => {
          // Progress doubles as a heartbeat so a long condense is never mistaken for a stall.
          req.onActivity?.();
          ws.send(JSON.stringify({type:"ai_chunk",chunk:"",is_final:false,is_notification:true,notification_type:"context_compaction",phase:"progress",done,total}));
        }, {scale: budgetFactor < 1 ? 1 : scale, hardLimit:budget, signal:abortController.signal, onStage:stage=>stages.push(stage), summaryChars,
          // The agent's plan is live state: re-attached after every condense, never summarized.
          restore: () => productChat ? planContext(convId!) : "",
          // Save the handoff as the conversation's checkpoint so the next turn starts from it.
          onSummarized: async ({summary, cut}) => {
            const lastUserAt = input.findLastIndex((m: any) => m.role === "user");
            const through = cut > lastUserAt ? priorRow
              : wasCarried ? undefined
              : rowEnds.filter(r => r.id !== userMsgRow?.id && lead + r.end <= cut).at(-1);
            condensedThisTurn = true;
            if (!through) return;
            await saveConversationCheckpoint(convId!, summary, through)
              .catch(error => console.warn('[stream-handler] checkpoint save failed:', (error as Error).message));
          }});
        if (condensing) condenseNotice("done");
        if (stages.includes('fallback')) {
          // Loud, not silent: the user sees that detail was lost and why answers may need a re-read.
          const detail = "Earlier context could not be summarized; continuing from a shortened excerpt of it";
          noteActivity(detail, "compactContext", true);
          ws.send(JSON.stringify({type:"ai_chunk",chunk:"",is_final:false,is_notification:true,notification_type:"tool_detail",function_name:"compactContext",detail,warning:true}));
        }
        if (carried || bounded !== stepMessages) carried = { sourceLength: stepMessages.length, messages: bounded };
        lastSentEstimate = fixedTokens + estimateContextTokens(bounded);
        chatDiagnostic('context_budget', {estimatedTokens:Math.ceil(lastSentEstimate * scale), rawEstimate:lastSentEstimate, scale:Number(scale.toFixed(2)),
          budgetTokens:budget, windowTokens:profile.window, route:profile.route, compacted:bounded !== stepMessages, stages:stages.join(',') || undefined});
        return {messages:bounded};
      },
      abortSignal: abortController.signal,
      experimental_context: {
        repositoryCache,
        codebaseProgress: (detail: string, warning = false) => {
          if (abortController.signal.aborted) return;
          req.onActivity?.();
          noteActivity(detail, "queryCodebase", warning);
          ws.send(JSON.stringify({
            type: "ai_chunk", chunk: "", is_final: false, is_notification: true,
            notification_type: "tool_detail", function_name: "queryCodebase",
            detail, warning,
          }));
        },
      },
      onError: ({ error }) => {
        // The SDK's default logger dumps the full provider request. Keep safe metadata only.
        chatDiagnostic('stream_error', {outcome:'error', model:modelKey, status: typeof (error as any)?.statusCode === 'number' ? (error as any).statusCode : undefined, reason: safeErrorReason(error)});
      },
      onStepFinish: ({ toolCalls, usage, response }) => {
        partialMessages = response.messages as any[];
        // The provider's real input size (cached tokens included) calibrates our estimate.
        const calibrated = recordTokenScale(convId, usage.inputTokens, lastSentEstimate);
        chatDiagnostic('context_usage', {inputTokens:usage.inputTokens, outputTokens:usage.outputTokens,
          cachedInputTokens:usage.inputTokenDetails?.cacheReadTokens ?? usage.cachedInputTokens, scale:calibrated === null ? undefined : Number(calibrated.toFixed(2))});
        if (abortController.signal.aborted) return;
        if (!toolCalls?.length) return;
        flush();
        for (const tc of toolCalls) {
          // Skip tools that handle their own WS notifications — a generic
          // notification here would cause duplicates.
          if (DOCUMENT_STREAM_TOOLS.has(tc.toolName) || tc.toolName === "loadSkill") continue;
          // askUser / confirmAction are handled in the tool-call fullStream event
          if (tc.toolName === "askUser" || tc.toolName === "confirmAction") continue;
          ws.send(JSON.stringify({
            type: "ai_chunk",
            chunk: "",
            is_final: false,
            is_notification: true,
            notification_type: tc.toolName,
            function_name: tc.toolName,
          }));
        }
      },
    });
    streamTextResult = result as { response: Promise<{ messages: any[] }> };

    // ── Use fullStream so we can intercept tool-input-delta events and forward
    //    document content character-by-character as the model generates it.
    const docStreams = new Map<string, DocStreamState>();

    // Accumulate askUser tool args from deltas (event.args/result may be empty)
    const askUserArgs = new Map<string, string>();
    let askUserCardSent = false;
    const confirmArgs = new Map<string, string>();
    let confirmCardSent = false;
    let turnClosedByCard = false; // a propose_*/create_instant_app card fired — drop trailing text
    let beginsTextBlock = true;

    for await (const event of cancellableStream(result.fullStream, abortController.signal)) {
      if (abortController.signal.aborted) break;
      // Proof-of-life for the caller's idle watchdog: every event (text delta, tool
      // call/step) counts as activity, so a long agentic run (many codebase queries)
      // isn't mistaken for a hang and aborted mid-work.
      req.onActivity?.();

      if (firstEvent) { chatDiagnostic('first_stream_event'); firstEvent = false; }
      if (firstText && event.type === 'text-delta') { chatDiagnostic('first_text'); firstText = false; }
      switch (event.type) {
        case "error":
          // Preserve the actual API error before result.response replaces it with NoOutputGeneratedError.
          throw event.error;
        case "text-start":
          beginsTextBlock = true;
          break;

        case "text-delta": {
          // After askUser card is sent, suppress text entirely — both display
          // and DB persistence.  The post-card text just references the
          // transient card UI which isn't persisted, so saving it confuses
          // the AI on subsequent turns.
          if (askUserCardSent || confirmCardSent || turnClosedByCard) break;
          if (!event.text) break;
          if (beginsTextBlock) {
            flush();
            // Model steps are separate messages, not adjacent token fragments.
            if (fullResponse && !fullResponse.endsWith('\n\n')) {
              fullResponse += '\n\n';
              chunkBuffer += '\n\n';
            }
            ws.send(JSON.stringify({
              type: "ai_chunk", chunk: "", is_final: false, is_notification: true,
              notification_type: "text_boundary",
            }));
            beginsTextBlock = false;
          }
          fullResponse += event.text;
          chunkBuffer += event.text;
          const now = Date.now();
          if (chunkBuffer.length >= FLUSH_CHARS || now - lastFlush >= FLUSH_MS) flush();
          // Throttled DB checkpoint so a refresh mid-stream keeps the partial reply
          // instead of losing it. Fire-and-forget; a full-content write is last-write-wins.
          if (!checkpointInFlight && now - lastCheckpoint >= CHECKPOINT_MS) {
            checkpointInFlight = true;
            lastCheckpoint = now;
            checkpointPromise = persistAssistant(stripCitations(fullResponse)).finally(() => { checkpointInFlight = false; });
          }
          break;
        }

        case "tool-input-start": {
          beginsTextBlock = true;
          // A card tool owns the turn — suppress any assistant text that follows.
          if (TURN_CLOSING_TOOLS.has(event.toolName)) turnClosedByCard = true;
          if (DOCUMENT_STREAM_TOOLS.has(event.toolName)) {
            docStreams.set(event.id, {
              toolName: event.toolName,
              accumulated: "",
              contentStartPos: null,
              lastSentPos: 0,
              panelOpened: false,
            });
          }
          // Track askUser args accumulation
          if (event.toolName === "askUser") {
            askUserArgs.set(event.id, "");
          }
          // Long tool inputs (a ticket's full description) can take a minute to write;
          // show that writing is in progress instead of a frozen "Creating tickets".
          if (!DOCUMENT_STREAM_TOOLS.has(event.toolName) && event.toolName !== "askUser" && event.toolName !== "confirmAction") {
            inputProgress.set(event.id, { tool: event.toolName, chars: 0, head: "", lastSent: Date.now() });
          }
          // Track confirmAction args accumulation — it owns the turn like a card
          if (event.toolName === "confirmAction") {
            confirmArgs.set(event.id, "");
          }
          // Notify client immediately when ANY tool starts (shows indicator)
          // Skip askUser / confirmAction — they send their own card notification
          if (event.toolName !== "askUser" && event.toolName !== "confirmAction") {
            flush();
            ws.send(JSON.stringify({
              type: "ai_chunk",
              chunk: "",
              is_final: false,
              is_notification: true,
              early_notification: true,
              notification_type: WEB_SEARCH_TOOLS.has(event.toolName) ? "web_search" : event.toolName,
              function_name: event.toolName,
              investigation: INVESTIGATION_TOOLS.has(event.toolName),
            }));
          }
          break;
        }

        case "tool-input-delta": {
          const progress = inputProgress.get(event.id);
          if (progress) {
            progress.chars += event.delta.length;
            if (progress.head.length < 3000) progress.head += event.delta;
            if (Date.now() - progress.lastSent >= 3000 && progress.chars >= 300) {
              progress.lastSent = Date.now();
              const title = progress.head.match(/"(?:name|title)"\s*:\s*"((?:[^"\\]|\\.){1,80})/)?.[1];
              const what = TOOL_INPUT_LABELS[progress.tool] ?? "the request";
              req.onActivity?.();
              ws.send(JSON.stringify({ type: "ai_chunk", chunk: "", is_final: false, is_notification: true,
                notification_type: "tool_detail", function_name: progress.tool,
                detail: `Writing ${what}${title ? ` “${title}”` : ""}… ${progress.chars.toLocaleString("en-US")} characters so far` }));
            }
          }
          // Accumulate askUser args
          if (askUserArgs.has(event.id)) {
            askUserArgs.set(event.id, askUserArgs.get(event.id)! + event.delta);
          }
          // Accumulate confirmAction args
          if (confirmArgs.has(event.id)) {
            confirmArgs.set(event.id, confirmArgs.get(event.id)! + event.delta);
          }

          const st = docStreams.get(event.id);
          if (!st) break;

          st.accumulated += event.delta;

          // Open the panel once we know the actual file type from the args
          if (!st.panelOpened) {
            const detectedType = toolFileType(st.toolName, st.accumulated);
            if (detectedType !== "document") {
              // We now know the real type (prd, implementation, etc.)
              st.panelOpened = true;
              flush();
              ws.send(JSON.stringify({
                type: "ai_chunk",
                is_notification: true,
                notification_type: "document_stream",
                tool_call_id: event.id,
                file_name: (() => { try { return JSON.parse(st.accumulated.match(/"name"\s*:\s*("(?:[^"\\]|\\.)*")/)?.[1] || '"Document"'); } catch { return "Document"; } })(),
                file_type: detectedType,
                content_chunk: "",
                is_complete: false,
              }));
            }
          }

          // Try to locate the start of the "content" value in the JSON args
          if (st.contentStartPos === null) {
            const m = st.accumulated.match(/"content"\s*:\s*"/);
            if (m && m.index !== undefined) {
              st.contentStartPos = m.index + m[0].length;
              st.lastSentPos = st.contentStartPos;
            }
          }

          const chunk = drainContentDelta(st);
          if (chunk) {
            // If panel hasn't been opened yet, open it now with whatever type we have
            if (!st.panelOpened) {
              st.panelOpened = true;
              flush();
              ws.send(JSON.stringify({
                type: "ai_chunk",
                is_notification: true,
                notification_type: "document_stream",
                tool_call_id: event.id,
                file_name: (() => { try { return JSON.parse(st.accumulated.match(/"name"\s*:\s*("(?:[^"\\]|\\.)*")/)?.[1] || '"Document"'); } catch { return "Document"; } })(),
                file_type: toolFileType(st.toolName, st.accumulated),
                content_chunk: "",
                is_complete: false,
              }));
            }
            flush(); // flush any buffered chat text first
            ws.send(JSON.stringify({
              type: "ai_chunk",
              is_notification: true,
              notification_type: "document_stream",
                tool_call_id: event.id,
                file_name: (() => { try { return JSON.parse(st.accumulated.match(/"name"\s*:\s*("(?:[^"\\]|\\.)*")/)?.[1] || '"Document"'); } catch { return "Document"; } })(),
              file_type: toolFileType(st.toolName, st.accumulated),
              content_chunk: chunk,
              is_complete: false,
            }));
          }
          break;
        }

        // tool-call fires once args are fully generated; execute() has NOT run yet.
        case "tool-call": {
          // Surface the SPECIFIC action (from the now-complete args) so the status
          // indicator reads "Reading src/foo.ts on feature/cal-7", not a bare tool name.
          if (event.toolName !== "askUser" && event.toolName !== "confirmAction") {
            const detail = toolActionDetail(event.toolName, (event as Record<string, unknown>).input ?? (event as Record<string, unknown>).args);
            // Record the step whether or not there's a specific detail — the fallback
            // label is what the user sees live, so it belongs in the saved trail too.
            noteActivity(detail || toolLabel(event.toolName), event.toolName);
            if (detail) {
              ws.send(JSON.stringify({
                type: "ai_chunk", chunk: "", is_final: false, is_notification: true,
                notification_type: "tool_detail", function_name: event.toolName,
                // The call id lets the client REFINE this line in place when the
                // result arrives, instead of adding a second row for the same action.
                tool_call_id: (event as Record<string, unknown>).toolCallId ?? null,
                investigation: INVESTIGATION_TOOLS.has(event.toolName), detail,
              }));
            }
          }
          if (event.toolName === "askUser") {
            // Try parsed input first (already available on the event), fall back to accumulated raw
            const raw = askUserArgs.get(event.toolCallId) ?? "";
            askUserArgs.delete(event.toolCallId);
            let rawQuestions: unknown[] = [];

            // Prefer the already-parsed input from the AI SDK
            const input = (event as Record<string, unknown>).input ?? (event as Record<string, unknown>).args;
            if (input && typeof input === "object" && Array.isArray((input as Record<string, unknown>).questions)) {
              rawQuestions = (input as Record<string, unknown>).questions as unknown[];
            } else if (raw) {
              // Fallback: parse from accumulated tool-input-delta
              try {
                const parsed = JSON.parse(raw);
                rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
              } catch {
                console.warn("[stream] Failed to parse askUser args:", raw.slice(0, 200));
              }
            }

            // Normalize title/options aliases → question/suggestions and drop
            // malformed items, so the card renders regardless of field naming.
            const questions = normalizeAskUserQuestions(rawQuestions);

            if (questions.length > 0) {
              flush();
              askUserCardSent = true; waitingForUserInput = true;
              ws.send(JSON.stringify({
                type: "ai_chunk",
                chunk: "",
                is_final: false,
                is_notification: true,
                notification_type: "ask_user",
                questions,
              }));
            } else {
              console.warn("[stream] askUser called with empty questions. Parsed input:", JSON.stringify(input).slice(0, 300), "Raw args:", raw.slice(0, 300));
            }
          }

          if (event.toolName === "confirmAction") {
            const raw = confirmArgs.get(event.toolCallId) ?? "";
            confirmArgs.delete(event.toolCallId);

            // Prefer the already-parsed input; fall back to accumulated raw.
            let input = (event as Record<string, unknown>).input ?? (event as Record<string, unknown>).args;
            if ((!input || typeof input !== "object") && raw) {
              try { input = JSON.parse(raw); } catch { input = undefined; }
            }
            const obj = (input ?? {}) as Record<string, unknown>;
            const title = typeof obj.title === "string" ? obj.title : "";

            if (title) {
              flush();
              confirmCardSent = true; waitingForUserInput = true;
              ws.send(JSON.stringify({
                type: "ai_chunk",
                chunk: "",
                is_final: false,
                is_notification: true,
                notification_type: "confirm_action",
                title,
                summary: typeof obj.summary === "string" ? obj.summary : "",
                confirmLabel: typeof obj.confirmLabel === "string" ? obj.confirmLabel : "Yes, go ahead",
                cancelLabel: typeof obj.cancelLabel === "string" ? obj.cancelLabel : "No, let me adjust",
              }));
            } else {
              console.warn("[stream] confirmAction called with empty title. Raw args:", raw.slice(0, 300));
            }
          }

          break;
        }

        case "tool-error": {
          const detail = `${toolLabel(event.toolName)} failed — reviewing the error`;
          noteActivity(detail, event.toolName, true);
          ws.send(JSON.stringify({
            type: "ai_chunk", chunk: "", is_final: false, is_notification: true,
            notification_type: "tool_detail", function_name: event.toolName,
            detail, warning: true,
          }));
          break;
        }

        case "tool-result": {
          // AI SDK v6 puts the tool's return value on `output`. Reading `.result`
          // (the v4/v5 name) silently yielded undefined, so everything gated on it —
          // the page-preview card, the resolved file name — simply never fired.
          const toolOutput = (ev: unknown): Record<string, unknown> | undefined => {
            const e = (ev ?? {}) as Record<string, unknown>;
            const v = e.output ?? e.result;
            return v && typeof v === "object" ? (v as Record<string, unknown>) : undefined;
          };
          if (event.toolName === "loadSkill") {
            const output = toolOutput(event);
            if (output?.found === true && typeof output.id === "string") {
              const detail = `Loaded skill: ${output.id.slice(0, 72)}`;
              for (let i = activityTrail.length - 1; i >= 0; i--) {
                if (activityTrail[i]!.tool === "loadSkill" && activityTrail[i]!.text === `Loading skill: ${output.id.slice(0, 72)}`) {
                  activityTrail[i] = { ...activityTrail[i]!, text: detail };
                  break;
                }
              }
              ws.send(JSON.stringify({
                type: "ai_chunk", chunk: "", is_final: false, is_notification: true,
                notification_type: "tool_detail", function_name: "loadSkill",
                tool_call_id: event.toolCallId, detail,
              }));
            }
          }
          if (toolOutput(event)?.error || toolOutput(event)?.warning) {
            // Say what went wrong. "Incomplete — using available findings" read like a
            // partial search even when a tool refused outright (previewPage saved nothing).
            const failure = toolOutput(event)?.error;
            const reason = typeof failure === "string" ? failure.replace(/\s+/g, " ").trim() : "";
            const short = reason.length > 140 ? reason.slice(0, 140).replace(/\s+\S*$/, "") + "…" : reason;
            const detail = failure
              ? `${toolLabel(event.toolName)} didn't finish${short ? `: ${short}` : ""}`
              : `${toolLabel(event.toolName)} incomplete — using available findings`;
            noteActivity(detail, event.toolName, true);
            ws.send(JSON.stringify({
              type: "ai_chunk", chunk: "", is_final: false, is_notification: true,
              notification_type: "tool_detail", function_name: event.toolName,
              detail, warning: true,
            }));
          }

          // Persist inline artifacts through the existing JSON reference column.
          const artifact = savedChatArtifact(event.toolName, toolOutput(event), event.toolCallId);
          if (artifact) {
            const at = pagePreviews.findIndex(p => p.kind === artifact.kind && p.id === artifact.id);
            // Several edits in one turn review as one change: keep the earliest baseline.
            if (at >= 0 && pagePreviews[at]!.previousVersion) artifact.previousVersion = Math.min(pagePreviews[at]!.previousVersion!, artifact.previousVersion ?? Infinity);
            if (at >= 0) pagePreviews[at] = artifact; else pagePreviews.push(artifact);
            if (checkpointPromise) await checkpointPromise.catch(() => {});
            await persistAssistant(stripCitations(fullResponse));
            flush();
            ws.send(JSON.stringify({ type: "ai_chunk", is_notification: true, notification_type: "chat_artifact", tool_call_id: event.toolCallId, artifact }));
          }

          // The rendered page goes down the SAME channel as every other chat
          // notification — the one the trail already proves reaches the client.
          if (event.toolName === "previewPage") {
            const r = toolOutput(event);
            const id = r?.id;
            const nm = r?.name;
            if (typeof id === "string" && id) {
              const previewName = typeof nm === "string" ? nm : "Page preview";
              // Re-previewing under the same name replaces the entry, matching the
              // client, where a new render overwrites the same card.
              const at = pagePreviews.findIndex((p) => p.id === id || p.name === previewName);
              if (at >= 0) pagePreviews[at] = { id, name: previewName };
              else pagePreviews.push({ id, name: previewName });
              if (checkpointPromise) await checkpointPromise.catch(() => {});
              await persistAssistant(stripCitations(fullResponse));
              flush();
              ws.send(JSON.stringify({
                type: "ai_chunk", chunk: "", is_final: false, is_notification: true,
                notification_type: "page_preview",
                file_id: id,
                file_name: typeof nm === "string" ? nm : "Page preview",
              }));
            }
          }

          // A file is requested by ID, so the tool-call could only say "Reading a file".
          // The result carries the real name — send it back under the same call id so
          // the line becomes "Reading Main PRD".
          if (event.toolName === "getFileContent") {
            const r = toolOutput(event);
            const name = r?.name;
            if (typeof name === "string" && name.trim()) {
              // Replace the placeholder line rather than appending a second one.
              const refined = `Reading ${name.trim().slice(0, 60)}`;
              for (let i = activityTrail.length - 1; i >= 0; i--) {
                if (activityTrail[i]!.tool === "getFileContent" && /^Reading /.test(activityTrail[i]!.text)) {
                  activityTrail[i] = { ...activityTrail[i]!, text: refined, tool: "getFileContent" };
                  break;
                }
              }
              ws.send(JSON.stringify({
                type: "ai_chunk", chunk: "", is_final: false, is_notification: true,
                notification_type: "tool_detail", function_name: event.toolName,
                tool_call_id: (event as Record<string, unknown>).toolCallId ?? null,
                investigation: true, detail: `Reading ${name.trim().slice(0, 60)}`,
              }));
            }
          }
          // Fallback: if askUser card wasn't sent via tool-call, try from tool-result
          if (event.toolName === "askUser" && !askUserCardSent) {
            const resultObj = toolOutput(event);
            if (resultObj && typeof resultObj === "object") {
              const qList = normalizeAskUserQuestions(
                (resultObj as Record<string, unknown>).questions
              );
              if (qList.length > 0) {
                flush();
                askUserCardSent = true; waitingForUserInput = true;
                ws.send(JSON.stringify({
                  type: "ai_chunk",
                  chunk: "",
                  is_final: false,
                  is_notification: true,
                  notification_type: "ask_user",
                  questions: qList,
                }));
              }
            }
          }
          break;
        }

        default:
          break;
      }
    }

    flush(); // send any remaining buffered text

    // Did this pass end mid-promise? Only then is a second pass worth the tokens.
    const producedThisPass = fullResponse.slice(textBeforePass.length);
    const responseMessages = (await abortable(result.response, abortController.signal)).messages;
    completedPassMessages.push(...responseMessages);
    savedPassMessages = completedPassMessages;
    partialMessages = [];

    // Cut off rather than finished: the output limit ended the reply (often mid tool call),
    // or the pass used every step while still calling tools. Neither is the end of the
    // work, so continue instead of handing the user half a document.
    // A turn on the person's computer has no server-side passes to continue: its agent runs to the end itself.
    const serverResult = "steps" in result ? result : null;
    const finishReason = serverResult ? await abortable(serverResult.finishReason, abortController.signal).catch(() => undefined) : undefined;
    const stepsUsed = serverResult ? (await abortable(serverResult.steps, abortController.signal).catch(() => [])).length : 0;
    const cutOff = finishReason === "length" ? LENGTH_NUDGE : finishReason === "tool-calls" && stepsUsed >= MAX_STEPS ? STEP_LIMIT_NUDGE : null;
    if (cutOff && !abortController.signal.aborted && !askUserCardSent && !confirmCardSent && !turnClosedByCard && continuations < 3) {
      continuations++;
      passLimit = pass + 2;
      chatDiagnostic('turn_continued', { reason: finishReason === "length" ? 'output_limit' : 'step_limit' });
      noteActivity(finishReason === "length" ? "Reply hit the output limit; continuing" : "Long task; continuing", "continue");
      passMessages = continuationMessages(passMessages, responseMessages, cutOff);
      continue;
    }
    const turnState = {
      aborted: abortController.signal.aborted,
      waitingForUser: askUserCardSent || confirmCardSent,
      closedByCard: turnClosedByCard,
    };
    stalledMidPromise = shouldContinuePromise(producedThisPass, turnState);
    // Questions belong in the askUser card, where the user can pick answers.
    const unaskedQuestions = !stalledMidPromise && shouldAskWithCard(producedThisPass, turnState);
    if ((!stalledMidPromise && !unaskedQuestions) || pass === 1 || useLocal) break;

    // Nudge: replay what it just said and tell it to act. Kept OUT of the stored
    // transcript — this is scaffolding for the model, not part of the conversation.
    nudgeUsed = true;
    passMessages = continuationMessages(passMessages, responseMessages, unaskedQuestions ? ASK_WITH_CARD_NUDGE : CONTINUE_NUDGE);
    } catch (passError) {
      // Keep the steps this pass finished: their tool calls already ran.
      if (partialMessages.length) { completedPassMessages.push(...partialMessages); savedPassMessages = completedPassMessages; }
      // The provider said the prompt no longer fits (our estimate was low, or reasoning
      // took the room). Condense harder and retry once instead of failing the turn.
      if (isContextOverflow(passError) && !overflowRetried && !abortController.signal.aborted) {
        overflowRetried = true;
        budgetFactor = 0.6;
        chatDiagnostic('context_overflow_retry', { reason: safeErrorReason(passError) });
        noteActivity("Context was too large for the model; condensing and retrying", "compactContext", true);
        passMessages = [...passMessages, ...partialMessages];
        passLimit = Math.max(passLimit, pass + 2);
        continue;
      }
      throw passError;
    }
   }
  } catch (err: any) {
    if (err?.name !== "AbortError") {
      chatDiagnostic('stream_error', {outcome:'error', reason: safeErrorReason(err)});
      // A turn on the person's computer explains itself ("Claude Code isn't installed…").
      streamError = useLocal ? new Error(err instanceof Error ? err.message : String(err)) : new Error(providerErrorMessage(err, getProviderName(modelKey)));
      if (useLocal && err?.signIn && typeof err.signIn.deviceId === "string") computerSignIn = err.signIn;
    }
  } finally {
    // Do not overlap a steered follow-up with a tool still changing app state.
    chatStage('settling_tools');
    await turnTools.drain();
  }

  // Refresh the history checkpoint off the critical path, for the next turn: same
  // summarizer as the turn (helper model first), bounded so it cannot run on unattended.
  // (The computer's agent keeps its own session; the server's summary model isn't used then.)
  if (model && !useLocal) {
    const refreshSignal = AbortSignal.timeout(6 * 60_000);
    const refreshChars = summaryLimit(profile.budget);
    const refresh = async (evidence: string, maxChars = refreshChars) => {
      const options = { system: handoffInstruction(maxChars), prompt: evidence,
        maxOutputTokens: Math.min(profile.maxOutput, Math.ceil(maxChars / 3) + 800), abortSignal: refreshSignal, maxRetries: 1 };
      const sub = currentSubscription();
      if (sub) {
        try {
          const helper = (await import("./pi-subscription-model.ts")).createPiSubscriptionModel('gpt-5.6-luna', sub.getAccessToken);
          const text = (await generateText({ model: helper, ...options })).text;
          if (text.trim()) return text;
        } catch (error) { if (refreshSignal.aborted) throw error; }
      }
      return (await generateText({ model, ...options })).text;
    };
    void withUsageOperation("context_summary", () => loadConversationHandoff(convId!, refresh, undefined, { budget: profile.budget }))
      .catch(error => console.warn('[stream-handler] handoff refresh failed:', (error as Error).message));
  }

  chatStage('persisting_response');
  // ── 7. Save assistant response ───────────────────────────────────────────────
  const cleanedResponse = stripCitations(fullResponse);
  const finalContent = streamError
    ? `${cleanedResponse}\n\n*Error: ${streamError.message}*`
    : cleanedResponse || emptyTurnContent(waitingForUserInput, abortController.signal.aborted);

  // Capture the full AI SDK response sequence (intermediate assistant
  // text + tool-call + tool-result steps) so the next turn replays the
  // exact context the LLM had. Without this, the LLM only sees its own
  // final text and "forgets" what tools it ran (causes "I need that
  // doc" right after it just fetched the doc).
  let savedSteps: any[] | null = null;
  try {
    if (streamTextResult) {
      // After a stream error the SDK's final response may never settle; waiting on it
      // held the turn in "persisting" until the 4-minute watchdog cancelled it. Use what
      // was captured per pass, and never wait more than a moment for the rest.
      const resp = streamError ? null : await Promise.race([
        abortable(streamTextResult.response, abortController.signal),
        new Promise((resolve) => setTimeout(() => resolve(null), 15_000)),
      ]);
      const rawMessages: any[] = savedPassMessages ?? (resp as any)?.messages ?? [];
      // Hard cap to avoid storing megabytes of tool output. Per-result
      // tool-result content is already capped at 8KB upstream; cap whole
      // turn at ~200KB to keep history loads cheap.
      savedSteps = compactToolSteps(rawMessages);
    }
  } catch (err) {
    console.warn("[stream-handler] failed to capture response.messages:", (err as Error).message);
  }

  // Wait for any in-flight checkpoint to settle so assistantMsgId is set before we
  // finalize — otherwise the final upsert could insert a SECOND row (a duplicate).
  if (checkpointPromise) await checkpointPromise.catch(() => {});
  // Finalize the (possibly already-checkpointed) assistant row: authoritative content,
  // tool steps, and isPartial=false. Upserts the same row created during streaming, so
  // there's exactly one message — no duplicate, and nothing lost if the stream was cut off.
  // HOW the turn ended, so a cut-off reply is never saved as though it finished.
  // The abort reason is known by the CALLER (disconnect vs Stop vs watchdog), so it
  // tells us; everything else we can see from here.
  const endReason = streamError
    ? "error"
    : abortController.signal.aborted
      ? (req.abortReason?.() ?? "disconnect")
      : stalledMidPromise
        ? "stalled"
        : "complete";
  if (endReason !== "complete") {
    console.warn(`[stream-handler] turn ended: ${endReason}` + (nudgeUsed ? " (nudge did not rescue it)" : ""));
  }
  await persistAssistant(finalContent, { steps: savedSteps, final: true, endReason });

  // ── 8. Send final signal ─────────────────────────────────────────────────────
  ws.send(JSON.stringify({
    type: "ai_chunk",
    chunk: streamError ? `\n\n*Error: ${streamError.message}*` : "",
    is_final: true,
    conversation_id: convId,
    end_reason: endReason,
    error_message: streamError?.message,
    check_chatgpt_connection: !!streamError && modelKey.startsWith("chatgpt/"),
    ...(computerSignIn ? { computer_sign_in: computerSignIn } : {}),
    projectId: projectId ?? null,
  }));

  // ── 9. Auto-generate title for new conversations ─────────────────────────────
  const isNewConv = !req.conversationId;
  // The sidebar shows the new title as soon as it is written.
  const announceTitle = (title: string) => {
    try { ws.send(JSON.stringify({ type: "conversation_title", conversationId: convId, title })); } catch { /* socket gone */ }
  };
  if (isNewConv && fullResponse && !abortController.signal.aborted && useLocal) {
    // No server model ran this chat. Name it with a small model the user already has
    // (their ChatGPT subscription or a saved key); the first words only as a last resort.
    const words = userMessage.replace(/\s+/g, " ").trim().split(" ").slice(0, 7).join(" ").slice(0, 60);
    void (async () => {
      const { localTitleModel } = await import("./title-model.ts");
      const titleModel = await localTitleModel(userId, projectId, userApiKeys).catch(() => null);
      if (titleModel && await withUsageOperation("title", () => generateTitle(convId!, userMessage, fullResponse, titleModel, announceTitle)).catch(() => false)) return;
      if (words) { await db.update(conversations).set({ title: words, updatedAt: new Date() }).where(eq(conversations.id, convId!)).catch(() => {}); announceTitle(words); }
    })();
  } else if (isNewConv && fullResponse && !abortController.signal.aborted) {
    // Titling is a cheap, mechanical subtask — route it to the provider's lite
    // model (staying in-provider reuses the user's existing key). Fall back to
    // the full model if the provider has no distinct lite tier / key resolution
    // fails.
    let titleModel = model;
    try {
      titleModel = getLiteModel(modelKey, userApiKeys, { allowEnvFallback: false }).model;
    } catch {
      // keep the full model
    }
    withUsageOperation("title", () => generateTitle(convId, userMessage, fullResponse, titleModel, announceTitle)).catch(() => {});
  }

  return { conversationId: convId };
}

async function generateTitle(
  convId: string,
  userMessage: string,
  assistantResponse: string,
  model: ReturnType<typeof getModel>,
  onTitle?: (title: string) => void,
): Promise<boolean> {
  try {
    const result = await streamText({
      model,
      messages: [
        {
          role: "user",
          content: "Name this conversation for a sidebar: what it is about, in 3 to 6 words, Title Case, " +
            "for example \"SDR Demo Calls in Hindi\" or \"Case Study for Phone Screening\". Never repeat the opening words " +
            "of the request (\"In this project, I want to\"). Reply with ONLY the title, no quotes or punctuation.\n\n" +
            `User: ${userMessage.slice(0, 800)}\nAssistant: ${assistantResponse.slice(0, 500)}`,
        },
      ],
      maxOutputTokens: 24,
    });

    let title = "";
    for await (const chunk of result.textStream) {
      title += chunk;
    }
    title = title.trim().split("\n")[0]!.replace(/^["'\s]+|["'.\s]+$/g, "").slice(0, 80);

    if (title) {
      await db.update(conversations).set({ title, updatedAt: new Date() }).where(eq(conversations.id, convId));
      onTitle?.(title);
      return true;
    }
  } catch {
    // Title generation failing is non-critical
  }
  return false;
}
