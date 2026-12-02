/**
 * Dev Preview API — run the connected client project live in its sandbox and
 * surface a preview URL for the Preview tab.
 *   GET    /api/projects/:projectId/preview            → current state
 *   POST   /api/projects/:projectId/preview/setup      → (re)build + run (async)
 *   POST   /api/projects/:projectId/preview/stop       → stop the app
 *   PUT    /api/projects/:projectId/preview/manifest   → save an edited manifest
 */
import { env } from "../../config/env.ts";
import { Hono } from "hono";
import { eq, and, asc } from "drizzle-orm";
import { requireAuth } from "../../auth/middleware.ts";
import { getProjectAccess, requirePermission } from "../../auth/project-access.ts";
import { execOnWorkspace } from "../../services/mags.ts";
import { db } from "../../config/db.ts";
import { projectEnvironments } from "../../db/schema/project-environments.ts";
import { projects, projectEnvironmentVariables } from "../../db/schema/projects.ts";
import { encryptSecret, decryptSecret } from "../../utils/crypto.ts";
import { getEnvironmentApplyStatus, getPreviewState, setupPreview, restartPreview, restartPreviewApp, stopPreview, detectManifest, manifestSchema, capturePreviewScreenshot, getPreviewBranches, reprobeProfile, getAppRuntimeLog, getDbLogs, resetDatabase, setServiceEnabled, addService, removeService, rebuildPreviewSandbox } from "../../services/dev-preview.ts";
import { loadAppProfile, saveAppProfile, appProfileSchema } from "../../services/app-profile.ts";
import type { auth } from "../../auth/index.ts";
import { LocalPreviewError, localPreviewState, rememberPreviewView, resolvePreviewBranch, resolvePreviewWhere, startLocalPreview, stopLocalPreview } from "../../services/runner/preview-job.ts";
import { localAiSettings } from "../../services/runner/opt-in.ts";

type Env = { Variables: { user: typeof auth.$Infer.Session.user } };
const previewApi = new Hono<Env>();
previewApi.use("*", requireAuth as any);

/**
 * With "Use my computer for AI" on, previews run on the person's computer (LFG Desktop)
 * rather than in a cloud sandbox. `?where=cloud` (or `where: "cloud"` in the body) runs
 * this one in the cloud anyway.
 */
const requestedWhere = (c: any, body?: { where?: unknown }) => body?.where ?? c.req.query("where");

previewApi.get("/:projectId/preview", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  // What the Preview tab shows is what the agent should work on.
  rememberPreviewView(user.id, access.project.id, requestedWhere(c) === "cloud" ? "cloud" : "default");
  const where = await resolvePreviewWhere(user.id, { requested: requestedWhere(c), projectId: access.project.id });
  if (where.where === "computer") return c.json(await localPreviewState(user.id, access.project.id));
  return c.json({ ...(await getPreviewState(access.project.id)), where: "cloud", computerAvailable: (await localAiSettings(user.id)).enabled });
});

/** Start a preview on the person's computer; a plain-language error if it can't. */
async function startOnComputer(c: any, run: () => Promise<unknown>) {
  try { await run(); return c.json({ ok: true, status: "detecting", where: "computer" }, 202); }
  catch (e) {
    if (e instanceof LocalPreviewError) return c.json({ error: e.message, where: "computer" }, e.status);
    throw e;
  }
}

previewApi.post("/:projectId/preview/setup", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);

  const body = await c.req.json().catch(() => ({}));
  const internalId = access.project.id;

  if ((await resolvePreviewWhere(user.id, { requested: requestedWhere(c, body), projectId: access.project.id })).where === "computer") {
    return startOnComputer(c, async () => startLocalPreview({
      projectId: internalId, userId: user.id, refresh: true,
      ...(typeof body.branch === "string" ? await resolvePreviewBranch(internalId, { branch: body.branch }) : {}),
    }));
  }

  // Fire-and-forget — status streams over WS + persists on project_environments.
  setupPreview(internalId, {
    userId: user.id,
    branch: typeof body.branch === "string" ? body.branch : undefined,
    rebuildManifest: body.rebuildManifest === true,
    conversationId: typeof body.conversationId === "string" ? body.conversationId : null,
  }).catch((e) => console.error("[preview] setup failed:", e));

  return c.json({ ok: true, status: "detecting" }, 202);
});

