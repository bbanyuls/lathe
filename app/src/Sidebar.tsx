import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Connection, Figure, Outline, State } from "./types";
import { Icon } from "./icons";
import { UpdateRow } from "./Updates";
import { Dot, Menu, ago, bytes, fileUrl, home, keys, lathe, num, toast, useLocal } from "./ui";

/** What a project has besides its threads, each a page of its own. */
export type Page = "home" | "dashboard" | "article";

export type SideActions = {
  openTable: (name: string) => void; openFile: (name: string) => void;
  projectNotes: () => void;
  openFigure: (f: Figure) => void; figure?: string; // the step open on the right
  openDb: (conn: string, schema: string, table: string) => void;
  addDb: () => void;
  newProject: () => void;
  env: (lang: "r" | "python") => void;
  settings: (section?: string) => void;
  page: Page | null; show: (p: Page | null) => void; // null: the open thread
  search: () => void; hide: () => void; flipMode: () => void;
};

const PARTS = ["Tables", "Plots", "Data", "Environment"] as const;
type PartName = (typeof PARTS)[number];

/** Which parts of a project the sidebar lists. */
function PartsMenu({ hidden, set }: { hidden: PartName[]; set: (h: PartName[]) => void }) {
  return <Menu align="right" button={(show, on) => <button className="icon-b" title="Choose what the sidebar shows" aria-haspopup="menu" aria-expanded={on} onClick={show}><Icon.more /></button>}>{() => <>
    <div className="m-t">Show in each project</div>
    {PARTS.map((p) => { const on = !hidden.includes(p); return <button key={p} className="m-i pick" role="menuitemcheckbox" aria-checked={on} onClick={() => set(on ? [...hidden, p] : hidden.filter((x) => x !== p))}>{p}{on && <Icon.check />}</button>; })}
  </>}</Menu>;
}

export function Sidebar({ s, a }: { s: State; a: SideActions }) {
  const [hidden, setHidden] = useLocal<PartName[]>("lathe.side.hidden", []);
  const blank = isBlank(s);
  return (
    <aside className="side">
      <div className="side-top">
        <button className="lathe-brand" title={keys(a.page === "home" ? "Back to thread  ⌘⇧H" : "Project overview  ⌘⇧H")} aria-label={a.page === "home" ? "Lathe — back to thread" : "Lathe — project overview"} onClick={() => a.show(a.page === "home" ? null : "home")}>
          <img alt="" src={new URL("./lathe.png", import.meta.url).href} />
        </button>
        <span className="grow" />
        <button className="icon-b" title={keys("Search or run a command  ⌘K")} aria-label="Search or run a command" onClick={a.search}><Icon.search /></button>
        <button className={`icon-b ${blank && !a.page ? "on" : ""}`} title={keys("New thread  ⌘N")} aria-label="New thread" onClick={() => { a.show(null); if (!blank) void lathe.newThread(); }}><Icon.compose /></button>
        <button className="icon-b" title={keys("Sidebar  ⌘B")} onClick={a.hide}><Icon.sidebar /></button>
      </div>
      <div className="side-scroll">
        <Inbox s={s} a={a} />
        <div className="sec">
          <span className="sec-t">Projects</span>
          <span className="sec-b">
            <PartsMenu hidden={hidden} set={setHidden} />
            <button className="icon-b" title={keys("Open a folder as a project  ⌘O")} onClick={() => lathe.openProject()}><Icon.folder /></button>
            <button className="icon-b" title={keys("New project  ⌘⇧N")} onClick={a.newProject}><Icon.plus /></button>
          </span>
        </div>
        <Projects s={s} a={a} shows={(p) => !hidden.includes(p)} />
      </div>
      <UpdateRow s={s} />
      <div className="side-foot">
        <div className="side-set">
          <button className="icon-b" title={keys("Settings  ⌘,")} aria-label="Settings" onClick={() => a.settings()}><Icon.gear /></button>
          <button className="icon-b" title="Usage: what is left of your plan" aria-label="Usage" onClick={() => a.settings("usage")}><Icon.models /></button>
          <button className="icon-b" title={keys("Switch light and dark  ⌘⇧L")} aria-label="Switch light and dark" onClick={a.flipMode}>{document.documentElement.dataset.mode === "dark" ? <Icon.sun /> : <Icon.moon />}</button>
          <span className="grow" />
          {!hidden.includes("Environment") && <Environment s={s} a={a} />}
        </div>
      </div>
    </aside>
  );
}

