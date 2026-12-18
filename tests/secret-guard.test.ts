// An Agent's API keys stay out of the conversation: tool results are masked for stored key
// values, and a key pasted into a chat message is stored encrypted and replaced by a placeholder.
import { test, expect, mock } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";

const sqlite = new Database(":memory:");
sqlite.exec(`
  CREATE TABLE agent(id TEXT PRIMARY KEY, agent_id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL);
  INSERT INTO agent VALUES ('row1', 'sdr', 'u1');
  CREATE TABLE agent_secret(id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, key TEXT NOT NULL, value_encrypted TEXT NOT NULL,
    description TEXT, service TEXT, created_at INTEGER NOT NULL DEFAULT (unixepoch()), updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
    UNIQUE(agent_id, key));
`);
mock.module("../src/config/db.ts", () => ({ db: drizzle(sqlite) }));

const guard = await import("../src/services/secret-guard.ts");
const secrets = await import("../src/services/agent-secrets.ts");

const APOLLO = "ap0llo_9f8e7d6c5b4a3210";

test("maskSecretValues replaces stored values anywhere in a result, longest first", () => {
  const out = guard.maskSecretValues(
    { stdout: `token=${APOLLO}\n`, nested: [{ header: `Bearer ${APOLLO}xyz` }], exitCode: 0, when: new Date(0) },
    [{ key: "APOLLO_API_KEY", value: APOLLO }, { key: "LONGER", value: `${APOLLO}xyz` }, { key: "SHORT", value: "abc" }],
  );
  expect(out.stdout).toBe("token=[secret APOLLO_API_KEY]\n");
  expect(out.nested[0]!.header).toBe("Bearer [secret LONGER]");
  expect(out.exitCode).toBe(0);
  expect(out.when).toBeInstanceOf(Date);
  // Values too short to be a key are left alone, so ordinary words are not replaced.
  expect(guard.maskSecretValues("abc", [{ key: "SHORT", value: "abc" }])).toBe("abc");
});

test("withSecretsMasked hides a key saved during the conversation from its first use", async () => {
  const tools = guard.withSecretsMasked({ runInSandbox: { description: "run", execute: async () => ({ stdout: `echo ${APOLLO}` }) } }, "row1");
  expect((await tools.runInSandbox.execute({}, {})).stdout).toBe(`echo ${APOLLO}`);
  await secrets.upsertSecret("sdr", "u1", { key: "APOLLO_API_KEY", value: APOLLO });
  expect((await tools.runInSandbox.execute({}, {})).stdout).toBe("echo [secret APOLLO_API_KEY]");
});

test("findPastedSecrets spots common key shapes and leaves ordinary text alone", () => {
  const found = guard.findPastedSecrets([
    "Here's my OpenAI key sk-proj-abcDEF1234567890abcdefGHIJ and the Stripe one sk_live_51Habcdefghijklmnop.",
    "HUBSPOT_TOKEN=pat-na1-1234abcd-5678",
    "my apollo api key is Zx81kLmn02pQrs34TuvW",
  ].join("\n"));
  expect(found.map((f) => f.key).sort()).toEqual(["APOLLO_API_KEY", "HUBSPOT_TOKEN", "OPENAI_API_KEY", "STRIPE_SECRET_KEY"]);
  expect(found.find((f) => f.key === "STRIPE_SECRET_KEY")!.value).toBe("sk_live_51Habcdefghijklmnop");

  for (const text of [
    "Find 20 fintech heads of ops and draft an email to each",
    "Use $APOLLO_API_KEY from the secrets",
    "DEBUG=true and the API key is stored in settings",
    "my password is something I will set in the Secrets tab",
    "Use [secret APOLLO_API_KEY] for the search",
  ]) expect(guard.findPastedSecrets(text)).toEqual([]);
});

test("capturePastedSecrets stores a pasted key encrypted and keeps only a placeholder", async () => {
  const msg = "Use my OpenAI key sk-proj-abcDEF1234567890abcdefGHIJ to summarise the leads";
  const first = await guard.capturePastedSecrets(msg, { agentId: "sdr", userId: "u1" });
  expect(first.saved).toEqual(["OPENAI_API_KEY"]);
  expect(first.text).toBe("Use my OpenAI key [secret OPENAI_API_KEY] to summarise the leads");

  const stored = sqlite.query("SELECT key, value_encrypted FROM agent_secret WHERE key = 'OPENAI_API_KEY'").get() as any;
  expect(stored.value_encrypted).not.toContain("sk-proj-");
  const decrypted = await secrets.loadDecryptedSecretsByRowId("row1");
  expect(decrypted.find((s) => s.key === "OPENAI_API_KEY")!.value).toBe("sk-proj-abcDEF1234567890abcdefGHIJ");

  // The same key again reuses its name; a different key under a taken name gets a new one.
  expect((await guard.capturePastedSecrets(msg, { agentId: "sdr", userId: "u1" })).saved).toEqual(["OPENAI_API_KEY"]);
  const other = await guard.capturePastedSecrets("now sk-proj-zzzZZZ0987654321zzzzzzYYYY", { agentId: "sdr", userId: "u1" });
  expect(other.saved).toEqual(["OPENAI_API_KEY_2"]);

  // Another person's agent: nothing is stored and the text is unchanged.
  const stranger = await guard.capturePastedSecrets(msg, { agentId: "sdr", userId: "u2" });
  expect(stranger).toEqual({ text: msg, saved: [] });
});
