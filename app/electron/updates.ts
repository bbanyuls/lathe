// New versions of Lathe, from its GitHub releases. Looks quietly, downloads when you say so, installs when you restart.
import { app, shell } from "electron";
import updater from "electron-updater";
import { execFileSync } from "node:child_process";
import type { Update } from "../src/types.js";
import { IS_MAC } from "./platform.js";

const RELEASES = "https://github.com/bbanyuls/lathe/releases";
const FIRST = 15_000, EVERY = 60 * 60_000;
const test = app.isPackaged ? undefined : process.env.LATHE_UPDATES; // tests: a file saying where to look

/** macOS only lets an app replace itself when a certificate says both come from the same maker. */
function canReplace() {
  if (test) return process.env.LATHE_UPDATES_BY_HAND !== "1";
  if (!IS_MAC) return true;
  try { execFileSync("/usr/bin/codesign", ["--verify", "-R=anchor apple generic", process.execPath], { stdio: "ignore" }); return true; } catch { return false; }
}

let now: Update = { status: "none", version: "" };
let tell: (u: Update) => void = () => {};
const set = (u: Partial<Update>) => { now = { ...now, ...u }; tell(now); };

export const update = () => ({ ...now, version: app.getVersion() });

export function watchUpdates(send: (u: Update) => void) {
  tell = send; now.version = app.getVersion();
  if (!app.isPackaged && !test) { now.status = "off"; return; }
  const u = updater.autoUpdater;
  u.autoDownload = false; u.autoInstallOnAppQuit = false; u.logger = null;
  if (test) { u.updateConfigPath = test; u.forceDevUpdateConfig = true; }
  u.on("download-progress", (p) => { if (Math.round(p.percent) !== now.percent) set({ status: "downloading", percent: Math.round(p.percent) }); });
  u.on("update-downloaded", () => set({ status: "ready", percent: 100 }));
  u.on("error", () => {}); // each call below says what went wrong
  setTimeout(() => void look(), test ? 0 : FIRST); setInterval(() => void look(), EVERY).unref();
}

/** Offline, or nothing published yet, is no reason to bother you: only Settings says so. */
export async function look(): Promise<Update> {
  if (["off", "downloading", "ready"].includes(now.status)) return update();
  try {
    const r = await updater.autoUpdater.checkForUpdates();
    set(r?.isUpdateAvailable ? { status: "available", next: r.updateInfo.version, checked: Date.now(), failed: false } : { status: "none", next: undefined, checked: Date.now(), failed: false });
  } catch { set({ failed: true }); }
  return update();
}

export async function download() {
  if (now.status !== "available") return;
  if (!canReplace()) return notes();
  set({ status: "downloading", percent: 0 });
  try { await updater.autoUpdater.downloadUpdate(); }
  catch { set({ status: "available", percent: undefined }); throw new Error("The download didn’t finish. Try again."); }
}

export function restart(busy: boolean) {
  if (now.status !== "ready") return;
  if (busy) throw new Error("Lathe is still working. Restart when it’s done.");
  updater.autoUpdater.quitAndInstall();
}

export const notes = () => shell.openExternal(now.next ? `${RELEASES}/tag/v${now.next}` : RELEASES);
