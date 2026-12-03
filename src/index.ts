import voiceApi from './routes/api/voice.ts';
import meetingsApi from './routes/api/meetings.ts';
import whiteboardsApi, { sharedBoardsApi } from "./routes/api/whiteboards.ts";
import evalsApi from "./routes/api/evals.ts";
import sharedBoardRoutes from "./routes/shared-board.ts";
import { boardSockets } from "./services/whiteboards/live.ts";
import { endOrphanedMeetings } from './services/meetings/meeting-agent.ts';
import meetingBotsRoutes, { isLfgAdmin } from "./routes/meeting-bots.ts";
import { screenRelay } from "./services/meetings/screen-relay.ts";
import { signInScreen } from "./services/meetings/meet-bot.ts";
import documentGraphApi from "./routes/api/document-graph.ts";
import { documentSyncSettingsApi, documentSyncProjectApi } from "./routes/api/document-sync.ts";
import { registerDocumentSyncWorker } from "./services/document-sync.ts";
import { registerDocumentGraphWorker } from "./services/document-graph.ts";
import tokenUsageApi from "./routes/api/token-usage.ts";
import { Hono } from "hono";
import { logger } from "hono/logger";
import { trimTrailingSlash } from "hono/trailing-slash";
import { serveStatic } from "hono/bun";
import { env } from "./config/env.ts";
import landing from "./routes/landing.ts";
import authRoutes from "./routes/auth.ts";
import { ventureApi, venturePages, ventureAuth, ventureMcp, handleGoogleCallback, watchCapacity } from "./venture/index.ts";
import chatRoutes from "./routes/chat.ts";
import instantRoutes from "./routes/instant.ts";
import projectsRoutes from "./routes/projects.ts";
import settingsRoutes from "./routes/settings.ts";
import filesApi from "./routes/api/files.ts";
import settingsApi from "./routes/api/settings.ts";
import ticketCodeApi from "./routes/api/ticket-code.ts";
import ticketsApi from "./routes/api/tickets.ts";
import notesApi from "./routes/api/notes.ts";
import conversationsApi from "./routes/api/conversations.ts";
import instantApi from "./routes/api/instant.ts";
import { cliRouter } from "./routes/api/cli.ts";
import claudeAuthApi from "./routes/api/claude-auth.ts";
import openAICodexAuthApi from "./routes/api/openai-codex-auth.ts";
import runnerApi from "./routes/api/runner.ts";
import desktopRoutes from "./routes/desktop.ts";
import mcpServer from "./routes/mcp-server.ts";
import { authenticateRunnerToken, runnerOpened, runnerClosed, runnerMessage, type RunnerConn } from "./services/runner/hub.ts";
import composioApi from "./routes/api/composio.ts";
import invitationsApi from "./routes/api/invitations.ts";
import sharingApi from "./routes/api/sharing.ts";
import commentsApi from "./routes/api/comments.ts";
import notificationsApi from "./routes/api/notifications.ts";
import pinsApi from "./routes/api/pins.ts";
import homeApi from "./routes/api/project-home.ts";
import projectTransferApi from "./routes/api/project-transfer.ts";
import previewApi from "./routes/api/preview.ts";
import epicsApi from "./routes/api/epics.ts";
import gitApi from "./routes/api/git.ts";
import boardsApi from "./routes/api/boards.ts";
import previewProxy from "./routes/preview-proxy.ts";
import agentsRoutes from "./routes/agents.ts";
import agentsApi from "./routes/api/agents.ts";
import { agentCliRouter } from "./routes/api/agent-cli.ts";
import { agentWebhookRouter } from "./routes/api/agent-webhook.ts";
import invitationRoutes from "./routes/invitations.ts";
import shareRoutes from "./routes/share.ts";
import { auth } from "./auth/index.ts";
import { analyticsScript, proxyIngest, shouldInjectAnalytics, trackAuthRequest } from "./services/analytics.ts";
import { startTicketWorker } from "./workers/ticket-executor.ts";
import { startAgentScheduler } from "./services/agent-scheduler.ts";
import { startGitReviewRunner, stopGitReviewRunner } from "./services/git-review.ts";
import { startAgentTimeoutSweeper } from "./services/agent-timeout-sweeper.ts";
import { registerAgentNotifier } from "./services/agent-notifier.ts";
import { registerAgentReflector } from "./services/agent-reflector.ts";
import { registerEventHandlers } from "./events/handlers.ts";
import { db } from "./config/db.ts";
import { agentRoles, modelSelections } from "./db/schema/chat.ts";
import { eq } from "drizzle-orm";
import { onOpen, onClose, onMessage } from "./ws/chat-handler.ts";
import type { WsData } from "./ws/types.ts";
import { surfaceOf, withSurface } from "./services/surface.ts";
import { DEFAULT_MODEL_KEY } from "./ai/provider.ts";