/** A named part of a project, such as its data. Folds, and remembers it for that project. */
function Part({ id, name, extra, children }: { id: string; name: string; extra?: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useLocal(`lathe.part.${id}`, true);
  return <>
    <div className="part">
      <button className="sec-t" onClick={() => setOpen(!open)} aria-expanded={open}>{name}<Icon.chev className={`fold ${open ? "open" : ""}`} /></button>
      {extra}
    </div>
    {open && children}
  </>;
}

/** The open project's files, saved tables and databases. Every thread in it can use them; no other project can. */
function Data({ s, a }: { s: State; a: SideActions }) {
  const ws = s.workspace;
  return <Part id={`data.${s.project.dir}`} name="Data" extra={<button className="icon-b" title={`Add data files or a database file to ${s.project.name}`} onClick={async () => {
    const r = await lathe.addFiles();
    if (r.added.length || r.databases.length) toast(`Added ${[...r.added, ...r.databases].join(", ")}`);
  }}><Icon.upload /></button>}>
    {s.project.files.length === 0 && ws.connections.length === 0 && <div className="item t-sub hint">Drop CSV, Parquet or database files here</div>}
    {s.project.files.filter((f) => !f.name.startsWith("data/derived/")).map((f) => (
      <button className="item t-sub" key={f.name} title={`Look at ${f.name}`} onClick={() => a.openFile(f.name)}><Icon.file /><span className="ell">{f.name.replace(/^data\//, "")}</span><span className="meta">{bytes(f.size)}</span></button>
    ))}
    <Saved s={s} />
    {ws.facts.length > 0 && <button className="item t-sub notes-i" onClick={a.projectNotes}><Icon.doc />Project notes<span className="meta">{ws.facts.length}</span></button>}
    {ws.connections.map((c) => <Database key={c.id} c={c} a={a} />)}
    <button className="item t-sub add" onClick={a.addDb}><Icon.plus /><span className="ell">Connect a database</span></button>
  </Part>;
}

/** Every figure in the project by title, starred ones first. Resting on one shows it; a click opens it beside the thread that drew it. */
function Plots({ s, a }: { s: State; a: SideActions }) {
  const ws = s.workspace;
  const [all, setAll] = useState(false);
  const [list, setList] = useState<Figure[]>([]);
  const [peek, setPeek] = useState<{ f: Figure; row: DOMRect } | null>(null);
  const timer = useRef(0), last = useRef(0); // when a preview last closed: moving on to the next title shows it at once
  const stamp = JSON.stringify([s.project.dir, ws.threads.map((t) => [t.id, t.title, t.steps]), Object.values(s.steps).map((x) => x.plots)]);
  useEffect(() => { let on = true; void lathe.figures().then((l) => on && setList(l)); return () => { on = false; }; }, [stamp]);
  useEffect(() => {
    const dismiss = () => { clearTimeout(timer.current); setPeek(null); };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && peek) { e.stopImmediatePropagation(); dismiss(); }
    };
    window.addEventListener("keydown", escape, true);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [peek]);
  if (!list.length) return null;
  const starred = (f: Figure) => ws.stars.includes(f.key);
  const order = [...list.filter(starred), ...list.filter((f) => !starred(f))];
  const show = (f: Figure, el: HTMLElement) => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPeek({ f, row: el.getBoundingClientRect() }), Date.now() - last.current < 300 ? 0 : 180);
  };
  const hide = () => { clearTimeout(timer.current); if (peek) last.current = Date.now(); setPeek(null); };
  return <Part id={`plots.${s.project.dir}`} name="Plots">
    {(all ? order : order.slice(0, 6)).map((f) => (
      <div key={f.key} className={`item t-sub fig ${a.figure === f.step && f.thread === ws.active ? "on" : ""}`} onPointerEnter={(e) => e.pointerType === "mouse" && show(f, e.currentTarget)} onPointerLeave={hide}>
        <button className="fig-open" onClick={() => { hide(); a.openFigure(f); }} onFocus={(e) => e.target.matches(":focus-visible") && show(f, e.currentTarget.parentElement!)} onBlur={hide} aria-label={`Open ${f.title}`}><Icon.plot /><span className="ell">{f.title}</span></button>
        <button className={`fig-star ${starred(f) ? "on" : ""}`} aria-pressed={starred(f)} title={starred(f) ? "Remove the star" : "Star it, to keep it first"} aria-label={`Star ${f.title}`} onClick={() => void lathe.star(f.key, !starred(f))}><Icon.star /></button>
      </div>))}
    {order.length > 6 && <button className="item t-sub more" onClick={() => setAll(!all)}>{all ? "Show fewer" : `${order.length - 6} more`}</button>}
    {peek && createPortal(<div className="fig-peek" style={{ left: peek.row.right + 12, top: Math.max(52, Math.min(peek.row.top - 60, innerHeight - 320)) }}>
      <img src={fileUrl(peek.f.file)} alt="" /><div><b className="ell">{peek.f.title}</b><small className="ell">{peek.f.thread === ws.active ? "This thread" : peek.f.from} · step {peek.f.n}</small></div>
    </div>, document.body)}
  </Part>;
}