previewApi.post("/:projectId/preview/restart", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const body = await c.req.json().catch(() => ({}));
  const ticketId = typeof body.ticketId === "string" && body.ticketId ? body.ticketId : undefined;
  // An explicit branch to run — an epic's integration branch, which belongs to no single
  // ticket. Ignored when a ticketId is present; that resolves its own branch.
  const branch = typeof body.branch === "string" && body.branch ? body.branch : undefined;
  const conversationId = typeof body.conversationId === "string" ? body.conversationId : null;
  const where = await resolvePreviewWhere(user.id, { requested: requestedWhere(c, body), ticketId, projectId: access.project.id });
  if (where.where === "computer") {
    return startOnComputer(c, async () => startLocalPreview(body.refresh === true
      ? { projectId: access.project.id, userId: user.id, refresh: true, ...(await resolvePreviewBranch(access.project.id, { ticketId, branch })) }
      : { projectId: access.project.id, userId: user.id, refresh: false }));
  }
  // A plain restart preserves the active checkout. Branch selection/update explicitly
  // opts into the full preparation pipeline, including fetch/install/build/schema.
  const run = body.refresh === true
    ? restartPreview(access.project.id, { userId: user.id, ticketId, branch, conversationId, cleanBuild: body.cleanBuild === true })
    : restartPreviewApp(access.project.id, { userId: user.id, rebuildApp: body.rebuildApp === true });
  run.catch((e) => console.error("[preview] restart failed:", e));
  return c.json({ ok: true, status: "starting", where: "cloud", ...(where.reason ? { notice: where.reason } : {}) }, 202);
});

// HARD sandbox rebuild — force-kill a stuck/orphaned VM and respawn a clean one, then restart.
previewApi.post("/:projectId/preview/rebuild-vm", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  rebuildPreviewSandbox(access.project.id, user.id).catch((e) => console.error("[preview] rebuild failed:", e));
  return c.json({ ok: true, status: "starting" }, 202);
});

// Multi-app: toggle a companion service on/off (persists + restarts the enabled set).
previewApi.post("/:projectId/preview/services", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const body = await c.req.json().catch(() => ({} as any));
  const name = String(body.name ?? "").trim();
  if (!name) return c.json({ error: "Missing service name" }, 400);
  const res = await setServiceEnabled(access.project.id, user.id, name, body.enabled !== false);
  return res.ok ? c.json(res, 202) : c.json(res, 400);
});

// Multi-app: manually ADD a runnable app (deterministic fallback when the probe missed it).
previewApi.post("/:projectId/preview/services/add", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const body = await c.req.json().catch(() => ({} as any));
  const res = await addService(access.project.id, user.id, {
    name: String(body.name ?? ""),
    dir: typeof body.dir === "string" ? body.dir : "",
    runCmd: String(body.runCmd ?? ""),
    buildCmd: typeof body.buildCmd === "string" ? body.buildCmd : "",
    port: Number(body.port),
  });
  return res.ok ? c.json(res, 202) : c.json(res, 400);
});

// Multi-app: remove a manually-added app.
previewApi.post("/:projectId/preview/services/remove", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const body = await c.req.json().catch(() => ({} as any));
  const name = String(body.name ?? "").trim();
  if (!name) return c.json({ error: "Missing service name" }, 400);
  const res = await removeService(access.project.id, user.id, name);
  return res.ok ? c.json(res, 202) : c.json(res, 400);
});

// List the branches that can be previewed: default + each ticket with a live worktree.
previewApi.get("/:projectId/preview/branches", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  return c.json({ branches: await getPreviewBranches(access.project.id) });
});