const app = new Hono();

// ── Static files (served FIRST, before auth/logger/trailing-slash) ───
// Long-lived, CDN-cacheable headers so Cloudflare serves them from the edge and
// browsers cache them — the origin (which can be busy with LLM/build work) then
// serves each asset at most once per cache window instead of on every page load.
const STATIC_CACHE = "public, max-age=3600, s-maxage=604800, stale-while-revalidate=86400";

// Two things were making every page load pay full freight for static assets:
//   1. NO VALIDATOR. hono's serveStatic sends neither ETag nor Last-Modified, so a
//      browser had nothing to revalidate with and every refresh re-downloaded every
//      file in full (a 200 each, never a 304). That's the reload flash: the page
//      renders before ~270kB of CSS has come back down again.
//   2. NO COMPRESSION. CSS/JS are most of the weight (light-mode.css 121kB raw,
//      tickets.css 92kB) and went out uncompressed.
// Both are fixed here. NOTE: hono/compress is NOT usable on Bun — it needs
// CompressionStream, which Bun 1.2.23 doesn't define, so it throws and every asset
// 500s. Bun.gzipSync does the job instead, and the result is memoized so a file is
// read + compressed once per deploy rather than once per request.
const gzipCache = new Map<string, { tag: string; body: Uint8Array; type: string }>();
let gzipCacheBytes = 0;
const GZIP_CACHE_MAX = 64 * 1024 * 1024; // whole-dir ceiling; /public is far smaller
const COMPRESSIBLE = /^(?:text\/|application\/(?:javascript|json|xml|manifest)|image\/svg\+xml)/i;

