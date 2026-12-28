// A project is a folder of data. It holds several threads (one per question you are working on) and the
// databases every thread can query. Only the threads you used last keep their R and Python running.
import { sqlName } from "../src/sqlName.js";
import { readNotebook, type Notebook } from "../src/notebook.js";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { nativeImage, safeStorage, shell } from "electron";
import { NOT_DATA, Session, dataFiles, type AttachSpec, type DbHost } from "./session.js";
import { readThread } from "./saved.js";
import { RSCRIPT, rCandidates } from "./platform.js";
import { ensureUv } from "./uv.js";
import * as env from "./env.js";
import { MAX_FACTS, tidy } from "../src/projectNotes.js";
import type { Pin, Used, Article as Shown, ArticleEdit, ArticlePart, ArticleSource, Cover, Fact, Figure, EnvConfig, EnvJob, SavedTable, Connection, DbKind, DbTable, Item, Live, Model, NewConnection, Outline, Paper, PlotTheme, Settings, State, Step, ThreadMeta, ThreadSummary, Workspace } from "../src/types.js";
import { Article } from "./article.js";
import { evidence } from "../src/trace.js";
import { partsOf, pieces, titleIn } from "../src/article.js";
import { articleTex, type PaperPart } from "./paper.js";
import { checks } from "../src/modelChecks.js";

const MAX_LIVE = 3;
const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

type ConnConfig = { id: string; name: string; kind: DbKind; path?: string; host?: string; port?: string; database?: string; user?: string; secret?: string };
type Meta = { version: 2; board?: Pin[]; templates?: string[]; stars?: string[]; facts?: Fact[]; active?: string; threads: ThreadMeta[]; connections: ConnConfig[]; saved: SavedTable[]; env?: EnvConfig };


/** A plot as the AI sees it: sharp enough to read, at a fraction of the size drawn for the screen. */
const plotForAI = (file: string) => { const img = nativeImage.createFromPath(file); return img.getSize().width > 1000 ? img.resize({ width: 1000 }).toPNG() : readFileSync(file); };

const tones = new Map<string, boolean>(); // each run's plots have new names, so a file's answer never changes
/** Whether a plot was drawn on a dark background: the colour of its corner. */
function isDark(file: string) {
  if (!tones.has(file)) {
    const [b = 255, g = 255, r = 255] = nativeImage.createFromPath(file).crop({ x: 2, y: 2, width: 1, height: 1 }).toBitmap();
    tones.set(file, (r + g + b) / 3 < 110);
  }
  return tones.get(file)!;
}

