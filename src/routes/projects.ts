import { isChatTurnActive } from "../services/ticket-chat-turn.ts";
import { resolveBuilderModelKey } from "../services/build-llm-access.ts";
import { availableChatModels } from "../services/available-models.ts";
import { resolveLlmGrants } from "../services/llm-access.ts";
import { teamAccess, workspaceContext } from "../services/team-access.ts";
import { Hono } from "hono";
import { requireAuth } from "../auth/middleware.ts";
import { db } from "../config/db.ts";
import {
  projects,
  projectMembers,
  projectEnvironmentVariables,
  projectInvitations,
} from "../db/schema/projects.ts";
import { llmApiKeys, profiles, users } from "../db/schema/users.ts";
import { projectFiles, projectFileVersions, documentEdits } from "../db/schema/documents.ts";
import { recordDocumentEdit } from "../services/document-edits.ts";
import { conversations, chatFiles, messages } from "../db/schema/chat.ts";
import { ticketStages, projectTickets, projectTicketAttachments } from "../db/schema/tickets.ts";
import { cleanupTicketWorktree } from "../workers/ticket-executor.ts";
import { applicationState, githubTokens, gitlabTokens } from "../db/schema/users.ts";
import { modelSelections } from "../db/schema/chat.ts";
import { instantApps } from "../db/schema/instant.ts";
import { env } from "../config/env.ts";
import { agents } from "../db/schema/agents.ts";
import { notifications } from "../db/schema/notifications.ts";
import { eq, and, desc, asc, notExists, or, sql, inArray, isNull, ne } from "drizzle-orm";
import { listModels, listChatModels, getProviderModel, DEFAULT_MODEL_KEY } from "../ai/provider.ts";
import { saveContent, getContent, deleteContent } from "../services/s3.ts";
import { getProjectActivities } from "../services/activity-log.ts";
import { ProjectListPage } from "../templates/pages/project-list.tsx";
import { ProjectDetailPage } from "../templates/pages/project-detail.tsx";
import { TicketsListPage } from "../templates/pages/tickets-list.tsx";
import { EpicsPage } from "../templates/pages/epics.tsx";
import { epics } from "../db/schema/epics.ts";
import { epicDocuments } from "../db/schema/epic-documents.ts";
import { epicLinksForDocs } from "../services/epics.ts";
import { getProjectAccess, requirePermission, PermissionError } from "../auth/project-access.ts";
import type { auth } from "../auth/index.ts";

// Parse a GitHub or GitLab repo URL into { provider, owner, name }.
// GitLab namespaces can be nested (group/subgroup/project), so owner is the
// full namespace path and name is the final project segment.
function parseRepoUrl(
  raw: string
): { provider: "github" | "gitlab"; owner: string; name: string } | null {
  const url = raw.trim().replace(/\.git$/, "").replace(/\/+$/, "");

  const gh = url.match(/github\.com[/:]([^/]+)\/([^/]+)/);
  if (gh) return { provider: "github", owner: gh[1]!, name: gh[2]! };

  let gitlabHost = "gitlab.com";
  try {
    gitlabHost = new URL(env.GITLAB_BASE_URL || "https://gitlab.com").host;
  } catch {
    /* keep default */
  }
  const escaped = gitlabHost.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const gl = url.match(new RegExp(`(?:${escaped}|gitlab\\.com)[/:](.+)$`));
  if (gl) {
    const segs = gl[1]!.replace(/^\/+/, "").split("/").filter(Boolean);
    if (segs.length >= 2) {
      const name = segs.pop()!;
      return { provider: "gitlab", owner: segs.join("/"), name };
    }
  }
  return null;
}

type AuthEnv = {
  Variables: {
    user: typeof auth.$Infer.Session.user;
    session: typeof auth.$Infer.Session.session;
  };
};

const DEFAULT_STAGES = [
  { name: "Backlog", color: "#6b7280", order: 0, isDefault: true, isCompleted: false },
  { name: "Todo", color: "#3b82f6", order: 1, isDefault: false, isCompleted: false },
  { name: "In Progress", color: "#f59e0b", order: 2, isDefault: false, isCompleted: false },
  { name: "In Review", color: "#8b5cf6", order: 3, isDefault: false, isCompleted: false },
  { name: "Failed / Blocked", color: "#ef4444", order: 4, isDefault: false, isCompleted: false },
  { name: "Done", color: "#22c55e", order: 5, isDefault: false, isCompleted: true },
  { name: "Archive", color: "#64748b", order: 6, isDefault: false, isCompleted: true },
];

async function createDefaultStages(projectId: string) {
  await db.insert(ticketStages).values(
    DEFAULT_STAGES.map((s) => ({ ...s, projectId }))
  );
}

/**
 * Backfill workflow stages for projects created before a stage was introduced.
 * Keeping this idempotent lets existing projects gain new lanes without a data
 * migration, while also normalizing the canonical lane order.
 */
async function ensureDefaultStages(projectId: string) {
  const existing = await db.select().from(ticketStages).where(eq(ticketStages.projectId, projectId));
  const byName = new Map(existing.map((stage) => [stage.name, stage]));
  const missing = DEFAULT_STAGES.filter((stage) => !byName.has(stage.name));

  if (missing.length) {
    await db.insert(ticketStages)
      .values(missing.map((stage) => ({ ...stage, projectId })))
      .onConflictDoNothing();
  }

  await Promise.all(DEFAULT_STAGES.flatMap((stage) => {
    const row = byName.get(stage.name);
    if (!row) return [];
    if (
      row.order === stage.order &&
      row.color === stage.color &&
      row.isDefault === stage.isDefault &&
      row.isCompleted === stage.isCompleted
    ) return [];
    return [db.update(ticketStages).set({
      order: stage.order,
      color: stage.color,
      isDefault: stage.isDefault,
      isCompleted: stage.isCompleted,
      updatedAt: new Date(),
    }).where(eq(ticketStages.id, row.id))];
  }));
}

/** Move durable outcome statuses into their matching board lanes. */
async function syncOutcomeTicketStages(projectId: string) {
  const rows = await db.select({ id: ticketStages.id, name: ticketStages.name })
    .from(ticketStages)
    .where(eq(ticketStages.projectId, projectId));
  const failureStageId = rows.find((stage) => stage.name === "Failed / Blocked")?.id;
  const archiveStageId = rows.find((stage) => stage.name === "Archive")?.id;

  if (failureStageId) {
    await db.update(projectTickets).set({ stageId: failureStageId, updatedAt: new Date() }).where(and(
      eq(projectTickets.projectId, projectId),
      or(eq(projectTickets.status, "failed"), eq(projectTickets.status, "blocked")),
      or(isNull(projectTickets.stageId), ne(projectTickets.stageId, failureStageId)),
    ));
  }
  if (archiveStageId) {
    await db.update(projectTickets).set({ stageId: archiveStageId, updatedAt: new Date() }).where(and(
      eq(projectTickets.projectId, projectId),
      eq(projectTickets.status, "archived"),
      or(isNull(projectTickets.stageId), ne(projectTickets.stageId, archiveStageId)),
    ));
  }
}

const projectsRouter = new Hono<AuthEnv>();
projectsRouter.use("*", requireAuth);

// The sidebar's Agents switcher (public/js/quick-switch.js): this person's agents, newest first.
projectsRouter.get("/api/agent-switcher", async (c) => {
  const rows = await db.select({ agentId: agents.agentId, name: agents.name, status: agents.status })
    .from(agents).where(eq(agents.userId, c.get("user").id)).orderBy(desc(agents.updatedAt)).limit(50);
  c.header("Cache-Control", "private, no-store");
  return c.json({ agents: rows.map((a) => ({ id: a.agentId, name: a.name, status: a.status })) });
});