// Per-project build/preview settings: ticket build isolation + preview branch mode.
// GET /api/projects/:projectId/skills — what workflows the agent can pull in. Ids and
// descriptions only; the bodies are prompt material, not settings-pane content.
// Project-scoped because this router mounts at /api/projects, and a bare /skills would
// sit ambiguously beside the /:projectId routes.
previewApi.get("/:projectId/skills", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const { allSkills } = await import("../../ai/skills/index.ts");
  const { projectSkills } = await import("../../db/schema/project-skills.ts");
  const own = await db.select().from(projectSkills).where(eq(projectSkills.projectId, access.project.id));
  const ownNames = new Set(own.map((r) => r.name.toLowerCase()));
  return c.json({
    skills: [
      ...own.map((r) => ({
        id: r.name, description: r.description, body: r.body,
        enabled: r.enabled, source: "project" as const, rowId: r.id,
      })),
      // A project skill of the same name REPLACES the built-in, so mark the shadowed
      // one rather than listing two things the agent can't tell apart.
      ...allSkills().map((s) => ({
        id: s.id, description: s.description, body: s.body,
        enabled: true, source: "built-in" as const, rowId: null,
        overridden: ownNames.has(s.id.toLowerCase()),
      })),
    ],
  });
});

/** Create or update one of this project's own skills. */
previewApi.post("/:projectId/skills", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  try { requirePermission(access, "canManageTickets"); }
  catch { return c.json({ error: "You don't have permission to change this project's skills" }, 403); }

  const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
  // The name is what the agent CALLS, so it has to be a stable identifier.
  const name = String(body.name ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
  const description = String(body.description ?? "").trim().slice(0, 500);
  const text = String(body.body ?? "").trim().slice(0, 20_000);
  if (!name) return c.json({ error: "Give the skill a name" }, 400);
  if (!description) return c.json({ error: "Describe when the agent should use it — that's how it decides" }, 400);
  if (!text) return c.json({ error: "The skill needs instructions" }, 400);

  const { projectSkills } = await import("../../db/schema/project-skills.ts");
  const [row] = await db.insert(projectSkills)
    .values({ projectId: access.project.id, name, description, body: text, createdBy: user.id })
    .onConflictDoUpdate({
      target: [projectSkills.projectId, projectSkills.name],
      set: { description, body: text, updatedAt: new Date() },
    })
    .returning();
  return c.json({ ok: true, skill: { id: row!.name, description: row!.description, rowId: row!.id, source: "project" } });
});

previewApi.delete("/:projectId/skills/:skillId", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  try { requirePermission(access, "canManageTickets"); }
  catch { return c.json({ error: "You don't have permission to change this project's skills" }, 403); }
  const { projectSkills } = await import("../../db/schema/project-skills.ts");
  await db.delete(projectSkills).where(
    and(eq(projectSkills.projectId, access.project.id), eq(projectSkills.id, c.req.param("skillId")!))
  );
  return c.json({ ok: true });
});

// ── Document templates ───────────────────────────────────────────────────────
// The SHAPE a document takes here. Built-ins ship with LFG; a project template of the
// same docType replaces one. Bodies ARE returned: unlike a skill, the point of the
// settings pane is editing the skeleton.
previewApi.get("/:projectId/doc-templates", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const { builtinTemplates } = await import("../../ai/doc-templates/index.ts");
  const { documentTemplates } = await import("../../db/schema/document-templates.ts");
  // A missing table must not take the Config page down with it. The built-ins are on
  // disk and work regardless, so degrade to those and say why — this is exactly the
  // state a database sits in between deploying the code and running the migration.
  let own: Array<typeof documentTemplates.$inferSelect> = [];
  let unavailable: string | undefined;
  try {
    own = await db.select().from(documentTemplates).where(eq(documentTemplates.projectId, access.project.id));
  } catch (e) {
    console.warn("[doc-templates] could not read project templates:", (e as Error).message?.slice(0, 140));
    unavailable = "Your own templates aren't available yet — the document_template table hasn't been created on this database. The built-in templates below still work.";
  }
  const ownTypes = new Set(own.map((r) => r.docType.toLowerCase()));
  return c.json({
    unavailable,
    templates: [
      ...own.map((r) => ({
        rowId: r.id, docType: r.docType, name: r.name, body: r.body,
        instructions: r.instructions ?? "", source: "project" as const, overridden: false,
      })),
      ...builtinTemplates().map((t) => ({
        rowId: null, docType: t.docType, name: t.id, body: t.body,
        instructions: "", source: "built-in" as const,
        // Marked rather than hidden, so it's clear WHY the built-in isn't in play.
        overridden: ownTypes.has(t.docType),
      })),
    ],
  });
});

