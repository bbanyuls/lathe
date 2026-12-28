import { useCachedUv } from "./uv.js";
import { IS_MAC, IS_WIN } from "./platform.js";
import { readInBrowser } from "./reader.js";
import { catalog, effortLevels } from "./effort.js";
import { UsageLog, claudeState, findClaude, inTerminal, signIn, usageReport } from "./claude.js";
import * as github from "./github.js";
import * as updates from "./updates.js";
import { app, BrowserWindow, Notification, ipcMain, dialog, shell, nativeTheme, clipboard, ClipboardItem } from "electron";
import { existsSync, mkdirSync, mkdtempSync, copyFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Article } from "./article.js";
import { Project } from "./project.js";
import { cacheSizes, clearCache } from "./env.js";
import { NOTEBOOK } from "../src/notebook.js";
import type { Attached, Shelf, NewConnection, PlotTheme, Settings, State, Workspace } from "../src/types.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const userFile = (name: string) => path.join(app.getPath("userData"), name);
const DEFAULTS: Settings = {
  model: "claude-opus-5-5", ask: "always", shareRows: true, notify: true, shareWholeTables: false,
  appearance: "system", darkTheme: "graphite", lightTheme: "paper", accent: "theme", fontSize: 13, density: "cozy", codeFont: "sf", plotStyle: "theme", plotColors: "lathe", plotGrid: true,
};
const DATA_FILE = /\.(csv|tsv|parquet|json|xlsx?|txt)$/i;
const DB_FILE = /\.(duckdb|db|sqlite3?|ddb)$/i;
const IN_ZIP = ["csv", "tsv", "parquet", "json", "xlsx", "xls", "duckdb", "ddb", "db", "sqlite", "sqlite3"]; // what comes out of a zip

/** Apps opened from the Finder don't get the terminal's PATH, so Rscript and python3 would be missing. Ask the login shell.
 *  Windows apps get the user's PATH already. */
function usePathFromShell() {
  if (!app.isPackaged || IS_WIN) return;
  const sh = process.env.SHELL || "/bin/zsh";
  const out = spawnSync(sh, ["-ilc", 'printf "__PATH__%s" "$PATH"'], { encoding: "utf8", timeout: 5000 });
  const found = out.stdout?.split("__PATH__")[1]?.trim();
  if (found) process.env.PATH = found;
}

let win: BrowserWindow | null = null;
/** Windows and Linux draw their own window buttons over the right end of the title bar, in the app's colours. */
const overlay = () => ({ color: nativeTheme.shouldUseDarkColors ? "#141518" : "#fdfcf8", symbolColor: nativeTheme.shouldUseDarkColors ? "#c9cbd0" : "#3a3c40", height: 44 });
let project: Project | null = null;
let settings: Settings = DEFAULTS;
let recent: Workspace["recent"] = [];

const readJson = <T,>(file: string, fallback: T): T => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return fallback; } };

/** The first time, make a small example project so there is something to try. */
function demoProject() {
  const dir = process.env.LATHE_PROJECT ?? path.join(app.getPath("documents"), "Lathe", "growth-panel");
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    copyFileSync(path.join(root, "demo", "gdp.csv"), path.join(dir, "gdp.csv"));
  }
  return dir;
}

function send(s: State) { win?.webContents.send("state", s); }

const COLORS = 6; // folder colours, .tone-0 to .tone-5 in app.css
function saveRecent() { writeFileSync(userFile("recent.json"), JSON.stringify(recent.map(({ name, dir, opened, color }) => ({ name, dir, opened, color })), null, 1)); }

