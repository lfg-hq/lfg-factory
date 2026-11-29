/**
 * LFG Desktop: a window onto the company's LFG server, plus a runner that does the
 * coding on this computer with the Claude Code login already here.
 *
 * Signing in happens in the person's own browser (see browser-signin.ts), which hands
 * back this computer's runner token and a session of the app's own. The app never
 * shows the website's login page and never signs in to Google inside its window.
 *
 * Stored locally: the server URL, the runner token (encrypted with the OS keychain via
 * safeStorage), this computer's device id, and the "don't ask again" project list.
 */

import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, Notification, powerMonitor, safeStorage, session, shell, systemPreferences, Tray, nativeImage, type IpcMainInvokeEvent } from "electron";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Runner, defaultWorkRoot, type RunnerState } from "./runner.ts";
import { AGENTS, AGENT_LOGIN_COMMAND } from "./agents.ts";
import type { AgentKind } from "./protocol.ts";
import { nodeSocketFactory } from "./socket.ts";
import { signInWithBrowser, SignInCancelled } from "./browser-signin.ts";
import type { BuildJobOffer, PreviewJobOffer } from "./runner.ts";

const here = dirname(fileURLToPath(import.meta.url));

interface Config {
  serverUrl?: string;
  /** base64 of safeStorage.encryptString(runner token) */
  token?: string;
  deviceId?: string;
  email?: string;
  /** Projects whose jobs run without asking. */
  trustedProjects?: string[];
  /** Previews that run without asking: project + a hash of the exact commands approved. */
  trustedPreviews?: string[];
  workRoot?: string;
}

// Development overrides, set by desktop/try.sh: a throwaway profile pointed at a local test server.
if (process.env.LFG_DESKTOP_PROFILE) app.setPath("userData", `${app.getPath("userData")}-${process.env.LFG_DESKTOP_PROFILE}`);

/** The app signs in to LFG Cloud. LFG_SERVER_URL is a developer override (try.sh --local). */
const SERVER_URL = new URL(process.env.LFG_SERVER_URL || "https://lfg.run").origin;

const configPath = () => join(app.getPath("userData"), "config.json");
function loadConfig(): Config {
  try { return JSON.parse(readFileSync(configPath(), "utf8")); } catch { return {}; }
}
function saveConfig() {
  mkdirSync(dirname(configPath()), { recursive: true });
  writeFileSync(configPath(), JSON.stringify(config, null, 2), { mode: 0o600 });
}
function readToken(): string | null {
  if (!config.token) return null;
  try { return safeStorage.decryptString(Buffer.from(config.token, "base64")); } catch { return null; }
}

/** GUI apps on macOS don't get the login shell's PATH, so `claude` and `git` wouldn't be found. */
function loginShellEnv(): NodeJS.ProcessEnv {
  if (process.platform === "win32") return process.env;
  const shellPath = process.env.SHELL || "/bin/zsh";
  const r = spawnSync(shellPath, ["-ilc", "env -0"], { encoding: "utf8", timeout: 10_000 });
  if (r.status !== 0 || !r.stdout) return process.env;
  const env: NodeJS.ProcessEnv = {};
  for (const pair of r.stdout.split("\0")) {
    const i = pair.indexOf("=");
    if (i > 0) env[pair.slice(0, i)] = pair.slice(i + 1);
  }
  return { ...process.env, ...env };
}

let config: Config = {};
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let runner: Runner | null = null;
let runnerStatus: { state: RunnerState; detail?: string } = { state: "disconnected" };
let shellEnv: NodeJS.ProcessEnv = process.env;
let signIn: AbortController | null = null;
let signInNotice = "";

const origin = () => (config.serverUrl ? new URL(config.serverUrl).origin : "");
const deviceName = () => (process.platform === "darwin" ? spawnSync("scutil", ["--get", "ComputerName"], { encoding: "utf8" }).stdout.trim() : "") || hostname().replace(/\.local$/, "");

// ── Window ───────────────────────────────────────────────────────────

