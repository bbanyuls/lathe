// Shapes shared by the main process and the window.
import type { Risk } from "./risk";
import type { Source } from "./trace";

export type StepLang = "r" | "python" | "sql";

export type Table = {
  name: string;
  rows: number;
  cols: number;
  columns: { name: string; type: string }[];
  owner: "r" | "python";
  version: number;
  madeBy?: string; // step id
  of?: number; // it holds only the first rows of this many: a LIMIT cut it
};

export type Step = {
  id: string;
  n: number;
  lang: StepLang;
  title: string;
  code: string;
  saveAs?: string;
  by: "ai" | "you";
  status: "ready" | "proposed" | "running" | "done" | "error" | "skipped";
  stdout: string;
  error: string | null;
  plots: string[];
  made: { name: string; rows: number; cols: number; diff: Diff | null; of?: number }[];
  uses: string[];
  cut?: { name: string; rows: number; of: number }[]; // tables it used that hold only part of their data
  ms: number;
  kept: boolean;
  edited?: boolean; // you changed its code after it first ran
  typed?: boolean; // you wrote it in the thread, so it reads as your message
  show?: boolean; // the AI said whether its output is part of the answer or only working
  risks?: Risk[]; // what its code could do beyond analysis, while it waits for you
  install?: "python" | "r"; // installs packages into the project's environment: it runs there, not in the kernel, and is never kept for reruns
  tries?: { code: string; error: string }[]; // code that failed before the AI corrected it
  models?: Model[]; // logged with log_model() during the step
  blocks?: Block[]; // the same output as `stdout`, in order, with tables and statistical results told apart from text
  read?: Record<string, number>; // version of each table the step read when it last ran
};

/** The first rows of a table a step printed. */
export type View = { header: string[]; rows: string[][]; total: number; cols: number };
/** A fitted model or a test a step printed: its estimates and what else a reader looks for. */
export type Stats = {
  title: string; about?: string; note?: string;
  coefs?: (Coef & { stat?: number | null })[]; stat?: "t" | "z";
  facts: { label: string; value: number | number[] }[];
};
/** One piece of a step's output. `text`: how it was printed. */
export type Block = { kind: "text"; text: string } | { kind: "table"; text: string; table: View } | { kind: "stats"; text: string; stats: Stats };

/** A fitted model a step logged with log_model(), so models can be compared across steps. */
export type Coef = { term: string; est: number | null; se?: number | null; lo: number | null; hi: number | null; p?: number | null };
/** Fitted values and residuals, at most 1500 of each; `test` when they come from held-out data rather than the fit. */
export type Residuals = { fitted: (number | null)[]; resid: (number | null)[]; test: boolean };
export type Model = {
  name: string; lang: "r" | "python"; task: string; target: string;
  metrics: Record<string, number>; params: Record<string, string | number | boolean | null>; n: number | null; step?: string;
  coefs?: Coef[] | null; resid?: Residuals | null; k?: number | null; // k: parameters estimated
  robust?: string | null; // the kind of robust standard errors, e.g. "HC3", when it has them
};

/** What a logged model is made of, from the kernel that fitted it: enough to plan other versions of it. */
export type Design = { columns: string[]; terms: string[]; formula: boolean; n: number; influential: number; own: string; errors: string[] };
/** One term's estimate in one version of a model. `without`: controls left out; `calm`: fitted without the most influential rows. */
export type Version = { without: string[]; calm: boolean; errors: string; est: number; lo: number; hi: number; p: number; n: number };
/** The same model fitted every other way a careful reader might try. `tied`: terms always kept, because they share a variable with this one. */
export type Holds = { term: string; tied: string[]; controls: string[]; n: number; influential: number; own: string; errors: string[]; versions: Version[]; failed: number; every: boolean };

/** A table summary the AI read with look_at_table, and how many items the thread had then. */
export type Look = { name: string; text: string; at: number };