function open(dir: string, startAt?: string) {
  project?.dispose();
  const color = recent.find((r) => r.dir === dir)?.color;
  recent = [{ name: path.basename(dir), dir, opened: Date.now(), color }, ...recent.filter((r) => r.dir !== dir && existsSync(r.dir))].slice(0, 12);
  // A project keeps its folder colour. A new one gets the colour fewest others have.
  for (const r of recent) r.color ??= [...Array(COLORS).keys()].map((c) => [recent.filter((x) => x.color === c).length, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0][1];
  saveRecent();
  // Counted once here, not on every update: other projects don't change while this one is open.
  recent = recent.map((r) => ({ ...r, threads: r.dir === dir ? undefined : Project.threadsIn(r.dir).length }));
  project = new Project(dir, path.join(root, "kernels"), () => settings, () => recent, send, (l) => win?.webContents.send("live", l), (a, edit) => win?.webContents.send("article", a, edit), startAt, (u) => usage().add(u), tellYou);
  win?.setTitle(`Lathe — ${path.basename(dir)}`);
}

/** An answer is ready, or a step waits for you, while you are in another app. Clicking it brings you there. */
const shown = new Set<Notification>(); // kept, or a click after a while finds nothing
function tellYou({ thread, title, text }: { thread: string; title: string; text: string }) {
  if (!settings.notify || !win || win.isFocused() || (hiddenTest && !process.env.LATHE_NOTIFY) || !Notification.isSupported()) return;
  const from = project, n = new Notification({ title, body: text });
  shown.add(n); n.on("close", () => shown.delete(n));
  n.on("click", () => { shown.delete(n); if (win?.isMinimized()) win.restore(); win?.show(); win?.focus(); if (project === from && project?.workspace().active !== thread) project?.open(thread); });
  n.show();
}

const usage = () => new UsageLog(userFile("usage.jsonl"));
const need = () => { if (!project) throw new Error("No project open"); return project; };
const thread = () => need().active;
const handle = (name: string, fn: (...args: any[]) => unknown) => ipcMain.handle(name, (_e, ...args) => fn(...args));
handle("titleBar", (o: { color: string; symbolColor: string }) => { if (!IS_MAC) win?.setTitleBarOverlay({ ...o, height: 44 }); });

handle("state", () => ({ ...thread().state, workspace: need().workspace() }));
/** The open thread's title, read when it's needed: it may be renamed while the AI works. */
const titleNow = () => { const owner = need(), id = owner.workspace().active; return () => owner.workspace().threads.find((t) => t.id === id)?.title || "Analysis"; };
handle("askAgain", (n: number, text: string) => {
  const was = thread().state.items[n], asked = was?.kind === "you" ? was : undefined;
  if (need().again(n, text)) return thread().ask(text, titleNow(), undefined, asked?.pictures, asked?.files);
});
handle("articleSources", () => need().articleSources());
handle("ask", (text: string, pictures?: string[], files?: Attached[]) => thread().ask(text, titleNow(), undefined, pictures, files));
handle("keepPicture", (data: Uint8Array, kind: "png" | "jpg") => thread().keepPicture(data, kind));
handle("moveQueued", (id: string, direction: -1 | 1) => thread().moveQueued(id, direction));
handle("unqueue", (id: string, undoable?: boolean) => thread().unqueue(id, undoable));
handle("restoreQueued", (id: string) => thread().restoreQueued(id));
handle("sendNow", (id: string) => thread().sendNow(id, titleNow()));
handle("fix", (id: string) => thread().fix(id, titleNow()));
handle("stop", () => thread().stop());
handle("decide", (id: string, choice: "run" | "allow" | "skip" | "change", text?: string) => thread().decide(id, choice, text));
handle("runCode", (lang, code: string, saveAs?: string, title?: string) => thread().runCode(lang, code, saveAs, title));
handle("tryCode", (lang, code: string) => thread().tryCode(lang, code));
handle("rerun", (id: string, code?: string) => thread().rerun(id, code));
handle("settings", (patch: Partial<Settings>) => {
  settings = { ...settings, ...patch };
  writeFileSync(userFile("settings.json"), JSON.stringify(settings, null, 2));
  nativeTheme.themeSource = settings.appearance;
  need().setSettings(settings);
});
handle("chart", (source: string, spec, columns) => thread().chart(source, spec, columns));
handle("sample", (name: string) => thread().sample(name));
handle("script", () => thread().script(threadTitle()));
handle("saveScript", () => thread().saveScript(threadTitle()));
const threadTitle = () => { const w = need().workspace(); return w.threads.find((t) => t.id === w.active)?.title || need().workspace().active; };
handle("saveLatex", (print?: PlotTheme) => thread().saveLatex(threadTitle(), print));
handle("paper", () => thread().paperTex(threadTitle()));
handle("readPdf", (file: string) => {
  const dir = path.join(need().dir, "paper");
  if (!file.endsWith(".pdf") || path.relative(dir, file).startsWith("..")) throw new Error("Only the project's own papers can be read");
  return readFileSync(file);
});
handle("buildPaper", (print?: PlotTheme) => thread().buildPaper(threadTitle(), print));
handle("check", () => thread().check());
handle("rerunStale", () => thread().rerunStale());
handle("runReady", () => thread().runReady());
handle("addNote", (at?: number, made?: string) => thread().addNote(at, made));
handle("editNote", (id: string, text: string) => thread().editNote(id, text));
handle("profile", (name: string) => thread().profile(name));
handle("keep", (id: string, kept: boolean) => thread().keep(id, kept));
handle("restart", (lang: "r" | "python") => thread().restart(lang));
handle("reveal", (file: string) => shell.showItemInFolder(file));
handle("rebuild", () => thread().rebuild());
handle("plotTheme", (p: PlotTheme) => need().setPlotTheme(p));
handle("copyPlot", (file: string) => clipboard.write([new ClipboardItem({ "image/png": new Blob([readFileSync(file)], { type: "image/png" }) })]));

handle("holds", (step: string, index: number, term: string) => thread().holds(step, index, term));
handle("exportFigure", (file: string, title: string, print?: PlotTheme) => thread().exportFigure(file, title, print));
handle("saveResult", (title: string, kind: "csv" | "png", data: string) => thread().saveResult(title, kind, data));
handle("exportTable", (name: string) => thread().exportTable(name));
handle("tableTex", (name: string) => thread().tableTex(name));
handle("modelsTex", (show?: "fit" | "se" | "ci") => thread().modelsTex(show));
handle("printFigures", (print: PlotTheme) => thread().printFigures(print));
/** The report the window built, as one file: figures are put inside the page. */
handle("exportReport", async (html: string, kind: "html" | "pdf", title: string) => {
  const roots = [need().dir, path.join(os.tmpdir(), "lathe")].map((d) => path.resolve(d) + path.sep);
  const page = html.replace(/src="(file:[^"]+\.png)"/g, (_, url: string) => {
    const file = path.resolve(fileURLToPath(url.replace(/&amp;/g, "&")));
    if (!roots.some((d) => file.startsWith(d))) throw new Error("A figure is outside the project");
    if (!existsSync(file)) throw new Error("A figure is missing. Rerun its step, then export again.");
    return `src="data:image/png;base64,${readFileSync(file).toString("base64")}"`;
  });
  if (kind === "html") { const out = thread().exportPath(title, "html"); writeFileSync(out, page); return out; }
  const dir = mkdtempSync(path.join(os.tmpdir(), "lathe-report-")), tmp = path.join(dir, "report.html");
  writeFileSync(tmp, page);
  const printer = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
  try {
    await printer.loadFile(tmp);
    const pdf = await printer.webContents.printToPDF({ pageSize: "A4", printBackground: true, margins: { top: 0.8, bottom: 0.8, left: 0.85, right: 0.85 },
      displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: `<div style="width:100%;text-align:center;font-size:8px;color:#777"><span class="pageNumber"></span></div>` });
    const out = thread().exportPath(title, "pdf");
    writeFileSync(out, pdf);
    return out;
  } finally { printer.destroy(); rmSync(dir, { recursive: true, force: true }); }
});