// Lightweight sidebar list: same owner/active-member access as the project list.
projectsRouter.get("/api/project-switcher", async (c) => {
  const userId = c.get("user").id;
  const [owned, shared] = await Promise.all([
    db.select({id:projects.id,projectId:projects.projectId,name:projects.name}).from(projects).where(eq(projects.ownerId,userId)),
    db.select({id:projects.id,projectId:projects.projectId,name:projects.name}).from(projectMembers)
      .innerJoin(projects,eq(projectMembers.projectId,projects.id))
      .where(and(eq(projectMembers.userId,userId),eq(projectMembers.status,"active"))),
  ]);
  const available = [...new Map([...owned,...shared].map(p=>[p.id,p])).values()];
  const counts = available.length ? await db.select({projectId:notifications.projectId,unread:sql<number>`count(*)`})
    .from(notifications).where(and(eq(notifications.userId,userId),isNull(notifications.readAt),inArray(notifications.projectId,available.map(p=>p.projectId))))
    .groupBy(notifications.projectId) : [];
  const unread = new Map(counts.map(n=>[n.projectId,Number(n.unread)]));
  c.header('Cache-Control','private, no-store');
  return c.json({projects:available.map(p=>({id:p.projectId,name:p.name,unread:unread.get(p.projectId)||0})).sort((a,b)=>a.name.localeCompare(b.name))});
});

// ── GET /projects — project list ────────────────────────────────────
projectsRouter.get("/projects", async (c) => {
  const user = c.get("user");
  const tab = c.req.query("tab") ?? "projects";

  // Owned projects
  const ownedRows = await db
    .select()
    .from(projects)
    .where(eq(projects.ownerId, user.id))
    .orderBy(desc(projects.createdAt));

  // Projects where user is a member
  const memberRows = await db
    .select({ project: projects })
    .from(projectMembers)
    .innerJoin(projects, eq(projectMembers.projectId, projects.id))
    .where(and(eq(projectMembers.userId, user.id), eq(projectMembers.status, "active")));

  const ownedIds = new Set(ownedRows.map((r) => r.id));
  const rows = [
    ...ownedRows,
    ...memberRows.map((r) => r.project).filter((p) => !ownedIds.has(p.id)),
  ];

  // Per-project stats for the cards: chats, tickets, docs, and pending items
  // for the current user. (conversations + notifications key off the PUBLIC id.)
  const projInternalIds = rows.map((r) => r.id);
  const projPublicIds = rows.map((r) => r.projectId);
  const toMap = (arr: { pid: string | null; n: number }[]) => {
    const m: Record<string, number> = {};
    for (const r of arr) if (r.pid) m[r.pid] = Number(r.n);
    return m;
  };
  const [convAgg, ticketAgg, docAgg, pendingAgg] = projInternalIds.length
    ? await Promise.all([
        db.select({ pid: conversations.projectId, n: sql<number>`count(*)` }).from(conversations).where(inArray(conversations.projectId, projPublicIds)).groupBy(conversations.projectId),
        db.select({ pid: projectTickets.projectId, n: sql<number>`count(*)` }).from(projectTickets).where(inArray(projectTickets.projectId, projInternalIds)).groupBy(projectTickets.projectId),
        db.select({ pid: projectFiles.projectId, n: sql<number>`count(*)` }).from(projectFiles).where(inArray(projectFiles.projectId, projInternalIds)).groupBy(projectFiles.projectId),
        db.select({ pid: notifications.projectId, n: sql<number>`count(*)` }).from(notifications).where(and(eq(notifications.userId, user.id), inArray(notifications.projectId, projPublicIds), isNull(notifications.readAt))).groupBy(notifications.projectId),
      ])
    : [[], [], [], []];
  const convByPub = toMap(convAgg);
  const ticketByInt = toMap(ticketAgg);
  const docByInt = toMap(docAgg);
  const pendingByPub = toMap(pendingAgg);
  const projectStats: Record<string, { conversations: number; tickets: number; docs: number; pending: number }> = {};
  for (const p of rows) {
    projectStats[p.id] = {
      conversations: convByPub[p.projectId] ?? 0,
      tickets: ticketByInt[p.id] ?? 0,
      docs: docByInt[p.id] ?? 0,
      pending: pendingByPub[p.projectId] ?? 0,
    };
  }

  // Fetch all instant apps for the user (across all projects + standalone)
  const appRows = await db
    .select({
      appId: instantApps.appId,
      name: instantApps.name,
      status: instantApps.status,
      description: instantApps.description,
      previewUrl: instantApps.previewUrl,
      createdAt: instantApps.createdAt,
      projectId: instantApps.projectId,
      projectPublicId: projects.projectId,
      projectName: projects.name,
    })
    .from(instantApps)
    .leftJoin(projects, eq(instantApps.projectId, projects.id))
    // The user's OWN apps + every app in a project they have access to (so guests/
    // collaborators see the project's instant apps, not just ones they created).
    .where(
      projInternalIds.length
        ? or(eq(instantApps.userId, user.id), inArray(instantApps.projectId, projInternalIds))
        : eq(instantApps.userId, user.id),
    )
    .orderBy(desc(instantApps.createdAt));

  // Fetch agents for the user
  const agentRows = await db
    .select()
    .from(agents)
    .where(eq(agents.userId, user.id))
    .orderBy(desc(agents.createdAt));

  // Pending invitations addressed to this user's email (robust fallback so an
  // invited user always sees & can accept, even if the invite link's redirect
  // got lost during login/registration).
  const memberProjectIds = new Set(rows.map((r) => r.id));
  const inviteRows = await db
    .select({
      token: projectInvitations.token,
      role: projectInvitations.role,
      projectId: projectInvitations.projectId,
      projectName: projects.name,
      projectIcon: projects.icon,
      inviterName: users.name,
    })
    .from(projectInvitations)
    .innerJoin(projects, eq(projectInvitations.projectId, projects.id))
    .leftJoin(users, eq(projectInvitations.inviterId, users.id))
    .where(and(eq(projectInvitations.email, user.email), eq(projectInvitations.status, "pending")));
  const pendingInvites = inviteRows
    .filter((i) => !memberProjectIds.has(i.projectId)) // hide ones already accepted
    .map((i) => ({
      token: i.token,
      role: i.role,
      projectName: i.projectName ?? "a project",
      projectIcon: i.projectIcon ?? "📋",
      inviterName: i.inviterName ?? "Someone",
    }));

  return c.html(ProjectListPage({
    workspaceContext: await workspaceContext(user.id, user.email),
    user: { id: user.id, name: user.name, email: user.email },
    projects: rows,
    projectStats,
    instantApps: appRows,
    pendingInvites,
    agents: agentRows.map((a) => ({
      agentId: a.agentId,
      name: a.name,
      status: a.status,
      personality: a.personality,
      sandboxUrl: a.sandboxUrl,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
    })),
    activeTab: tab,
  }));
});


/**
 * What the Config tab needs: the models this person can actually pick (they must
 * have the credential), their current choices, and whatever the project has PINNED
 * for everyone. A pin wins over the personal choice everywhere it is read.
 */
async function loadModelConfig(userId: string, project: { id: string; ownerId: string }) {
  const grants = await resolveLlmGrants(project, userId);
  const [[appState], [profile], [keys], [sel], [proj]] = await Promise.all([
    db.select().from(applicationState).where(eq(applicationState.userId, userId)).limit(1),
    db.select({ openai: profiles.openaiCodexAuthenticated, anthropic: profiles.claudeCodeAuthenticated })
      .from(profiles).where(eq(profiles.userId, userId)).limit(1),
    db.select().from(llmApiKeys).where(eq(llmApiKeys.userId, grants.keyUserId)).limit(1),
    db.select().from(modelSelections).where(eq(modelSelections.userId, userId)).limit(1),
    db.select({
      lockedBuilderModel: projects.lockedBuilderModel,
      lockedBuilderAuthMode: projects.lockedBuilderAuthMode,
      lockedChatModel: projects.lockedChatModel,
    }).from(projects).where(eq(projects.id, project.id)).limit(1),
  ]);
  const apiKeyProviders: Record<string, boolean> = !grants.canUseKey ? {} : {
    openai: !!keys?.openaiApiKey, anthropic: !!keys?.anthropicApiKey, google: !!keys?.googleApiKey,
    kimi: !!keys?.kimiApiKey, deepseek: !!keys?.deepseekApiKey, glm: !!keys?.glmApiKey,
  };
  const subs = new Set<string>();
  if (grants.canUsePersonalSubscription && profile?.openai) subs.add("openai");

  const requestedMode = proj?.lockedBuilderAuthMode ?? appState?.builderAuthMode;
  const hasApiKeys = Object.values(apiKeyProviders).some(Boolean);
  const authMode = requestedMode === "api_key"
    ? (hasApiKeys ? "api_key" : "subscription")
    : (subs.size ? "subscription" : "api_key");
  const all = listModels().map((m) => ({ key: m.key, label: `${m.providerLabel} · ${m.label}`, provider: m.provider }));
  const modelsByAuth = {
    api_key: all.filter(m => apiKeyProviders[m.provider]),
    subscription: all.filter(m => subs.has(m.provider)),
  };
  const savedModel = await resolveBuilderModelKey(userId, project.id);
  const selectedModel = modelsByAuth[authMode].find(m => m.key === savedModel || getProviderModel(m.key) === getProviderModel(savedModel))?.key ?? modelsByAuth[authMode][0]?.key ?? "";
  return {
    modelsByAuth,
    models: modelsByAuth[authMode],
    chatModels: listChatModels().filter(m => m.key.startsWith("chatgpt/") ? grants.canUsePersonalSubscription : grants.canUseKey && apiKeyProviders[m.provider]).map(({ key, label }) => ({ key, label })),
    builderModelKey: selectedModel,
    builderAuthMode: authMode,
    chatModelKey: sel?.selectedModel ?? DEFAULT_MODEL_KEY,
    hasSubscriptions: subs.size > 0,
    hasApiKeys: Object.values(apiKeyProviders).some(Boolean),
    lockedBuilderModel: proj?.lockedBuilderModel ?? null,
    lockedBuilderAuthMode: proj?.lockedBuilderAuthMode ?? null,
    lockedChatModel: proj?.lockedChatModel ?? null,
  };
}

