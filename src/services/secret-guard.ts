/**
 * Keeps an Agent's API keys out of the conversation.
 *
 * Keys reach an agent through its encrypted Secrets (requestSecret's input bubble, the
 * Secrets tab). Two ways they could still leak into the chat, and so to the model and the
 * saved history, are closed here:
 *
 * 1. Tool output: a sandbox command can print a key ($APOLLO_API_KEY in a debug line, an
 *    error that echoes a header). withSecretsMasked() replaces every stored value in a
 *    tool's result with "[secret NAME]" before the model or the chat sees it.
 * 2. Pasted keys: someone pastes a key into an ordinary message. findPastedSecrets() spots
 *    key-shaped text; capturePastedSecrets() stores it as an encrypted Secret and leaves
 *    "[secret NAME]" in the message, so the key is never saved or sent as chat text.
 */
import { and, eq } from "drizzle-orm";
import { db } from "../config/db.ts";
import { agents } from "../db/schema/agents.ts";
import { loadDecryptedSecretsByRowId, upsertSecret } from "./agent-secrets.ts";

/** Shorter values are too likely to be ordinary text ("true", a port number) to replace. */
const MIN_MASKED_LENGTH = 6;

export const placeholder = (key: string) => `[secret ${key}]`;

type Known = { key: string; value: string };

function maskString(text: string, known: Known[]): string {
  let out = text;
  for (const { key, value } of known) {
    if (out.includes(value)) out = out.split(value).join(placeholder(key));
  }
  return out;
}

/** Replace every stored value anywhere in a tool result (strings, arrays, plain objects). */
export function maskSecretValues<T>(value: T, secrets: Known[]): T {
  const known = secrets.filter((s) => s.value && s.value.length >= MIN_MASKED_LENGTH)
    // Longest first, so a value that contains another is replaced whole.
    .sort((a, b) => b.value.length - a.value.length);
  if (!known.length) return value;
  const walk = (v: unknown, depth: number): unknown => {
    if (typeof v === "string") return maskString(v, known);
    if (depth > 12 || v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) return v.map((item) => walk(item, depth + 1));
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return v; // Dates, buffers, streams: leave as they are.
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, item]) => [k, walk(item, depth + 1)]));
  };
  return walk(value, 0) as T;
}

/**
 * Wrap a toolset so no result carries one of the agent's stored key values. The keys are read
 * at each call, so a key saved mid-conversation (requestSecret) is masked from its first use.
 */
export function withSecretsMasked(tools: Record<string, any>, agentRowId: string): Record<string, any> {
  const wrapped: Record<string, any> = {};
  for (const [name, tool] of Object.entries(tools)) {
    if (!tool || typeof tool.execute !== "function") { wrapped[name] = tool; continue; }
    wrapped[name] = {
      ...tool,
      execute: async (...args: unknown[]) => {
        const result = await tool.execute(...args);
        // A streamed result is passed through as it is.
        if (result && typeof result === "object" && Symbol.asyncIterator in (result as object)) return result;
        const secrets = await loadDecryptedSecretsByRowId(agentRowId).catch(() => []);
        return maskSecretValues(result, secrets);
      },
    };
  }
  return wrapped;
}

export interface PastedSecret { key: string; value: string; service: string | null }