/** Create or replace this project's template for one document type. */
previewApi.post("/:projectId/doc-templates", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  try { requirePermission(access, "canManageTickets"); }
  catch { return c.json({ error: "You don't have permission to change this project's templates" }, 403); }

  const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
  // The docType is what the agent MATCHES on, so normalise it to one stable form.
  const docType = String(body.docType ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 48);
  const name = String(body.name ?? "").trim().slice(0, 120) || docType;
  const text = String(body.body ?? "").trim().slice(0, 60_000);
  const instructions = String(body.instructions ?? "").trim().slice(0, 8_000);
  if (!docType) return c.json({ error: "Say which document type this is for (prd, sow, spec…)" }, 400);
  if (!text) return c.json({ error: "A template needs a body — the shape the document should take" }, 400);

  const { documentTemplates } = await import("../../db/schema/document-templates.ts");
  const [row] = await db.insert(documentTemplates)
    .values({ projectId: access.project.id, docType, name, body: text, instructions, createdBy: user.id })
    .onConflictDoUpdate({
      target: [documentTemplates.projectId, documentTemplates.docType],
      set: { name, body: text, instructions, updatedAt: new Date() },
    })
    .returning();
  return c.json({ ok: true, template: { rowId: row!.id, docType: row!.docType, name: row!.name, source: "project" } });
});

previewApi.delete("/:projectId/doc-templates/:templateId", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  try { requirePermission(access, "canManageTickets"); }
  catch { return c.json({ error: "You don't have permission to change this project's templates" }, 403); }
  const { documentTemplates } = await import("../../db/schema/document-templates.ts");
  await db.delete(documentTemplates).where(
    and(eq(documentTemplates.projectId, access.project.id), eq(documentTemplates.id, c.req.param("templateId")!))
  );
  return c.json({ ok: true });
});

previewApi.get("/:projectId/preview/build-settings", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const p = access.project as { qaMode?: string; lockedBuilderModel?: string | null; lockedBuilderAuthMode?: string | null; lockedChatModel?: string | null; ticketBuildIsolation?: string; previewBranchMode?: string; dbMode?: string; shareGitAccess?: boolean; shareChatHistory?: boolean; customInstructions?: string | null; agentShellAccess?: boolean };
  return c.json({
    validationEnabled: access.project.validationEnabled !== false,
    featureTestingEnabled: access.project.featureTestingEnabled !== false,
    canChangeBuildStages: access.role === "owner",
    // Where builds and previews run: "cloud" | "computer" | null (each person's setting).
    runOn: (access.project as { runOn?: string | null }).runOn ?? null,
    previewOn: (access.project as { previewOn?: string | null }).previewOn ?? null,
    customInstructions: p.customInstructions ?? "",
    meetingVoice: !!(access.project as { meetingVoice?: boolean }).meetingVoice,
    // Spoken replies need the server's OpenAI key; without it the switch can't do anything.
    meetingVoiceAvailable: !!env.OPENAI_API_KEY,
    canChangeMeetingVoice: access.role === "owner" || access.role === "admin",
    agentShellAccess: false,
    canGrantShell: false,
    ticketBuildIsolation: p.ticketBuildIsolation ?? "isolated",
    qaMode: p.qaMode ?? "off",
    lockedBuilderModel: p.lockedBuilderModel ?? null,
    lockedBuilderAuthMode: p.lockedBuilderAuthMode ?? null,
    lockedChatModel: p.lockedChatModel ?? null,
    previewBranchMode: p.previewBranchMode ?? "worktree",
    dbMode: p.dbMode ?? "auto",
    shareGitAccess: !!p.shareGitAccess,
    shareChatHistory: !!p.shareChatHistory,
    // Only the owner may toggle credential sharing (it lends out THEIR Git token)
    // or chat visibility (it exposes every member's transcripts).
    canShareGit: access.role === "owner",
    canShareChat: access.role === "owner",
  });
});