/** The open project's Python and R, on one line while both are well. */
function Environment({ s, a }: { s: State; a: SideActions }) {
  const ws = s.workspace;
  return <div className="kernels">
    {(["python", "r"] as const).map((l) => {
      const k = s.kernels[l], c = ws.env.config;
      const where = l === "python" ? (c.python.mode === "uv" ? "uv" : "system") : c.r.mode === "project" ? "project library" : "shared";
      return (
        <button className={`item kernel ${k.problem || k.status === "stopped" ? "" : "well"}`} key={l} onClick={() => a.env(l)} title={`${l === "r" ? "R" : "Python"} ${k.version ?? ""}: its packages and where they come from (${where})`}>
          <Dot status={k.problem ? "error" : k.status} />{l === "r" ? "R" : "Python"}
          <span className="meta">{k.problem ? k.missing?.length ? "needs packages" : "not found" : k.status === "idle" ? where : k.status}</span>
        </button>
      );
    })}
    {ws.env.job?.status === "running" && <button className="item t-sub job-i" onClick={() => a.env(ws.env.job!.lang)}><span className="spin" /><span className="ell">{ws.env.job.title}</span></button>}
  </div>;
}

const FEW = 3;
/** The open thread's newest tables, under the thread that made them. The rest, and working ones such as `g` or `df`, are one click away. */
function Tables({ s, a }: { s: State; a: SideActions }) {
  const [all, setAll] = useState(false);
  const ws = s.workspace, tables = Object.values(s.tables), named = tables.filter((t) => t.name.length > 2);
  const few = (named.length ? named : tables).slice(-FEW), more = tables.length - few.length;
  return <>
    {(all ? tables : few).map((t) => {
      const kept = ws.saved.find((x) => x.name === t.name && x.thread === ws.active);
      return (
        <div className="item tbl-i" key={t.name} onClick={() => a.openTable(t.name)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) a.openTable(t.name); }} role="button" tabIndex={0}>
          <span className="ell mono">{t.name}</span>
          {kept && <span className="kept" title={`Saved to the project as ${kept.file}`}><Icon.keep /></span>}
          <span className="meta">{num(t.rows)} × {t.cols}</span>
          <button className="row-x" title={kept ? "Save again to the project" : "Save to the project, so every thread can use it"} onClick={(e) => { e.stopPropagation(); void saveTable(t.name); }}><Icon.keep /></button>
        </div>
      );
    })}
    {more > 0 && <button className="item t-sub more" onClick={() => setAll(!all)}>{all ? "Show fewer" : `${more} more table${more > 1 ? "s" : ""}`}</button>}
  </>;
}

