// The few places where macOS, Windows and Linux differ: finding programs, virtualenv layout and R installs.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const IS_WIN = process.platform === "win32";
export const IS_MAC = process.platform === "darwin";

/** The full path of a program on the PATH, or null. Windows asks `where`, which can list several; the first wins. */
export function findOnPath(cmd: string): string | null {
  const r = IS_WIN ? spawnSync("where", [cmd], { encoding: "utf8", windowsHide: true }) : spawnSync("/usr/bin/which", [cmd], { encoding: "utf8" });
  const first = r.status === 0 ? r.stdout?.split(/\r?\n/).find((l) => l.trim()) : undefined;
  // The Microsoft Store puts a python.exe stub in WindowsApps that only opens the Store.
  if (first && IS_WIN && /\\WindowsApps\\/i.test(first) && /python/i.test(cmd)) return null;
  return first?.trim() || null;
}

/** Where this system keeps files that can be made again. */
export const cacheDir = () => path.join(IS_WIN ? process.env.LOCALAPPDATA ?? os.homedir() : IS_MAC ? path.join(os.homedir(), "Library", "Caches") : process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), ".cache"), "lathe");

/** Python is `python3` on macOS and Linux, `python` (or the `py` launcher) on Windows. */
export const PYTHON = IS_WIN ? "python" : "python3";
export const RSCRIPT = IS_WIN ? "Rscript.exe" : "Rscript";

export const venvPython = (dir: string) => (IS_WIN ? path.join(dir, ".venv", "Scripts", "python.exe") : path.join(dir, ".venv", "bin", "python"));

/** Where R installers put Rscript, newest layout first. Whatever is on the PATH is checked too. */
export function rCandidates(): string[] {
  const out: string[] = [];
  const glob = (dir: string, tail: string) => { try { for (const v of readdirSync(dir)) out.push(path.join(dir, v, tail)); } catch { /* not there */ } };
  if (IS_WIN) {
    for (const base of [process.env.ProgramFiles, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs")]) {
      if (base) glob(path.join(base, "R"), path.join("bin", "Rscript.exe"));
    }
  } else if (IS_MAC) {
    glob("/opt/homebrew/Cellar/r", "bin/Rscript");
    glob("/Library/Frameworks/R.framework/Versions", "Resources/bin/Rscript");
  } else {
    out.push("/usr/bin/Rscript", "/usr/local/bin/Rscript");
    glob(path.join(process.env.HOME ?? "", ".local/share/rig"), "bin/Rscript");
  }
  return out;
}

/** A short label for where an interpreter came from. */
export function sourceOf(p: string): string {
  const q = p.replace(/\\/g, "/");
  if (/\/(\.local\/share|AppData\/Roaming)\/uv\//i.test(q)) return "uv";
  if (/conda|mamba/i.test(q)) return "conda";
  if (q.startsWith("/opt/homebrew") || q.startsWith("/usr/local/Cellar")) return "Homebrew";
  if (q.includes("Python.framework")) return "python.org";
  if (q.includes("R.framework") || /Program Files\/R\//i.test(q)) return "CRAN";
  if (/AppData\/Local\/Programs\/Python/i.test(q)) return "python.org";
  if (q.startsWith("/usr/bin")) return IS_MAC ? "macOS" : "system";
  return "other";
}