export type Diff = { cols_before?: number; rows_before: number; rows_after: number; added_columns: string[]; removed_columns: string[] } | null;

/** A note's `made` is what Lathe itself wrote in it, such as a check's result: numbers from there count as traced. */
export type Item = { kind: "search"; text: string } | { kind: "you"; text: string; provider?: "codex"; at?: string; pictures?: string[]; files?: Attached[] } | { kind: "say"; text: string } | { kind: "note"; id: string; text: string; made?: string } | { kind: "step"; id: string } | { kind: "learned"; id: string } | { kind: "wrote"; id: string; to?: "dashboard" } | { kind: "read"; id: string; url: string } | { kind: "error"; text: string }; // learned: the AI noted a fact. read: it read a web page

/** A message written while the AI was working. It goes next, in order. */
export type Queued = { id: string; text: string; pictures?: string[]; files?: Attached[] };
/** Something you added with a message, and the project files it became. A database has none: it is connected. */
export type Attached = { name: string; files: string[] };
/** What the AI is writing right now: the answer so far, or the title of the step it is preparing. `at` is where in the thread it will go. */
export type Live = { thread: string; at: number; text: string; doing: string };

export type Appearance = "system" | "light" | "dark";
export type Settings = {
  model: string;
  efforts?: Record<string, string>;
  ask: "talk" | "always" | "risky" | "never"; // what the AI may do on its own; see Permissions.tsx
  shareRows: boolean;
  notify: boolean; // say so when an answer is ready and Lathe is not in front
  shareWholeTables: false;
  appearance: Appearance;
  darkTheme: string;
  lightTheme: string;
  accent: string; // "theme" or an accent name
  fontSize: number;
  density: "compact" | "cozy";
  codeFont: string;
  plotStyle: "theme" | "white";
  plotColors: "lathe" | "safe" | "greys";
  plotGrid: boolean;
};

/** Colours the R and Python plots use, so plots sit in the theme instead of on white paper. */
export type PlotTheme = { bg: string; fg: string; fg2: string; line: string; grid: string; cycle: string[]; format?: "png" | "pdf" };

/* ---------- the project around the thread ---------- */

export type ThreadMeta = {
  id: string;
  title: string;
  titleSet?: boolean;
  created: number;
  updated: number;
  steps: number;
  live?: boolean; // its R and Python are running
  status?: "idle" | "working" | "waiting";
  note?: string; // what it waits for, is doing, or answered while you were elsewhere
  unseen?: boolean; // it finished while you were in another thread
};

export type DbKind = "duckdb" | "sqlite" | "postgres" | "mysql";
export type DbTable = { schema: string; name: string; rows: number | null; columns: { name: string; type: string }[] };
export type Connection = {
  id: string;
  name: string; // what SQL calls it: FROM name.table
  kind: DbKind;
  label: string; // file name or user@host/db
  status: "connecting" | "ok" | "error";
  error?: string;
  tables: DbTable[];
};
export type NewConnection = { name: string; kind: DbKind; path?: string; host?: string; port?: string; database?: string; user?: string; password?: string };

/** A plot to show small. `dark`: it was drawn on a dark background. */
export type Cover = { file: string; dark: boolean };
/** A project as a folder in the library: `color` is which of the folder colours it keeps. */
export type Shelf = { name: string; dir: string; color: number; threads: number; data: string[]; cover?: Cover };

/** Something lasting about a project that its files don't say, kept for every thread. */
export type Fact = { id: string; text: string; by: "you" | "ai"; at: number };

/** A change to the article: the text it replaced, empty when it was added at the end, and the text now there. */
export type ArticleEdit = { id: string; by: "you" | "ai"; old: string; text: string };
/** The project's article.md, and the AI's changes to it you haven't kept or undone yet. */
export type Article = { dir: string; text: string; edits: ArticleEdit[] };
/** A result an article can show. */
export type ArticleSource = Source & { step: string; thread: string; from: string };
export type ArticlePart = { ref: string; title: string; n: number; step: string; thread: string; from: string; file?: string; dark?: boolean; block?: Exclude<Block, { kind: "text" }> };