type Standing = NonNullable<ThreadMeta["status"]>;
const standing = (s: Session): Standing => Object.values(s.state.steps).some((x) => x.status === "proposed") ? "waiting" : s.state.agent.status === "working" ? "working" : "idle";
/** One line about a thread: the step it wants to run or is running, or what it answered. */
function noteOf(s: Session, is: Standing) {
  if (is !== "idle") return Object.values(s.state.steps).findLast((x) => x.status === (is === "waiting" ? "proposed" : "running"))?.title ?? (is === "waiting" ? "A step" : "Thinking");
  const last = s.state.items.findLast((i) => i.kind === "say" || i.kind === "error");
  return last && "text" in last ? last.text.replace(/```[\s\S]*?```/g, "").replace(/[*_`#>|]/g, "").replace(/\s+/g, " ").trim().slice(0, 160) : "";
}

export class Project {
  readonly dir: string;
  private lathe: string;
  private meta: Meta;
  private sessions = new Map<string, Session>();
  private used = new Map<string, number>();
  private live = new Map<string, Omit<Connection, keyof ConnConfig | "label"> & { status: Connection["status"] }>();
  private saveTimer: NodeJS.Timeout | null = null;
  active!: Session;
  readonly article: Article;

  /** `startAt` is a thread id to open, or "new" to start a fresh thread. */
  constructor(dir: string, private kernelsDir: string, private settings: () => Settings, private recent: () => Workspace["recent"], private send: (s: State) => void, private sendLive: (l: Live) => void, sendArticle: (a: Shown, edit?: ArticleEdit) => void, startAt?: string, private onUse?: (u: Used) => void, private onNews?: (n: { thread: string; title: string; text: string }) => void) {
    this.dir = dir;
    this.article = new Article(dir, (a, edit) => { if (!this.disposed) sendArticle(a, edit); });
    this.lathe = path.join(dir, ".lathe");
    mkdirSync(path.join(this.lathe, "threads"), { recursive: true });
    this.meta = this.load();
    // The official R installer may not add Rscript to PATH. Check again on reopen.
    const config = this.envConfig;
    if (config.r.path === RSCRIPT) {
      const installed = rCandidates().filter(existsSync).sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
      config.r.path = installed[0] ?? RSCRIPT;
    }
    if (config.python.mode === "system" && !config.python.path) config.python = env.defaultEnv().python;
    if (startAt === "new") { this.newThread(); return; }
    const start = this.meta.threads.find((t) => t.id === (startAt ?? this.meta.active)) ?? this.meta.threads.sort((a, b) => b.updated - a.updated)[0];
    start ? this.open(start.id) : this.newThread();
  }

  /** Another project's threads, read from its index without starting anything. */
  static threadsIn(dir: string): ThreadMeta[] {
    try {
      const m = JSON.parse(readFileSync(path.join(dir, ".lathe", "project.json"), "utf8"));
      return (m.threads ?? []).filter((t: ThreadMeta) => t.steps > 0 || t.titleSet).sort((a: ThreadMeta, b: ThreadMeta) => b.updated - a.updated);
    } catch { return existsSync(path.join(dir, ".lathe", "thread.json")) ? [{ id: "", title: "Earlier work", created: 0, updated: 0, steps: 1 }] : []; }
  }

  /** The newest plot any thread of a project drew. */
  static cover(dir: string): Cover | undefined {
    const threads = path.join(dir, ".lathe", "threads");
    if (!existsSync(threads)) return;
    const plots = readdirSync(threads).map((t) => path.join(threads, t, "plots")).filter((d) => existsSync(d))
      .flatMap((d) => readdirSync(d).filter((f) => /^s\d.*\.png$/.test(f)).map((f) => path.join(d, f)));
    const file = plots.map((f) => ({ f, at: statSync(f).mtimeMs })).sort((a, b) => b.at - a.at)[0]?.f;
    return file ? { file, dark: isDark(file) } : undefined;
  }

  /** Another project's threads and data, without starting anything. */
  static outline(dir: string): Outline {
    let databases: string[] = [];
    try { databases = (JSON.parse(readFileSync(path.join(dir, ".lathe", "project.json"), "utf8")).connections ?? []).map((c: { name: string }) => c.name); } catch { /* no index yet */ }
    return { threads: Project.threadsIn(dir), data: [...dataFiles(dir).map((f) => ({ ...f, kind: "file" as const })), ...databases.map((name) => ({ name, kind: "database" as const }))] };
  }

  /* ---------------- saved index ---------------- */

  private get metaFile() { return path.join(this.lathe, "project.json"); }

  private load(): Meta {
    try {
      const m = JSON.parse(readFileSync(this.metaFile, "utf8"));
      return { version: 2, threads: m.threads ?? [], connections: m.connections ?? [], saved: m.saved ?? [], active: m.active, env: m.env, templates: m.templates, stars: m.stars, facts: m.facts, board: m.board };
    } catch { /* new project, or one from the first version of Lathe */ }
    const meta: Meta = { version: 2, threads: [], connections: [], saved: [] };
    const old = path.join(this.lathe, "thread.json"); // version 1 kept one thread per project
    if (existsSync(old)) {
      const t = this.blank();
      mkdirSync(this.work(t.id), { recursive: true });
      copyFileSync(old, path.join(this.work(t.id), "thread.json"));
      try {
        const saved = JSON.parse(readFileSync(old, "utf8"));
        t.title = titleOf(saved.items ?? [], saved.steps ?? {});
        t.steps = (saved.items ?? []).filter((i: any) => i.kind === "step").length;
        t.updated = Date.parse(saved.saved) || t.updated;
      } catch { /* keep the blank title */ }
      meta.threads.push(t);
    }
    return meta;
  }

  private disposed = false;
  private flush() {
    if (!this.saveTimer) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    writeFileSync(this.metaFile, JSON.stringify(this.meta, null, 1));
  }

  private save() {
    if (this.disposed) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 200);
  }

  private work(threadId: string) { return path.join(this.lathe, "threads", threadId); }
  private blank(): ThreadMeta { const now = Date.now(); return { id: id(), title: "New thread", created: now, updated: now, steps: 0 }; }

  /* ---------------- what the window sees ---------------- */

  workspace(): Workspace {
    const threads = [...this.meta.threads].sort((a, b) => b.updated - a.updated).map((t) => {
      const s = this.sessions.get(t.id);
      const status = s ? standing(s) : "idle", unseen = this.unseen.has(t.id);
      return { ...t, live: !!s, status, unseen, note: s && status !== "idle" ? noteOf(s, status) : this.unseen.get(t.id) };
    });
    const rt = env.runtime(this.dir, this.envConfig);
    const k = this.active?.state.kernels;
    const side = (lang: "r" | "python") => ({ path: lang === "r" ? rt.r : rt.python, version: k?.[lang].version ?? "", ok: k?.[lang].status !== "stopped", error: k?.[lang].problem ?? undefined });
    return { threads, active: this.meta.active ?? "", connections: this.connections(), recent: this.recent(), saved: this.meta.saved, templates: this.meta.templates ?? [], stars: this.meta.stars ?? [], article: this.article.exists, facts: this.meta.facts ?? [], board: this.meta.board ?? [],
      env: { config: this.envConfig, job: this.job, python: side("python"), r: side("r") } };
  }

  push() { if (!this.disposed) this.send(structuredClone({ ...this.active.state, workspace: this.workspace() })); }

  /** A thread changed: keep its title and step count in the index, and show it if it's the one open. */
  private doing = new Map<string, Standing>();
  private unseen = new Map<string, string>(); // threads that finished while another was open, and what they answered: their kernels may be stopped by now
  /** Say when a thread stops working, once it stays stopped: a queued question may follow at once. */
  private news(threadId: string, s: Session) {
    const was = this.doing.get(threadId), is = standing(s); this.doing.set(threadId, is);
    if (was !== "working" || is === "working") return;
    setTimeout(() => {
      if (this.disposed || standing(s) !== is) return;
      if (is === "idle" && threadId !== this.meta.active) { this.unseen.set(threadId, noteOf(s, is)); this.push(); }
      const text = is === "waiting" ? `Waiting for you: ${noteOf(s, is)}` : noteOf(s, is) || "Done";
      this.onNews?.({ thread: threadId, title: this.meta.threads.find((t) => t.id === threadId)?.title ?? "Lathe", text });
    }, 400);
  }

  private changed(threadId: string, s: Session) {
    this.news(threadId, s);
    const t = this.meta.threads.find((x) => x.id === threadId);
    if (t) {
      const steps = s.state.items.filter((i) => i.kind === "step").length;
      const items = s.state.items.length;
      if (steps !== t.steps || (t as any)._items !== items) { t.updated = Date.now(); (t as any)._items = items; }
      t.steps = steps;
      if (!t.titleSet) {
        t.title = titleOf(s.state.items, s.state.steps);
      }
      this.save();
    }
    if (this.sessions.size) this.push();
  }

  /* ---------------- threads ---------------- */

  private start(threadId: string) {
    const s = new Session({
      dir: this.dir, work: this.work(threadId), kernelsDir: this.kernelsDir, settings: this.settings(), db: this.host(),
      runtime: () => env.runtime(this.dir, this.envConfig), envNote: () => this.envNote(), install: (lang, names) => this.install(lang, names), adopt: (names) => this.runJob("r", `Copying ${names.join(", ")} into this project`, (log) => env.adoptR(this.dir, this.envConfig, names, log)), ownEnv: (lang) => lang === "python" ? this.envConfig.python.mode === "uv" : this.envConfig.r.mode === "project", threads: () => this.meta.threads,
      onChange: (x) => this.changed(threadId, x),
      plotForAI, facts: () => this.meta.facts ?? [], learn: (text) => this.learn(text, "ai"),
      pin: (p) => this.pin({ ...p, thread: threadId }),
      article: { read: () => this.article.read(), write: (old, next, results) => this.writeArticle(old, next, "ai", { thread: threadId, results }) },
      onUse: (u) => this.onUse?.({ ...u, at: Date.now(), project: this.dir, thread: threadId }),
      onLive: (l) => { if (!this.disposed && threadId === this.meta.active) this.sendLive({ ...l, thread: threadId }); },
    });
    this.sessions.set(threadId, s);
    if (this.plot) void s.style(this.plot);
    // Keep only the last few threads' kernels running. A thread that is busy is never stopped.
    const idle = [...this.sessions.keys()].filter((k) => k !== threadId && !this.sessions.get(k)!.busy).sort((a, b) => (this.used.get(a) ?? 0) - (this.used.get(b) ?? 0));
    while (this.sessions.size > MAX_LIVE && idle.length) { const k = idle.shift()!; this.sessions.get(k)!.dispose(); this.sessions.delete(k); }
    return s;
  }

  /** What a thread holds: from memory when it's open, from its saved file when not. */
  private read(threadId: string): { items: Item[]; order: Step[]; paper?: Paper } {
    let items: Item[] = [], steps: Record<string, Step> = {}, paper: Paper | undefined;
    const live = this.sessions.get(threadId);
    if (live) ({ items, steps, paper } = live.state);
    else {
      try { ({ items = [], steps = {}, paper } = readThread(path.join(this.work(threadId), "thread.json"))); }
      catch { /* never saved: a thread with nothing in it */ }
    }
    return { items, order: items.flatMap((i) => (i.kind === "step" && steps[i.id] ? [steps[i.id]] : [])), paper };
  }

  /** Every figure in the project, the newest first. */
  figures(): Figure[] {
    return this.meta.threads.flatMap((t) => this.read(t.id).order.flatMap((s) => s.plots.map((file, i) => ({ key: `${t.id}/${s.id}/${i}`, file, step: s.id, n: s.n, title: s.title, thread: t.id, from: t.title }))))
      .flatMap((f) => (existsSync(f.file) ? [{ f, at: statSync(f.file).mtimeMs }] : [])).sort((a, b) => b.at - a.at).map((x) => x.f);
  }

  /* ---------------- the article ---------------- */

  saveArticle(text: string, base: string) {
    const was = this.article.exists, r = this.article.save(text, base);
    if (!was) this.push();
    return r;
  }

  /** `at`: written by the AI in that thread, where ](step-3) means what step 3 made. */
  writeArticle(old: string, next: string, by: ArticleEdit["by"], at?: { thread: string; results: Step[] }): { error?: string } {
    const lost: string[] = [];
    const text = !at ? next : next.replace(/\]\((step-(\d+)(?:-(\d+))?)\)/g, (all, name, n, k = "1") => {
      const s = at.results.find((x) => x.n === Number(n)), part = s && partsOf(s)[Number(k) - 1];
      if (!part) { lost.push(name); return all; }
      return `](lathe:${at.thread}/${s.id}/${part.part})`;
    });
    if (lost.length) return { error: `No figure, table or model to show from ${lost.join(", ")}. Nothing was written.` };
    const was = this.article.exists, r = this.article.change(old, text, by);
    if (!was) this.push();
    return r;
  }

  articleParts(): ArticlePart[] {
    return [...this.meta.threads].sort((a, b) => b.updated - a.updated).flatMap((t) => this.read(t.id).order.filter((s) => s.kept && s.status === "done").reverse()
      .flatMap((s) => partsOf(s).filter((p) => !p.file || existsSync(p.file)).map((p) => ({ ref: `${t.id}/${s.id}/${p.part}`, title: s.title, n: s.n, step: s.id, thread: t.id, from: t.title, file: p.file, dark: p.file ? isDark(p.file) : undefined, block: p.block }))));
  }

  /** Every number the steps of the project produced, the newest thread first, to say where the ones in the article come from. */
  articleSources(): ArticleSource[] {
    return [...this.meta.threads].sort((a, b) => b.updated - a.updated).flatMap((t) => {
      const { items, order } = this.read(t.id);
      return evidence(items, Object.fromEntries(order.map((s) => [s.id, s]))).flatMap((x) => (x.step ? [{ ...x, step: x.step, thread: t.id, from: t.title }] : []));
    }).slice(0, 30000);
  }

  /** Figures drawn for a dark screen, drawn again on white by running their thread's steps in a fresh session. */
  async articlePrints(refs: string[], print: PlotTheme): Promise<Record<string, string>> {
    const out: Record<string, string> = {}, dark = this.articleParts().filter((p) => p.file && p.dark && refs.includes(p.ref));
    for (const thread of new Set(dark.map((p) => p.thread))) {
      const wanted = dark.filter((p) => p.thread === thread), kept = this.read(thread).order.filter((s) => s.kept && s.status === "done");
      const upTo = Math.max(...wanted.map((p) => kept.findIndex((s) => s.id === p.step)));
      await this.active.redraw(kept.slice(0, upTo + 1), print, (drawn, failed) => {
        for (const p of wanted) { if (!drawn[p.file!]) throw new Error(failed ?? "A figure wasn't drawn when its step was run again."); out[p.ref] = drawn[p.file!]; }
      });
    }
    return out;
  }

  /** The article as LaTeX in a new folder, with its figures beside it. */
  async articleTex(print: PlotTheme): Promise<string> {
    const text = this.article.read(), title = titleIn(text) || path.basename(this.dir);
    const refs = pieces(text).flatMap((p) => ("ref" in p ? [p.ref] : [])), all = this.articleParts(), drawn = await this.articlePrints(refs, print);
    const file = this.active.exportPath(title, "tex", true), figures = path.join(path.dirname(file), "figures"), parts: Record<string, PaperPart> = {};
    for (const ref of refs) {
      const p = all.find((x) => x.ref === ref);
      if (!p) throw new Error("A result in the article isn't in the project any more. Take it out or run its step again.");
      if (!p.file) { parts[ref] = { block: p.block! }; continue; }
      const name = `figure-${Object.values(parts).filter((x) => "file" in x).length + (parts[ref] ? 0 : 1)}.png`;
      if (!parts[ref]) { mkdirSync(figures, { recursive: true }); copyFileSync(drawn[ref] ?? p.file, path.join(figures, name)); parts[ref] = { file: `figures/${name}` }; }
    }
    writeFileSync(file, articleTex(text, title, parts));
    return file;
  }

  /** Put a chart on the project's dashboard. Undefined if the same one is there, or it's full. */
  pin(p: Omit<Pin, "id">): Pin | undefined {
    const board = this.meta.board ?? [], what = (x: Omit<Pin, "id">) => JSON.stringify([x.source, x.spec]);
    const same = board.find((x) => what(x) === what(p)); // the chart is there: it takes the new title and colour
    if (same ? JSON.stringify([same.title, same.color, same.grid]) === JSON.stringify([p.title, p.color, p.grid]) : board.length >= 24) return;
    const pin = { ...p, id: same?.id ?? id() };
    this.meta.board = same ? board.map((x) => (x === same ? pin : x)) : [...board, pin];
    this.save(); this.push();
    return pin;
  }
  unpin(pinId: string) { this.meta.board = this.meta.board?.filter((p) => p.id !== pinId); this.save(); this.push(); }

  /** Keep something about the project for every thread. Nothing when it's empty, known already, or there is no room. */
  learn(raw: string, by: Fact["by"]): Fact | undefined {
    const text = tidy(raw), facts = this.meta.facts ?? [];
    if (!text || facts.length >= MAX_FACTS || facts.some((f) => f.text.toLowerCase() === text.toLowerCase())) return;
    const fact: Fact = { id: id(), text, by, at: Date.now() };
    this.meta.facts = [...facts, fact];
    this.save(); this.push();
    return fact;
  }
  /** Once you have changed what the AI noted, it is yours. */
  editFact(factId: string, raw: string) {
    const text = tidy(raw);
    if (text) this.meta.facts = this.meta.facts?.map((f) => (f.id === factId ? { ...f, text, by: "you", at: Date.now() } : f));
    this.save(); this.push();
  }
  forget(factId: string) { this.meta.facts = this.meta.facts?.filter((f) => f.id !== factId); this.save(); this.push(); }

  messages() {
    return [...this.meta.threads].sort((a, b) => b.updated - a.updated).flatMap(t =>
      this.read(t.id).items.flatMap((item, at) =>
        item.kind === "you" || item.kind === "say" || item.kind === "note"
          ? [{ thread: t.id, at, kind: item.kind, text: item.text }] : []).reverse());
  }

  template(text: string, save: boolean) {
    const rest = (this.meta.templates ?? []).filter(t => t !== text);
    this.meta.templates = save && text.trim() ? [text, ...rest] : rest;
    this.save(); this.push();
  }

  star(key: string, on: boolean) {
    this.meta.stars = [...(this.meta.stars ?? []).filter((k) => k !== key), ...(on ? [key] : [])];
    this.save(); this.push();
  }

  /** Every thread at a glance, for the project's home page: from memory when it's open, from its saved file when not. */
  overview(): ThreadSummary[] {
    const HEADLINE = ["r2", "accuracy", "auc", "f1", "rmse", "mae", "adj_r2", "aic", "bic"];
    const out: ThreadSummary[] = [];
    for (const t of [...this.meta.threads].sort((a, b) => b.updated - a.updated)) {
      const { items, order, paper } = this.read(t.id);
      if (!order.length && !t.titleSet && !items.length) continue;
      const said = items.filter((i): i is Extract<Item, { kind: "say" }> => i.kind === "say");
      const asked = items.find((i): i is Extract<Item, { kind: "you" }> => i.kind === "you");
      const plot = order.flatMap((s) => s.plots).reverse().find((f) => existsSync(f));
      const models = order.flatMap((s) => s.models ?? []).map((m: Model) => {
        const key = HEADLINE.find((k) => m.metrics[k] != null);
        const c = checks(m);
        return { name: m.name, target: m.target, lang: m.lang, metric: key ? [key, m.metrics[key]] as [string, number] : undefined, problems: c.filter((x) => !x.ok).length, checked: c.length > 0 };
      });
      const output = order.flatMap(s => s.made ?? []).at(-1);
      out.push({
        output: output && { name: output.name, rows: output.rows, cols: output.cols },
        id: t.id, title: t.title, updated: t.updated, steps: order.length, errors: order.filter((s) => s.status === "error").length,
        outline: order.slice(0, 5).map((s) => ({ title: s.title, lang: s.lang, status: s.status })),
        question: asked?.text, answer: said.at(-1)?.text, plot, dark: plot ? isDark(plot) : undefined, models,
        paper: paper?.status === "done" && paper.pdf && existsSync(paper.pdf) ? { pdf: paper.pdf, built: paper.built ?? 0 } : undefined,
      });
    }
    return out;
  }

  open(threadId: string) {
    if (!this.meta.threads.some((t) => t.id === threadId)) return;
    this.meta.active = threadId;
    this.unseen.delete(threadId);
    this.used.set(threadId, Date.now());
    this.active = this.sessions.get(threadId) ?? this.start(threadId);
    this.save();
    this.push();
  }

  newThread() {
    // An empty thread you just made is reused instead of making another.
    const empty = this.meta.threads.find((t) => t.steps === 0 && !t.titleSet && (this.sessions.get(t.id)?.state.items.length ?? (t as any)._items ?? 0) === 0 && t.id !== this.meta.active);
    const t = empty ?? this.blank();
    if (!empty) this.meta.threads.push(t);
    this.open(t.id);
  }

  /** Ask an earlier question in other words. What came after it stays in this thread; the new one starts from what came before. */
  again(n: number, text: string): boolean {
    const past = this.active.before(n);
    if (!past || !text.trim()) return false;
    const t = this.blank();
    if (past.items.length) { mkdirSync(this.work(t.id), { recursive: true }); writeFileSync(path.join(this.work(t.id), "thread.json"), JSON.stringify(past)); }
    this.meta.threads.push(t);
    this.open(t.id);
    this.rename(t.id, clipTitle(text));
    return true;
  }

  /** Open an R Markdown, Quarto, Jupyter or Markdown file as a new thread. The file itself is only read. */
  openNotebook(file: string): { title?: string; steps?: number; left?: string[]; error?: string } {
    let nb: Notebook;
    try { nb = readNotebook(file, readFileSync(file, "utf8")); }
    catch (e) { return { error: `Couldn't read ${path.basename(file)}. ${e instanceof SyntaxError ? "It isn't a valid notebook." : String((e as Error).message)}` }; }
    if (!nb.parts.length) return { error: `${path.basename(file)} has no text or code to open.` };
    const t = this.blank();
    this.meta.threads.push(t);
    this.open(t.id);
    this.active.load(nb.parts);
    this.rename(t.id, clipTitle(nb.title));
    return { title: nb.title, steps: nb.parts.filter((p) => p.kind === "step").length, left: nb.left };
  }

  rename(threadId: string, title: string) {
    const t = this.meta.threads.find((x) => x.id === threadId);
    if (!t) return;
    t.title = title.trim() || t.title; t.titleSet = !!title.trim();
    this.save(); this.push();
  }

  async remove(threadId: string) {
    this.sessions.get(threadId)?.dispose();
    this.sessions.delete(threadId);
    this.meta.threads = this.meta.threads.filter((t) => t.id !== threadId);
    if (existsSync(this.work(threadId))) await shell.trashItem(this.work(threadId)).catch(() => {});
    if (this.meta.active === threadId) {
      const next = [...this.meta.threads].sort((a, b) => b.updated - a.updated)[0];
      next ? this.open(next.id) : this.newThread();
    } else { this.save(); this.push(); }
  }

  private plot: PlotTheme | null = null;
  setPlotTheme(p: PlotTheme) { this.plot = p; for (const s of this.sessions.values()) void s.style(p); }

  setSettings(s: Settings) { for (const x of this.sessions.values()) x.state.settings = s; this.push(); }

  /** Take the data out of a zip into data/. Databases in it come out too, for the caller to connect. */
  async unpack(zip: string, extensions: string[]): Promise<{ files: string[]; left: Record<string, number>; problems: string[] }> {
    const rt = env.runtime(this.dir, this.envConfig), name = path.basename(zip);
    const r = await env.run(rt.python, [path.join(this.kernelsDir, "unpack.py"), zip, path.join(this.dir, "data"), extensions.join(), [...NOT_DATA].join()], { env: { ...rt.env, PYTHONIOENCODING: "utf-8" } });
    let got: { files: string[]; left: Record<string, number>; problems: string[]; error?: string };
    try { got = JSON.parse(r.out.trim().split("\n").pop()!); } catch { throw new Error(`Lathe couldn’t open ${name}: ${r.out.trim().split("\n").pop() || "Python stopped"}`); }
    if (got.error) throw new Error(`Lathe couldn’t open ${name}: ${got.error}`);
    return got;
  }

  refreshFiles() { for (const x of this.sessions.values()) x.refreshFiles(); }

  /* ---------------- databases ---------------- */

  private connections(): Connection[] {
    return this.meta.connections.map((c) => {
      const l = this.live.get(c.id);
      return { id: c.id, name: c.name, kind: c.kind, label: label(c), status: l?.status ?? "connecting", error: l?.error, tables: l?.tables ?? [] };
    });
  }

  private target(c: ConnConfig) {
    if (c.kind === "duckdb" || c.kind === "sqlite") return c.path!;
    const password = c.secret ? (safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(c.secret, "base64")) : Buffer.from(c.secret, "base64").toString()) : "";
    const parts: Record<string, string | undefined> = { host: c.host || "localhost", port: c.port, [c.kind === "postgres" ? "dbname" : "database"]: c.database, user: c.user, password };
    return Object.entries(parts).filter(([, v]) => v).map(([k, v]) => `${k}=${String(v).includes(" ") ? `'${v}'` : v}`).join(" ");
  }

  private spec(c: ConnConfig): AttachSpec { return { id: c.id, name: c.name, kind: c.kind, target: this.target(c) }; }

  private host(): DbHost {
    return {
      connections: () => this.connections(),
      specs: () => this.meta.connections.map((c) => this.spec(c)),
      report: (connId, r) => {
        this.live.set(connId, { status: r.ok ? "ok" : "error", error: r.error, tables: r.tables ?? this.live.get(connId)?.tables ?? [] });
        if (this.sessions.size) this.push();
      },
      saved: () => this.meta.saved.map((t) => `- ${t.file}: ${t.rows} × ${t.cols} (${t.columns.slice(0, 12).join(", ")}${t.cols > 12 ? ", …" : ""}). Made in thread "${this.meta.threads.find((x) => x.id === t.thread)?.title ?? "deleted"}" by step "${t.step}".`).join("\n"),
      prompt: () => this.meta.connections.map((c) => {
        const tables = this.live.get(c.id)?.tables ?? [];
        const list = tables.slice(0, 40).map((t) => `  - ${qualified(c.name, t)}${t.rows != null ? ` (${t.rows} rows)` : ""}: ${t.columns.slice(0, 14).map((x) => `${x.name} ${x.type}`).join(", ")}${t.columns.length > 14 ? ", …" : ""}`).join("\n");
        return `- ${c.name} (${c.kind}, ${label(c)})${tables.length > 40 ? `, ${tables.length} tables, first 40:` : ":"}\n${list || "  (no tables found)"}`;
      }).join("\n"),
    };
  }

  /** The name SQL will use for a new database: what you typed, else the file or database name, made unique. */
  nameFor(input: NewConnection) {
    const base = sqlName(input.name || (input.path ? path.basename(input.path).replace(/\.[^.]+$/, "") : input.database || "db"));
    if (input.name) return base;
    const taken = new Set([...this.meta.connections.map((c) => c.name), ...Object.keys(this.active.state.tables)]);
    let name = taken.has(base) && !taken.has(`${base}_${input.kind}`) ? `${base}_${input.kind}` : base;
    for (let i = 2; taken.has(name); i++) name = `${base}_${i}`;
    return name;
  }

  private config(input: NewConnection): ConnConfig | { error: string } {
    const name = this.nameFor(input);
    if (input.name && this.meta.connections.some((c) => c.name === name)) return { error: `This project already has a database called ${name}.` };
    const c: ConnConfig = { id: id(), name, kind: input.kind, path: input.path, host: input.host, port: input.port, database: input.database, user: input.user };
    if ((c.kind === "duckdb" || c.kind === "sqlite") && !(c.path && existsSync(c.path))) return { error: "Choose a database file that exists." };
    if (!(c.kind === "duckdb" || c.kind === "sqlite") && !c.database) return { error: "Say which database on the server to use." };
    if (input.password) c.secret = (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(input.password) : Buffer.from(input.password)).toString("base64");
    return c;
  }

  /** Attach under a throwaway name, read the tables, detach. Nothing is saved. */
  async testDb(input: NewConnection): Promise<{ ok: boolean; error?: string; tables?: DbTable[]; name: string }> {
    const c = this.config(input);
    const name = this.nameFor(input);
    if ("error" in c) return { ok: false, error: c.error, name };
    const r = await this.active.tryAttach({ ...this.spec(c), name: "__lathe_test" });
    return { ...r, error: r.error && friendly(r.error, c.kind), name };
  }

  /** Test the database in the open thread first; only keep it if it attaches. */
  async addDb(input: NewConnection): Promise<{ error?: string }> {
    const c = this.config(input);
    if ("error" in c) return c;
    const r = await this.active.attach(this.spec(c));
    if (!r.ok) { this.live.delete(c.id); return { error: friendly(r.error ?? "Couldn't connect.", c.kind) }; }
    this.meta.connections.push(c);
    this.save();
    for (const s of this.sessions.values()) if (s !== this.active) void s.attach(this.spec(c));
    this.push();
    return {};
  }

  async removeDb(connId: string) {
    const c = this.meta.connections.find((x) => x.id === connId);
    if (!c) return;
    this.meta.connections = this.meta.connections.filter((x) => x.id !== connId);
    this.live.delete(connId);
    for (const s of this.sessions.values()) await s.detach(c.name);
    this.save(); this.push();
  }

  async refreshDb(connId: string) {
    const c = this.meta.connections.find((x) => x.id === connId);
    if (!c) return;
    this.live.set(connId, { ...(this.live.get(connId) ?? { tables: [] }), status: "connecting" });
    this.push();
    await this.active.attach(this.spec(c));
  }

  async peekDb(connId: string, schema: string, table: string) {
    const c = this.meta.connections.find((x) => x.id === connId);
    if (!c) return { error: "That database isn't connected any more." };
    const from = `"${c.name}"."${schema}"."${table}"`;
    const grid = await this.active.peek(`select * from ${from} limit 200`);
    const t = this.live.get(connId)?.tables.find((x) => x.schema === schema && x.name === table);
    return "error" in grid ? grid : { ...grid, total: t?.rows ?? null };
  }

  /* ---------------- tables saved to the project ---------------- */

  /** Keep a thread's table as project data, with a note of which thread and step made it. Saving again updates it. */
  async saveTable(name: string): Promise<{ file?: string; error?: string; updated?: boolean }> {
    const t = this.active.state.tables[name];
    if (!t) return { error: `No table called ${name}` };
    const file = `data/derived/${sqlName(name)}.parquet`;
    const r = await this.active.saveTable(name, file);
    if (!r.ok) return { error: r.error ?? "Couldn't save it." };
    const step = t.madeBy ? this.active.state.steps[t.madeBy] : undefined;
    const entry: SavedTable = { name, file, thread: this.meta.active ?? "", step: step?.title ?? "", stepId: t.madeBy ?? "", rows: t.rows, cols: t.cols, columns: t.columns.map((c) => c.name), saved: Date.now() };
    const updated = this.meta.saved.some((x) => x.file === file);
    this.meta.saved = [...this.meta.saved.filter((x) => x.file !== file), entry];
    this.save();
    this.refreshFiles();
    this.push();
    return { file, updated };
  }

  /* ---------------- environments and packages ---------------- */

  private job: EnvJob | null = null;
  /** Existing projects keep using the Python and R on the PATH until you choose otherwise. */
  get envConfig(): EnvConfig { return this.meta.env ?? (this.meta.env = env.defaultEnv()); }

  private envNote() {
    const c = this.envConfig;
    return c.python.mode === "uv" ? "Python runs in this project's uv environment." : "";
  }

  /** One environment job at a time: two installs writing to the same .venv or library would trip over each other. */
  private async runJob(lang: "r" | "python", title: string, work: (log: (l: string) => void) => Promise<{ ok: boolean; error?: string }>) {
    if (this.job?.status === "running") return { ok: false, error: `Wait for “${this.job.title}” to finish.` };
    const job: EnvJob = { lang, title, status: "running", log: [], started: Date.now() };
    this.job = job; this.push();
    let last = 0;
    const log = (l: string) => { job.log = [...job.log.slice(-400), l]; if (Date.now() - last > 120) { last = Date.now(); this.push(); } };
    const r = await work(log).catch((e) => ({ ok: false, error: String(e) }));
    job.status = r.ok ? "done" : "failed";
    if (!r.ok && r.error) job.log = [...job.log, r.error];
    this.push();
    return r;
  }

  /**
   * Windows won't let a program replace files another program has loaded, so an install that upgrades numpy
   * fails, or kills the running Python, if Python is open. There, stop Python for the install and start it after.
   * macOS and Linux let a running process keep its old files, so Python keeps its tables while you install.
   */
  private async whileUnlocked<T>(lang: "r" | "python", work: () => Promise<T>): Promise<T> {
    if (lang !== "python" || process.platform !== "win32") return work();
    for (const s of this.sessions.values()) s.stopKernel("python");
    try { return await work(); } finally { this.restartAll("python"); }
  }

  /** Restart one language everywhere it's running in this project, so it picks up the new environment. */
  private restartAll(lang: "r" | "python") { for (const s of this.sessions.values()) s.restart(lang); }

  async interpreters(lang: "r" | "python") { return lang === "python" ? env.pythons() : env.rs(); }

  async setupRuntime(lang: "python" | "r") {
    const config = this.envConfig;
    if (lang === "python") {
      const current = config.python;
      if (current.mode === "system" && ["pyproject.toml", "uv.lock", ".venv", ".python-version"].some(f => existsSync(path.join(this.dir, f)))) {
        return { error: "This folder already has a Python environment. Choose it in Environment to keep its settings." };
      }
      const result = await this.runJob("python", "Preparing uv", async log => { await ensureUv(log); return { ok: true }; });
      if (!result.ok) return { error: result.error };
      return this.setEnv("python", current.mode === "uv" ? current : { mode: "uv", version: "3.13" });
    }
    const r = { ...config.r, mode: "project" as const };
    const result = await this.runJob("r", "Installing jsonlite for this project", log => env.install("r", this.dir, { ...config, r }, ["jsonlite"], log));
    if (!result.ok) return { error: result.error };
    return this.setEnv("r", r);
  }

  async setEnv(lang: "r" | "python", choice: EnvConfig["python"] | EnvConfig["r"]): Promise<{ error?: string }> {
    if (lang === "python") {
      const c = choice as EnvConfig["python"];
      if (c.mode === "uv") {
        const r = await this.runJob("python", `Setting up Python ${c.version} for this project`, (log) => env.makeUvEnv(this.dir, c.version, log));
        if (!r.ok) return { error: r.error };
      }
      this.meta.env = { ...this.envConfig, python: c };
    } else {
      this.meta.env = { ...this.envConfig, r: choice as EnvConfig["r"] };
    }
    this.save();
    this.restartAll(lang);
    void this.active.findPackages();
    this.push();
    return {};
  }

  packages(lang: "r" | "python") { return env.listPackages(lang, this.dir, this.envConfig); }

  async install(lang: "r" | "python", names: string[]) {
    const clean = names.map((n) => n.trim()).filter((n) => /^[A-Za-z0-9_.\-\[\]=<>!~,]+$/.test(n));
    if (!clean.length) return { ok: false, error: "That doesn't look like a package name." };
    const r = await this.whileUnlocked(lang, () => this.runJob(lang, `Installing ${clean.join(", ")}`, (log) => env.install(lang, this.dir, this.envConfig, clean, log)));
    // A kernel that couldn't start for want of these packages can start now.
    if (r.ok) { for (const s of this.sessions.values()) if (s.state.kernels[lang].status === "stopped") s.restart(lang); void this.active.findPackages(); }
    return r;
  }

  async uninstall(lang: "r" | "python", name: string) {
    const r = await this.whileUnlocked(lang, () => this.runJob(lang, `Removing ${name}`, (log) => env.uninstall(lang, this.dir, this.envConfig, name, log)));
    if (r.ok) void this.active.findPackages();
    return r;
  }

  get busy() { return [...this.sessions.values()].some(s => s.busy); }

  dispose() {
    this.flush();
    this.disposed = true;
    for (const s of this.sessions.values()) s.dispose();
    this.sessions.clear();
  }
}