app.use("/public/*", async (c, next) => {
  const rel = decodeURIComponent(new URL(c.req.url).pathname);
  // These scripts coordinate live chat/voice state, or (venture) hand a founder's
  // idea from the landing page to the analyst's page. Revalidate on page loads so
  // a deploy cannot leave the two halves on different cached versions.
  const handsOff = rel.startsWith('/public/venture/') && rel.endsWith('.js');
  const cacheControl = handsOff || ['/public/js/chat.js', '/public/js/voice-mode.js'].includes(rel)
    ? 'public, no-cache, must-revalidate' : STATIC_CACHE;
  // The tag comes from mtime+size: one stat, and it changes by itself on deploy.
  let tag = "";
  if (!rel.includes("..")) {
    try {
      const f = Bun.file("." + rel);
      const size = f.size;
      if (size > 0) tag = `W/"${Math.floor(f.lastModified).toString(36)}-${size.toString(36)}"`;
    } catch { /* missing/unreadable → no validator; serveStatic answers below */ }
  }
  // Unchanged since the browser last fetched it — send no body at all.
  if (tag && c.req.header("If-None-Match") === tag) {
    return c.body(null, 304, { ETag: tag, "Cache-Control": cacheControl });
  }

  const wantsGzip = (c.req.header("Accept-Encoding") || "").includes("gzip");
  const headers = () => ({
    "Cache-Control": cacheControl,
    // gzip and identity are different representations of one URL; without Vary a
    // shared cache can hand a gzip body to a client that never asked for one.
    Vary: "Accept-Encoding",
    ...(tag ? { ETag: tag } : {}),
  });

  // Hot path: already compressed this exact version of the file.
  const hit = tag && wantsGzip ? gzipCache.get(rel) : undefined;
  if (hit && hit.tag === tag) {
    return c.body(hit.body as unknown as ArrayBuffer, 200, { ...headers(), "Content-Type": hit.type, "Content-Encoding": "gzip" });
  }

  await next();
  if (!c.res || c.res.status !== 200) return;
  for (const [k, v] of Object.entries(headers())) c.header(k, v);

  const type = c.res.headers.get("Content-Type") || "";
  if (!wantsGzip || !COMPRESSIBLE.test(type)) return; // fonts/images already compressed
  try {
    const raw = new Uint8Array(await c.res.arrayBuffer());
    const gz = Bun.gzipSync(raw);
    if (tag && gzipCacheBytes + gz.byteLength <= GZIP_CACHE_MAX) {
      const prev = gzipCache.get(rel);
      if (prev) gzipCacheBytes -= prev.body.byteLength;
      gzipCache.set(rel, { tag, body: gz, type });
      gzipCacheBytes += gz.byteLength;
    }
    c.res = new Response(gz as unknown as ArrayBuffer, {
      status: 200,
      headers: { ...headers(), "Content-Type": type, "Content-Encoding": "gzip" },
    });
  } catch { /* compression is an optimisation — serve what serveStatic produced */ }
});
app.use("/vendor/monaco/*", serveStatic({ root: "./node_modules/monaco-editor/min", rewriteRequestPath: (path) => path.replace("/vendor/monaco", "") }));
app.use("/public/*", serveStatic({ root: "./" }));
// Feature recordings can contain authenticated development screens.
app.use("/uploads/*", async (c, next) => {
  let artifactPath: string;
  try { artifactPath = decodeURIComponent(c.req.path); } catch { return c.text("Invalid path", 400); }
  if (!artifactPath.startsWith("/uploads/ticket-tests/")) return next();
  if (!/^\/uploads\/ticket-tests\/[a-zA-Z0-9-]+\/[a-zA-Z0-9-]+\/((?:step|shot)-[0-9]+\.jpg|recording\.mp4|failure\.jpg|live\.jpg|status\.json)$/.test(artifactPath)) return c.text("Not found", 404);
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.text("Unauthorized", 401);
  const ticketId = artifactPath.split("/")[3];
  const {canReadTicketRecording}=await import("./services/ticket-recording-access.ts");
  if(!await canReadTicketRecording(ticketId!,session.user.id))return c.text("Not found",404);
  c.header("Cache-Control", "private, no-store");
  const {isS3Enabled,getPresignedGetUrl,localStorageFile}=await import("./services/s3.ts");
  if(!isS3Enabled){
    const {serveLocalRecording}=await import("./services/recording-local-serve.ts");
    return serveLocalRecording(localStorageFile(artifactPath.slice("/uploads/".length)),c.req.raw);
  }
  try {
    const signed=await getPresignedGetUrl(artifactPath.slice("/uploads/".length),300);
    const headers:Record<string,string>={};
    if(c.req.header("Range"))headers.Range=c.req.header("Range")!;
    const upstream=await fetch(signed,{headers});
    if(!upstream.ok && upstream.status!==416){await upstream.body?.cancel();return c.text("Recording artifact unavailable",upstream.status===404?404:502);}
    const responseHeaders=new Headers({"Cache-Control":"private, no-store"});
    for(const name of ["Content-Type","Content-Length","Content-Range","Accept-Ranges"])if(upstream.headers.has(name))responseHeaders.set(name,upstream.headers.get(name)!);
    if(c.req.method==="HEAD")await upstream.body?.cancel();
    return new Response(c.req.method==="HEAD"?null:upstream.body,{status:upstream.status,headers:responseHeaders});
  }catch{return c.text("Recording storage unavailable",503);}

});
app.use("/uploads/*", serveStatic({ root: "./" }));
// Local file storage (FILE_STORAGE_TYPE=local): serve binaries written under
// LOCAL_STORAGE_DIR back at /storage/<key> so getPresignedGetUrl() works off-S3.
app.use(
  "/storage/*",
  serveStatic({
    root: env.LOCAL_STORAGE_DIR,
    rewriteRequestPath: (p) => p.replace(/^\/storage/, ""),
  })
);