// ── POST /projects/create — create project ──────────────────────────
projectsRouter.post("/projects/create", async (c) => {
  const user = c.get("user");
  const body = await c.req.parseBody();
  if ((await teamAccess(user.id)).role === "viewer") return c.text("Viewers cannot create projects", 403);

  const name = (body["name"] as string | undefined)?.trim();
  const description = (body["description"] as string | undefined)?.trim() || null;
  const icon = (body["icon"] as string | undefined) ?? "📋";

  if (!name) {
    const rows = await db.select().from(projects).where(eq(projects.ownerId, user.id)).orderBy(desc(projects.createdAt));
    return c.html(
      ProjectListPage({ user: { id: user.id, name: user.name, email: user.email }, projects: rows, error: "Project name is required" }),
      422
    );
  }

  const [project] = await db
    .insert(projects)
    .values({ name, description: description ?? undefined, icon, ownerId: user.id, organizationId: (await teamAccess(user.id)).team.id })
    .returning();

  if (!project) return c.text("Failed to create project", 500);

  // Create default ticket stages
  await createDefaultStages(project.id);

  return c.redirect(`/projects/${project.projectId}?showConnect=true`);
});

// ── GET /projects/:projectId — project detail ───────────────────────
projectsRouter.get("/projects/:projectId", async (c) => {
  const user = c.get("user");
  const { projectId } = c.req.param();
  if (!projectId) return c.text("Missing projectId", 400);

  const tab = c.req.query("tab") ?? "home";

  const access = await getProjectAccess(projectId, user.id);
  if (!access) return c.text("Project not found", 404);
  const project = access.project;

  await ensureDefaultStages(project.id);

  const [convRows, stageRows, envRows, instantAppRows] = await Promise.all([
    db.select().from(conversations)
      .where(
        and(
          // conversations.projectId stores the PUBLIC projectId (URL id), not the
          // internal primary key — match how every other query reads it.
          eq(conversations.projectId, project.projectId),
          notExists(
            db.select({ id: instantApps.id }).from(instantApps)
              .where(eq(instantApps.conversationId, conversations.id))
          )
        )
      )
      .orderBy(desc(conversations.updatedAt))
      .limit(50),
    db.select().from(ticketStages)
      .where(eq(ticketStages.projectId, project.id))
      .orderBy(asc(ticketStages.order)),
    db.select().from(projectEnvironmentVariables)
      .where(eq(projectEnvironmentVariables.projectId, project.id))
      .orderBy(asc(projectEnvironmentVariables.key)),
    // Scope by PROJECT (the user already has access to this project), NOT by creator —
    // so guests/collaborators see the project's instant apps too.
    db.select().from(instantApps)
      .where(eq(instantApps.projectId, project.id))
      .orderBy(desc(instantApps.createdAt)),
  ]);

  // Count tickets per stage
  const ticketRows = await db
    .select({ stageId: projectTickets.stageId })
    .from(projectTickets)
    .where(eq(projectTickets.projectId, project.id));

  const ticketCounts: Record<string, number> = {};
  for (const row of ticketRows) {
    if (row.stageId) ticketCounts[row.stageId] = (ticketCounts[row.stageId] ?? 0) + 1;
  }

  // What each chat led to, so the Chats list can tell them apart: message count,
  // the epics born from it and how many tickets it produced.
  const chatLinks: Record<string, { messages: number; tickets: number; epics: { key: string | null; name: string }[]; summary?: string; failed?: boolean }> = {};
  if (tab === "conversations" && convRows.length) {
    const ids = convRows.map((cv) => cv.id);
    const link = (id: string) => (chatLinks[id] ??= { messages: 0, tickets: 0, epics: [] });
    const [messageCounts, ticketCountsByChat, epicRows] = await Promise.all([
      db.select({ id: messages.conversationId, n: sql<number>`count(*)` }).from(messages).where(inArray(messages.conversationId, ids)).groupBy(messages.conversationId),
      db.select({ id: projectTickets.conversationId, n: sql<number>`count(*)` }).from(projectTickets)
        .where(and(eq(projectTickets.projectId, project.id), inArray(projectTickets.conversationId, ids))).groupBy(projectTickets.conversationId),
      db.select({ id: epics.conversationId, key: epics.epicKey, name: epics.name }).from(epics)
        .where(and(eq(epics.projectId, project.id), inArray(epics.conversationId, ids))),
    ]);
    // Where each chat left off: its last few messages, trimmed in the query.
    const { chatSummary } = await import("../services/chat-summary.ts");
    await Promise.all(ids.map(async (id) => {
      const last = await db.select({ role: messages.role, content: sql<string>`substr(${messages.content}, 1, 1200)` }).from(messages)
        .where(eq(messages.conversationId, id)).orderBy(desc(messages.createdAt)).limit(3);
      const summary = chatSummary(last);
      if (summary) Object.assign(link(id), { summary: summary.text, failed: summary.failed });
    }));
    for (const row of messageCounts) link(row.id).messages = Number(row.n);
    for (const row of ticketCountsByChat) if (row.id) link(row.id).tickets = Number(row.n);
    for (const row of epicRows) if (row.id) link(row.id).epics.push({ key: row.key, name: row.name });
  }

  // Counts for the Home summary strip.
  const [docCountRow, memberCountRow] = await Promise.all([
    db.select({ n: sql<number>`count(*)` }).from(projectFiles).where(eq(projectFiles.projectId, project.id)),
    db
      .select({ n: sql<number>`count(*)` })
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.status, "active"))),
  ]);
  const docsCount = Number(docCountRow[0]?.n ?? 0);
  const memberCount = Number(memberCountRow[0]?.n ?? 0) + 1; // + owner
  const openTicketCount = ticketRows.length;

  // Has the user connected GitHub / GitLab? Used to gate the Link Repository flow —
  // without a token, linking a URL would silently fail later at clone/query time.
  const [ghTok] = await db
    .select({ userId: githubTokens.userId })
    .from(githubTokens)
    .where(eq(githubTokens.userId, user.id))
    .limit(1);
  const githubConnected = !!ghTok;
  const [glTok] = await db
    .select({ userId: gitlabTokens.userId })
    .from(gitlabTokens)
    .where(eq(gitlabTokens.userId, user.id))
    .limit(1);
  const gitlabConnected = !!glTok;

  return c.html(
    ProjectDetailPage({
      user: { id: user.id, name: user.name, email: user.email },
      project: {
        id: project.id,
        projectId: project.projectId,
        name: project.name,
        icon: project.icon,
        status: project.status,
        description: project.description ?? null,
        stack: project.stack ?? null,
        repoUrl: project.repoUrl ?? null,
        repoOwner: project.repoOwner ?? null,
        repoName: project.repoName ?? null,
        repoProvider: (project.repoProvider as string) ?? "github",
      },
      githubConnected,
      gitlabConnected,
      role: access.role,
      isOwner: access.role === "owner",
      conversations: convRows,
      chatLinks,
      stages: stageRows,
      ticketCounts,
      docsCount,
      memberCount,
      openTicketCount,
      envVars: envRows.map((e) => ({
        id: e.id,
        key: e.key,
        isSecret: e.isSecret,
        hasValue: e.hasValue,
        description: e.description ?? null,
      })),
      instantApps: instantAppRows.map((a) => ({
        appId: a.appId,
        name: a.name,
        status: a.status,
        description: a.description ?? null,
        previewUrl: a.previewUrl ?? null,
        createdAt: a.createdAt,
      })),
      activeTab: tab,
      modelConfig: tab === "config" ? await loadModelConfig(user.id, project) : undefined,
    })
  );
});