/** One figure of the open project. `key` names it across reruns, which give the file a new name. */
export type Figure = { key: string; file: string; step: string; n: number; title: string; thread: string; from: string };

/** What a project that isn't open holds, read from disk. */
export type Outline = { threads: ThreadMeta[]; data: { name: string; kind: "file" | "database"; size?: number }[] };

/** A thread's table kept as project data, in data/derived/, with where it came from. */
export type SavedTable = { name: string; file: string; thread: string; step: string; stepId: string; rows: number; cols: number; columns: string[]; saved: number };

/** One thread at a glance, for the project's home page. Read from disk, so closed threads cost nothing. */
export type ThreadSummary = {
  id: string; title: string; updated: number; steps: number; errors: number;
  outline: { title: string; lang: StepLang; status: Step["status"] }[]; // the first few steps
  question?: string; answer?: string; // the first question asked, and the AI's last answer
  plot?: string; // the newest plot
  dark?: boolean; // it was drawn on a dark background
  output?: Pick<Table, "name" | "rows" | "cols">;
  models: { name: string; target: string; lang: "r" | "python"; metric?: [string, number]; problems: number; checked: boolean }[];
  paper?: { pdf: string; built: number };
};

/* ---------------- environments ---------------- */

/** Where each language's packages come from. Python: a uv project (pyproject.toml + uv.lock + .venv) or a Python on this Mac. R: a library in the project, or the shared one. */
export type EnvConfig = {
  python: { mode: "uv"; version: string } | { mode: "system"; path: string };
  r: { mode: "project" | "shared"; path: string }; // path: the Rscript to use
};
export type Interpreter = { version: string; path: string | null; installed: boolean; source: string };
export type Pkg = { name: string; version: string; direct: boolean }; // direct: asked for by this project, not pulled in by another package
export type EnvJob = { lang: "r" | "python"; title: string; status: "running" | "done" | "failed"; log: string[]; started: number };
export type EnvState = {
  config: EnvConfig;
  job: EnvJob | null;
  python: { path: string; version: string; ok: boolean; error?: string };
  r: { path: string; version: string; ok: boolean; error?: string };
};
export type Voice = { state: "off" | "setup" | "ready" | "error"; detail?: string; model: string };

/** Tokens one answer took. read: sent to the AI and paid in full. again: read again from what it kept, at about a tenth. */
export type Spent = { read: number; again: number; wrote: number };
export type Used = Spent & { at: number; project: string; thread: string; model: string };
export type PlanWindow = { name: string; percent: number; resets?: string };
export type UsageReport = { plan: PlanWindow[] | null; used: Used[] };
export type ClaudeState = { installed: boolean; signedIn: boolean; plan?: string };

/** warn: why it isn't ticked for you. */
export type Change = { path: string; kind: "new" | "changed" | "deleted" | "conflict"; size: number; warn?: "data" | "secret" | "big" };
export type Commit = { id: string; text: string; by: string; at: number };
export type Repo = {
  git: boolean; gh: { status: "missing" | "out" | "ok"; login?: string };
  started: boolean; inside?: string; // inside: the folder belongs to another repository
  branch?: string; remote?: string; name?: string; private?: boolean; offline?: boolean;
  ahead: number; behind: number; changes: Change[]; log: Commit[];
};

/** off: run from source. failed: the last look didn't get an answer. */
export type Update = { status: "off" | "none" | "available" | "downloading" | "ready"; version: string; next?: string; percent?: number; checked?: number; failed?: boolean };

export type Workspace = {
  threads: ThreadMeta[];
  active: string;
  connections: Connection[];
  saved: SavedTable[];
  facts: Fact[]; // what the analyst knows about the project
  article: boolean; // whether there is an article.md
  board: Pin[]; // the dashboard
  templates: string[];
  stars: string[]; // keys of the figures you starred
  env: EnvState;
  recent: { name: string; dir: string; opened: number; threads?: number; color?: number }[]; // threads: how many, for projects that aren't open
};

