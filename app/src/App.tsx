import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { State, StepLang } from "./types";
import { applyTheme, plotTheme } from "./theme";
import { Icon } from "./icons";
import { Dot, IS_MAC, Kbd, Toasts, fileUrl, keys, lathe, modKey, toast, useLocal } from "./ui";
import { Sidebar } from "./Sidebar";
import { MathView } from "./MathView";
import { ProjectHome } from "./ProjectHome";
import { EnvDialog } from "./Environment";
import { Composer, Thread, type Mode } from "./Thread";
import { DataView, ModelsView, Plots, ScriptView, TableView, type PlotItem, type Tab, type View } from "./Results";
import { AddDatabase, Lightbox, NewProject, Palette, SettingsDialog, type SettingsSection } from "./dialogs";

const TABS: [Tab, string][] = [["plot", "Plots"], ["table", "Table"], ["data", "Data"], ["models", "Models"], ["script", "Export"], ["math", "LaTeX"]];

function useSystemDark() {
  const [dark, setDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const m = matchMedia("(prefers-color-scheme: dark)");
    const f = () => setDark(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return dark;
}

export function App() {
  const [s, setS] = useState<State | null>(null);
  const [tab, setTab] = useState<Tab>("data");
  const [plot, setPlot] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [dialog, setDialog] = useState<null | "settings" | "db" | "project" | "palette" | "switch" | "env">(null);
  const [envLang, setEnvLang] = useState<"python" | "r">("python");
  const [section, setSection] = useState<SettingsSection>("appearance");
  const [zoom, setZoom] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("ai");
  const [equations, setEquations] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState("");
  const [drop, setDrop] = useState(false);
  const [homeOn, setHome] = useState(false); // the project overview, in place of the thread and its results
  const [side, setSide] = useLocal("lathe.side", { show: true, w: 248 });
  const [res, setRes] = useLocal("lathe.results", { show: true, w: 540 });
  const composer = useRef<HTMLTextAreaElement>(null);
  const systemDark = useSystemDark();

  useEffect(() => {
    // An update can arrive before the first snapshot does; never let the older snapshot win.
    let updated = false;
    const off = lathe.onState((next) => { updated = true; setS(next); });
    lathe.state().then((first) => { if (!updated) setS(first); });
    return off;
  }, []);
  useLayoutEffect(() => {
    if (!s) return;
    applyTheme(s.settings, systemDark);
    if (!IS_MAC) { const css = getComputedStyle(document.documentElement); void lathe.titleBar({ color: css.getPropertyValue("--side").trim(), symbolColor: css.getPropertyValue("--text2").trim() }); }
  }, [s?.settings, systemDark]);
  // Plots are drawn in R and Python, so tell them the theme's colours whenever they change.
  const plotKey = s ? JSON.stringify(plotTheme(s.settings, systemDark)) : "";
  useEffect(() => { if (plotKey) void lathe.plotTheme(JSON.parse(plotKey)); }, [plotKey, s?.project.dir]);

  // A new thread or project starts with a clean results panel.
  const threadKey = s ? `${s.project.dir}#${s.workspace.active}` : "";
  // Keep unsent work in this window only. Read the incoming draft before recording edits.
  const drafts = useRef(new Map<string, { draft: string; mode: Mode }>());
  const editing = useRef("");
  useLayoutEffect(() => {
    if (!threadKey) return;
    if (editing.current === threadKey) {
      if (draft || mode !== "ai") drafts.current.set(threadKey, { draft, mode });
      else drafts.current.delete(threadKey);
      return;
    }
    editing.current = threadKey;
    const saved = drafts.current.get(threadKey);
    setHome(false); setView(null); setPlot(null);
    setDraft(saved?.draft ?? ""); setMode(saved?.mode ?? "ai");
  }, [threadKey, draft, mode]);
  useEffect(() => { composer.current?.focus(); }, [threadKey]);

  const changeFormula = (tex: string) => setEquations(prev => ({ ...prev, [threadKey]: tex }));
  const openEnv = (l: "python" | "r") => { setEnvLang(l); setDialog("env"); };
  const openSettings = (x?: string) => { if (x) setSection(x as SettingsSection); setDialog("settings"); };
  const openTable = (name: string) => { setHome(false); setView({ kind: "table", name }); setTab("table"); setRes((r) => ({ ...r, show: true })); };
  const openDb = (conn: string, schema: string, table: string) => { setHome(false); setView({ kind: "db", conn, schema, table }); setTab("table"); setRes((r) => ({ ...r, show: true })); };
  const edit = (lang: StepLang, code: string) => { setMode(lang); setDraft(code); setTimeout(() => composer.current?.focus()); };
  const flipMode = () => s && lathe.settings({ appearance: document.documentElement.dataset.mode === "dark" ? "light" : "dark" });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const m = modKey(e);
      const k = e.key.toLowerCase();
      if (m && k === "k") { e.preventDefault(); setDialog((d) => (d === "palette" ? null : "palette")); }
      else if (m && e.shiftKey && k === "p") { e.preventDefault(); setDialog(d => d === "switch" ? null : "switch"); }
      else if (m && e.shiftKey && k === "n") { e.preventDefault(); setDialog("project"); }
      else if (m && e.shiftKey && k === "d") { e.preventDefault(); setDialog("db"); }
      else if (m && e.shiftKey && k === "l") { e.preventDefault(); flipMode(); }
      else if (m && e.shiftKey && k === "h") { e.preventDefault(); setHome((h) => !h); }
      else if (m && k === "n") { e.preventDefault(); void lathe.newThread(); }
      else if (m && k === "o") { e.preventDefault(); void lathe.openProject(); }
      else if (m && k === ",") { e.preventDefault(); openSettings(); }
      else if (m && k === "b") { e.preventDefault(); setSide((x) => ({ ...x, show: !x.show })); }
      else if (m && k === "j") { e.preventDefault(); setRes((x) => ({ ...x, show: !x.show })); }
      else if (m && k === "l") { e.preventDefault(); setMode("ai"); composer.current?.focus(); }
      else if (m && ["1", "2", "3", "4", "5", "6"].includes(k)) { e.preventDefault(); setHome(false); setTab(TABS[+k - 1][0]); setRes((x) => ({ ...x, show: true })); }
      else if (e.key === "Escape") {
        if (zoom) setZoom(null);
        else if (dialog) setDialog(null);
        else if (s?.agent.status === "working") void lathe.stop();
      }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  // The newest plot opens on its own, unless you are looking at something else on purpose.
  const plots = useMemo<PlotItem[]>(() => (s ? s.items.flatMap((i) => (i.kind === "step" ? s.steps[i.id].plots.map((p) => ({ p, step: s.steps[i.id] })) : [])) : []), [s]);
  const lastPlot = plots.at(-1)?.p ?? null;
  // Plots a thread already had when it opened don't pull you to the Plots tab; new ones do.
  const seenPlot = useRef<{ thread: string; plot: string | null } | null>(null);
  const activeThread = s?.workspace.active;
  useEffect(() => {
    if (!activeThread) return;
    if (seenPlot.current?.thread !== activeThread) { seenPlot.current = { thread: activeThread, plot: lastPlot }; if (lastPlot) setPlot(lastPlot); return; }
    if (lastPlot && lastPlot !== seenPlot.current.plot) { seenPlot.current.plot = lastPlot; setPlot(lastPlot); setTab(t => t === "math" ? t : "plot"); }
  }, [lastPlot, activeThread]);

  if (!s) return <div className="app" />;
  const thread = s.workspace.threads.find((t) => t.id === s.workspace.active);
  const tables = Object.values(s.tables);
  const modelCount = Object.values(s.steps).reduce((n, st) => n + (st.models?.length ?? 0), 0);
  const okDbs = s.workspace.connections.filter((c) => c.status === "ok").length;

  const drag = (which: "side" | "res") => (e: React.PointerEvent) => {
    const x0 = e.clientX, w0 = e.currentTarget.parentElement!.getBoundingClientRect().width;
    const move = (ev: PointerEvent) => {
      const d = ev.clientX - x0;
      if (which === "side") setSide((v) => ({ ...v, w: Math.max(190, Math.min(380, w0 + d)) }));
      else setRes((v) => ({ ...v, w: Math.max(360, Math.min(innerWidth - 560, w0 - d)) }));
    };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); document.body.classList.remove("resizing"); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
    document.body.classList.add("resizing");
  };
  // Preserve preferred pane widths when a narrow window temporarily constrains them.
  const resultsOn = res.show && !homeOn;
  const sidebar = side.show ? (resultsOn ? `min(${side.w}px, 100% - 780px)` : `${side.w}px`) : "0px";
  const results = `min(${res.w}px, 100% - ${sidebar} - 420px)`;
  const cols = [side.show && sidebar, "minmax(420px, 1fr)", resultsOn && results].filter(Boolean).join(" ");

  return (
    <div className="app"
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrop(true); } }}
      onDragLeave={(e) => { if (!e.relatedTarget) setDrop(false); }}
      onDrop={async (e) => {
        e.preventDefault(); setDrop(false);
        const paths = [...e.dataTransfer.files].map((f) => lathe.pathFor(f)).filter(Boolean);
        const r = await lathe.addFiles(paths);
        const all = [...r.added, ...r.databases];
        toast(all.length ? `Added ${all.join(", ")}` : "Lathe reads CSV, TSV, Parquet, JSON, Excel and DuckDB or SQLite files");
      }}>
      <header className="titlebar">
        <button className="lathe-brand" title={keys(homeOn ? "Back to thread  ⌘⇧H" : "Project overview  ⌘⇧H")}
          aria-label={homeOn ? "Lathe — back to thread" : "Lathe — project overview"} onClick={() => setHome(h => !h)}>
          <img alt="" src={new URL("./lathe.png", import.meta.url).href} />
          Lathe
        </button>
        <button className={`icon-b tb-toggle ${side.show ? "on" : ""}`} title={keys("Sidebar  ⌘B")} onClick={() => setSide({ ...side, show: !side.show })}><Icon.sidebar /></button>
        <button className="crumb" title={keys("Switch project  ⌘⇧P")} aria-haspopup="dialog" onClick={() => setDialog("switch")}>
          <Icon.folder /><b>{s.project.name}</b><Icon.down />
        </button>
        <span className="sep">/</span>
        {homeOn ? <span className="crumb-now">Overview</span> : <ThreadTitle id={s.workspace.active} title={thread?.title ?? "New thread"} />}
        <span className="grow" />
        <button aria-label="Search or run a command" className="search-pill" onClick={() => setDialog("palette")}><Icon.search /><span>Search or run a command</span><Kbd k="⌘ K" /></button>
        <button className="icon-b" title={keys("Switch light and dark  ⌘⇧L")} onClick={flipMode}>{document.documentElement.dataset.mode === "dark" ? <Icon.sun /> : <Icon.moon />}</button>
        <button className="icon-b" title={keys("Settings  ⌘,")} onClick={() => openSettings()}><Icon.gear /></button>
        <button className={`icon-b tb-toggle ${res.show ? "on" : ""}`} title={keys("Results  ⌘J")} onClick={() => setRes({ ...res, show: !res.show })}><Icon.panel /></button>
      </header>

      <div className="body" style={{ gridTemplateColumns: cols }}>
        {side.show && (
          <div className="pane-wrap">
            <Sidebar s={s} a={{ openTable, openDb, addDb: () => setDialog("db"), newProject: () => setDialog("project"), env: openEnv, settings: openSettings, home: homeOn, showHome: setHome }} />
            <div className="handle r" onPointerDown={drag("side")} onDoubleClick={() => setSide({ ...side, w: 248 })} />
          </div>
        )}
        {homeOn ? (
          <main className="thread home-main"><ProjectHome s={s} open={(id) => { setHome(false); if (id !== s.workspace.active) void lathe.openThread(id); }} /></main>
        ) : <main className="thread">
          <Thread s={s} a={{ formula: tex => { changeFormula(tex); setTab("math"); setRes(r => ({ ...r, show: true })); }, suggest: text => {
            if (draft && mode !== "ai") { toast("Finish your code draft before adding a question"); return; }
            setMode("ai"); setDraft(old => old ? old + "\n" + text : text); composer.current?.focus();
          }, showPlot: (p) => { setPlot(p); setTab("plot"); setRes((r) => ({ ...r, show: true })); }, showTable: openTable, edit, addDb: () => setDialog("db") }} />
          <Composer s={s} mode={mode} setMode={setMode} draft={draft} setDraft={setDraft} inputRef={composer} />
        </main>}
        {res.show && !homeOn && (
          <section className="results pane-wrap">
            <div className="handle l" onPointerDown={drag("res")} onDoubleClick={() => setRes({ ...res, w: 540 })} />
            <div className="tabs">
              {TABS.map(([t, label], i) => (
                <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)} title={keys(`${label}  ⌘${i + 1}`)}>
                  {label}
                  {t === "data" && tables.length + okDbs > 0 && <i>{tables.length + okDbs}</i>}
                  {t === "plot" && plots.length > 0 && <i>{plots.length}</i>}
                  {t === "models" && modelCount > 0 && <i>{modelCount}</i>}
                </button>
              ))}
            </div>
            <div className="pane" key={tab}>
              {tab === "plot" && <Plots plots={plots} current={plot ?? lastPlot} pick={setPlot} zoom={setZoom} />}
              {tab === "table" && <TableView key={threadKey} s={s} view={view} pick={setView}
                onSql={(sql) => { setMode("sql"); setDraft(sql); setTimeout(() => composer.current?.focus()); }}
                onLoad={(sql, name, title) => { void lathe.runCode("sql", sql, name, title); toast(`Loading ${name} into this thread`); }}  onAsk={(text) => { setMode("ai"); setDraft(text); setTimeout(() => composer.current?.focus()); }}/>}
              {tab === "data" && <DataView s={s} open={openTable} openDb={openDb} onSql={(code) => edit("sql", code)} />}
              {tab === "models" && <ModelsView s={s} />}
              {tab === "math" && <MathView tex={equations[threadKey] ?? ""} change={changeFormula} insert={tex => {
                if (draft && mode !== "ai") { toast("Finish your code draft before inserting math"); return; }
                setMode("ai"); setDraft(old => (old ? old + "\n" : "") + "$$" + tex + "$$");
                composer.current?.focus();
              }} />}
              {tab === "script" && <ScriptView s={s} />}
            </div>
          </section>
        )}
      </div>

      <footer className="status" data-r={s.kernels.r.status} data-python={s.kernels.python.status}>
        {(["r", "python"] as const).filter((l) => s.kernels[l].status === "stopped" || s.kernels[l].problem).map((l) => (
          <button key={l} className="link-b" onClick={() => openEnv(l)}><Dot status="error" />{l === "r" ? "R" : "Python"} needs attention</button>
        ))}
        {s.workspace.connections.length > 0 && <span><Icon.db />{okDbs} of {s.workspace.connections.length} databases</span>}
        <span className="grow" />
        <button className="link-b" onClick={() => lathe.settings({ ask: s.settings.ask === "always" ? "never" : "always" })}>
          <Icon.eye />{s.settings.ask === "always" ? "Asks before running code" : "Runs code without asking"}
        </button>
        <button className="link-b" onClick={() => openSettings("privacy")}><Icon.shield />{s.settings.shareRows ? "AI sees column names + 20 rows" : "AI sees column names only"}</button>
      </footer>

      {drop && <div className="drop"><div><Icon.upload /><b>Drop to add to {s.project.name}</b><small>Data files are copied in. DuckDB and SQLite files are connected where they are.</small></div></div>}
      {dialog === "settings" && <SettingsDialog s={s} section={section} setSection={setSection} close={() => setDialog(null)} systemDark={systemDark} />}
      {dialog === "db" && <AddDatabase s={s} close={() => setDialog(null)} />}
      {dialog === "env" && <EnvDialog s={s} lang={envLang} setLang={setEnvLang} close={() => setDialog(null)} />}
      {dialog === "project" && <NewProject close={() => setDialog(null)} />}
      {(dialog === "palette" || dialog === "switch") && <Palette key={dialog} projectsOnly={dialog === "switch"} s={s} close={() => setDialog(null)} a={{
        mode: (m) => { setMode(m); setTimeout(() => composer.current?.focus()); }, tab: (t) => { setHome(false); setTab(t); setRes((r) => ({ ...r, show: true })); },
        settings: openSettings, switchProject: () => setDialog("switch"), addDb: () => setDialog("db"), newProject: () => setDialog("project"), openDb, openTable, env: openEnv,
        toggleSide: () => setSide((x) => ({ ...x, show: !x.show })), toggleResults: () => setRes((x) => ({ ...x, show: !x.show })), flipMode, home: () => setHome(true),
      }} />}
      {zoom && <Lightbox src={fileUrl(zoom)} close={() => setZoom(null)} />}
      <Toasts />
    </div>
  );
}

function ThreadTitle({ id, title }: { id: string; title: string }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <input className="tb-rename" autoFocus defaultValue={title} onBlur={(e) => { void lathe.renameThread(id, e.target.value); setEditing(false); }}
    onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditing(false); }} />;
  return <button className="tb-thread" onDoubleClick={() => setEditing(true)} title="Double-click to rename">{title}</button>;
}
