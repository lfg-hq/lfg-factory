import { chatPickerModels } from "../services/available-models.ts";
/**
 * Agent Page Routes
 */

import { Hono } from "hono";
import { and, desc, eq } from "drizzle-orm";
import { requireAuth } from "../auth/middleware.ts";
import { db } from "../config/db.ts";
import { agents, agentMessages } from "../db/schema/agents.ts";
import { modelSelections, agentRoles } from "../db/schema/chat.ts";
import { composioToolkits } from "../db/schema/composio.ts";
import { listConnectors } from "../services/composio-manager.ts";
import { listChatModels, DEFAULT_MODEL_KEY } from "../ai/provider.ts";
import { isSubscriptionModel } from "../ai/pi-subscription-model.ts";
import { hasOpenAICodexCredentials } from "../services/openai-codex-auth.ts";
import { AgentDetailPage } from "../templates/pages/agent-detail.tsx";
import { AgentsCentralPage } from "../templates/pages/agents-central.tsx";
import type { auth } from "../auth/index.ts";

type AuthEnv = {
  Variables: {
    user: typeof auth.$Infer.Session.user;
    session: typeof auth.$Infer.Session.session;
  };
};

const agentsRoutes = new Hono<AuthEnv>();
agentsRoutes.use("*", requireAuth);

// Strip trailing slashes
agentsRoutes.use("*", async (c, next) => {
  const path = c.req.path;
  if (path !== "/agents" && path !== "/agents/" && path.endsWith("/")) {
    return c.redirect(path.slice(0, -1), 301);
  }
  return next();
});

// ── Agent list ────────────────────────────────────────────────────────
// There is no standalone Agents page any more — agents live as a tab on the
// Projects page, alongside Projects and Instant Apps, so the sidebar rail and
// the tab strip are the same navigation. Old /agents links land there.
agentsRoutes.get("/agents", (c) => c.redirect("/projects?tab=agents", 302));

// ── Central chat ──────────────────────────────────────────────────────

agentsRoutes.get("/agents/central", async (c) => {
  const user = c.get("user");

  const agentList = await db
    .select()
    .from(agents)
    .where(eq(agents.userId, user.id))
    .orderBy(desc(agents.createdAt));

  // Fetch recent messages from all agents
  const recentMessages = await db
    .select({
      id: agentMessages.id,
      agentId: agentMessages.agentId,
      role: agentMessages.role,
      content: agentMessages.content,
      createdAt: agentMessages.createdAt,
    })
    .from(agentMessages)
    .innerJoin(agents, eq(agentMessages.agentId, agents.id))
    .where(eq(agents.userId, user.id))
    .orderBy(desc(agentMessages.createdAt))
    .limit(50);

  // Build agent name map
  const agentMap = new Map(agentList.map((a) => [a.id, a]));

  return c.html(
    AgentsCentralPage({
      user: { id: user.id, name: user.name, email: user.email ?? "" },
      agents: agentList.map((a) => ({
        agentId: a.agentId,
        internalId: a.id,
        name: a.name,
        status: a.status,
      })),
      messages: recentMessages.reverse().map((m) => {
        const ag = agentMap.get(m.agentId);
        return {
          id: m.id,
          agentId: ag?.agentId ?? "",
          agentName: ag?.name ?? "Unknown",
          role: m.role,
          content: m.content,
          createdAt: m.createdAt,
        };
      }),
    })
  );
});

// ── Agent detail ──────────────────────────────────────────────────────

agentsRoutes.get("/agents/:agentId", async (c) => {
  const user = c.get("user");
  const { agentId } = c.req.param();

  const [agent] = await db
    .select()
    .from(agents)
    .where(and(eq(agents.agentId, agentId), eq(agents.userId, user.id)))
    .limit(1);

  if (!agent) return c.text("Agent not found", 404);

  // Source of truth: Composio's per-toolkit isConnected flag. Note we use
  // filter='all' (not 'connected') and post-filter locally — Composio's
  // session-scoped is_connected=true returns ONLY session-enabled toolkits,
  // which is empty for our manageConnections-only session. Filter=all returns
  // the global catalog with each item's per-user isConnected flag set.
  // Falls back to local cache if Composio is unreachable.
  const [composioList, localToolkits, modelSel] = await Promise.all([
    // limit is hard-capped at 50 by Composio's session.toolkits endpoint
    // (HTTP 400 otherwise). 50 is more than enough — a user typically has
    // a handful of connected toolkits.
    listConnectors(user.id, { filter: "all", limit: 50 }).catch((err) => {
      console.error("[agent-detail] listConnectors threw:", (err as Error).message);
      return { items: [] as any[] };
    }),
    db.select().from(composioToolkits).where(eq(composioToolkits.userId, user.id)),
    db.select().from(modelSelections).where(eq(modelSelections.userId, user.id)).then((r) => r[0]),
  ]);

  const connectedFromComposio = composioList.items.filter((t: any) => t.isConnected);
  console.log(
    `[agent-detail] user=${user.id} composio_items=${composioList.items.length} connected=${connectedFromComposio.length} ` +
    `connected_slugs=${connectedFromComposio.map((t: any) => t.slug).join(",")} ` +
    `local_enabled_slugs=${localToolkits.filter((t) => t.enabled).map((t) => t.toolkit).join(",")}`
  );

  const seenSlugs = new Set<string>();
  const mergedToolkits: { slug: string; name: string }[] = [];
  for (const t of composioList.items) {
    if (!t.isConnected) continue;
    const slug = (t.slug || "").toUpperCase();
    if (!slug || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);
    mergedToolkits.push({ slug, name: t.name || slug });
  }
  // Fallback: include local rows for anything Composio didn't surface
  // (only relevant if the Composio call failed entirely)
  for (const t of localToolkits.filter((t) => t.enabled)) {
    const slug = (t.toolkit || "").toUpperCase();
    if (!slug || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);
    mergedToolkits.push({ slug, name: t.toolkit });
  }

  // The same picker as the project chat: with "Use my computer for AI" on, the agent runs
  // on that computer's Claude Code / Codex, on the person's own subscription.
  const picker = await chatPickerModels(user.id);
  const models = picker.models;

  return c.html(
    AgentDetailPage({
      user: { id: user.id, name: user.name, email: user.email ?? "" },
      agent: {
        agentId: agent.agentId,
        name: agent.name,
        status: agent.status,
        personality: agent.personality,
        instructions: agent.instructions,
        sandboxUrl: agent.sandboxUrl,
        composioToolkits: (agent.composioToolkits as string[] | null) ?? [],
        memoryContent: agent.memoryContent,
        memoryLastSyncedAt: agent.memoryLastSyncedAt,
        conversationId: agent.conversationId,
        webhookToken: agent.webhookToken,
        autoStopAfterIdleMs: agent.autoStopAfterIdleMs,
        runTimeoutMs: agent.runTimeoutMs,
      },
      composioToolkits: mergedToolkits,
      modelKey: picker.local ? picker.selectedKey : models.some((m) => m.key === modelSel?.selectedModel) ? modelSel!.selectedModel : models[0]?.key ?? DEFAULT_MODEL_KEY,
      localAgent: picker.local ? { efforts: picker.efforts, effort: picker.effort } : undefined,
      models,
    })
  );
});

export default agentsRoutes;