function ensureWindow(): BrowserWindow {
  if (mainWindow) return mainWindow;
  const win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 480, minHeight: 560, title: "LFG",
    webPreferences: { preload: join(here, "preload.cjs"), contextIsolation: true, sandbox: true },
  });
  // The website's sign-in pages mean "not signed in here": show the app's own sign-in.
  const isSignInPage = (url: URL) => url.origin === origin() && /^\/auth\/(login|register)\/?$/.test(url.pathname);
  const guard = (event: Electron.Event, raw: string) => {
    // Only the app's own page. will-redirect also fires for frames inside it: the Preview
    // panel's iframe of the app being built redirects (e.g. to its /login), and treating that
    // as leaving LFG blanked the panel and opened the preview in the browser instead.
    if ((event as { isMainFrame?: boolean }).isMainFrame === false) return;
    let url: URL;
    try { url = new URL(raw); } catch { return; }
    if (url.protocol === "file:") return;
    if (isSignInPage(url)) { event.preventDefault(); showSignIn(); return; }
    // Other sites open in the person's browser, not inside the app.
    if (url.origin !== origin()) { event.preventDefault(); void shell.openExternal(raw); }
  };
  win.webContents.on("will-navigate", guard);
  win.webContents.on("will-redirect", guard);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (new URL(url).origin === origin()) return { action: "allow" };
    void shell.openExternal(url);
    return { action: "deny" };
  });
  win.on("closed", () => { mainWindow = null; });
  mainWindow = win;
  return win;
}

function showSignIn(notice = "") {
  signInNotice = notice;
  const win = ensureWindow();
  void win.loadFile(join(here, "setup.html"));
  win.show();
}

function showWorkspace(path = "/projects") {
  if (!config.serverUrl || !readToken()) return showSignIn();
  const win = ensureWindow();
  void win.loadURL(`${origin()}${path}`);
  win.show();
  win.focus();
}

/**
 * Let the LFG server's pages use the microphone (dictation, voice mode), never the camera or other sites.
 * On macOS the first use asks the system for microphone access, so the user sees the
 * normal "LFG would like to access the microphone" prompt instead of a silent failure.
 */
const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(url);

function allowMicrophoneForServer() {
  const fromServer = (url: string) => !!config.serverUrl && (url === origin() || url.startsWith(origin() + "/"));
  const audioOnly = (details: { mediaTypes?: string[] }) => (details.mediaTypes ?? ["audio"]).every((t) => t === "audio");
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const url = details.requestingUrl ?? wc.getURL();
    // Previews on this computer: an LFG page showing the app at http://localhost:<port> needs
    // Chromium's local-network permission. The request can name the frame (localhost), so judge
    // it by the page the frame sits in.
    if (/local-network|private-network/i.test(permission)) { callback(fromServer(wc.getURL()) || fromServer(url)); return; }
    // Anything else keeps Electron's default for LFG's own pages; other sites get nothing.
    if (permission !== "media") { callback(fromServer(url)); return; }
    if (!fromServer(url) || !audioOnly(details as { mediaTypes?: string[] })) { callback(false); return; }
    if (process.platform !== "darwin" || systemPreferences.getMediaAccessStatus("microphone") === "granted") { callback(true); return; }
    systemPreferences.askForMediaAccess("microphone").then(callback, () => callback(false));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, requestingOrigin) =>
    /local-network|private-network/i.test(permission) ? fromServer(wc?.getURL() ?? "") || fromServer(requestingOrigin) || isLocal(requestingOrigin)
      : permission !== "media" || fromServer(requestingOrigin));
}

/** Mark requests to the LFG server as coming from the app, so it skips the marketing site. */
function tagServerRequests() {
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = details.requestHeaders;
    if (config.serverUrl && details.url.startsWith(origin() + "/")) headers["X-LFG-Desktop"] = app.getVersion();
    callback({ requestHeaders: headers });
  });
}

// ── Sign-in (from the local setup page only) ─────────────────────────

const fromSetupPage = (event: IpcMainInvokeEvent) => event.senderFrame?.url.startsWith("file://") ?? false;

ipcMain.handle("lfg:get-setup", (event) => {
  if (!fromSetupPage(event)) return null;
  return { email: config.email ?? "", notice: signInNotice };
});