/** A thread is named after its first question, or its first step if you only ran code yourself. */
function titleOf(items: Item[], steps: Record<string, Step>) {
  const q = items.find((i) => i.kind === "you") as { text: string } | undefined;
  if (q) return clipTitle(q.text);
  const first = items.find((i) => i.kind === "step") as { id: string } | undefined;
  if (first && steps[first.id]) return clipTitle(steps[first.id].title);
  const note = items.find((i) => i.kind === "note") as { text: string } | undefined;
  return clipTitle(note?.text.split("\n")[0].replace(/^[#>\s*-]+/, "") ?? "") || "New thread";
}

/** Lists cut a long title to fit; the report prints it whole, so only a very long question is cut here, between words. */
function clipTitle(t: string) { const one = t.replace(/\s+/g, " ").trim(); return one.length > 140 ? one.slice(0, 138).replace(/\s+\S*$/, "") + "…" : one; }

/** Database errors in words an analyst can act on. The original stays at the end for searching. */
function friendly(e: string, kind: DbKind) {
  const server = kind === "postgres" ? "PostgreSQL" : kind === "mysql" ? "MySQL" : "";
  if (/connection refused|could not connect|can't connect|Connection refused/i.test(e)) return `Nothing answered at that host and port. Is the ${server} server running, and reachable from this computer?`;
  if (/password authentication failed|Access denied/i.test(e)) return "The server turned down that user name or password.";
  if (/database ".*" does not exist|Unknown database/i.test(e)) return "The server is there, but it has no database with that name.";
  if (/could not translate host name|nodename nor servname|Unknown MySQL server host/i.test(e)) return "That host name couldn't be found. Check for a typo, or a VPN you need to be on.";
  if (/not a valid DuckDB|file is not a database|is not a valid/i.test(e)) return `That file isn't a ${kind === "sqlite" ? "SQLite" : "DuckDB"} database. Try the other file type.`;
  if (/extension|INSTALL|httpfs|download/i.test(e)) return `DuckDB needs to download its ${server} reader once, and couldn't. Check the internet connection. (${e})`;
  return e;
}

function label(c: ConnConfig) {
  if (c.kind === "duckdb" || c.kind === "sqlite") return path.basename(c.path ?? "");
  return `${c.user ? c.user + "@" : ""}${c.host || "localhost"}${c.port ? ":" + c.port : ""}/${c.database ?? ""}`;
}

/** How SQL names a database table: name.table for the main schema, name.schema.table otherwise. */
export function qualified(db: string, t: Pick<DbTable, "schema" | "name">) {
  return t.schema === "main" ? `${db}.${t.name}` : `${db}.${t.schema}.${t.name}`;
}
