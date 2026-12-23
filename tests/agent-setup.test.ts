// The Agents page's "connect an AI account" step: what it offers on the web and in LFG Desktop,
// and that the login page sends people on to it.
import { test, expect, beforeAll } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync, readdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "lfg-agent-setup-"));
process.env.DATABASE_URL = join(root, "test.db");
process.env.DATABASE_DRIVER = "sqlite";
process.env.BETTER_AUTH_SECRET = "agent-setup-test-secret-only-not-a-real-secret";
process.env.BETTER_AUTH_URL = "http://localhost:8000";
const generation = Bun.spawnSync(["bun", "node_modules/drizzle-kit/bin.cjs", "generate", "--dialect", "sqlite", "--schema", "./src/db/schema/sqlite/index.ts", "--out", join(root, "schema")]);
if (generation.exitCode) throw new Error(generation.stderr.toString());
const sqlite = new Database(process.env.DATABASE_URL);
for (const f of readdirSync(join(root, "schema")).filter(f => f.endsWith(".sql"))) sqlite.exec(readFileSync(join(root, "schema", f), "utf8"));
sqlite.close();

const { hashPassword } = await import("better-auth/crypto");
const { db } = await import("../src/config/db.ts");
const { users, accounts, profiles, llmApiKeys } = await import("../src/db/schema/users.ts");
const { organizations, orgMemberships } = await import("../src/db/schema/organizations.ts");
const { runnerDevices } = await import("../src/db/schema/runners.ts");
const { auth } = await import("../src/auth/index.ts");
const { default: authRoutes } = await import("../src/routes/auth.ts");
const { agentSetup } = await import("../src/services/agent-setup.ts");
const { withSurface } = await import("../src/services/surface.ts");
const { AgentSetupPanel } = await import("../src/templates/components/agent-setup.tsx");
const web = (id: string) => withSurface("web", () => agentSetup(id));
const desktop = (id: string) => withSurface("desktop", () => agentSetup(id));

beforeAll(async () => {
  for (const id of ["new", "keyed", "chatgpt", "member"]) await db.insert(users).values({ id, name: id, email: `${id}@example.com`, emailVerified: true });
  await db.insert(accounts).values({ id: "a", userId: "new", accountId: "new", providerId: "credential", password: await hashPassword("test-password") });
  await db.insert(llmApiKeys).values({ userId: "keyed", anthropicApiKey: "sk-ant-test" });
  await db.insert(profiles).values({ userId: "chatgpt", openaiCodexAuthenticated: true, openaiCodexCredentials: "stored" });
  await db.insert(organizations).values({ id: "team", name: "Team", slug: "team", ownerId: "new", subscriptionsEnabled: false });
  await db.insert(orgMemberships).values({ id: "m", userId: "member", organizationId: "team", role: "member" });
  await db.insert(profiles).values({ userId: "member", currentOrganizationId: "team" });
});

test("a new account on the web is offered ChatGPT and an Anthropic key", async () => {
  const setup = await web("new");
  expect(setup).toEqual({ surface: "web", ready: false, chatgpt: { allowed: true, connected: false }, anthropicKey: { canAdd: true, saved: false } });
  const page = String(await AgentSetupPanel(setup, false));
  expect(page).toContain("Connect ChatGPT");
  expect(page).toContain('name="returnTo" value="/agents"');
});

test("either a saved key or a ChatGPT plan is enough, and the panel leaves once there is an agent", async () => {
  for (const id of ["keyed", "chatgpt"]) {
    const setup = await web(id);
    expect(setup.ready).toBe(true);
    expect(String(await AgentSetupPanel(setup, false))).toContain("Create your first agent");
    expect(AgentSetupPanel(setup, true)).toBe("");
  }
});

test("a member is not offered what their workspace does not allow", async () => {
  const setup = await web("member");
  expect(setup).toMatchObject({ ready: false, chatgpt: { allowed: false }, anthropicKey: { canAdd: false } });
  const page = String(await AgentSetupPanel(setup, false));
  expect(page).not.toContain("agent-openai-connect");
  expect(page).not.toContain("agent-anthropic-key");
});

test("in LFG Desktop, Claude Code on the computer is what makes agents ready", async () => {
  expect((await desktop("new")).ready).toBe(false);
  await db.insert(runnerDevices).values({ id: "d", userId: "new", name: "Mac", tokenHash: "h", tokenPrefix: "p", agents: JSON.stringify([{ kind: "claude", version: "2.1" }]) });
  const setup = await desktop("new");
  expect(setup).toMatchObject({ surface: "desktop", ready: true, selected: "claude" });
  expect(String(await AgentSetupPanel(setup, false))).toContain("Found on Mac");
  expect((await web("new")).ready).toBe(false); // the web can't use that computer's sign-in
});

test("the login page passes signed-in people on, only to a path on this site", async () => {
  const signIn = await auth.api.signInEmail({ body: { email: "new@example.com", password: "test-password" }, asResponse: true });
  const cookie = signIn.headers.get("set-cookie")!.split(";")[0]!;
  const get = (next: string, headers: Record<string, string> = {}) => authRoutes.request(`/auth/register?next=${encodeURIComponent(next)}`, { headers });
  expect((await get("/agents", { cookie })).headers.get("location")).toBe("/agents");
  expect((await get("/agents")).status).toBe(200);
  for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example"]) expect((await get(bad, { cookie })).status).toBe(200);
});