// Root favicon — browsers request /favicon.ico regardless of <link> tags.
app.get("/favicon.ico", serveStatic({ path: "./public/favicon.ico" }));

// ── Trim trailing slashes (Django-compat: chat.js calls /api/foo/:id/) ──
// Skip for CLI callback routes — trimTrailingSlash 301-redirects POST→GET which breaks them
app.use("*", async (c, next) => {
  if (c.req.path.startsWith("/api/v1/cli")) {
    return next();
  }
  const mw = trimTrailingSlash();
  return mw(c, next);
});

// ── Request logging ──────────────────────────────────────────────────
app.use("*", logger());

// ── PostHog analytics: add the snippet to every LFG page (off unless POSTHOG_KEY is set) ──
// One middleware instead of editing ~45 page templates. Skips proxied user apps and APIs.
app.use("*", async (c, next) => {
  await next();
  if (c.req.method !== "GET" || c.res.status !== 200 || !shouldInjectAnalytics(c.req.path)) return;
  if (!(c.res.headers.get("Content-Type") || "").includes("text/html")) return;
  const html = await c.res.text();
  const at = html.search(/<\/head>/i);
  // Routes that set the signed-in user (requireAuth / optionalAuth) let us identify them.
  const user = (c.get as (k: string) => unknown)("user") as { id: string; email?: string; name?: string } | null | undefined;
  const out = at < 0 ? html : html.slice(0, at) + analyticsScript(user) + html.slice(at);
  const headers = new Headers(c.res.headers);
  headers.delete("Content-Length");
  c.res = new Response(out, { status: c.res.status, headers });
});

// ── Health check ────────────────────────────────────────────────────
app.get("/health", (c) => c.json({ status: "ok" }));

// ── Routes ──────────────────────────────────────────────────────────
// Scope Git diagnostics/auth before broad middleware on legacy API routers.
// Boards opened by link need no account, so they are mounted ahead of every router that demands sign-in.
app.route("/api/shared-boards", sharedBoardsApi);
app.route("/", sharedBoardRoutes);
app.route("/api", gitApi);
// LFG Desktop (it sends X-LFG-Desktop on requests to this server) is the product, not
// the website: marketing pages send it to the person's projects, or to sign in.
const marketingRoots = new Set([...landing.routes, ...venturePages.routes].map(r => "/" + r.path.split("/")[1]).filter(p => p !== "/api"));
app.use("*", async (c, next) => {
  if (c.req.method !== "GET" || !c.req.header("x-lfg-desktop")) return next();
  const path = c.req.path;
  if (path !== "/" && !marketingRoots.has("/" + path.split("/")[1])) return next();
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  return c.redirect(session ? "/projects" : "/auth/login");
});
app.route("/", authRoutes);
app.route("/", ventureAuth);
app.route("/", desktopRoutes);
app.route("/", mcpServer);
app.route("/", ventureMcp);
app.route("/", landing);
app.route("/", venturePages);
app.route("/api/venture", ventureApi);
app.route("/", chatRoutes);
app.route("/", instantRoutes);
app.route("/", projectsRoutes);
app.route("/", settingsRoutes);
app.route("/", agentsRoutes);
app.route("/", invitationRoutes);
app.route("/", shareRoutes);
app.route("/api/files", filesApi);
app.route("/api/voice", voiceApi);
app.route("/api/meetings", meetingsApi);
app.route("/", meetingBotsRoutes);
app.route("/api/whiteboards", whiteboardsApi);
app.route("/api/evals", evalsApi);
app.route("/api/token-usage", tokenUsageApi);
app.route("/api/settings", settingsApi);
app.route("/api/projects", ticketCodeApi);
app.route("/api/projects", ticketsApi);
app.route("/api/projects", notesApi);
app.route("/api/projects", documentGraphApi);
app.route("/api/projects", documentSyncProjectApi);
app.route("/api/document-sync", documentSyncSettingsApi);
app.route("/api/conversations", conversationsApi);
app.route("/api/instant", instantApi);
app.route("/api/v1/cli", cliRouter);
app.route("/api/v1/cli", agentCliRouter);
app.route("/api/agents", agentsApi);
app.route("/api/agents", agentWebhookRouter);
app.route("/api/v1/claude-auth", claudeAuthApi);
app.route("/api/v1/openai-codex-auth", openAICodexAuthApi);
app.route("/api/runner", runnerApi);
app.route("/api/composio", composioApi);
app.route("/api/projects", invitationsApi);
app.route("/api/projects", sharingApi);
app.route("/api/projects", commentsApi);
app.route("/api/projects", notificationsApi);
app.route("/api/projects", pinsApi);
app.route("/api/projects", homeApi);
app.route("/api/projects", projectTransferApi);
app.route("/api/projects", previewApi);
// Jira/Linear board linking + sync, all under /api/projects/:projectId/boards.
app.route("/api/projects", boardsApi);
// Epics own both /api/projects/:id/epics and /api/epics/:id, so they mount at /api.
app.route("/api", epicsApi);
app.route("/preview-proxy", previewProxy);