export type State = {
  project: { name: string; dir: string; files: { name: string; size: number }[] };
  items: Item[];
  steps: Record<string, Step>;
  queue: Queued[];
  looks?: Look[];
  tables: Record<string, Table>;
  kernels: Record<"r" | "python", { status: string; version: string; packages: string[]; parquet?: boolean; missing?: string[]; problem?: string | null }>;
  agent: { status: "idle" | "working"; account: string; error: string | null; turns: number; fixing?: string; loading?: boolean; since?: number }; // since: when it started. fixing: the step you asked it to correct. loading: running the kept steps again first, after reopening
  settings: Settings;
  check: { status: "idle" | "running" | "same" | "different" | "failed"; detail: string };
  paper: Paper;
  restored: { saved: string } | null;
  workspace: Workspace;
};

/** The thread written up as a LaTeX paper. tex and pdf are absolute paths once built. */
export type Paper = { status: "idle" | "building" | "done" | "failed"; detail: string; tex?: string; pdf?: string; built?: number; key?: string };

/** A summary of each column, for the table's Columns view. */
export type ColumnProfile = {
  name: string; type: string; missing: number; distinct: number | null;
  kind: "num" | "time" | "cat" | "other";
  min?: number | string; max?: number | string; mean?: number; sd?: number; median?: number; q1?: number; q3?: number;
  hist?: number[]; // counts in equal-width bins from min to max
  top?: [string, number][]; // most common values
};
export type Profile = { rows: number; columns: ColumnProfile[] } | { error: string };

export type Grid = { header: string[]; types?: string[]; rows: string[][]; total?: number | null } | { error: string };

/** A chart of a whole table, file or database table, worked out from every row. */
export type ChartColumn = { name: string; kind: "number" | "year" | "date" | "text"; distinct: number; text: boolean; id: boolean; groups: boolean; wide: boolean };
export type ChartSpec = { kind: "scatter" | "hist" | "groups" | "trend"; x: string; y?: string; agg?: "avg" | "median" | "sum"; logX?: boolean; logY?: boolean };
type Spot = { name: string; n: number; value: number; lo: number | null; hi: number | null };
/** Somewhere rows come from. */
export type Place = { kind: "table"; name: string } | { kind: "file"; name: string } | { kind: "db"; conn: string; schema: string; table: string };
export type ChartStyle = { title: string; color: string; grid: boolean };
/** A chart on the project's dashboard. fields: the columns its source had, to know which filters reach it. thread: where its table lives. */
export type Pin = ChartStyle & { id: string; source: Place; spec: ChartSpec; fields: string[]; thread?: string };
export type ChartData = {
  n: number; // rows used
  bins?: number[]; start?: number; width?: number; q1?: number; median?: number; q3?: number; mean?: number; lo?: number; hi?: number; // lo, hi: the range, or the interval of r
  points?: [number, number, string | null, number][]; name?: string | null; r?: number | null; rank?: number | null; repeats?: boolean;
  groups?: Spot[]; count?: number; share?: number;
  line?: (Spot & { at: number })[]; unit?: string;
};
export type Chart = { columns: ChartColumn[]; total: number | null; spec: ChartSpec | null; data: ChartData | null } | { error: string };

/** What code tried in the scratchpad gave. */
export type Trial = { ok: boolean; stdout: string; error: string | null; plots: string[]; ms: number; blocks: Block[]; grid?: Grid }; // grid: the last table it showed, with up to 200 rows