handle("codexModels", catalog);
handle("effortLevels", effortLevels);
handle("claude", () => claudeState());
handle("signIn", () => signIn());
handle("usage", () => usageReport(usage(), need().dir));
handle("readInBrowser", (url: string) => readInBrowser(win!, url));
handle("openLink", (url: string) => { if (/^https:\/\//.test(url)) return shell.openExternal(url); });
handle("update", () => updates.update());
handle("updateLook", () => updates.look());
handle("updateDownload", () => updates.download());
handle("updateRestart", () => updates.restart(need().busy));
handle("updateNotes", () => updates.notes());
handle("git", (look: boolean) => github.repo(need().dir, look));
handle("gitDiff", (file: string) => github.diff(need().dir, file));
handle("gitStart", () => github.start(need().dir));
handle("gitCommit", (files: string[], text: string) => github.commit(need().dir, files, text));
handle("gitPush", () => github.push(need().dir));
handle("gitPull", () => github.pull(need().dir));
handle("gitPublish", (name: string) => github.publish(need().dir, name));
handle("gitHubSignIn", () => inTerminal("gh auth login --hostname github.com --web"));
handle("newThread", () => need().newThread());
handle("overview", () => need().overview());
handle("openThread", (id: string) => need().open(id));
handle("renameThread", (id: string, title: string) => need().rename(id, title));
handle("deleteThread", async (id: string) => {
  const t = need().workspace().threads.find((x) => x.id === id);
  const { response } = await dialog.showMessageBox(win!, {
    type: "warning", buttons: ["Move to Trash", "Cancel"], defaultId: 1, cancelId: 1,
    message: `Delete “${t?.title ?? "this thread"}”?`, detail: "Its steps and plots go to the Trash. Your data files and saved scripts stay.",
  });
  if (response === 0) await need().remove(id);
});

function canLeaveProject() {
  if (!project?.busy) return true;
  return dialog.showMessageBoxSync(win!, {
    type: "warning", buttons: ["Stay here", "Stop and switch"], defaultId: 0, cancelId: 0,
    message: `Work is still in progress in ${path.basename(project.dir)}.`,
    detail: "Switching projects stops running steps and ends any pending AI requests.",
  }) === 1;
}

handle("openProject", async (dir?: string, startAt?: string) => {
  if (!dir) {
    const pick = await dialog.showOpenDialog(win!, { properties: ["openDirectory", "createDirectory"], message: "Choose a folder with your data" });
    if (pick.canceled || !pick.filePaths[0]) return;
    dir = pick.filePaths[0];
  }
  if (!existsSync(dir)) return;
  if (dir === project?.dir) { if (startAt === "new") need().newThread(); else if (startAt) need().open(startAt); return; }
  if (canLeaveProject()) open(dir, startAt || undefined);
});
handle("addFact", (text: string) => { need().learn(text, "you"); });
handle("editFact", (id: string, text: string) => need().editFact(id, text));
handle("forgetFact", (id: string) => need().forget(id));
handle("messages", () => need().messages());
handle("pin", (p) => !!need().pin(p));
handle("unpin", (id: string) => need().unpin(id));
handle("template", (text: string, save: boolean) => need().template(text, save));
handle("figures", () => need().figures());
handle("article", () => need().article.show());
// Typing can still be on its way when you switch projects, so it says which one it belongs to.
handle("saveArticle", (dir: string, text: string, base: string) => {
  if (dir === need().dir) return need().saveArticle(text, base);
  if (!recent.some((r) => r.dir === dir)) throw new Error("That project isn't open");
  return new Article(dir, () => {}).save(text, base);
});
handle("addToArticle", (md: string) => { need().writeArticle("", md, "you"); });
handle("settleArticle", (ids: string[]) => need().article.settle(ids));
handle("articleParts", () => need().articleParts());
handle("articlePrints", (refs: string[], print: PlotTheme) => need().articlePrints(refs, print));
handle("articleTex", (print: PlotTheme) => need().articleTex(print));
handle("star", (key: string, on: boolean) => need().star(key, on));
handle("projectOutline", (dir: string) => Project.outline(dir));
handle("library", (): Shelf[] => recent.map(({ name, dir, color = 0 }) => {
  const { threads, data } = Project.outline(dir);
  return { name, dir, color, threads: threads.length, data: data.map((d) => d.name.split("/").pop()!), cover: Project.cover(dir) };
}));
handle("forgetProject", (dir: string) => { recent = recent.filter((r) => r.dir !== dir); saveRecent(); need().push(); });
handle("newProject", (name: string) => {
  const clean = name.trim().replace(/[/\\:]/g, "-");
  if (!clean) return { error: "Give the project a name." };
  const dir = path.join(app.getPath("documents"), "Lathe", clean);
  if (existsSync(dir)) return { error: `There is already a project called ${clean}.` };
  if (!canLeaveProject()) return { error: "Project creation canceled." };
  mkdirSync(dir, { recursive: true });
  open(dir);
  return {};
});
/** Data files are copied into the project; database files are connected where they are. A zip is opened and its data copied. */
handle("addFiles", async (paths?: string[]) => {
  if (!paths) {
    const pick = await dialog.showOpenDialog(win!, { properties: ["openFile", "multiSelections"], message: "Add data to this project",
      filters: [{ name: "Data and databases", extensions: ["csv", "tsv", "parquet", "json", "xlsx", "xls", "txt", "duckdb", "db", "sqlite", "sqlite3", "zip"] }] });
    if (pick.canceled) return { added: [], databases: [], notes: [], from: [] };
    paths = pick.filePaths;
  }
  const p = need(), added: string[] = [], databases: string[] = [], notes: string[] = [], from: Attached[] = [];
  const connect = async (file: string) => { if (!(await p.addDb({ name: "", kind: /\.(sqlite3?|db)$/i.test(file) ? "sqlite" : "duckdb", path: file })).error) { databases.push(path.basename(file)); return true; } };
  for (const file of paths) {
    if (/\.zip$/i.test(file)) {
      try {
        const { files, left, problems } = await p.unpack(file, IN_ZIP);
        for (const f of files) if (DB_FILE.test(f)) await connect(path.join(p.dir, "data", f)); else added.push(`data/${f}`);
        if (files.length) from.push({ name: path.basename(file), files: files.map((f) => `data/${f}`) });
        notes.push(...problems);
        const kinds = Object.keys(left).filter(Boolean).map((k) => `.${k}`);
        if (!files.length && !problems.length) notes.push(`${path.basename(file)} has no data Lathe can read${kinds.length ? `, only ${kinds.join(", ")} files` : ""}`);
      } catch (e) { notes.push((e as Error).message); }
      continue;
    }
    if (DB_FILE.test(file)) { if (await connect(file)) from.push({ name: path.basename(file), files: [] }); continue; }
    if (!DATA_FILE.test(file)) continue;
    // Copies go in data/, kept apart from what threads make. Lathe never writes to them again.
    if (path.resolve(file).startsWith(path.resolve(p.dir) + path.sep)) { from.push({ name: path.basename(file), files: [path.relative(p.dir, file).split(path.sep).join("/")] }); continue; } // already in the project
    const into = path.join(p.dir, "data");
    mkdirSync(into, { recursive: true });
    let dest = path.join(into, path.basename(file));
    for (let i = 2; existsSync(dest); i++) dest = path.join(into, path.basename(file).replace(/(\.[^.]+)$/, `-${i}$1`));
    copyFileSync(file, dest);
    added.push(`data/${path.basename(dest)}`);
    from.push({ name: path.basename(file), files: [`data/${path.basename(dest)}`] });
  }
  p.refreshFiles();
  return { added, databases, notes, from };
});

handle("openNotebook", async (file?: string) => {
  if (!file) {
    const pick = await dialog.showOpenDialog(win!, { properties: ["openFile"], message: "Open a notebook as a new thread",
      filters: [{ name: "Notebooks and notes", extensions: ["Rmd", "qmd", "ipynb", "md"] }] });
    if (pick.canceled) return {};
    file = pick.filePaths[0];
  }
  if (!NOTEBOOK.test(file)) return { error: "Lathe opens .Rmd, .qmd, .ipynb and .md files." };
  return need().openNotebook(file);
});
handle("saveTable", (name: string) => need().saveTable(name));
handle("interpreters", (lang: "r" | "python") => need().interpreters(lang));
handle("setupRuntime", (lang: "python" | "r") => need().setupRuntime(lang));
handle("setEnv", (lang: "r" | "python", choice: any) => need().setEnv(lang, choice));
handle("packages", (lang: "r" | "python") => need().packages(lang));
handle("install", (lang: "r" | "python", names: string[]) => need().install(lang, names));
handle("cacheSizes", () => cacheSizes());
handle("clearCache", (lang: "r" | "python") => clearCache(lang));
handle("uninstall", (lang: "r" | "python", name: string) => need().uninstall(lang, name));
handle("addDb", (c: NewConnection) => need().addDb(c));
handle("testDb", (c: NewConnection) => need().testDb(c));
handle("dbName", (c: NewConnection) => need().nameFor(c));
handle("removeDb", (id: string) => need().removeDb(id));
handle("refreshDb", (id: string) => need().refreshDb(id));
handle("peekDb", (id: string, schema: string, table: string) => need().peekDb(id, schema, table));
handle("pickDbFile", async () => {
  const pick = await dialog.showOpenDialog(win!, { properties: ["openFile"], message: "Choose a database file",
    filters: [{ name: "Databases", extensions: ["duckdb", "ddb", "db", "sqlite", "sqlite3"] }, { name: "All files", extensions: ["*"] }] });
  return pick.canceled ? null : pick.filePaths[0] ?? null;
});

if (process.env.LATHE_USER_DATA) app.setPath("userData", process.env.LATHE_USER_DATA); // tests keep their settings apart

// Keep automated windows out of the user's workspace, including the macOS Dock.
const hiddenTest = !!process.env.LATHE_USER_DATA && process.env.LATHE_HIDDEN === "1";
if (hiddenTest && IS_MAC) app.setActivationPolicy("prohibited");
// Nobody sees the usual error dialog of a hidden window, and it would block the app: say what happened and stop.
if (hiddenTest) process.on("uncaughtException", (e) => { console.error("MAIN PROCESS ERROR", e); app.exit(1); });

app.whenReady().then(() => {
  usePathFromShell();
  useCachedUv();
  findClaude();
  settings = { ...DEFAULTS, ...readJson(userFile("settings.json"), {}) };
  recent = readJson(userFile("recent.json"), [] as Workspace["recent"]).filter((r) => existsSync(r.dir));
  nativeTheme.themeSource = settings.appearance;
  updates.watchUpdates((u) => win?.webContents.send("update", u));
  win = new BrowserWindow({
    show: !hiddenTest,
    width: 1440, height: 900, minWidth: 980, minHeight: 640,
    ...(IS_MAC
      ? { titleBarStyle: "hiddenInset" as const, trafficLightPosition: { x: 14, y: 13 } }
      : { titleBarStyle: "hidden" as const, titleBarOverlay: overlay() }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#0e0f11" : "#f3f3ef",
    webPreferences: { backgroundThrottling: !hiddenTest, preload: path.join(root, "dist-electron", "preload.cjs"), plugins: true }, // plugins: the built-in PDF viewer, for the paper preview
  });
  // Stop with the window: R or Python may still be starting, and would report to a window that is gone.
  win.on("closed", () => { win = null; project?.dispose(); });
  open(process.env.LATHE_PROJECT ? demoProject() : recent[0]?.dir ?? demoProject());
  win.loadFile(path.join(root, "dist", "index.html"));
});

app.on("window-all-closed", () => app.quit());