// ── Django-compat stubs ──────────────────────────────────────────────
// chat.js calls /accounts/agent-settings for turbo mode + role state.
// Registered WITHOUT a trailing slash: trimTrailingSlash() strips the slash and
// 301-redirects before routing, so a "/…/" registration would 404 post-redirect.
app.get("/accounts/agent-settings", async (c) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session?.user) return c.json({ success: false }, 401);

  const [roleRow, modelRow] = await Promise.all([
    db.select().from(agentRoles).where(eq(agentRoles.userId, session.user.id)).then((r) => r[0]),
    db.select().from(modelSelections).where(eq(modelSelections.userId, session.user.id)).then((r) => r[0]),
  ]);

  return c.json({
    success: true,
    turbo_mode: roleRow?.turboMode ?? false,
    agent_role: roleRow?.name ?? "product_analyst",
    model_key: modelRow?.selectedModel ?? DEFAULT_MODEL_KEY,
  });
});

// Better Auth requests: Turnstile check on sign-in/up, then the auth handler.
async function handleAuthRequest(req: Request, url: URL): Promise<Response> {

  // Turnstile verification for password sign-in/up and the OTP *send* step
  // (not the OTP verify step — the user already passed the captcha to get the code).
  const p = url.pathname;
  const isAuthAction =
    req.method === "POST" &&
    (p.endsWith("/sign-in/email") ||
      p.endsWith("/sign-up/email") ||
      p.endsWith("/email-otp/send-verification-otp"));

  if (isAuthAction && env.TURNSTILE_SECRET_KEY) {
    try {
      const body = (await req.clone().json()) as { turnstileToken?: string };
      const token = body?.turnstileToken;
      if (!token) {
        return Response.json({ message: "Please complete the captcha verification." }, { status: 400 });
      }
      const verifyRes = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: env.TURNSTILE_SECRET_KEY,
          response: token,
        }),
      });
      const verifyData = (await verifyRes.json()) as { success: boolean };
      if (!verifyData.success) {
        return Response.json({ message: "Captcha verification failed. Please try again." }, { status: 403 });
      }
    } catch (err) {
      console.error("[turnstile] Verification error:", err);
      return Response.json({ message: "Captcha verification error. Please try again." }, { status: 500 });
    }
  }

  if (url.pathname === "/api/auth/callback/google") {
    return handleGoogleCallback(req);
  }
  return auth.handler(req);
}