previewApi.post("/:projectId/preview/build-settings", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const body = await c.req.json().catch(() => ({}));
  const patch: Record<string, unknown> = {};
  for (const field of ["validationEnabled", "featureTestingEnabled"] as const) {
    if (body[field] === undefined) continue;
    if (access.role !== "owner") return c.json({ error: "Only the project owner can change build stages." }, 403);
    if (typeof body[field] !== "boolean") return c.json({ error: "Build stage settings must be true or false." }, 400);
    patch[field] = body[field];
  }
  if (body.ticketBuildIsolation === "isolated" || body.ticketBuildIsolation === "shared") patch.ticketBuildIsolation = body.ticketBuildIsolation;
  if (body.previewBranchMode === "worktree" || body.previewBranchMode === "checkout") patch.previewBranchMode = body.previewBranchMode;
  if (body.qaMode === "off" || body.qaMode === "tests") patch.qaMode = body.qaMode;
  // Project-wide model policy (Config tab). "" clears the pin and hands the choice
  // back to each person; a value fixes it for everyone. Owner-only — pinning a model
  // spends the owner's credentials on everyone else's runs.
  for (const [field, col] of [["lockedBuilderModel", "lockedBuilderModel"], ["lockedBuilderAuthMode", "lockedBuilderAuthMode"], ["lockedChatModel", "lockedChatModel"]] as const) {
    if (typeof body[field] !== "string") continue;
    if (access.role !== "owner") return c.json({ error: "Only the project owner can fix models for everyone." }, 403);
    patch[col] = body[field] === "" ? null : body[field];
  }
  // Where this project's builds and previews run. Owner-only: it decides whose machine runs them.
  for (const field of ["runOn", "previewOn"] as const) {
    if (body[field] === undefined) continue;
    if (access.role !== "owner") return c.json({ error: "Only the project owner can change where builds and previews run." }, 403);
    if (body[field] !== "" && body[field] !== null && body[field] !== "cloud" && body[field] !== "computer") return c.json({ error: `${field} must be cloud, computer or empty.` }, 400);
    patch[field] = body[field] || null;
  }
  if (body.dbMode === "auto" || body.dbMode === "new" || body.dbMode === "provided") patch.dbMode = body.dbMode;
  // Credential sharing lends the OWNER's Git token to collaborators — owner-only.
  if (typeof body.shareGitAccess === "boolean") {
    if (access.role !== "owner") return c.json({ error: "Only the project owner can change Git access sharing." }, 403);
    patch.shareGitAccess = body.shareGitAccess;
  }
  // Chat visibility exposes EVERY member's transcripts to every other member —
  // owner-only, and off unless deliberately turned on.
  if (typeof body.shareChatHistory === "boolean") {
    if (access.role !== "owner") return c.json({ error: "Only the project owner can change chat visibility." }, 403);
    patch.shareChatHistory = body.shareChatHistory;
  }
  // Instructions every agent on this project must follow. Anyone who can manage the
  // project's work can set them; capped so a runaway paste can't crowd out the prompt.
  if (typeof body.customInstructions === "string") {
    try { requirePermission(access, "canManageTickets"); }
    catch { return c.json({ error: "You don't have permission to change agent instructions" }, 403); }
    patch.customInstructions = body.customInstructions.slice(0, 4000);
  }
  // Spoken replies in calls cost money per answer (OpenAI text-to-speech): owner or admin only.
  if (typeof body.meetingVoice === "boolean") {
    if (access.role !== "owner" && access.role !== "admin") return c.json({ error: "Only a project owner or admin can change spoken replies." }, 403);
    if (body.meetingVoice && !env.OPENAI_API_KEY) return c.json({ error: "Spoken replies need OPENAI_API_KEY to be set on this server." }, 400);
    patch.meetingVoice = body.meetingVoice;
  }
  // Legacy clients cannot re-enable direct chat writes to the preview.
  if (body.agentShellAccess === true) return c.json({ error: "Chat preview inspection is read-only. Route application changes through tickets." }, 400);
  if (body.agentShellAccess === false) patch.agentShellAccess = false;
  if (!Object.keys(patch).length) return c.json({ error: "Nothing valid to update" }, 400);
  patch.updatedAt = new Date();
  await db.update(projects).set(patch).where(eq(projects.id, access.project.id));
  return c.json({ ok: true, ...patch });
});