ipcMain.handle("lfg:sign-in", async (event) => {
  if (!fromSetupPage(event)) return { ok: false, error: "Not allowed" };
  const url = new URL(SERVER_URL);
  if (!safeStorage.isEncryptionAvailable()) return { ok: false, error: "This system has no secure storage for the sign-in." };
  signIn?.abort();
  signIn = new AbortController();
  try {
    const result = await signInWithBrowser({
      serverUrl: url.origin,
      deviceName: deviceName(),
      replaceDeviceId: url.origin === origin() ? config.deviceId : undefined,
      openBrowser: (link) => shell.openExternal(link),
      signal: signIn.signal,
    });
    config = { ...config, serverUrl: url.origin, token: safeStorage.encryptString(result.runnerToken).toString("base64"), deviceId: result.deviceId, email: result.user.email };
    saveConfig();
    startRunner();
    ensureWindow();
    void mainWindow!.loadURL(`${url.origin}/desktop/session?token=${encodeURIComponent(result.sessionToken)}`);
    app.focus({ steal: true });
    mainWindow!.show();
    return { ok: true };
  } catch (error) {
    if (error instanceof SignInCancelled) return { ok: false, cancelled: true, error: error.message };
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  } finally {
    signIn = null;
  }
});

ipcMain.handle("lfg:cancel-sign-in", (event) => { if (fromSetupPage(event)) signIn?.abort(); });

async function signOut() {
  const server = origin();
  if (server && config.deviceId) {
    // Unpair this computer while the session still exists, then end the session.
    await session.defaultSession.fetch(`${server}/api/runner/devices/${config.deviceId}`, { method: "DELETE", credentials: "include" }).catch(() => {});
    await session.defaultSession.fetch(`${server}/auth/logout`, { method: "POST", credentials: "include" }).catch(() => {});
  }
  await session.defaultSession.clearStorageData({ storages: ["cookies"] });
  runner?.stop();
  runner = null;
  runnerStatus = { state: "disconnected" };
  config = { ...config, token: undefined, deviceId: undefined, email: undefined };
  saveConfig();
  refreshTray();
  showSignIn("You're signed out on this computer.");
}

// ── Runner ───────────────────────────────────────────────────────────

async function approve(job: BuildJobOffer) {
  const p = job.payload;
  if (config.trustedProjects?.includes(p.projectName)) return { approved: true as const };
  const { response, checkboxChecked } = await dialog.showMessageBox({
    type: "question",
    buttons: ["Run on this computer", "Decline"],
    defaultId: 0,
    cancelId: 1,
    message: `Run ${p.ticketKey ?? "this ticket"} with Claude Code?`,
    detail: `${p.ticketTitle}\n\nProject: ${p.projectName}\nRepository: ${p.repoUrl}\nBranch: ${p.branch}\n\n` +
      `Claude Code will edit files in a separate worktree under ${config.workRoot ?? defaultWorkRoot()}, ` +
      `then LFG Desktop commits and pushes the branch with your Git credentials.\n\n` +
      `${p.prompt.slice(0, 600)}${p.prompt.length > 600 ? "…" : ""}`,
    checkboxLabel: `Always run jobs for ${p.projectName} without asking`,
  });
  if (response !== 0) return { approved: false as const, reason: "Declined on this computer" };
  if (checkboxChecked) {
    config.trustedProjects = [...new Set([...(config.trustedProjects ?? []), p.projectName])];
    saveConfig();
  }
  return { approved: true as const };
}

/**
 * A preview runs the app's own commands (install, build, start) from the project's saved
 * plan. Ask before the first run, and again whenever those commands change.
 */
async function approvePreview(job: PreviewJobOffer, commands: string[]) {
  const p = job.payload;
  const key = `${p.projectId}:${createHash("sha256").update(JSON.stringify([p.repoUrl, commands])).digest("hex").slice(0, 16)}`;
  if (config.trustedPreviews?.includes(key)) return { approved: true as const };
  const listed = commands.length
    ? `It will run:\n${commands.map(c => `  ${c}`).join("\n").slice(0, 1200)}`
    : "LFG has no saved plan for this app yet, so LFG Desktop will work out how to run it from the repository (package.json, manage.py or Gemfile).";
  const { response, checkboxChecked } = await dialog.showMessageBox({
    type: "question",
    buttons: ["Run on this computer", "Decline"],
    defaultId: 0,
    cancelId: 1,
    message: `Run ${p.projectName} on this computer?`,
    detail: `${p.label}\nRepository: ${p.repoUrl}\nFolder: ${join(config.workRoot ?? defaultWorkRoot(), "previews")}\n\n${listed}\n\n` +
      "The app only listens on this computer (localhost). Stop it any time from the Preview tab.",
    checkboxLabel: "Don't ask again for these commands",
  });
  if (response !== 0) return { approved: false as const, reason: "Declined on this computer" };
  if (checkboxChecked) {
    config.trustedPreviews = [...new Set([...(config.trustedPreviews ?? []), key])].slice(-200);
    saveConfig();
  }
  return { approved: true as const };
}