export async function saveTable(name: string) {
  const r = await lathe.saveTable(name);
  toast(r.error ?? `${r.updated ? "Updated" : "Saved"} ${r.file}. Every thread in this project can use it.`);
}

/** Tables threads saved to the project, with where each came from. Click one to go to the thread that made it. */
function Saved({ s }: { s: State }) {
  const ws = s.workspace;
  const files = new Map(s.project.files.map((f) => [f.name, f.size]));
  const list = ws.saved.filter((x) => files.has(x.file)).sort((a, b) => b.saved - a.saved);
  if (!list.length) return null;
  return (
    <>
      <div className="sub-h">Saved from threads</div>
      {list.map((x) => {
        const from = ws.threads.find((t) => t.id === x.thread);
        return (
          <button className="item t-sub saved-i" key={x.file} onClick={() => from && from.id !== ws.active && lathe.openThread(from.id)}
            title={`${x.file}\n${num(x.rows)} rows × ${x.cols} columns\nMade by “${x.step}” in “${from?.title ?? "a deleted thread"}”, ${ago(x.saved)} ago`}>
            <Icon.keep /><span className="ell mono">{x.file.split("/").pop()!.replace(/\.parquet$/, "")}</span>
            <span className="meta from">{from ? (from.id === ws.active ? "this thread" : from.title) : "deleted thread"}</span>
          </button>
        );
      })}
    </>
  );
}

/** Every project you have opened, in a fixed order, each with its own threads and data. Only the open project runs anything. */
function Projects({ s, a, shows }: { s: State; a: SideActions; shows: (p: PartName) => boolean }) {
  const ws = s.workspace;
  const [open, setOpen] = useLocal<Record<string, boolean>>("lathe.projects.open", {});
  const [outlines, setOutlines] = useState<Record<string, Outline>>({});
  const projects = [...ws.recent].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const isOpen = (dir: string) => open[dir] ?? dir === s.project.dir;
  const load = (dir: string) => lathe.projectOutline(dir).then((o) => setOutlines((t) => ({ ...t, [dir]: o })));
  // The project you switch to always unfolds, so the thread you're in is visible.
  useEffect(() => { if (open[s.project.dir] === false) setOpen({ ...open, [s.project.dir]: true }); }, [s.project.dir]);
  // What other projects hold is read from disk when they're shown, and again after switching project.
  useEffect(() => { for (const p of projects) if (p.dir !== s.project.dir && isOpen(p.dir)) void load(p.dir); }, [s.project.dir, ws.recent.length]);
  const toggle = (dir: string) => { const next = !isOpen(dir); setOpen({ ...open, [dir]: next }); if (next && dir !== s.project.dir) void load(dir); };
  return (
    <div className="tree">
      {projects.map((p) => {
        const here = p.dir === s.project.dir;
        const count = here ? ws.threads.filter((t) => t.steps > 0 || t.titleSet).length : p.threads ?? 0;
        return (
          <div key={p.dir} className={`proj ${here ? "here" : ""}`}>
            <div className="item proj-i" title={home(p.dir)}>
              <button className="proj-fold" aria-expanded={isOpen(p.dir)} title={`${isOpen(p.dir) ? "Hide" : "Show"} what is in ${p.name}`} onClick={() => toggle(p.dir)}>
                <Icon.chev className={`fold ${isOpen(p.dir) ? "open" : ""}`} />
              </button>
              <button className="proj-open" aria-current={here ? "true" : undefined} onClick={() => here ? a.show("home") : lathe.openProject(p.dir)}>
                {here ? <Icon.folderOpen /> : <Icon.folder />}<span className="ell">{p.name}</span>
              </button>
              <span className="meta">{count > 0 ? count : ""}</span>
              <button className="row-x" title={`New thread in ${p.name}`} onClick={(e) => { e.stopPropagation(); setOpen({ ...open, [p.dir]: true }); void (here ? lathe.newThread() : lathe.openProject(p.dir, "new")); }}><Icon.plus /></button>
              {!here && <button className="row-x" title="Remove from this list (the folder stays)" onClick={(e) => { e.stopPropagation(); void lathe.forgetProject(p.dir); }}><Icon.x /></button>}
            </div>
            {isOpen(p.dir) && (here ? <><Pages s={s} a={a} /><Threads s={s} a={a} tables={shows("Tables")} />{shows("Plots") && <Plots s={s} a={a} />}{shows("Data") && <Data s={s} a={a} />}</> : <OtherProject dir={p.dir} has={outlines[p.dir]} />)}
          </div>
        );
      })}
    </div>
  );
}