/** What came of adding files. notes: what went wrong, in words. from: what each thing you added became. */
export type Added = { added: string[]; databases: string[]; notes: string[]; from: Attached[] };
export type Api = {
  state(): Promise<State>;
  onState(cb: (s: State) => void): () => void;
  onLive(cb: (l: Live) => void): () => void;
  codexModels(): Promise<import("./providers").CodexModel[]>;
  effortLevels(model: string): Promise<string[] | null>;
  claude(): Promise<ClaudeState>;
  signIn(): Promise<void>; // in a terminal
  usage(): Promise<UsageReport>;
  readInBrowser(url: string): Promise<string>;
  openLink(url: string): Promise<void>;
  update(): Promise<Update>;
  onUpdate(cb: (u: Update) => void): () => void;
  updateLook(): Promise<Update>;
  updateDownload(): Promise<void>;
  updateRestart(): Promise<void>;
  updateNotes(): Promise<void>;
  git(look: boolean): Promise<Repo>;
  gitDiff(file: string): Promise<string>;
  gitStart(): Promise<void>;
  gitCommit(files: string[], text: string): Promise<void>;
  gitPush(): Promise<void>;
  gitPull(): Promise<void>;
  gitPublish(name: string): Promise<void>; // always private
  gitHubSignIn(): Promise<void>; // in a terminal
  askAgain(n: number, text: string): Promise<void>; // the question at n, in other words, in a new thread with what came before it
  articleSources(): Promise<ArticleSource[]>; // every number the project's steps produced
  ask(text: string, pictures?: string[], files?: Attached[]): Promise<void>; // while the AI works, the message waits its turn
  keepPicture(data: Uint8Array, kind: "png" | "jpg"): Promise<string>; // where it is
  moveQueued(id: string, direction: -1 | 1): Promise<void>;
  unqueue(id: string, undoable?: boolean): Promise<boolean>;
  restoreQueued(id: string): Promise<boolean>;
  sendNow(id: string): Promise<void>; // stops what the AI is doing and sends this one
  stop(): Promise<void>;
  decide(id: string, choice: "run" | "allow" | "skip" | "change", text?: string): Promise<void>;
  runCode(lang: StepLang, code: string, saveAs?: string, title?: string): Promise<void>;
  tryCode(lang: StepLang, code: string): Promise<Trial>; // run it and put everything back: no step, no changed tables
  fix(id: string): Promise<void>; // the AI corrects a failed step, in place
  rerun(id: string, code?: string): Promise<void>; // code: run this instead, and keep it
  holds(step: string, index: number, term: string): Promise<Holds | { error: string; gone?: boolean }>; // gone: the model isn't in memory, run its step again
  exportFigure(file: string, title: string, print?: PlotTheme): Promise<string>; // exports go to the project's exports/ folder and return the file
  saveResult(title: string, kind: "csv" | "png", data: string): Promise<string>; // png in base64
  exportTable(name: string): Promise<{ file?: string; error?: string }>;
  tableTex(name: string): Promise<string>;
  modelsTex(show?: "fit" | "se" | "ci"): Promise<string>;
  printFigures(print: PlotTheme): Promise<Record<string, string>>; // each kept figure drawn again for print
  exportReport(html: string, kind: "html" | "pdf", title: string): Promise<string>;
  settings(patch: Partial<Settings>): Promise<void>;
  sample(name: string): Promise<Grid>;
  /** `source`: how SQL names it. Without a spec, it finds out what the columns are and picks a chart. */
  chart(source: string, spec?: ChartSpec, columns?: ChartColumn[]): Promise<Chart>;
  script(): Promise<string>;
  paper(): Promise<string>;
  saveLatex(print?: PlotTheme): Promise<string>;
  rerunStale(): Promise<void>;
  runReady(): Promise<void>; // the steps of an opened notebook that haven't run, in order, until one fails
  addNote(at?: number, made?: string): Promise<string>; // a note, empty unless Lathe wrote it, at a place in the thread or at its end; returns its id
  editNote(id: string, text: string): Promise<void>; // an emptied note is removed
  openNotebook(file?: string): Promise<{ title?: string; steps?: number; left?: string[]; error?: string }>;
  profile(name: string): Promise<Profile>;
  buildPaper(print?: PlotTheme): Promise<void>;
  readPdf(file: string): Promise<Uint8Array>;
  titleBar(o: { color: string; symbolColor: string }): Promise<void>;
  saveScript(): Promise<string | null>;
  check(): Promise<void>;
  keep(id: string, kept: boolean): Promise<void>;
  restart(lang: "r" | "python"): Promise<void>;
  reveal(file: string): Promise<void>;
  rebuild(): Promise<void>;
  copyPlot(file: string): Promise<void>;
  plotTheme(p: PlotTheme): Promise<void>;
  // threads
  newThread(): Promise<void>;
  overview(): Promise<ThreadSummary[]>;
  library(): Promise<Shelf[]>;
  figures(): Promise<Figure[]>;
  messages(): Promise<{ thread: string; at: number; kind: string; text: string }[]>;
  pin(p: Omit<Pin, "id">): Promise<boolean>; // false: it was there already
  unpin(id: string): Promise<void>;
  template(text: string, save: boolean): Promise<void>;
  article(): Promise<Article>;
  onArticle(cb: (a: Article, edit?: ArticleEdit) => void): () => void; // changed from outside the page
  saveArticle(dir: string, text: string, base: string): Promise<{ again?: boolean; copy?: string }>;
  addToArticle(md: string): Promise<void>;
  settleArticle(ids: string[]): Promise<void>;
  articleParts(): Promise<ArticlePart[]>; // every result in the project, newest thread first
  articlePrints(refs: string[], print: PlotTheme): Promise<Record<string, string>>; // figures drawn on a dark background, drawn again for print
  articleTex(print: PlotTheme): Promise<string>;
  addFact(text: string): Promise<void>;
  editFact(id: string, text: string): Promise<void>;
  forgetFact(id: string): Promise<void>;
  star(key: string, on: boolean): Promise<void>;
  openThread(id: string): Promise<void>;
  renameThread(id: string, title: string): Promise<void>;
  deleteThread(id: string): Promise<void>;
  // projects
  openProject(dir?: string, startAt?: string): Promise<void>; // startAt: a thread id, or "new"
  projectOutline(dir: string): Promise<Outline>;
  forgetProject(dir: string): Promise<void>;
  newProject(name: string): Promise<{ error?: string }>;
  saveTable(name: string): Promise<{ file?: string; error?: string; updated?: boolean }>;
  addFiles(paths?: string[]): Promise<Added>;
  pathFor(file: File): string;
  // environments and packages
  interpreters(lang: "r" | "python"): Promise<Interpreter[]>;
  setupRuntime(lang: "python" | "r"): Promise<{ error?: string }>;
  setEnv(lang: "r" | "python", choice: EnvConfig["python"] | EnvConfig["r"]): Promise<{ error?: string }>;
  packages(lang: "r" | "python"): Promise<Pkg[] | { error: string }>;
  install(lang: "r" | "python", names: string[]): Promise<{ ok: boolean; error?: string }>;
  cacheSizes(): Promise<{ python: number | null; r: number }>; // bytes of the shared package copies
  clearCache(lang: "r" | "python"): Promise<{ ok: boolean; error?: string }>;
  uninstall(lang: "r" | "python", name: string): Promise<{ ok: boolean; error?: string }>;
  // voice
  voice(): Promise<Voice>;
  setupVoice(): Promise<Voice>;
  onVoice(cb: (v: Voice) => void): () => void;
  transcribe(pcm: Float32Array): Promise<{ text: string; language: string; ms: number } | { error: string }>;
  // databases
  addDb(c: NewConnection): Promise<{ error?: string }>;
  testDb(c: NewConnection): Promise<{ ok: boolean; error?: string; tables?: DbTable[]; name: string }>;
  dbName(c: NewConnection): Promise<string>;
  removeDb(id: string): Promise<void>;
  refreshDb(id: string): Promise<void>;
  peekDb(id: string, schema: string, table: string): Promise<Grid>;
  pickDbFile(): Promise<string | null>;
};