// ── POST /projects/:projectId/update — update project ───────────────
projectsRouter.post("/projects/:projectId/update", async (c) => {
  const user = c.get("user");
  const { projectId } = c.req.param();
  if (!projectId) return c.text("Missing projectId", 400);

  const body = await c.req.parseBody();
  const name = (body["name"] as string | undefined)?.trim();
  const description = (body["description"] as string | undefined)?.trim() || null;
  const stack = (body["stack"] as string | undefined)?.trim() || null;

  if (!name) return c.redirect(`/projects/${projectId}?tab=settings&error=Name+required`);

  const access = await getProjectAccess(projectId, user.id);
  if (!access) return c.text("Project not found", 404);
  if (access.role !== "owner" && access.role !== "admin") return c.text("Forbidden", 403);

  await db
    .update(projects)
    .set({ name, description: description ?? undefined, stack: stack ?? undefined, updatedAt: new Date() })
    .where(eq(projects.id, access.project.id));

  return c.redirect(`/projects/${projectId}?tab=settings`);
});

// ── POST /projects/:projectId/connect-repo — connect GitHub repo ────
projectsRouter.post("/projects/:projectId/connect-repo", async (c) => {
  const user = c.get("user");
  const { projectId } = c.req.param();
  if (!projectId) return c.text("Missing projectId", 400);

  const body = await c.req.parseBody();
  const repoUrl = ((body["repo_url"] as string | undefined) ?? "").trim();

  const access = await getProjectAccess(projectId, user.id);
  if (!access) return c.text("Project not found", 404);
  if (access.role !== "owner" && access.role !== "admin") return c.text("Forbidden", 403);
  const project = access.project;

  if (!repoUrl) {
    // Disconnect
    await db.update(projects).set({
      repoUrl: null, repoOwner: null, repoName: null, repoProvider: "github", updatedAt: new Date(),
    }).where(eq(projects.id, project.id));
    return c.redirect(`/projects/${projectId}`);
  }

  const parsed = parseRepoUrl(repoUrl);
  if (!parsed) return c.redirect(`/projects/${projectId}?error=Invalid+GitHub+or+GitLab+URL`);

  await db.update(projects).set({
    repoUrl,
    repoOwner: parsed.owner,
    repoName: parsed.name,
    repoProvider: parsed.provider,
    updatedAt: new Date(),
  }).where(eq(projects.id, project.id));

  return c.redirect(`/projects/${projectId}`);
});

// ── POST /projects/:projectId/delete — delete project ───────────────
projectsRouter.post("/projects/:projectId/delete", async (c) => {
  const user = c.get("user");
  const { projectId } = c.req.param();
  if (!projectId) return c.text("Missing projectId", 400);

  const access = await getProjectAccess(projectId, user.id);
  if (!access) return c.text("Project not found", 404);
  if (access.role !== "owner") return c.text("Forbidden", 403);

  await db.delete(projects).where(eq(projects.id, access.project.id));
  return c.redirect("/projects");
});

// ── GET /projects/:projectId/epics — one card per delivery unit ─────
// Everything an epic produced in one place: its tickets, documents, branches and the
// chats it came from. All four sets are fetched up front and grouped in memory — one
// query each rather than per-epic fan-out, so the page renders complete on first paint.
projectsRouter.get("/projects/:projectId/epics", async (c) => {
  const user = c.get("user");
  const { projectId } = c.req.param();
  if (!projectId) return c.text("Missing projectId", 400);

  const access = await getProjectAccess(projectId, user.id);
  if (!access) return c.text("Project not found", 404);
  const project = access.project;

  const [epicRows, ticketRows, ownedDocs, linkedDocs] = await Promise.all([
    db.select().from(epics).where(eq(epics.projectId, project.id)).orderBy(desc(epics.createdAt)),
    db.select({
      id: projectTickets.id,
      epicId: projectTickets.epicId,
      ticketKey: projectTickets.ticketKey,
      name: projectTickets.name,
      status: projectTickets.status,
      priority: projectTickets.priority,
      githubBranch: projectTickets.githubBranch,
      conversationId: projectTickets.conversationId,
      lastExecutionAt: projectTickets.lastExecutionAt,
      description: projectTickets.description,
    }).from(projectTickets)
      .where(eq(projectTickets.projectId, project.id))
      .orderBy(asc(projectTickets.executionOrder), asc(projectTickets.createdAt)),
    // Docs the epic OWNS — its scope/tech-analysis drafts, which only fold into the
    // master doc when the epic is approved (projectFiles.epicId, "" = project-level).
    db.select({ id: projectFiles.id, epicId: projectFiles.epicId, name: projectFiles.name, fileType: projectFiles.fileType })
      .from(projectFiles)
      .where(and(eq(projectFiles.projectId, project.id), ne(projectFiles.epicId, ""), eq(projectFiles.isActive, true))),
    // Docs merely LINKED to an epic (many-to-many) — typically the shared master PRD,
    // which several epics draw on and none of them owns.
    db.select({ id: projectFiles.id, epicId: epicDocuments.epicId, name: projectFiles.name, fileType: projectFiles.fileType })
      .from(epicDocuments)
      .innerJoin(projectFiles, eq(projectFiles.id, epicDocuments.fileId))
      .where(eq(projectFiles.projectId, project.id)),
  ]);

  // Titles for every chat referenced by an epic or one of its tickets.
  const convIds = [...new Set([
    ...epicRows.map((e) => e.conversationId),
    ...ticketRows.map((t) => t.conversationId),
  ].filter(Boolean) as string[])];
  const convRows = convIds.length
    ? await db.select({ id: conversations.id, title: conversations.title })
        .from(conversations).where(inArray(conversations.id, convIds)).catch(() => [])
    : [];

  // An owned doc and a linked doc can be the same file; keep one row per (epic, file)
  // and let "owned" win, since that's the stronger relationship to show.
  const seen = new Set<string>();
  const docs = [...ownedDocs.map((d) => ({ ...d, owned: true })), ...linkedDocs.map((d) => ({ ...d, owned: false }))]
    .filter((d) => (seen.has(d.epicId + d.id) ? false : (seen.add(d.epicId + d.id), true)));

  return c.html(EpicsPage({
    project: { id: project.id, projectId: project.projectId, name: project.name, icon: project.icon },
    user: { name: user.name, email: user.email },
    epics: epicRows,
    tickets: ticketRows,
    docs,
    conversations: convRows,
  }));
});

// ── GET /projects/:projectId/whiteboards — the project's whiteboards, and one board's canvas ──
projectsRouter.get("/projects/:projectId/whiteboards", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId"), user.id);
  if (!access) return c.text("Project not found", 404);
  const { WhiteboardsPage } = await import("../templates/pages/whiteboards.tsx");
  const { canDraw } = await import("./api/whiteboards.ts");
  return c.html(WhiteboardsPage({
    project: { id: access.project.id, projectId: access.project.projectId, name: access.project.name, icon: access.project.icon },
    user: { name: user.name, email: user.email }, canEdit: canDraw(access),
  }));
});