// ── Environment variables CRUD ───────────────────────────────────────
// The LIST never carries values — the UI only needs metadata + masking. To read
// a value back, ask for it one key at a time (see /env-vars/:id/value below).
previewApi.get("/:projectId/env-vars", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const rows = await db
    .select()
    .from(projectEnvironmentVariables)
    .where(eq(projectEnvironmentVariables.projectId, access.project.id))
    .orderBy(asc(projectEnvironmentVariables.key));
  return c.json({
    application: await getEnvironmentApplyStatus(access.project.id),
    envVars: rows.map((e) => ({
      id: e.id,
      key: e.key,
      isSecret: e.isSecret,
      isRequired: e.isRequired,
      hasValue: e.hasValue,
      description: e.description ?? "",
    })),
  });
});

// Reveal ONE stored value. Deliberately per-key and never part of the list
// response, so secrets aren't sprayed into every page load — you ask for the one
// you want to look at. Same project-access check as the rest of this router.
previewApi.get("/:projectId/env-vars/:id/value", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const [row] = await db
    .select()
    .from(projectEnvironmentVariables)
    .where(and(
      eq(projectEnvironmentVariables.id, c.req.param("id")!),
      eq(projectEnvironmentVariables.projectId, access.project.id),
    ));
  if (!row) return c.json({ error: "Not found" }, 404);
  if (!row.hasValue || !row.encryptedValue) return c.json({ key: row.key, value: "" });
  try {
    return c.json({ key: row.key, value: decryptSecret(row.encryptedValue) });
  } catch (e) {
    // Wrong/rotated ENCRYPTION_KEY, or a legacy blob we can't read.
    return c.json({ error: "Stored value can't be decrypted: " + ((e as Error).message || "unknown") }, 409);
  }
});

// Bulk import (e.g. an uploaded .env): upsert many at once. Body: { text: "<.env>" } or
// { vars: [{key,value,description?,isSecret?}] }. Only overwrites values that are given.
previewApi.post("/:projectId/env-vars/bulk", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const body = await c.req.json().catch(() => ({} as any));
  let entries: { key: string; value: string; description?: string; isSecret?: boolean }[] = [];
  if (typeof body.text === "string") {
    // Parse .env text: KEY=VALUE lines, skip comments/blanks, strip `export ` + quotes.
    for (const raw of body.text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq < 0) continue;
      const key = line.slice(0, eq).replace(/^export\s+/, "").trim();
      let value = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) entries.push({ key, value });
    }
  } else if (Array.isArray(body.vars)) {
    entries = body.vars.filter((v: any) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(v?.key ?? ""));
  }
  if (!entries.length) return c.json({ error: "No valid KEY=VALUE entries found." }, 400);
  let count = 0;
  for (const e of entries) {
    const hasValue = typeof e.value === "string" && e.value.length > 0;
    await db
      .insert(projectEnvironmentVariables)
      .values({
        projectId: access.project.id,
        key: e.key,
        encryptedValue: hasValue ? encryptSecret(String(e.value)) : "",
        isSecret: e.isSecret !== false,
        isRequired: false,
        hasValue,
        description: String(e.description ?? ""),
        createdById: user.id,
      })
      .onConflictDoUpdate({
        target: [projectEnvironmentVariables.projectId, projectEnvironmentVariables.key],
        set: { ...(hasValue ? { encryptedValue: encryptSecret(String(e.value)), hasValue: true } : {}), updatedAt: new Date() },
      });
    count++;
  }
  return c.json({ ok: true, count });
});

// Live app runtime log (the running app's own stdout) + each provisioned DB's log.
previewApi.get("/:projectId/preview/app-logs", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Not found" }, 404);
  const service = c.req.query("service") || undefined; // a companion app's log (else the primary)
  const [log, dbs] = await Promise.all([getAppRuntimeLog(access.project.id, 500, service), getDbLogs(access.project.id)]);
  return c.json({ log, dbs });
});

// Reset a provisioned database (wipe its data → fresh cluster + reseed on restart).
/**
 * POST /:projectId/preview/exec — run one shell command in the preview sandbox.
 *
 * When the app won't boot, the answer is usually a question you can only ask the box:
 * how full is the disk, what's in .next, is the port taken. Without this you have to
 * find the workspace id and reach for a terminal, which is a wall in the middle of an
 * otherwise self-contained loop.
 *
 * Deliberately a command RUNNER, not a PTY: one command, one result. No interactive
 * programs, but it covers df/du/rm/ls/cat/ps, which is what the failures actually need.
 */