// ── WebSocket upgrade handler ────────────────────────────────────────
// Bun.serve handles WS upgrades outside Hono. We intercept /ws/chat here
// by using a custom fetch that tries the WS upgrade first.
async function handleFetch(req: Request, server: import("bun").Server<WsData>): Promise<Response> {
  const url = new URL(req.url);

  // PostHog analytics, proxied from our own domain (src/services/analytics.ts).
  if (url.pathname === "/ingest" || url.pathname.startsWith("/ingest/")) {
    return proxyIngest(req);
  }

  // Better Auth — handle before Hono to avoid sub-router middleware conflicts
  if (url.pathname.startsWith("/api/auth/")) {
    console.log(`[auth] ${req.method} ${url.pathname}`);
    return trackAuthRequest(req, () => handleAuthRequest(req, url));
  }

  // LFG Desktop posts a build's recorded walkthrough with its device token.
  const walkthrough = url.pathname.match(/^\/api\/runner\/jobs\/([A-Za-z0-9-]{1,64})\/walkthrough$/);
  if (walkthrough && req.method === "POST") {
    const device = await authenticateRunnerToken(req.headers.get("authorization")?.replace(/^Bearer\s+/i, ""));
    if (!device) return new Response("Unauthorized", { status: 401 });
    const { handleWalkthroughUpload } = await import("./services/runner/walkthrough.ts");
    return handleWalkthroughUpload(req, walkthrough[1]!, { id: device.id, name: device.name });
  }

  // LFG Desktop runners: device-token auth (no browser session), outbound from the laptop.
  if (url.pathname === "/ws/runner") {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    const device = await authenticateRunnerToken(token);
    if (!device) return new Response("Unauthorized", { status: 401 });
    const upgraded = server.upgrade(req, {
      data: { sessionId: `runner:${device.id}`, userId: device.userId, runner: { deviceId: device.id, deviceName: device.name } },
    });
    if (upgraded) return undefined as unknown as Response;
    return new Response("WebSocket upgrade failed", { status: 500 });
  }

  // A whiteboard's live connection: a project member (by session), or a guest holding the board's link.
  if (url.pathname === "/ws/board") {
    const { authorizeBoardSocket } = await import("./routes/api/whiteboards.ts");
    const session = await auth.api.getSession({ headers: req.headers });
    const board = await authorizeBoardSocket(url.searchParams, session?.user ?? null);
    if (!board) return new Response("Unauthorized", { status: 401 });
    const upgraded = server.upgrade(req, { data: { sessionId: `board:${board.boardId}`, userId: session?.user?.id ?? "", board } });
    if (upgraded) return undefined as unknown as Response;
    return new Response("WebSocket upgrade failed", { status: 500 });
  }

  // A meeting-bot seat's screen while an admin signs it in (noVNC's websocket, relayed).
  if (url.pathname === "/ws/meeting-bot-screen") {
    const session = await auth.api.getSession({ headers: req.headers });
    const sameSite = req.headers.get("origin") === new URL(env.BETTER_AUTH_URL).origin;
    const screen = session?.user && sameSite && isLfgAdmin(session.user) ? signInScreen(url.searchParams.get("seat") ?? "", session.user.id) : null;
    if (!screen) return new Response("Unauthorized", { status: 401 });
    // noVNC asks for a subprotocol; Bun answers with it by itself (setting it again would send
    // it twice, which browsers reject). The relay asks the seat for the same one.
    const protocol = (req.headers.get("sec-websocket-protocol") ?? "").split(",")[0]?.trim() || undefined;
    const upgraded = server.upgrade(req, {
      data: { sessionId: `screen:${crypto.randomUUID()}`, userId: session!.user.id, screen: { upstreamUrl: screen.wsUrl, protocol, queue: [] } },
    });
    if (upgraded) return undefined as unknown as Response;
    return new Response("WebSocket upgrade failed", { status: 500 });
  }

  if (url.pathname === "/ws/chat" || url.pathname === "/ws/chat/") {
    const session = await auth.api.getSession({ headers: req.headers });
    if (!session?.user) {
      return new Response("Unauthorized", { status: 401 });
    }

    const sessionId = session.session.id;
    const userId = session.user.id;

    // Parse query params so WS handler can send chat history on connect
    const conversationId = url.searchParams.get("conversation_id") || undefined;
    const projectId = url.searchParams.get("project_id") || undefined;

    const upgraded = server.upgrade(req, {
      data: { sessionId, userId, conversationId, projectId, surface: surfaceOf(req.headers) },
    });

    if (upgraded) return undefined as unknown as Response;
    return new Response("WebSocket upgrade failed", { status: 500 });
  }

  // Normalize trailing slashes for the API/app namespaces in-place (no redirect).
  // The frontend uses Django-style "/…/" URLs everywhere; Hono's trimTrailingSlash
  // would 301-redirect each one — a wasted round-trip per call (and it drops POST
  // bodies). Rewriting the URL here before routing avoids the redirect entirely.
  // Landing/marketing pages are left to trimTrailingSlash (SEO canonical URLs).
  if (
    url.pathname.length > 1 &&
    url.pathname.endsWith("/") &&
    (url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/projects/") ||
      url.pathname.startsWith("/accounts/"))
  ) {
    const cleaned = url.pathname.replace(/\/+$/, "") + url.search;
    const rewritten = new Request(new URL(cleaned, url.origin).toString(), req);
    return app.fetch(rewritten);
  }

  return app.fetch(req);
}