/** A preview needs a database and Docker Desktop is installed but not running: ask to start it. */
async function askStartDocker(info: { projectName: string; engine: string }) {
  const { response } = await dialog.showMessageBox({
    type: "question",
    buttons: ["Start Docker Desktop", "Not now"],
    defaultId: 0,
    cancelId: 1,
    message: `${info.projectName} needs ${info.engine}`,
    detail: `LFG runs ${info.engine} for previews in Docker, in its own container, so your own databases aren't touched. Docker Desktop is installed but not running.\n\nLFG Desktop will open Docker Desktop and continue once it's ready.`,
  });
  return response === 0;
}

/** A preview needs a Node.js this computer doesn't have: ask before downloading it from nodejs.org. */
async function approveNodeDownload(info: { projectName: string; version: string; reason: string; folder: string }) {
  const { response } = await dialog.showMessageBox({
    type: "question",
    buttons: [`Download Node.js ${info.version}`, "Not now"],
    defaultId: 0,
    cancelId: 1,
    message: `${info.projectName} needs Node.js ${info.version}`,
    detail: `${info.reason.charAt(0).toUpperCase()}${info.reason.slice(1)}, and no Node.js on this computer fits.\n\n` +
      `LFG Desktop can download the official Node.js ${info.version} from nodejs.org (about 50 MB, checked against nodejs.org's checksums) into:\n${info.folder}\n\n` +
      "It's used only for LFG previews; your own Node.js setup isn't changed.",
  });
  return response === 0;
}

// ── Agent sign-in ────────────────────────────────────────────────────

/** Open a terminal window running the agent's own login command (its OAuth flow opens the browser). */
function openAgentLogin(agent: AgentKind): boolean {
  const command = AGENT_LOGIN_COMMAND[agent];
  try {
    if (process.platform === "darwin") {
      // A .command file opens in Terminal with the person's login shell, so `claude` is on PATH,
      // and needs no Automation permission (unlike scripting Terminal).
      const file = join(tmpdir(), `lfg-${agent}-login.command`);
      writeFileSync(file, `#!/bin/zsh -l\necho "Signing in to ${AGENTS[agent].label}. Follow the steps below; close this window when it says you're logged in."\necho\n${command}\n`);
      chmodSync(file, 0o755);
      void shell.openPath(file);
      return true;
    }
    if (process.platform === "win32") {
      spawnSync("cmd.exe", ["/c", "start", "cmd.exe", "/k", command], { env: shellEnv, windowsHide: false });
      return true;
    }
  } catch (error) { console.warn(`[desktop] couldn't open ${agent} sign-in:`, error); }
  return false;
}

/** One prompt at a time, and not again right after the person said "Not now". */
let signInPromptOpen = false;
const signInPromptQuietUntil: Partial<Record<AgentKind, number>> = {};

async function promptAgentSignIn(agent: AgentKind) {
  if (signInPromptOpen || Date.now() < (signInPromptQuietUntil[agent] ?? 0)) return;
  signInPromptOpen = true;
  const label = AGENTS[agent].label;
  const command = AGENT_LOGIN_COMMAND[agent];
  try {
    const canOpen = process.platform === "darwin" || process.platform === "win32";
    const buttons = canOpen ? [`Sign in to ${label}`, "Copy command", "Not now"] : ["Copy command", "Not now"];
    const owner = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const options = {
      type: "warning" as const, buttons, defaultId: 0, cancelId: buttons.length - 1,
      message: `${label} needs you to sign in again`,
      detail: `${label} on this computer is signed out: its login expired, so LFG can't use it for your chats and builds.\n\n` +
        (canOpen ? `"Sign in" opens a terminal running \`${command}\`, which takes you through signing in in your browser. ` : `Run \`${command}\` in a terminal to sign in. `) +
        "Then send your message again.",
    };
    const { response } = owner ? await dialog.showMessageBox(owner, options) : await dialog.showMessageBox(options);
    const choice = buttons[response];
    if (choice?.startsWith("Sign in")) { if (!openAgentLogin(agent)) clipboard.writeText(command); }
    else if (choice === "Copy command") clipboard.writeText(command);
    else signInPromptQuietUntil[agent] = Date.now() + 10 * 60_000;
  } finally {
    signInPromptOpen = false;
  }
}