previewApi.post("/:projectId/preview/exec", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Not found" }, 404);
  // Same bar as editing the project's files — this is a shell in its sandbox.
  try { requirePermission(access, "canEditFiles"); }
  catch { return c.json({ error: "You don't have permission to run commands on this project" }, 403); }

  const body = await c.req.json().catch(() => ({} as { command?: string; cwd?: string }));
  const command = typeof body.command === "string" ? body.command.trim() : "";
  if (!command) return c.json({ error: "No command given" }, 400);
  if (command.length > 4000) return c.json({ error: "Command too long" }, 400);

  const [env] = await db
    .select({ workspaceId: projectEnvironments.workspaceId })
    .from(projectEnvironments)
    .where(eq(projectEnvironments.projectId, access.project.id))
    .limit(1);
  if (!env?.workspaceId) return c.json({ error: "This project has no sandbox yet — run the preview once first." }, 400);

  const cwd = typeof body.cwd === "string" && body.cwd.trim() ? body.cwd.trim() : "/data/project";
  // Report the directory the command LEFT us in, so `cd` persists across calls — each
  // exec is its own shell, so without this you can never move around the box.
  const MARK = "__LFG_CWD__";
  // base64 so quoting/newlines survive the exec channel intact.
  const script = `cd ${cwd} 2>/dev/null || cd /data 2>/dev/null || true\n${command}\n__rc=$?\nprintf '\\n${MARK}%s\\n' "$(pwd)"\nexit $__rc`;
  const b64 = Buffer.from(script).toString("base64");

  try {
    // Generous but bounded: an install or a build is a legitimate thing to run here.
    const r = await execOnWorkspace(env.workspaceId, `echo ${b64} | base64 -d | sh`, { timeout: 180_000 });
    let out = String(r.output ?? "");
    let endCwd = cwd;
    const m = out.match(new RegExp(MARK + "(.*)\\n?$"));
    if (m) {
      endCwd = (m[1] || cwd).trim() || cwd;
      out = out.slice(0, m.index).replace(/\n$/, "");
    }
    return c.json({
      ok: true,
      exitCode: r.exitCode ?? 0,
      // Cap the tail: a stray `cat` of a bundle shouldn't wedge the panel.
      output: out.length > 40_000 ? out.slice(-40_000) : out,
      truncated: out.length > 40_000,
      cwd: endCwd,
    });
  } catch (e) {
    return c.json({ ok: false, error: (e as Error).message?.slice(0, 400) || "Command failed" }, 502);
  }
});

previewApi.post("/:projectId/preview/reset-db", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Not found" }, 404);
  const body = await c.req.json().catch(() => ({} as any));
  const res = await resetDatabase(access.project.id, user.id, typeof body.engine === "string" ? body.engine : undefined);
  return c.json(res, res.ok ? 202 : 400);
});

// Create or update by key (upsert on the (projectId, key) unique index).
previewApi.post("/:projectId/env-vars", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const body = await c.req.json().catch(() => ({} as any));
  const key = String(body.key ?? "").trim();
  if (!key || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return c.json({ error: "Invalid env var name" }, 400);
  const hasValue = typeof body.value === "string" && body.value.length > 0;
  const isSecret = body.isSecret !== false; // default secret
  await db
    .insert(projectEnvironmentVariables)
    .values({
      projectId: access.project.id,
      key,
      encryptedValue: hasValue ? encryptSecret(String(body.value)) : "",
      isSecret,
      isRequired: !!body.isRequired,
      hasValue,
      description: String(body.description ?? ""),
      createdById: user.id,
    })
    .onConflictDoUpdate({
      target: [projectEnvironmentVariables.projectId, projectEnvironmentVariables.key],
      set: {
        // Only overwrite the stored value when a new one is provided (blank = keep).
        ...(hasValue ? { encryptedValue: encryptSecret(String(body.value)), hasValue: true } : {}),
        isSecret,
        ...(body.description !== undefined ? { description: String(body.description) } : {}),
        updatedAt: new Date(),
      },
    });
  return c.json({ ok: true });
});