// Well-known key shapes, most specific first.
const PREFIXED: Array<{ re: RegExp; key: string; service: string }> = [
  { re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g, key: "ANTHROPIC_API_KEY", service: "anthropic" },
  { re: /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}/g, key: "OPENAI_API_KEY", service: "openai" },
  { re: /\bgithub_pat_[A-Za-z0-9_]{30,}|\bgh[pousr]_[A-Za-z0-9]{30,}/g, key: "GITHUB_TOKEN", service: "github" },
  { re: /\bglpat-[A-Za-z0-9_-]{20,}/g, key: "GITLAB_TOKEN", service: "gitlab" },
  { re: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g, key: "SLACK_TOKEN", service: "slack" },
  { re: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g, key: "STRIPE_SECRET_KEY", service: "stripe" },
  { re: /\bAKIA[0-9A-Z]{16}\b/g, key: "AWS_ACCESS_KEY_ID", service: "aws" },
  { re: /\bAIza[0-9A-Za-z_-]{35}\b/g, key: "GOOGLE_API_KEY", service: "google" },
  { re: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g, key: "SENDGRID_API_KEY", service: "sendgrid" },
];
// NAME=value or NAME: value, where the name says it is a credential.
const ASSIGNED = /\b([A-Z][A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASS|PAT))\s*[=:]\s*["'`]?([^\s"'`]{8,})/g;
// "my apollo api key is abc123…", "hubspot token: …".
const PHRASED = /\b([a-z][a-z0-9]{1,30})\s+(api[\s_-]?key|access[\s_-]?token|token|secret(?:[\s_-]?key)?)\s*(?:is|=|:)\s*["'`]?([A-Za-z0-9_.\-]{16,})/gi;

const looksRandom = (value: string) => /[A-Za-z]/.test(value) && /\d/.test(value);
const nameFrom = (word: string) => word.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");

/** Key-shaped text in a message, each with the name to store it under. */
export function findPastedSecrets(text: string): PastedSecret[] {
  const found: PastedSecret[] = [];
  const seen = new Set<string>();
  const add = (key: string, value: string, service: string | null) => {
    const clean = value.replace(/[.,;)\]}>]+$/, "");
    if (clean.length < 8 || seen.has(clean)) return;
    seen.add(clean);
    found.push({ key, value: clean, service });
  };
  for (const m of text.matchAll(ASSIGNED)) {
    if (/^\$|^\[secret /.test(m[2]!) || /^(?:true|false|null|undefined|none)$/i.test(m[2]!)) continue;
    add(m[1]!, m[2]!, null);
  }
  for (const { re, key, service } of PREFIXED) for (const m of text.matchAll(re)) add(key, m[0], service);
  for (const m of text.matchAll(PHRASED)) {
    if (!looksRandom(m[3]!)) continue;
    const kind = /token/i.test(m[2]!) ? "TOKEN" : /secret/i.test(m[2]!) ? "SECRET" : "API_KEY";
    add(`${nameFrom(m[1]!)}_${kind}`, m[3]!, m[1]!.toLowerCase());
  }
  return found;
}

/**
 * Store any key pasted into an agent chat message as that agent's encrypted Secret, and
 * return the message with each key replaced by "[secret NAME]". A name already holding a
 * different value gets a numbered one (OPENAI_API_KEY_2), so nothing stored is overwritten.
 */
export async function capturePastedSecrets(text: string, agent: { agentId: string; userId: string }): Promise<{ text: string; saved: string[] }> {
  const pasted = findPastedSecrets(text);
  if (!pasted.length) return { text, saved: [] };
  const [row] = await db.select({ id: agents.id }).from(agents).where(and(eq(agents.agentId, agent.agentId), eq(agents.userId, agent.userId))).limit(1);
  if (!row) return { text, saved: [] };
  const existing: Array<{ key: string; value: string; description: string | null; service: string | null }> = await loadDecryptedSecretsByRowId(row.id).catch(() => []);
  let masked = text;
  const saved: string[] = [];
  for (const secret of pasted) {
    const same = existing.find((s) => s.value === secret.value);
    let key = same?.key ?? secret.key;
    if (!same) {
      for (let n = 2; existing.some((s) => s.key === key); n++) key = `${secret.key}_${n}`;
      await upsertSecret(agent.agentId, agent.userId, { key, value: secret.value, service: secret.service ?? undefined, description: "Pasted in the chat" });
      existing.push({ key, value: secret.value, description: null, service: secret.service });
    }
    masked = masked.split(secret.value).join(placeholder(key));
    saved.push(key);
  }
  return { text: masked, saved };
}