/** A project that isn't open: its threads and data, as they are on disk. Choosing one opens the project. */
function OtherProject({ dir, has }: { dir: string; has?: Outline }) {
  const [all, setAll] = useState(false);
  if (!has) return null;
  const list = has.threads;
  return (
    <>
      {list.length === 0 && <button className="item t-sub hint" onClick={() => lathe.openProject(dir, "new")}>No threads yet. Start one</button>}
      {(all ? list : list.slice(0, 5)).map((t) => (
        <button key={t.id || "v1"} className="item t-sub thread-o" onClick={() => lathe.openProject(dir, t.id || undefined)} title={t.title}>
          <span className="ell">{t.title}</span><span className="meta">{t.updated ? ago(t.updated) : ""}</span>
        </button>
      ))}
      {list.length > 5 && <button className="item t-sub more" onClick={() => setAll(!all)}>{all ? "Show fewer" : `${list.length - 5} more`}</button>}
      {has.data.length > 0 && <Part id={`data.${dir}`} name="Data">
        {has.data.slice(0, 12).map((d) => <button key={d.kind + d.name} className="item t-sub thread-o" title={d.name} onClick={() => lathe.openProject(dir)}>{d.kind === "file" ? <Icon.file /> : <Icon.db />}<span className="ell">{d.name.replace(/^data\//, "")}</span>{d.size != null && <span className="meta">{bytes(d.size)}</span>}</button>)}
        {has.data.length > 12 && <div className="item t-sub hint">{has.data.length - 12} more</div>}
      </Part>}
    </>
  );
}

/** Open, but nothing in it yet. The sidebar marks "New thread" instead of listing it. */
const isBlank = (s: State) => !s.items.length && !s.workspace.threads.find((t) => t.id === s.workspace.active)?.titleSet;

/** The project's own pages, before its threads. A project with nothing in it yet has none to show. */
function Pages({ s, a }: { s: State; a: SideActions }) {
  const ws = s.workspace, row = (p: Page, icon: React.ReactNode, name: string, more?: number) =>
    <button className={`item t-sub page-i ${a.page === p ? "on" : ""}`} aria-current={a.page === p ? "page" : undefined} onClick={() => a.show(p)}>{icon}<span className="ell">{name}</span>{!!more && <span className="meta" title={`${more} ${more === 1 ? "chart" : "charts"}`}>{more}</span>}</button>;
  if (!a.page && isBlank(s) && !ws.board.length && !ws.article && !ws.threads.some((t) => t.steps > 0 || t.titleSet)) return null;
  return <>{row("home", <Icon.grid />, "Overview")}{row("dashboard", <Icon.board />, "Dashboard", ws.board.length)}{row("article", <Icon.pencil />, "Article")}</>;
}

/** Threads other than the open one that wait for you, have an answer you haven't seen, or are at work. The open one stays in its place. */
const elsewhere = (s: State) => s.workspace.threads.filter((t) => t.id !== s.workspace.active && (t.unseen || t.status === "waiting" || t.status === "working"));

function Inbox({ s, a }: { s: State; a: SideActions }) {
  const list = elsewhere(s), busy = list.filter((t) => t.status === "working");
  const needs = list.filter((t) => t.status !== "working").sort((x, y) => Number(y.status === "waiting") - Number(x.status === "waiting"));
  return <>{([["Needs you", needs], ["Working", busy]] as const).map(([name, threads]) => threads.length > 0 && <section key={name} className="inbox" aria-label={name}>
    <div className="sec"><span className="sec-t">{name}<em>{threads.length}</em></span></div>
    {threads.map((t) => <button key={t.id} className="item in-i" title={t.note ? `${t.title}\n${t.note}` : t.title} onClick={() => { a.show(null); void lathe.openThread(t.id); }}>
      {t.status === "working" ? <span className="spin" /> : <span className={`dot ${t.status === "waiting" ? "amber" : "new"}`} />}
      <span className="in-t"><span><span className="ell">{t.title}</span><span className="meta">{ago(t.updated)}</span></span><small className="ell">{t.note}</small></span>
    </button>)}
  </section>)}</>;
}

function Threads({ s, a, tables }: { s: State; a: SideActions; tables: boolean }) {
  const ws = s.workspace;
  const [editing, setEditing] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const above = new Set(elsewhere(s).map((t) => t.id)); // listed at the top of the sidebar
  const shown = ws.threads.filter((t) => !above.has(t.id)).filter((t) => t.steps > 0 || t.titleSet || (t.id === ws.active && !isBlank(s)));
  const list = showAll ? shown : shown.slice(0, 8);
  if (!shown.length) return null;
  return (
    <Part id={`threads.${s.project.dir}`} name="Threads">
      {list.map((t) => <Fragment key={t.id}>
        <div className={`item t-sub thread-i ${t.id === ws.active && !a.page ? "on" : ""}`} onClick={() => { a.show(null); if (t.id !== ws.active) void lathe.openThread(t.id); }} onDoubleClick={() => setEditing(t.id)} title={t.title}>
          {t.status === "working" ? <span className="spin" /> : t.status === "waiting" ? <span className="dot amber" /> : <span className={`tdot ${t.live ? "live" : ""}`} />}
          {editing === t.id
            ? <input className="rename" autoFocus defaultValue={t.title} onClick={(e) => e.stopPropagation()}
                onBlur={(e) => { void lathe.renameThread(t.id, e.target.value); setEditing(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditing(null); }} />
            : <span className="ell">{t.title}</span>}
          <span className="meta">{t.status === "waiting" ? "needs you" : ago(t.updated)}</span>
          <button className="row-x" title="Delete thread" onClick={(e) => { e.stopPropagation(); void lathe.deleteThread(t.id); }}><Icon.x /></button>
        </div>
        {tables && t.id === ws.active && <Tables s={s} a={a} />}
      </Fragment>)}
      {shown.length > 8 && <button className="item t-sub more" onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `${shown.length - 8} more`}</button>}
    </Part>
  );
}

function Database({ c, a }: { c: Connection; a: SideActions }) {
  const [open, setOpen] = useLocal(`lathe.db.${c.id}`, true);
  return (
    <>
      <div className={`item t-sub db ${c.status}`} title={c.error ?? c.label}>
        <button className="db-h" onClick={() => setOpen(!open)} aria-expanded={open}><Icon.db /><span className="ell mono">{c.name}</span><Icon.chev className={`fold ${open ? "open" : ""}`} /></button>
        <span className="meta">{c.status === "error" ? "error" : c.status === "connecting" ? "…" : c.kind}</span>
        <button className="row-x" title="Reconnect" onClick={() => lathe.refreshDb(c.id)}><Icon.refresh /></button>
        <button className="row-x" title="Remove" onClick={() => { void lathe.removeDb(c.id); toast(`Removed ${c.name}`); }}><Icon.x /></button>
      </div>
      {open && c.status === "error" && <div className="item sub err">{c.error}</div>}
      {open && c.tables.slice(0, 60).map((t) => (
        <button className="item sub" key={t.schema + t.name} onClick={() => a.openDb(c.id, t.schema, t.name)} title={`${t.schema}.${t.name}`}>
          <Icon.table /><span className="ell mono">{t.schema === "main" ? t.name : `${t.schema}.${t.name}`}</span>
          <span className="meta">{t.rows != null ? num(t.rows) : `${t.columns.length} col`}</span>
        </button>
      ))}
      {open && c.tables.length > 60 && <div className="item sub hint">{c.tables.length - 60} more tables: ask the AI or press {keys("⌘K")}</div>}
    </>
  );
}
