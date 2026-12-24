// The first look for Claude Code can miss it (LFG Desktop opening while the Mac is still
// starting up). It is found on a later look and reported, without reopening the app.
import { afterAll, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Runner, type SocketLike } from "../desktop/src/runner.ts";

const dir = mkdtempSync(join(tmpdir(), "lfg-recheck-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const cli = join(dir, "claude");
writeFileSync(cli, `#!/bin/sh\n[ "$1" = auth ] && echo '{"loggedIn":true}' || echo "2.1.0 (Claude Code)"\n`);
chmodSync(cli, 0o755);

function setup(env: NodeJS.ProcessEnv, refreshEnv: () => Promise<NodeJS.ProcessEnv | null>) {
  const sent: any[] = [];
  const socket: SocketLike = { readyState: 1, send(d) { sent.push(JSON.parse(d)); }, close() {}, onopen: null, onmessage: null, onclose: null, onerror: null };
  const runner = new Runner({ serverUrl: "http://lfg.test", token: "t", workRoot: join(dir, "work"), createSocket: () => socket,
    approve: async () => ({ approved: false }), env, refreshEnv });
  runner.start();
  return { runner, socket, sent };
}
const claude = { kind: "claude", version: "2.1.0 (Claude Code)", signedIn: true };

test("Claude Code missed at startup is found with the shell's PATH and reported", async () => {
  const { runner, socket, sent } = setup({ PATH: "/nonexistent" }, async () => ({ PATH: `${dir}:/bin` }));
  await socket.onopen!({});
  expect(sent[0]).toMatchObject({ type: "hello", agents: [] });
  await runner.findMissingAgents();
  expect(sent[1]).toEqual({ type: "agents", agents: [claude] });
  await runner.findMissingAgents(); // nothing new: nothing sent
  runner.stop();
  expect(sent.length).toBe(2);
});

test("an agent already found is kept when a later look misses it", async () => {
  const { runner, socket, sent } = setup({ PATH: `${dir}:/bin` }, async () => ({ PATH: "/nonexistent" }));
  await socket.onopen!({});
  await runner.findMissingAgents();
  await socket.onopen!({});
  runner.stop();
  expect(sent.map(m => m.type)).toEqual(["hello", "hello"]);
  expect(sent[1].agents).toEqual([claude]);
});
