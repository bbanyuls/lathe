// Paths and helpers every end-to-end test shares. Tests drive the real Electron app with Playwright.
// Everything they write goes to test/.out (gitignored): projects, user data, screenshots, databases.
import { createRequire } from "node:module";
import { existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

// Test windows stay hidden so they don't take over the screen. Set LATHE_HIDDEN=0 to watch them.
// Windows doesn't draw a window that was never shown, and screenshots then wait forever, so there they show.
process.env.LATHE_HIDDEN ??= process.platform === "win32" ? "0" : "1";
export const APP = path.resolve(import.meta.dirname, "..");
// Electron fetches its binary the first time it's required (it has no install script any more),
// so ask it for the path rather than assume one: on a fresh checkout that is what downloads it.
export const ELECTRON: string = createRequire(import.meta.url)("electron");
/** The app-shortcut modifier, as Playwright names it. */
export const MOD = process.platform === "darwin" ? "Meta" : "Control";
export const PACKAGED = path.join(APP, "release/Lathe-darwin-arm64/Lathe.app/Contents/MacOS/Lathe");
export const FIX = path.join(APP, "test/fixtures");
export const S = path.join(APP, "test/.out");
export const SHOTS = path.join(S, "shots");
export const DBS = path.join(S, "dbs");
export const { _electron } = createRequire(import.meta.url)("playwright");

/** Wait until something about the app's state is true. Playwright's waitForFunction takes a pending promise for a yes. */
export const until = async (w: any, test: (s: any) => unknown, ms = 60000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) if (test(await w.evaluate(() => (window as any).lathe.state()))) return true;
  throw new Error("Timed out waiting for: " + test);
};
/** Show the side panel's list of what can be opened, whatever is open now. */
export const list = async (w: any) => {
  if (!(await w.locator(".results").count())) await w.click('[title^="Side panel"]');
  await w.click(".tab-new");
};

mkdirSync(SHOTS, { recursive: true });
if (!existsSync(path.join(DBS, "growth.sqlite"))) execFileSync(process.platform === "win32" ? "python" : "python3", [path.join(FIX, "make.py"), DBS]);
