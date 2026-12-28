// A long-running R or Python process that speaks one JSON line per command (see kernels/).
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import path from "node:path";
import type { Runtime } from "./env.js";

export type Lang = "r" | "python";
export type KernelStatus = "starting" | "idle" | "busy" | "stopped";

export type TableInfo = {
  name: string;
  rows: number;
  cols: number;
  columns: { name: string; type: string }[];
  diff?: import("../src/types.js").Diff;
  of?: number;
};

export type RunReply = { ok: boolean; stdout: string; error: string | null; plots: string[]; tables: TableInfo[]; ms: number; models?: import("../src/types.js").Model[]; blocks?: RawBlock[] };
/** A block as a kernel sends it: a table still as CSV. */
export type RawBlock = { kind: "text"; text: string } | { kind: "stats"; text: string; stats: import("../src/types.js").Stats } | { kind: "table"; text: string; table: TableInfo & { sample: string } };

/** An app opened from the Dock or a launcher gets no locale, and R then can't read or draw "é" or "–". Windows R is UTF-8 already. */
const utf8 = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  process.platform === "win32" || /utf-?8/i.test(env.LC_ALL || env.LC_CTYPE || env.LANG || "") ? {} : { LC_ALL: "", LC_CTYPE: process.platform === "darwin" ? "UTF-8" : "C.UTF-8" };

export class Kernel {
  status: KernelStatus = "starting";
  version = "";
  parquet = false; // can read and write Parquet (pyarrow in Python, nanoparquet in R)
  missing: string[] = []; // packages the kernel itself needs and this environment lacks
  problem: string | null = null; // why it couldn't start
  private proc?: ChildProcessWithoutNullStreams;
  private waiting = new Map<string, (reply: any) => void>();
  private ready!: Promise<void>;
  private started: () => void = () => {};
  private count = 0;

  constructor(readonly lang: Lang, private kernelsDir: string, private work: string, private cwd: string, private runtime: () => Runtime, private onChange: () => void) {
    this.start();
  }

  private start() {
    const rt = this.runtime();
    const [cmd, file] = this.lang === "r" ? [rt.r, "kernel.R"] : [rt.python, "kernel.py"];
    this.status = "starting"; this.missing = []; this.problem = null;
    if (!cmd) {
      this.proc = undefined;
      this.problem = "Python wasn't found";
      this.status = "stopped";
      this.ready = Promise.resolve();
      return;
    }
    const proc = spawn(cmd, [path.join(this.kernelsDir, file), this.work], { cwd: this.cwd, env: { ...process.env, ...utf8(process.env), ...rt.env, PYTHONUNBUFFERED: "1" } });
    this.proc = proc;
    // After a restart the old process still exits, maybe after the new one is ready: it must not touch the new one.
    const current = () => this.proc === proc;
    // A program that isn't there gives "error" and never "exit".
    proc.on("error", () => { if (current() && proc.pid === undefined) { this.problem = `${path.basename(cmd)} wasn't found`; stopped(); } });
    this.ready = new Promise((resolve) => {
      this.started = resolve; // also called if it exits first, so nobody waits forever
      createInterface({ input: proc.stdout }).on("line", (line) => {
        if (!current()) return;
        let msg: any;
        try { msg = JSON.parse(line); } catch { return; }
        if (msg.ready === false) { this.version = msg.version ?? ""; this.missing = msg.missing ?? []; this.problem = `Needs ${this.missing.join(", ")}`; return; }
        if (msg.ready) { this.version = msg.version; this.parquet = !!msg.parquet; this.status = "idle"; this.onChange(); resolve(); return; }
        const done = this.waiting.get(msg.id);
        if (done) { this.waiting.delete(msg.id); done(msg); }
      });
    });
    proc.stderr.on("data", () => {}); // library noise; errors come back in replies
    proc.stdin.on("error", () => {}); // it stopped while being written to; "exit" says so
    const stopped = () => {
      if (!current()) return;
      this.status = "stopped";
      this.started();
      for (const done of this.waiting.values()) done({ ok: false, error: this.why() });
      this.waiting.clear();
      this.onChange();
    };
    proc.on("exit", stopped);
  }

  /** Why the kernel isn't running, in words for the step card. */
  why() {
    const name = this.lang === "r" ? "R" : "Python";
    return this.problem ? `${name} can't start: ${this.problem}. Open Environment in the sidebar to fix it.` : `${name} stopped. Restart it from the sidebar.`;
  }

  async send<T = any>(msg: Record<string, unknown>): Promise<T> {
    for (let r = this.ready; ; r = this.ready) { await r; if (r === this.ready) break; }
    if (this.status === "stopped") return { ok: false, error: this.why() } as T;
    const id = (msg.id as string) ?? `${this.lang}-${++this.count}`;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.proc!.stdin.write(JSON.stringify({ ...msg, id }) + "\n");
    });
  }

  async run(id: string, code: string, extra: Record<string, unknown> = {}): Promise<RunReply> {
    if (this.status === "stopped") return { ok: false, error: this.why() } as RunReply; // or it would look alive again
    this.status = "busy"; this.onChange();
    try {
      const reply = await this.send<RunReply & { parquet?: boolean }>({ op: "run", id, code, ...extra });
      if (typeof reply.parquet === "boolean") this.parquet = reply.parquet;
      return reply;
    }
    finally { if (this.status === "busy") this.status = "idle"; this.onChange(); }
  }

  restart() {
    const old = this.proc, release = this.started;
    this.start();
    release(); // anyone still waiting for the old process to start waits for the new one instead (see send)
    old?.kill();
    // Nothing the old process was asked will be answered now.
    for (const done of this.waiting.values()) done({ ok: false, error: `${this.lang === "r" ? "R" : "Python"} restarted before it finished.` });
    this.waiting.clear();
  }
  stop() { this.proc?.kill(); }
}