projectsRouter.get("/projects/:projectId/whiteboards/:boardId", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId"), user.id);
  if (!access) return c.text("Project not found", 404);
  const { getBoard } = await import("../services/whiteboards/store.ts");
  const board = await getBoard(c.req.param("boardId"));
  if (!board || board.projectId !== access.project.projectId) return c.text("Board not found", 404);
  const { WhiteboardPage } = await import("../templates/pages/whiteboard.tsx");
  const { canDraw, canAsk } = await import("./api/whiteboards.ts");
  return c.html(WhiteboardPage({
    project: { projectId: access.project.projectId, name: access.project.name },
    board: { id: board.id, title: board.title }, user: { name: user.name },
    canEdit: canDraw(access), canChat: canDraw(access) && canAsk(access), embed: c.req.query("embed") === "1",
  }));
});

// ── GET /projects/:projectId/meetings — add the agent to a call, see past calls ──
projectsRouter.get("/projects/:projectId/meetings", async (c) => {
  const user = c.get("user");
  const access = await getProjectAccess(c.req.param("projectId"), user.id);
  if (!access) return c.text("Project not found", 404);
  const { MeetingsPage } = await import("../templates/pages/meetings.tsx");
  const { meetingSetupProblem } = await import("../services/meetings/meeting-agent.ts");
  return c.html(MeetingsPage({
    project: { id: access.project.id, projectId: access.project.projectId, name: access.project.name, icon: access.project.icon },
    user: { name: user.name, email: user.email },
    setupProblem: meetingSetupProblem(), botName: env.MEETING_BOT_NAME || "LFG",
  }));
});

projectsRouter.get("/projects/:projectId/tickets/:ticketId/diff", async (c) => {
  const access = await getProjectAccess(c.req.param("projectId"), c.get("user").id);
  if (!access) return c.text("Project not found", 404);
  const [ticket] = await db.select().from(projectTickets).where(and(eq(projectTickets.id, c.req.param("ticketId")), eq(projectTickets.projectId, access.project.id)));
  if (!ticket) return c.text("Ticket not found", 404);
  const { TicketCodePage } = await import("../templates/pages/ticket-code.tsx");
  return c.html(TicketCodePage({ projectId: access.project.projectId, ticketId: ticket.id, name: ticket.name, ticketKey: ticket.ticketKey }));
});

// ── GET /projects/:projectId/tickets — tickets kanban ───────────────
projectsRouter.get("/projects/:projectId/tickets", async (c) => {
  const user = c.get("user");
  const { projectId } = c.req.param();
  if (!projectId) return c.text("Missing projectId", 400);

  const access = await getProjectAccess(projectId, user.id);
  if (!access) return c.text("Project not found", 404);
  const project = access.project;

  await ensureDefaultStages(project.id);
  await syncOutcomeTicketStages(project.id);

  const [stageRows, ticketRows, appStateRows, profileRows, llmKeyRows] = await Promise.all([
    db.select().from(ticketStages)
      .where(eq(ticketStages.projectId, project.id))
      .orderBy(asc(ticketStages.order)),
    db.select({
      id: projectTickets.id,
      ticketKey: projectTickets.ticketKey,
      epicId: projectTickets.epicId,
      name: projectTickets.name,
      status: projectTickets.status,
      priority: projectTickets.priority,
      stageId: projectTickets.stageId,
      complexity: projectTickets.complexity,
      queueStatus: projectTickets.queueStatus,
      description: projectTickets.description,
      githubCommitSha: projectTickets.githubCommitSha,
      // When the build finished and the ticket moved to In Review — the board sorts on it.
      lastExecutionAt: projectTickets.lastExecutionAt,
    }).from(projectTickets)
      .where(eq(projectTickets.projectId, project.id))
      // Base order; re-sorted below so the most recently COMPLETED ticket is top of its
      // column. Kept as the tiebreak for tickets that have never been built.
      .orderBy(asc(projectTickets.createdAt)),
    db.select().from(applicationState)
      .where(eq(applicationState.userId, user.id))
      .limit(1),
    db.select({
      openAICodexConnected: profiles.openaiCodexAuthenticated,
      claudeCodeConnected: profiles.claudeCodeAuthenticated,
    }).from(profiles)
      .where(eq(profiles.userId, user.id))
      .limit(1),
    db.select({
      openai: llmApiKeys.openaiApiKey,
      anthropic: llmApiKeys.anthropicApiKey,
      google: llmApiKeys.googleApiKey,
      kimi: llmApiKeys.kimiApiKey,
      deepseek: llmApiKeys.deepseekApiKey,
      glm: llmApiKeys.glmApiKey,
    }).from(llmApiKeys)
      .where(eq(llmApiKeys.userId, user.id))
      .limit(1),
  ]);

  const epicRows = await db.select({ id: epics.id, name: epics.name, epicKey: epics.epicKey }).from(epics).where(eq(epics.projectId, project.id)).orderBy(desc(epics.createdAt));
  const grants = await resolveLlmGrants(project, user.id);
  const appState = appStateRows[0];
  const profile = profileRows[0];
  const [teamKeys] = grants.canUseKey ? await db.select().from(llmApiKeys).where(eq(llmApiKeys.userId, grants.keyUserId)).limit(1) : [];
  const llmKeys = { openai: teamKeys?.openaiApiKey, anthropic: teamKeys?.anthropicApiKey, google: teamKeys?.googleApiKey, kimi: teamKeys?.kimiApiKey, deepseek: teamKeys?.deepseekApiKey, glm: teamKeys?.glmApiKey };

  return c.html(
    TicketsListPage({
      user: { id: user.id, name: user.name, email: user.email },
      project: {
        id: project.id,
        projectId: project.projectId,
        name: project.name,
        icon: project.icon,
        ticketBuildIsolation: (project as { ticketBuildIsolation?: string }).ticketBuildIsolation ?? "isolated",
        qaMode: (project as { qaMode?: string }).qaMode ?? "off",
        previewBranchMode: (project as { previewBranchMode?: string }).previewBranchMode ?? "worktree",
      },
      stages: stageRows,
      tickets: ticketRows,
      epics: epicRows,
      // Drawer-only render for the chat's ticket sidebar (?embed=<ticketId>): skips the
      // nav + kanban so the grid never flashes before the ticket details.
      embed: c.req.query("embed") ?? undefined,
      executionMode: {
        claudeCodeEnabled: appState?.claudeCodeEnabled ?? true,
        builderModelKey: appState?.builderModelKey ?? "claude_4.5_sonnet",
        builderAuthMode: !grants.canUseKey ? "subscription" : !grants.canUsePersonalSubscription ? "api_key" : appState?.builderAuthMode === "api_key" ? "api_key" : "subscription",
        models: listModels().filter(m => grants.canUseKey || (grants.canUsePersonalSubscription && m.provider === "openai")).map(m => ({ key: m.key, label: `${m.providerLabel} · ${m.label}`, provider: m.provider })),
        openAICodexConnected: grants.canUsePersonalSubscription && (profile?.openAICodexConnected ?? false),
        claudeCodeConnected: false,
        apiKeyProviders: !grants.canUseKey ? {} : {
          openai: !!llmKeys?.openai,
          anthropic: !!llmKeys?.anthropic,
          google: !!llmKeys?.google,
          kimi: !!llmKeys?.kimi,
          deepseek: !!llmKeys?.deepseek,
          glm: !!llmKeys?.glm,
        },
      },
    })
  );
});

