import { useEffect, useState } from "react";
import type { Connection, State, ThreadMeta } from "./types";
import { Icon } from "./icons";
import { Dot, ago, bytes, home, keys, lathe, num, toast, useLocal } from "./ui";

export type SideActions = {
  openTable: (name: string) => void;
  openDb: (conn: string, schema: string, table: string) => void;
  addDb: () => void;
  newProject: () => void;
  env: (lang: "r" | "python") => void;
  settings: (section?: string) => void;
  home: boolean; showHome: (on: boolean) => void;
};

export function Sidebar({ s, a }: { s: State; a: SideActions }) {
  const [fold, setFold] = useLocal<Record<string, boolean>>("lathe.fold", {});
  const sec = (key: string, label: string, extra?: React.ReactNode, count?: number) => (
    <div className="sec">
      <button className="sec-t" onClick={() => setFold({ ...fold, [key]: !fold[key] })} aria-expanded={!fold[key]}>
        {label}{count != null && count > 0 && <i>{count}</i>}<Icon.chev className={`fold ${fold[key] ? "" : "open"}`} />
      </button>
      {extra}
    </div>
  );
  const tables = Object.values(s.tables);
  const ws = s.workspace;
  return (
    <aside className="side">
      <div className="side-scroll">
        {sec("projects", "Projects", <span className="sec-b">
          <button className="icon-b" title={keys("Open a folder as a project  ⌘O")} onClick={() => lathe.openProject()}><Icon.folder /></button>
          <button className="icon-b" title={keys("New project  ⌘⇧N")} onClick={a.newProject}><Icon.plus /></button>
        </span>)}
        {!fold.projects && <Projects s={s} a={a} />}

        {sec("data", "Data", <button className="icon-b" title="Add data files or a database file" onClick={async () => {
          const r = await lathe.addFiles();
          if (r.added.length || r.databases.length) toast(`Added ${[...r.added, ...r.databases].join(", ")}`);
        }}><Icon.upload /></button>)}
        {!fold.data && (
          <>
            {s.project.files.length === 0 && ws.connections.length === 0 && <div className="item hint">Drop CSV, Parquet or database files here</div>}
            {s.project.files.filter((f) => !f.name.startsWith("data/derived/")).map((f) => (
              <div className="item" key={f.name} title={f.name}><Icon.file /><span className="ell">{f.name.replace(/^data\//, "")}</span><span className="meta">{bytes(f.size)}</span></div>
            ))}
            <Saved s={s} />
            {ws.connections.map((c) => <Database key={c.id} c={c} a={a} />)}
            <button className="item add" onClick={a.addDb}><Icon.plus />Connect a database</button>
          </>
        )}

        {sec("tables", "In this thread", null, tables.length)}
        {!fold.tables && (
          <>
            {tables.length === 0 && <div className="item hint">No tables yet</div>}
            {tables.map((t) => {
              const kept = ws.saved.find((x) => x.name === t.name && x.thread === ws.active);
              return (
                <div className="item tbl-i" key={t.name} onClick={() => a.openTable(t.name)} role="button">
                  <span className="ell mono">{t.name}</span>
                  {kept && <span className="kept" title={`Saved to the project as ${kept.file}`}><Icon.keep /></span>}
                  <span className="meta">{num(t.rows)} × {t.cols}</span>
                  <button className="row-x" title={kept ? "Save again to the project" : "Save to the project, so every thread can use it"} onClick={(e) => { e.stopPropagation(); void saveTable(t.name); }}><Icon.keep /></button>
                </div>
              );
            })}
          </>
        )}

        {sec("sessions", "Environment")}
        {!fold.sessions && (["python", "r"] as const).map((l) => {
          const k = s.kernels[l], c = ws.env.config;
          const where = l === "python" ? (c.python.mode === "uv" ? "uv" : "system") : c.r.mode === "project" ? "project library" : "shared";
          return (
            <button className="item kernel" key={l} onClick={() => a.env(l)} title={`${l === "r" ? "R" : "Python"} packages and where they come from`}>
              <Dot status={k.problem ? "error" : k.status} />{l === "r" ? "R" : "Python"} <span className="dim">{k.version}</span>
              <span className="meta">{k.problem ? "needs packages" : k.status === "idle" ? where : k.status}</span>
            </button>
          );
        })}
        {ws.env.job?.status === "running" && <button className="item job-i" onClick={() => a.env(ws.env.job!.lang)}><span className="spin" /><span className="ell">{ws.env.job.title}</span></button>}
        {!fold.sessions && s.kernels.python.parquet && s.kernels.r.status === "idle" && s.kernels.r.parquet === false && (
          <button className="item hint" title="Tables reach R as CSV, which is slow for big data. nanoparquet makes it 5 to 15× faster." onClick={() => { void lathe.runCode("r", 'install.packages("nanoparquet", repos = "https://cloud.r-project.org")', undefined, "Install nanoparquet, so tables move to R faster"); toast("Installing nanoparquet in R"); }}><span className="ell">Make R tables faster</span><span className="meta">Install</span></button>
        )}
      </div>
    </aside>
  );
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
          <button className="item saved-i" key={x.file} onClick={() => from && from.id !== ws.active && lathe.openThread(from.id)}
            title={`${x.file}\n${num(x.rows)} rows × ${x.cols} columns\nMade by “${x.step}” in “${from?.title ?? "a deleted thread"}”, ${ago(x.saved)} ago`}>
            <Icon.keep /><span className="ell mono">{x.file.split("/").pop()!.replace(/\.parquet$/, "")}</span>
            <span className="meta from">{from ? (from.id === ws.active ? "this thread" : from.title) : "deleted thread"}</span>
          </button>
        );
      })}
    </>
  );
}

