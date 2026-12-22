// The Claude Code on this computer: whether it is there and signed in, and what Lathe has used of it.
import { query } from "@anthropic-ai/claude-agent-sdk";
import { spawn } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { shell } from "electron";
import type { ClaudeState, PlanWindow, Used, UsageReport } from "../src/types.js";
import { IS_MAC, IS_WIN, findOnPath } from "./platform.js";

const chosen = process.env.LATHE_CLAUDE; // by whoever started Lathe
/** Use the Claude Code already installed here. Looked for again on each check, so one you install while Lathe is open is found. */
export function findClaude() {
  if (chosen) return chosen;
  const own = IS_WIN ? [path.join(os.homedir(), ".local", "bin", "claude.exe")] : [path.join(os.homedir(), ".local", "bin", "claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude"];
  const found = (IS_WIN ? findOnPath("claude.exe") : null) ?? findOnPath("claude") ?? own.find((f) => existsSync(f));
  if (found) process.env.LATHE_CLAUDE = found; else delete process.env.LATHE_CLAUDE;
  return found;
}

function run(args: string[], ms = 15000): Promise<{ code: number | null; out: string }> {
  const at = findClaude();
  if (!at) return Promise.resolve({ code: null, out: "" });
  const js = /\.m?js$/.test(at), cmd = /\.(cmd|bat)$/i.test(at);
  return new Promise((done) => {
    const p = spawn(js ? process.execPath : cmd ? `"${at}"` : at, js ? [at, ...args] : args, { env: { ...process.env, ...(js ? { ELECTRON_RUN_AS_NODE: "1" } : {}) }, shell: cmd, windowsHide: true, timeout: ms });
    let out = ""; p.stdout.on("data", (d) => { out += d; });
    p.on("error", () => done({ code: null, out: "" })); p.on("close", (code) => done({ code, out }));
  });
}

export async function claudeState(): Promise<ClaudeState> {
  if (!findClaude()) return { installed: false, signedIn: false };
  const { out } = await run(["auth", "status"]);
  try { const s = JSON.parse(out); return { installed: true, signedIn: !!s.loggedIn, plan: s.subscriptionType ?? undefined }; }
  catch { return { installed: true, signedIn: true }; } // an older version that can't say: the first question will tell
}

/** Signing in opens the browser and may ask for a code, so it happens in a terminal you can see. */
export async function inTerminal(command: string) {
  if (IS_MAC) {
    const file = path.join(mkdtempSync(path.join(os.tmpdir(), "lathe-")), "Lathe.command");
    writeFileSync(file, `#!/bin/zsh -il\nclear\n${command}\n`); chmodSync(file, 0o755);
    const wrong = await shell.openPath(file); if (wrong) throw new Error(wrong);
  } else if (IS_WIN) spawn("cmd.exe", ["/c", "start", "Lathe", "cmd", "/k", command], { detached: true, stdio: "ignore", windowsVerbatimArguments: true }).unref();
  else throw new Error(`Run this in a terminal: ${command}`);
}
export const signIn = () => { const at = findClaude(); if (!at) throw new Error("Install Claude Code first"); return inTerminal(`"${at}" auth login`); };

/* ---------------- what was used ---------------- */

/** One line for each answer, in Lathe's own folder. Only counts: no questions, no names of threads. */
export class UsageLog {
  constructor(private file: string) {}
  add(u: Used) { try { appendFileSync(this.file, JSON.stringify(u) + "\n"); } catch { /* counting must never stop an answer */ } }
  all(): Used[] {
    if (!existsSync(this.file)) return [];
    return readFileSync(this.file, "utf8").split("\n").flatMap((l) => { try { return l ? [JSON.parse(l) as Used] : []; } catch { return []; } });
  }
}

/** How much of the plan is used. Asking costs no tokens. Null when there is no plan, or this version of Claude Code can't say. */
async function plan(cwd: string): Promise<PlanWindow[] | null> {
  if (!findClaude()) return null;
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 12000);
  const quiet = (async function* () { await new Promise<void>((done) => abort.signal.addEventListener("abort", () => done())); })();
  try {
    const q = query({ prompt: quiet as AsyncIterable<never>, options: { cwd, tools: [], settingSources: [], strictMcpConfig: true, persistSession: false, abortController: abort, pathToClaudeCodeExecutable: process.env.LATHE_CLAUDE } });
    const r = (await q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true })).rate_limits as Record<string, { utilization?: number | null; resets_at?: string | null } | null> | null;
    const NAMES = { five_hour: "This session", seven_day: "This week", seven_day_opus: "Opus this week", seven_day_sonnet: "Sonnet this week" };
    const out = Object.entries(NAMES).flatMap(([k, name]) => { const w = r?.[k]; return w?.utilization != null ? [{ name, percent: w.utilization, resets: w.resets_at ?? undefined }] : []; });
    return out.length ? out : null;
  } catch { return null; } finally { clearTimeout(timer); abort.abort(); }
}

export async function usageReport(log: UsageLog, cwd: string): Promise<UsageReport> { return { plan: await plan(cwd), used: log.all().filter((u) => u.at > Date.now() - 31 * 864e5) }; }