function startRunner() {
  runner?.stop();
  runner = null;
  const token = readToken();
  if (!config.serverUrl || !token) return;
  runner = new Runner({
    serverUrl: config.serverUrl,
    token,
    claudeBin: process.env.LFG_CLAUDE_BIN,
    allowLocalRepos: process.env.LFG_RUNNER_ALLOW_LOCAL_REPOS === "1",
    workRoot: config.workRoot ?? defaultWorkRoot(),
    createSocket: nodeSocketFactory,
    env: shellEnv,
    appVersion: app.getVersion(),
    approve,
    approvePreview,
    approveNodeDownload,
    askStartDocker,
    onState: (state, detail) => {
      runnerStatus = { state, detail };
      refreshTray();
      if (state === "unauthorized") showSignIn("This computer was disconnected from LFG. Sign in again to reconnect it.");
    },
    onJob: (e) => {
      const body = e.phase === "started" ? (e.detail ?? "Started on this computer")
        : e.phase === "finished" ? (e.detail ?? "Done")
        : e.phase === "failed" ? `Failed: ${e.detail ?? ""}`.slice(0, 200)
        : e.phase === "cancelled" ? "Cancelled" : `Declined${e.detail ? `: ${e.detail}` : ""}`;
      if (Notification.isSupported()) new Notification({ title: e.title, body }).show();
      refreshTray();
    },
    onAgentSignedOut: (agent) => { void promptAgentSignIn(agent); },
    log: (line) => console.log(line),
  });
  runner.start();
}

// ── Menu bar ─────────────────────────────────────────────────────────

function statusLabel(): string {
  if (!readToken()) return "Not signed in";
  switch (runnerStatus.state) {
    case "connected": return `Connected${config.email ? ` as ${config.email}` : ""}`;
    case "connecting": return "Connecting…";
    case "unauthorized": return "Disconnected: sign in again";
    case "stopped": return "Runner stopped";
    default: return `Offline${runnerStatus.detail ? `: ${runnerStatus.detail}` : ""}, retrying`;
  }
}

function refreshTray() {
  if (!tray) return;
  const busy = runner?.active.size ?? 0;
  const signedIn = !!readToken();
  tray.setToolTip(`LFG: ${statusLabel()}`);
  if (process.platform === "darwin") tray.setTitle(busy ? `LFG ●${busy}` : runnerStatus.state === "connected" ? "LFG" : "LFG ○");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: statusLabel(), enabled: false },
    ...(busy ? [{ label: `${busy} running (builds and previews)`, enabled: false }] : []),
    { type: "separator" },
    { label: "Open LFG", click: () => showWorkspace() },
    ...(signedIn ? [{ label: "Open LFG in your browser", click: () => { void shell.openExternal(`${origin()}/projects`); } }] : []),
    { label: "Open work folder", click: () => { const dir = config.workRoot ?? defaultWorkRoot(); mkdirSync(dir, { recursive: true }); void shell.openPath(dir); } },
    { type: "separator" },
    signedIn ? { label: "Sign out on this computer", click: () => { void signOut(); } } : { label: "Sign in…", click: () => showSignIn() },
    { label: "Quit LFG", role: "quit" },
  ]));
}

// ── App ──────────────────────────────────────────────────────────────

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => showWorkspace());
  app.whenReady().then(() => {
    shellEnv = loginShellEnv();
    config = loadConfig();
    // Signed in to a different server before (e.g. a local test one): start over.
    if (config.serverUrl && config.serverUrl !== SERVER_URL) config = { trustedProjects: config.trustedProjects, trustedPreviews: config.trustedPreviews };
    if (process.env.LFG_WORK_ROOT) config.workRoot = process.env.LFG_WORK_ROOT;
    tagServerRequests();
    allowMicrophoneForServer();
    tray = new Tray(nativeImage.createEmpty());
    refreshTray();
    startRunner();
    // After sleep the old connection is usually dead (and the Wi-Fi address may have changed).
    powerMonitor.on("resume", () => runner?.reconnectNow("woke from sleep"));
    showWorkspace();
    app.on("activate", () => showWorkspace());
  });
  // Keep running in the menu bar so jobs can still arrive with no window open.
  app.on("window-all-closed", () => { /* stay alive */ });
  app.on("before-quit", () => { signIn?.abort(); runner?.stop(); });
}