/** Every project you have opened, in a fixed order, each with its threads. Only the open project runs anything. */
function Projects({ s, a }: { s: State; a: SideActions }) {
  const ws = s.workspace;
  const [open, setOpen] = useLocal<Record<string, boolean>>("lathe.projects.open", {});
  const [threads, setThreads] = useState<Record<string, ThreadMeta[]>>({});
  const projects = [...ws.recent].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const isOpen = (dir: string) => open[dir] ?? dir === s.project.dir;
  const load = (dir: string) => lathe.projectThreads(dir).then((list) => setThreads((t) => ({ ...t, [dir]: list })));
  // The project you switch to always unfolds, so the thread you're in is visible.
  useEffect(() => { if (open[s.project.dir] === false) setOpen({ ...open, [s.project.dir]: true }); }, [s.project.dir]);
  // Other projects' threads are read from disk when they're shown, and again after switching project.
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
              <button className="proj-fold" aria-expanded={isOpen(p.dir)} title={`${isOpen(p.dir) ? "Hide" : "Show"} threads in ${p.name}`} onClick={() => toggle(p.dir)}>
                <Icon.chev className={`fold ${isOpen(p.dir) ? "open" : ""}`} />
              </button>
              <button className="proj-open" aria-current={here ? "true" : undefined} onClick={() => here ? a.showHome(true) : lathe.openProject(p.dir)}>
                {here ? <Icon.folderOpen /> : <Icon.folder />}<span className="ell">{p.name}</span>
              </button>
              <span className="meta">{count > 0 ? count : ""}</span>
              <button className="row-x" title={`New thread in ${p.name}`} onClick={(e) => { e.stopPropagation(); setOpen({ ...open, [p.dir]: true }); void (here ? lathe.newThread() : lathe.openProject(p.dir, "new")); }}><Icon.plus /></button>
              {!here && <button className="row-x" title="Remove from this list (the folder stays)" onClick={(e) => { e.stopPropagation(); void lathe.forgetProject(p.dir); }}><Icon.x /></button>}
            </div>
            {isOpen(p.dir) && (here ? <Threads s={s} a={a} /> : <OtherThreads dir={p.dir} list={threads[p.dir]} />)}
          </div>
        );
      })}
    </div>
  );
}

function OtherThreads({ dir, list }: { dir: string; list?: ThreadMeta[] }) {
  const [all, setAll] = useState(false);
  if (!list) return null;
  if (list.length === 0) return <button className="item t-sub hint" onClick={() => lathe.openProject(dir, "new")}>No threads yet. Start one</button>;
  return (
    <>
      {(all ? list : list.slice(0, 5)).map((t) => (
        <button key={t.id || "v1"} className="item t-sub thread-o" onClick={() => lathe.openProject(dir, t.id || undefined)} title={t.title}>
          <span className="ell">{t.title}</span><span className="meta">{t.updated ? ago(t.updated) : ""}</span>
        </button>
      ))}
      {list.length > 5 && <button className="item t-sub more" onClick={() => setAll(!all)}>{all ? "Show fewer" : `${list.length - 5} more`}</button>}
    </>
  );
}

function Threads({ s, a }: { s: State; a: SideActions }) {
  const ws = s.workspace;
  const [editing, setEditing] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  // An empty thread is only listed while it's the one open.
  const shown = ws.threads.filter((t) => t.steps > 0 || t.titleSet || t.id === ws.active);
  const list = showAll ? shown : shown.slice(0, 8);
  return (
    <>
      {shown.length > 1 && <button className={`item t-sub overview-i ${a.home ? "on" : ""}`} onClick={() => a.showHome(true)}><Icon.grid />Overview</button>}
      {list.map((t) => (
        <div key={t.id} className={`item t-sub thread-i ${t.id === ws.active && !a.home ? "on" : ""}`} onClick={() => { a.showHome(false); if (t.id !== ws.active) void lathe.openThread(t.id); }} onDoubleClick={() => setEditing(t.id)} title={t.title}>
          {t.status === "working" || t.status === "waiting" ? <Dot status={t.status} /> : <span className={`tdot ${t.live ? "live" : ""}`} />}
          {editing === t.id
            ? <input className="rename" autoFocus defaultValue={t.title} onClick={(e) => e.stopPropagation()}
                onBlur={(e) => { void lathe.renameThread(t.id, e.target.value); setEditing(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditing(null); }} />
            : <span className="ell">{t.title}</span>}
          <span className="meta">{t.status === "waiting" ? "needs you" : ago(t.updated)}</span>
          <button className="row-x" title="Delete thread" onClick={(e) => { e.stopPropagation(); void lathe.deleteThread(t.id); }}><Icon.x /></button>
        </div>
      ))}
      {shown.length > 8 && <button className="item t-sub more" onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `${shown.length - 8} more`}</button>}
    </>
  );
}

function Database({ c, a }: { c: Connection; a: SideActions }) {
  const [open, setOpen] = useLocal(`lathe.db.${c.id}`, true);
  return (
    <>
      <div className={`item db ${c.status}`} title={c.error ?? c.label}>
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