// ── DELETE /projects/:projectId/api/checklist/:ticketId/delete ───────
projectsRouter.delete("/projects/:projectId/api/checklist/:ticketId/delete", async (c) => {
  const user = c.get("user");
  const { projectId, ticketId } = c.req.param();

  const access = await getProjectAccess(projectId!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  try { requirePermission(access, "canManageTickets"); } catch { return c.json({ error: "Forbidden" }, 403); }
  const project = access.project;

  const result = await db.delete(projectTickets).where(
    and(eq(projectTickets.id, ticketId!), eq(projectTickets.projectId, project.id))
  );

  return c.json({ success: true, deleted: 1 });
});

// ── PATCH /projects/:projectId/api/checklist/:ticketId/stage — move ticket between stages
projectsRouter.patch("/projects/:projectId/api/checklist/:ticketId/stage", async (c) => {
  const user = c.get("user");
  const { projectId, ticketId } = c.req.param();
  const { stageId } = await c.req.json();

  const access = await getProjectAccess(projectId!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  try { requirePermission(access, "canManageTickets"); } catch { return c.json({ error: "Forbidden" }, 403); }
  const project = access.project;

  const [[stage], [ticket]] = await Promise.all([
    db.select({ id: ticketStages.id, name: ticketStages.name, isCompleted: ticketStages.isCompleted })
      .from(ticketStages)
      .where(and(eq(ticketStages.id, stageId), eq(ticketStages.projectId, project.id)))
      .limit(1),
    db.select({ status: projectTickets.status })
      .from(projectTickets)
      .where(and(eq(projectTickets.id, ticketId!), eq(projectTickets.projectId, project.id)))
      .limit(1),
  ]);
  if (!stage || !ticket) return c.json({ error: "Ticket or stage not found" }, 404);

  const stageStatus: Record<string, string> = {
    "Backlog": "open",
    "Todo": "open",
    "In Progress": "in_progress",
    "In Review": "review",
    "Done": "done",
    "Archive": "archived",
  };
  const status = stage.name === "Failed / Blocked"
    ? (ticket.status === "failed" ? "failed" : "blocked")
    : stageStatus[stage.name] ?? ticket.status;

  await db.update(projectTickets).set({ stageId, status, updatedAt: new Date() }).where(
    and(eq(projectTickets.id, ticketId!), eq(projectTickets.projectId, project.id))
  );

  // Moving into a COMPLETED stage (Done) = the user approved the ticket → reclaim
  // its build worktree + sandbox row (kept alive through In-Review so the branch
  // could be previewed/tested).
  try {
    if (stage?.isCompleted || /^done$/i.test(stage?.name ?? "")) {
      await cleanupTicketWorktree(ticketId!).catch(() => {});
    }
  } catch { /* best-effort cleanup */ }

  return c.json({ success: true, status });
});

// ── GET /projects/:projectId/api/checklist/:ticketId — get single ticket
projectsRouter.get("/projects/:projectId/api/checklist/:ticketId", async (c) => {
  const user = c.get("user");
  const { projectId, ticketId } = c.req.param();

  const access = await getProjectAccess(projectId!, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const project = access.project;

  const [ticket] = await db.select().from(projectTickets).where(
    and(eq(projectTickets.id, ticketId!), eq(projectTickets.projectId, project.id))
  );

  if (!ticket) return c.json({ error: "Ticket not found" }, 404);

  return c.json({ ticket });
});

// ── Compat: GET /projects/:projectId/api/checklist ──────────────────
// artifacts-loader.js (Django-era) fetches this URL for the Task List tab.
// We return project tickets in a compatible format.
projectsRouter.get("/projects/:projectId/api/checklist", async (c) => {
  const user = c.get("user");
  const { projectId } = c.req.param();

  const access = await getProjectAccess(projectId!, user.id);
  if (!access) return c.json({ tickets: [] });
  const project = access.project;

  const paged = c.req.query("limit") !== undefined;
  const limit = Math.min(100, Math.max(1, Number(c.req.query("limit")) || 20));
  const rawOffset = Number(c.req.query("offset"));
  const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.floor(rawOffset)) : 0;
  const [stageRows, fetchedTickets, epicRows] = await Promise.all([
    db.select().from(ticketStages).where(eq(ticketStages.projectId, project.id)).orderBy(asc(ticketStages.order)),
    db.select().from(projectTickets).where(eq(projectTickets.projectId, project.id)).orderBy(desc(projectTickets.createdAt), desc(projectTickets.id)).limit(paged ? limit + 1 : 2147483647).offset(paged ? offset : 0),
    db.select().from(epics).where(eq(epics.projectId, project.id)),
  ]);

  const hasMore = paged && fetchedTickets.length > limit;
  const ticketRows = paged ? fetchedTickets.slice(0, limit) : fetchedTickets;
  const stageMap = Object.fromEntries(stageRows.map((s) => [s.id, s.name]));
  // Epic per ticket, so the list can group by delivery unit instead of by date.
  const epicMap = Object.fromEntries(epicRows.map((e) => [e.id, e]));

  // Attachments (screenshots the AI attached to a ticket) — grouped by ticket for rendering.
  const ticketIds = ticketRows.map((t) => t.id);
  const attRows = ticketIds.length
    ? await db.select().from(projectTicketAttachments).where(inArray(projectTicketAttachments.ticketId, ticketIds)).catch(() => [])
    : [];
  const attByTicket: Record<string, Array<{ url: string; name: string; type: string }>> = {};
  for (const a of attRows) {
    (attByTicket[a.ticketId] ||= []).push({ url: a.filePath, name: a.originalFilename ?? "attachment", type: a.fileType ?? "" });
  }

  const tickets = ticketRows.map((t) => {
    const epic = t.epicId ? epicMap[t.epicId] : null;
    return {
    id: t.id,
    ticket_key: t.ticketKey,
    name: t.name,
    description: t.description,
    status: t.status ?? "open",
    priority: t.priority ?? "Medium",
    complexity: t.complexity ?? "medium",
    stage: stageMap[t.stageId ?? ""] ?? "Backlog",
    stage_id: t.stageId,
    queue_status: t.queueStatus,
    agentBusy: isChatTurnActive(t.id),
    created_at: t.createdAt,
    updated_at: t.updatedAt,
    // When the build finished and the ticket moved to In Review (ticket-executor sets
    // lastExecutionAt at that moment). Null = never built. The list sorts on this so the
    // most recently finished work is at the top.
    completed_at: t.lastExecutionAt,
    attachments: attByTicket[t.id] ?? [],
    conversation_id: t.conversationId ?? null,
    epic_id: t.epicId ?? null,
    epic_key: epic?.epicKey ?? null,
    epic_created_at: epic?.createdAt ?? null,
    epic_name: epic?.name ?? null,
    epic_status: epic?.status ?? null,
    // The epic's anchor branch — every ticket in it is cut from here and merged
    // back into it, so it's the answer to "where does this feature's code live?"
    epic_branch: epic?.branch ?? null,
    };
  });

  return c.json({ tickets, hasMore, nextOffset: offset + ticketRows.length });
});

// ── GET /projects/:projectId/api/files/mentions ── @file autocomplete ──
// Searches every active document in the project (not just the newest few) by
// name. Design previews are left out: they're screenshots, not documents you
// discuss in chat.
// "pm_map" rows are JSON planning maps left by an earlier PM-mode experiment.
// Nothing renders them any more, so they'd show as raw JSON; keep them out of
// the Docs list and the @-picker (the rows themselves are untouched).
const HIDDEN_DOC_TYPE = "pm_map";

const MENTION_TYPE_LABELS: Record<string, string> = {
  prd: "PRD",
  implementation: "Implementation plan",
  design: "Design",
  design_language: "Design",
  tech_analysis: "Technical analysis",
  test: "Test plan",
  other: "Document",
};

async function fileMentions(c: any) {
  const user = c.get("user");
  const { projectId } = c.req.param();
  const q = (c.req.query("q") ?? "").trim().toLowerCase().slice(0, 80);

  const access = await getProjectAccess(projectId!, user.id);
  if (!access) return c.json({ files: [], count: 0 });

  const conditions = [
    eq(projectFiles.projectId, access.project.id),
    eq(projectFiles.isActive, true),
    ne(projectFiles.fileType, "page_preview"),
    ne(projectFiles.fileType, HIDDEN_DOC_TYPE),
  ];
  if (q) {
    const pattern = "%" + q.replace(/[\\%_]/g, (ch: string) => "\\" + ch) + "%";
    conditions.push(sql`lower(${projectFiles.name}) like ${pattern} escape '\\'`);
  }

  const fileRows = await db
    .select({ id: projectFiles.id, name: projectFiles.name, fileType: projectFiles.fileType, updatedAt: projectFiles.updatedAt })
    .from(projectFiles)
    .where(and(...conditions))
    .orderBy(desc(projectFiles.updatedAt))
    .limit(20);

  const files = fileRows.map((f) => {
    const updated = f.updatedAt instanceof Date ? f.updatedAt : f.updatedAt ? new Date(f.updatedAt as any) : null;
    const kind = MENTION_TYPE_LABELS[f.fileType] ?? "Document";
    return {
      id: f.id,
      name: f.name,
      type: f.fileType,
      kind,
      label: `${f.name} (${kind})`,
      updated_at: updated && !isNaN(updated.getTime()) ? updated.toISOString() : "",
    };
  });

  return c.json({ files, count: files.length });
}

projectsRouter.get("/projects/:projectId/api/files/mentions/", fileMentions);
// Without trailing slash variant — same handler (no redirect to avoid loops)
projectsRouter.get("/projects/:projectId/api/files/mentions", fileMentions);

// ── Compat: GET /projects/:projectId/api/files/browser ──────────────
// artifacts-loader.js (Django-era) fetches this URL for the Docs tab file list.
projectsRouter.get("/projects/:projectId/api/files/browser", async (c) => {
  const user = c.get("user");
  const { projectId } = c.req.param();

  const access = await getProjectAccess(projectId!, user.id);
  if (!access) return c.json({ files: [], total: 0, pages: 1 });
  const project = access.project;

  // Names and dates only: the list never shows content, and reading every document's
  // body (design previews are whole HTML pages) made the Docs tab take seconds to open.
  // Which epics each doc feeds: a doc can serve several (the Main PRD usually does), and
  // it is never removed from this list by being linked.
  const [fileRows, linksByFile, epicRows, uploads] = await Promise.all([
    db.select({ id: projectFiles.id, name: projectFiles.name, fileType: projectFiles.fileType,
      updatedAt: projectFiles.updatedAt, createdAt: projectFiles.createdAt })
      .from(projectFiles)
      .where(and(eq(projectFiles.projectId, project.id), ne(projectFiles.fileType, HIDDEN_DOC_TYPE)))
      .orderBy(desc(projectFiles.updatedAt)),
    epicLinksForDocs(project.id).catch(() => ({} as Awaited<ReturnType<typeof epicLinksForDocs>>)),
    db.select({ id: epics.id, epicKey: epics.epicKey, name: epics.name, status: epics.status, createdAt: epics.createdAt })
      .from(epics)
      .where(eq(epics.projectId, project.id))
      .catch(() => []),
    db.select({id:chatFiles.id,name:chatFiles.originalFilename,updated_at:chatFiles.uploadedAt,created_at:chatFiles.uploadedAt})
      .from(chatFiles).innerJoin(conversations,eq(conversations.id,chatFiles.conversationId))
      .where(and(eq(conversations.projectId,project.projectId),eq(conversations.userId,user.id)))
      .orderBy(desc(chatFiles.uploadedAt)),
  ]);

  const files = fileRows.map((f) => ({
    id: f.id,
    name: f.name,
    type: f.fileType,
    updated_at: f.updatedAt,
    created_at: f.createdAt,
    epics: linksByFile[f.id] ?? [],
  }));
  files.push(...uploads.map(f=>({...f,type:'upload',epics:[]})));

  return c.json({
    files,
    total: files.length,
    pages: 1,
    filters: {
      types: Object.fromEntries([...new Set(files.map(f => f.type))].map(type => [type, { name: type.replace(/_/g, " "), count: files.filter(f => f.type === type).length }])),
      epics: epicRows,
    },
  });
});

// ── Compat: GET /projects/:projectId/api/files/:fileId/content ───────
// artifacts-loader.js viewFileContent() fetches this to display file in viewer.
projectsRouter.get("/projects/:projectId/api/files/:fileId/content", async (c) => {
  const { fileId } = c.req.param();

  const [file] = await db.select().from(projectFiles).where(eq(projectFiles.id, fileId!));
  if (!file) return c.json({ error: "File not found" }, 404);

  const content = await getContent(file.s3Key, file.content);
  return c.json({ id: file.id, name: file.name, type: file.fileType, content, updatedAt: file.updatedAt });
});

// ── PUT /projects/:projectId/api/files/:fileId/content — in-place editor autosave ──
// The Docs viewer edits a document live and saves every pause in typing, so this
// saves by id (names aren't unique across types) and snapshots a version only once
// per editing session — not on every keystroke-debounce. `baseUpdatedAt` is the
// updatedAt the editor loaded; if someone (usually the agent) wrote the file since,
// the save is refused with 409 rather than silently overwriting their change.
const INLINE_EDIT_VERSION_GAP_MS = 10 * 60 * 1000;
projectsRouter.put("/projects/:projectId/api/files/:fileId/content", async (c) => {
  const user = c.get("user");
  const { projectId, fileId } = c.req.param();

  const access = await getProjectAccess(projectId, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  try { requirePermission(access, "canEditFiles"); } catch { return c.json({ error: "Forbidden" }, 403); }
  const project = access.project;

  const body = await c.req.json().catch(() => ({})) as { content?: unknown; baseUpdatedAt?: unknown; source?: unknown };
  if (typeof body.content !== "string") return c.json({ error: "content is required" }, 400);

  const [file] = await db.select().from(projectFiles)
    .where(and(eq(projectFiles.id, fileId!), eq(projectFiles.projectId, project.id)));
  if (!file) return c.json({ error: "File not found" }, 404);

  const currentContent = await getContent(file.s3Key, file.content);
  const base = typeof body.baseUpdatedAt === "string" ? Date.parse(body.baseUpdatedAt) : NaN;
  if (!Number.isNaN(base) && file.updatedAt && file.updatedAt.getTime() > base + 1) {
    return c.json({ error: "conflict", content: currentContent, updatedAt: file.updatedAt }, 409);
  }
  if (currentContent === body.content) {
    return c.json({ success: true, id: file.id, updatedAt: file.updatedAt });
  }

  // One editing session = this person in the Docs editor with no other edit (the
  // agent's included) in between. A new session snapshots the text it starts from.
  const source = body.source === "raw" ? "raw" : "editor";
  const [latest] = await db.select({ userId: documentEdits.userId, source: documentEdits.source, updatedAt: documentEdits.updatedAt })
    .from(documentEdits).where(eq(documentEdits.fileId, file.id))
    .orderBy(desc(documentEdits.updatedAt)).limit(1);
  const sameSession = latest && latest.userId === user.id && latest.source === source
    && Date.now() - new Date(latest.updatedAt).getTime() < INLINE_EDIT_VERSION_GAP_MS;
  const baseVersion = sameSession ? null : await saveVersion(file.id, currentContent, user.id);

  const { s3Key, dbContent } = await saveContent(project.id, file.fileType, file.name, body.content);
  const [updated] = await db.update(projectFiles)
    .set({ content: dbContent, s3Key, updatedAt: new Date() })
    .where(eq(projectFiles.id, file.id))
    .returning();
  await recordDocumentEdit({ fileId: file.id, userId: user.id, source, baseVersion, before: currentContent, after: body.content });

  return c.json({ success: true, id: updated!.id, updatedAt: updated!.updatedAt });
});

// Trailing slash variant for chat.js compatibility
projectsRouter.get("/projects/:projectId/api/files/:fileId/content/", async (c) => {
  const { fileId } = c.req.param();

  const [file] = await db.select().from(projectFiles).where(eq(projectFiles.id, fileId!));
  if (!file) return c.json({ error: "File not found" }, 404);

  const content = await getContent(file.s3Key, file.content);
  return c.json({ id: file.id, name: file.name, type: file.fileType, content });
});

// ── Helper: save a version snapshot before overwriting content ────────
async function saveVersion(fileId: string, content: string, userId: string) {
  // Get max version number for this file
  const existing = await db
    .select({ versionNumber: projectFileVersions.versionNumber })
    .from(projectFileVersions)
    .where(eq(projectFileVersions.fileId, fileId))
    .orderBy(desc(projectFileVersions.versionNumber))
    .limit(1);
  const nextVersion = (existing[0]?.versionNumber ?? 0) + 1;
  await db.insert(projectFileVersions).values({
    fileId,
    versionNumber: nextVersion,
    content,
    createdById: userId,
    changeDescription: "Manual save",
  });
  return nextVersion;
}

// ── POST /projects/:projectId/api/files — update file content ─────────
// artifacts-loader.js saveFileContent() calls this for non-prd/impl types.
// Also handles prd/implementation via type query param for uniformity.
projectsRouter.post("/projects/:projectId/api/files", async (c) => {
  const user = c.get("user");
  const { projectId } = c.req.param();

  const access = await getProjectAccess(projectId, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  try { requirePermission(access, "canEditFiles"); } catch { return c.json({ error: "Forbidden" }, 403); }
  const project = access.project;

  const type = c.req.query("type") ?? "";
  const name = c.req.query("name") ?? "";
  const body = await c.req.json() as { content?: string };
  const content = body.content ?? "";

  const [file] = await db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.projectId, project.id), eq(projectFiles.fileType, type), eq(projectFiles.name, name)));

  if (!file) return c.json({ error: "File not found" }, 404);

  const currentContent = await getContent(file.s3Key, file.content);
  await saveVersion(file.id, currentContent, user.id);

  const { s3Key, dbContent } = await saveContent(project.id, type, name, content);
  const [updated] = await db
    .update(projectFiles)
    .set({ content: dbContent, s3Key, updatedAt: new Date() })
    .where(eq(projectFiles.id, file.id))
    .returning();

  return c.json({ success: true, id: updated!.id, name: updated!.name, type: updated!.fileType });
});

// ── POST /projects/:projectId/api/prd — compat save for PRD files ─────
projectsRouter.post("/projects/:projectId/api/prd", async (c) => {
  const user = c.get("user");
  const { projectId } = c.req.param();

  const access = await getProjectAccess(projectId, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  try { requirePermission(access, "canEditFiles"); } catch { return c.json({ error: "Forbidden" }, 403); }
  const project = access.project;

  const prdName = c.req.query("prd_name") ?? "Main PRD";
  const body = await c.req.json() as { content?: string };
  const content = body.content ?? "";

  const [file] = await db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.projectId, project.id), eq(projectFiles.fileType, "prd"), eq(projectFiles.name, prdName)));

  if (!file) return c.json({ error: "PRD not found" }, 404);

  const currentContent = await getContent(file.s3Key, file.content);
  await saveVersion(file.id, currentContent, user.id);

  const { s3Key, dbContent } = await saveContent(project.id, "prd", prdName, content);
  await db.update(projectFiles).set({ content: dbContent, s3Key, updatedAt: new Date() }).where(eq(projectFiles.id, file.id));

  return c.json({ success: true, id: file.id, name: prdName, type: "prd" });
});