// One RunnerConn per socket, so the hub can tell a replaced connection from the live one.
const runnerConns = new WeakMap<object, RunnerConn>();
function runnerConn(ws: import("bun").ServerWebSocket<WsData>): RunnerConn {
  let conn = runnerConns.get(ws);
  if (!conn) {
    conn = {
      deviceId: ws.data.runner!.deviceId, deviceName: ws.data.runner!.deviceName, userId: ws.data.userId,
      send: (m) => { ws.send(JSON.stringify(m)); }, close: (code, reason) => ws.close(code, reason),
    };
    runnerConns.set(ws, conn);
  }
  return conn;
}

// ── Start background workers ─────────────────────────────────────────
registerEventHandlers();
registerDocumentGraphWorker();
registerDocumentSyncWorker();
registerAgentNotifier();
registerAgentReflector();
startTicketWorker();
startAgentScheduler();
startGitReviewRunner();
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => {
  void stopGitReviewRunner().finally(() => process.exit(0));
});
startAgentTimeoutSweeper();
void endOrphanedMeetings().catch((error) => console.error("[meeting] startup cleanup failed:", error));

// ── Public Telegram bot (instant app builder) ────────────────────────
import("./services/public-instant/transports/telegram.ts")
  .then((m) => m.startPublicTelegramBot())
  .catch((err) => console.error("[public-telegram] Failed to start:", err));

// Email venture founders who were waiting on AI capacity once it is back.
watchCapacity();

// ── Backfill ticket keys for existing tickets ────────────────────────
import("./utils/ticket-keys.ts").then((m) => m.backfillTicketKeys()).catch(console.error);

// ── Start server ────────────────────────────────────────────────────
console.log(`Starting LFG on port ${env.PORT} (${env.NODE_ENV})`);

export default {
  port: env.PORT,
  hostname: "0.0.0.0",

  // Long-running endpoints (Mags VM provisioning, Claude CLI install) can take
  // 60-300s. Disable Bun's default 10s idle timeout.
  idleTimeout: 0,
  // A build walkthrough's recorded frames from LFG Desktop (up to 15 minutes of video).
  maxRequestBodySize: 320 * 1024 * 1024,

  // Every request knows whether it came from LFG Desktop or a browser (services/surface.ts).
  fetch: (req: Request, server: import("bun").Server<WsData>) => withSurface(surfaceOf(req.headers), () => handleFetch(req, server)),

  websocket: {
    open: (ws: import("bun").ServerWebSocket<WsData>) => ws.data.screen ? screenRelay.open(ws) : ws.data.board ? boardSockets.open(ws) : ws.data.runner ? void runnerOpened(runnerConn(ws)).catch(console.error) : onOpen(ws),
    close: (ws: import("bun").ServerWebSocket<WsData>) => ws.data.screen ? screenRelay.close(ws) : ws.data.board ? boardSockets.close(ws) : ws.data.runner ? runnerClosed(runnerConn(ws)) : onClose(ws),
    message: (ws: import("bun").ServerWebSocket<WsData>, data: string | Buffer) =>
      ws.data.screen ? screenRelay.message(ws, data) : ws.data.board ? boardSockets.message(ws, data) : ws.data.runner ? runnerMessage(runnerConn(ws), data).catch(e => console.error("[runner] message failed:", e)) : withSurface(ws.data.surface ?? "web", () => onMessage(ws, data)),
  },
};