previewApi.patch("/:projectId/env-vars/:id", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const body = await c.req.json().catch(() => ({} as any));
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof body.value === "string" && body.value.length > 0) {
    patch.encryptedValue = encryptSecret(body.value);
    patch.hasValue = true;
  }
  if (body.description !== undefined) patch.description = String(body.description);
  if (body.isSecret !== undefined) patch.isSecret = !!body.isSecret;
  await db
    .update(projectEnvironmentVariables)
    .set(patch)
    .where(and(eq(projectEnvironmentVariables.id, c.req.param("id")!), eq(projectEnvironmentVariables.projectId, access.project.id)));
  return c.json({ ok: true });
});

previewApi.delete("/:projectId/env-vars/:id", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  await db
    .delete(projectEnvironmentVariables)
    .where(and(eq(projectEnvironmentVariables.id, c.req.param("id")!), eq(projectEnvironmentVariables.projectId, access.project.id)));
  return c.json({ ok: true });
});

previewApi.post("/:projectId/preview/stop", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const body = await c.req.json().catch(() => ({}));
  if ((await resolvePreviewWhere(user.id, { requested: requestedWhere(c, body), projectId: access.project.id })).where === "computer") {
    await stopLocalPreview(user.id, access.project.id);
    return c.json({ ok: true, where: "computer" });
  }
  await stopPreview(access.project.id, user.id);
  return c.json({ ok: true });
});

// Screenshot the live preview → S3 → post into the chat conversation.
previewApi.post("/:projectId/preview/screenshot", async (c) => {
  const user = c.get("user");
  const publicProjectId = c.req.param("projectId")!;
  const access = await getProjectAccess(publicProjectId, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const body = await c.req.json().catch(() => ({}));
  const conversationId = typeof body.conversationId === "string" ? body.conversationId : null;
  const toTicket = body.toTicket === true; // route to the ticket chat → don't post to the conversation
  const result = await capturePreviewScreenshot(access.project.id, user.id, publicProjectId, toTicket ? null : conversationId, { postToChat: !toTicket });
  if ("error" in result) return c.json(result, 400);
  return c.json(result);
});

// Re-run detection only (returns the manifest for review, does not run the app).
previewApi.post("/:projectId/preview/detect", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  try {
    const manifest = await detectManifest(access.project.id, user.id);
    await db.update(projectEnvironments).set({ setupManifest: JSON.stringify(manifest), updatedAt: new Date() }).where(eq(projectEnvironments.projectId, access.project.id));
    return c.json({ manifest });
  } catch (e) {
    return c.json({ error: (e as Error).message }, 400);
  }
});

// ── App Profile (the detailed, persisted "how to run this app" plan) ──
previewApi.get("/:projectId/preview/profile", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const [state] = await db.select().from(projectEnvironments).where(eq(projectEnvironments.projectId, access.project.id));
  const branch = state?.previewBranch && state.previewBranch !== "(default)" ? state.previewBranch : "default";
  const loaded = await loadAppProfile(access.project.id, branch);
  return c.json({ profile: loaded?.profile ?? null, version: loaded?.version ?? 0 });
});

previewApi.put("/:projectId/preview/profile", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const parsed = appProfileSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "Invalid profile", issues: parsed.error.issues }, 400);
  const [state] = await db.select().from(projectEnvironments).where(eq(projectEnvironments.projectId, access.project.id));
  const branch = state?.previewBranch && state.previewBranch !== "(default)" ? state.previewBranch : "default";
  delete parsed.data.blockedFailure;
  delete parsed.data.verifiedRevision;
  await saveAppProfile(access.project.id, parsed.data, branch);
  return c.json({ ok: true, profile: parsed.data });
});

// Re-run the probe agent (fire-and-forget; streams to the preview log, then
// broadcasts `preview_profile` with the fresh profile).
previewApi.post("/:projectId/preview/profile/reprobe", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  reprobeProfile(access.project.id, user.id).catch((e) => console.error("[preview] reprobe failed:", e));
  return c.json({ ok: true, status: "probing" }, 202);
});

previewApi.put("/:projectId/preview/manifest", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId")!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const parsed = manifestSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "Invalid manifest", issues: parsed.error.issues }, 400);
  await db.update(projectEnvironments)
    .set({ setupManifest: JSON.stringify(parsed.data), updatedAt: new Date() })
    .where(eq(projectEnvironments.projectId, access.project.id));
  return c.json({ ok: true, manifest: parsed.data });
});

export default previewApi;