// ── POST /projects/:projectId/api/implementation — compat save ────────
projectsRouter.post("/projects/:projectId/api/implementation", async (c) => {
  const user = c.get("user");
  const { projectId } = c.req.param();

  const access = await getProjectAccess(projectId, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  try { requirePermission(access, "canEditFiles"); } catch { return c.json({ error: "Forbidden" }, 403); }
  const project = access.project;

  const body = await c.req.json() as { content?: string };
  const content = body.content ?? "";

  const [file] = await db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.projectId, project.id), eq(projectFiles.fileType, "implementation")))
    .orderBy(desc(projectFiles.updatedAt))
    .limit(1);

  if (!file) return c.json({ error: "Implementation not found" }, 404);

  const currentContent = await getContent(file.s3Key, file.content);
  await saveVersion(file.id, currentContent, user.id);

  const { s3Key, dbContent } = await saveContent(project.id, "implementation", file.name, content);
  await db.update(projectFiles).set({ content: dbContent, s3Key, updatedAt: new Date() }).where(eq(projectFiles.id, file.id));

  return c.json({ success: true, id: file.id, name: file.name, type: "implementation" });
});

// ── DELETE /projects/:projectId/api/files — delete by type+name ──────
// artifacts-loader.js deleteFile() calls this.
projectsRouter.delete("/projects/:projectId/api/files", async (c) => {
  const user = c.get("user");
  const { projectId } = c.req.param();

  const access = await getProjectAccess(projectId, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  try { requirePermission(access, "canEditFiles"); } catch { return c.json({ error: "Forbidden" }, 403); }
  const project = access.project;

  const type = c.req.query("type") ?? "";
  const name = c.req.query("name") ?? "";

  const [file] = await db
    .select()
    .from(projectFiles)
    .where(and(eq(projectFiles.projectId, project.id), eq(projectFiles.fileType, type), eq(projectFiles.name, name)));

  if (!file) return c.json({ error: "File not found" }, 404);

  await deleteContent(file.s3Key);
  await db.delete(projectFiles).where(eq(projectFiles.id, file.id));

  return c.json({ success: true });
});

// ── GET /projects/:projectId/api/files/:fileId/versions — list versions
/** The file, when the user can see this project and the file belongs to it (and, for edits, may edit files). */
async function fileInProject(userId: string, projectId: string, fileId: string, edit = false) {
  const access = await getProjectAccess(projectId, userId);
  if (!access) return { error: "Project not found", status: 404 as const };
  if (edit) { try { requirePermission(access, "canEditFiles"); } catch { return { error: "Forbidden", status: 403 as const }; } }
  const [file] = await db.select().from(projectFiles).where(and(eq(projectFiles.id, fileId), eq(projectFiles.projectId, access.project.id)));
  if (!file) return { error: "File not found", status: 404 as const };
  return { file };
}

projectsRouter.get("/projects/:projectId/api/files/:fileId/versions", async (c) => {
  const { projectId, fileId } = c.req.param();
  const found = await fileInProject(c.get("user").id, projectId!, fileId!);
  if (!("file" in found)) return c.json({ error: found.error }, found.status);

  const rows = await db
    .select({ version: projectFileVersions, authorName: users.name })
    .from(projectFileVersions)
    .leftJoin(users, eq(users.id, projectFileVersions.createdById))
    .where(eq(projectFileVersions.fileId, fileId!))
    .orderBy(desc(projectFileVersions.versionNumber));
  // The author's name, for display: the raw user id meant nothing to anyone.
  const versions = rows.map(({ version, authorName }) => ({ ...version, createdByName: authorName ?? null }));

  return c.json({ versions });
});

// ── GET /projects/:projectId/api/files/:fileId/versions/:versionNumber — fetch single version content
projectsRouter.get("/projects/:projectId/api/files/:fileId/versions/:versionNumber", async (c) => {
  const { projectId, fileId, versionNumber } = c.req.param();
  const found = await fileInProject(c.get("user").id, projectId!, fileId!);
  if (!("file" in found)) return c.json({ success: false, error: found.error }, found.status);

  const [version] = await db
    .select()
    .from(projectFileVersions)
    .where(and(eq(projectFileVersions.fileId, fileId!), eq(projectFileVersions.versionNumber, Number(versionNumber))));

  if (!version) return c.json({ success: false, error: "Version not found" }, 404);

  const content = await getContent(null, version.content);
  return c.json({ success: true, version: { ...version, content } });
});

// ── POST /projects/:projectId/api/files/:fileId/versions/:versionId/restore
projectsRouter.post("/projects/:projectId/api/files/:fileId/versions/:versionNumber/restore", async (c) => {
  const user = c.get("user");
  const { projectId, fileId, versionNumber } = c.req.param();
  const found = await fileInProject(user.id, projectId!, fileId!, true);
  if (!("file" in found)) return c.json({ error: found.error }, found.status);

  const [version] = await db
    .select()
    .from(projectFileVersions)
    .where(and(eq(projectFileVersions.fileId, fileId!), eq(projectFileVersions.versionNumber, Number(versionNumber))));

  if (!version) return c.json({ error: "Version not found" }, 404);

  const file = found.file!;

  // Snapshot current content before restoring
  const currentContent = await getContent(file.s3Key, file.content);
  await saveVersion(fileId!, currentContent, user.id);

  // Save restored content (respects S3 if enabled)
  const { s3Key: newKey, dbContent: newContent } = await saveContent(file.projectId, file.fileType, file.name, version.content ?? "");
  await db.update(projectFiles).set({ content: newContent, s3Key: newKey, updatedAt: new Date() }).where(eq(projectFiles.id, fileId!));

  return c.json({ success: true, restoredVersion: version.versionNumber, message: `Restored to version ${version.versionNumber}` });
});

// ── GET /projects/:projectId/api/activities — event timeline ─────────
projectsRouter.get("/projects/:projectId/api/activities", async (c) => {
  const user = c.get("user");
  const { projectId } = c.req.param();

  const access = await getProjectAccess(projectId, user.id);
  if (!access) return c.json({ error: "Project not found" }, 404);
  const project = access.project;

  const limit = Math.min(Number(c.req.query("limit") ?? 50), 100);
  const offset = Number(c.req.query("offset") ?? 0);

  const activities = await getProjectActivities(project.id, { limit, offset });
  return c.json({ activities });
});

export default projectsRouter;
