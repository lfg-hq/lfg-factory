// Settings → Connect Claude Code: the script that runs `claude auth login` in the sandbox
// finds the sign-in link (claude.com now, claude.ai before), passes the code on and reports.
import { expect, test } from "bun:test";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeLoginExpectScript } from "../src/services/claude-auth.ts";

const run = test.skipIf(!Bun.which("expect"));

async function login(url: string, code: string) {
  const dir = mkdtempSync(join(tmpdir(), "lfg-claude-login-"));
  const file = (name: string) => join(dir, name);
  const read = (name: string) => existsSync(file(name)) ? readFileSync(file(name), "utf8").trim() : "";
  writeFileSync(file("claude_wrapper.sh"), `#!/bin/sh
[ "$*" = "auth login --claudeai" ] || exit 2
printf 'Opening browser to sign in\\n'
printf "If the browser didn't open, visit: \\033]8;;%s\\007%s\\033]8;;\\007\\n" '${url}' '${url}'
printf 'Paste code here if prompted > '
read code
[ "$code" = good#code ] && echo 'Login successful.' || { echo 'Login failed: bad code'; exit 1; }
`);
  chmodSync(file("claude_wrapper.sh"), 0o755);
  writeFileSync(file("login.exp"), claudeLoginExpectScript(dir));
  const child = Bun.spawn(["expect", file("login.exp")], { stdout: "ignore", stderr: "ignore", stdin: "ignore" });
  try {
    for (let i = 0; i < 100 && !read("claude_url.txt") && !read("claude_status.txt"); i++) await Bun.sleep(50);
    const link = read("claude_url.txt");
    writeFileSync(file("claude_code.txt"), code);
    await child.exited;
    return { link, status: read("claude_status.txt") };
  } finally { child.kill(); rmSync(dir, { recursive: true, force: true }); }
}

const now = "https://claude.com/cai/oauth/authorize?code=true&client_id=abc&scope=user%3Ainference&state=xyz";
const before = "https://claude.ai/oauth/authorize?code=true&client_id=abc&state=xyz";

run.concurrent("signs in through the claude.com link", async () => {
  expect(await login(now, "good#code")).toEqual({ link: now, status: "SUCCESS" });
});
run.concurrent("still takes the older claude.ai link", async () => {
  expect(await login(before, "good#code")).toEqual({ link: before, status: "SUCCESS" });
});
run.concurrent("a wrong code is reported as an error", async () => {
  expect(await login(now, "nope")).toEqual({ link: now, status: "ERROR" });
});
