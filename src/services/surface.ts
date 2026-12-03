/**
 * Where the person is working: in LFG Desktop or in a web browser. That alone decides where
 * work runs. In LFG Desktop, chats use the agent on their computer (Claude Code, Codex or
 * Copilot), builds run there and the preview runs there with local databases. On the web,
 * all of it runs in the cloud. No setting, project choice or ticket choice overrides it.
 *
 * Each request carries it: LFG Desktop marks its requests with X-LFG-Desktop. Work that
 * runs later (a build queue, the preview after a merge) carries the surface of the click
 * that started it.
 */

import { AsyncLocalStorage } from "node:async_hooks";

export type Surface = "desktop" | "web";

const store = new AsyncLocalStorage<Surface>();

let testDefault: Surface | undefined;
/** Tests only: the surface outside any request (normally none, which means the web). */
export const _setDefaultSurfaceForTests = (surface: Surface | undefined) => { testDefault = surface; };

/** The surface of the request being handled, or undefined outside any request. */
export const currentSurface = (): Surface | undefined => store.getStore() ?? testDefault;

/** Run fn as if from that surface (a chat socket's messages, background work it started). */
export const withSurface = <T>(surface: Surface, fn: () => T): T => store.run(surface, fn);

export const surfaceOf = (headers: Headers): Surface => (headers.get("x-lfg-desktop") ? "desktop" : "web");

export const isSurface = (v: unknown): v is Surface => v === "desktop" || v === "web";

/** On LFG Desktop right now? Outside a request, the surface given (e.g. stored with the work), else web. */
export const onDesktop = (stored?: unknown): boolean => (currentSurface() ?? (isSurface(stored) ? stored : "web")) === "desktop";
