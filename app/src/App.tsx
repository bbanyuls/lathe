import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { State, StepLang } from "./types";
import { applyTheme, plotTheme } from "./theme";
import { Icon } from "./icons";
import { Dot, IS_MAC, Kbd, Toasts, revealInThread, fileUrl, keys, lathe, modKey, toast, useLocal } from "./ui";
import { Sidebar } from "./Sidebar";
import { ProjectHome } from "./ProjectHome";
import { EnvDialog } from "./Environment";
import { Composer, Thread, type Mode } from "./Thread";
import { DataView, PaperView, Forms, ModelsView, PLACES, Plots, ResultsList, ScriptView, TableView, type PlotItem, type Tab, type View } from "./Results";
import { NOTEBOOK } from "./notebook";
import { target, type Names } from "./links";
import { AddDatabase, Lightbox, NewProject, Palette, SettingsDialog, type SettingsSection } from "./dialogs";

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
  const [model, setModel] = useState<number | null>(null);
  const [plot, setPlot] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [dialog, setDialog] = useState<null | "settings" | "db" | "project" | "palette" | "switch" | "env">(null);
  const [envLang, setEnvLang] = useState<"python" | "r">("python");
  const [section, setSection] = useState<SettingsSection>("appearance");
  const [zoom, setZoom] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("ai");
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
    setHome(false); setView(null); setPlot(null); setModel(null); kept.current = {};
    setTab(Object.values(s!.steps).some((x) => x.plots.length || x.models?.length) ? "results" : "data");
    setDraft(saved?.draft ?? ""); setMode(saved?.mode ?? "ai");
  }, [threadKey, draft, mode]);
  useEffect(() => { composer.current?.focus(); }, [threadKey]);

  // Each place remembers the page you left it on; pressing it again goes back to its list.
  const kept = useRef<Record<string, Tab>>({});
  const place = PLACES.find((p) => p.pages.includes(tab))!;
  useEffect(() => { kept.current[place.name] = tab; }, [tab]);
  const goPlace = (p: (typeof PLACES)[number]) => {
    setHome(false); setRes((r) => ({ ...r, show: true }));
    if (p !== place) setTab(kept.current[p.name] ?? p.pages[0]);
    else if (p.name !== "Write-up") setTab(p.pages[0]);
  };

  const suggest = (text: string) => {
    if (draft && mode !== "ai") { toast("Finish your code draft before adding a question"); return; }
    setMode("ai");
    setDraft(old => old ? old + "\n" + text : text);
    composer.current?.focus();
  };
  const openEnv = (l: "python" | "r") => { setEnvLang(l); setDialog("env"); };
  const openSettings = (x?: string) => { if (x) setSection(x as SettingsSection); setDialog("settings"); };
  const openPaper = () => { setTab("paper"); setRes(r => ({ ...r, show: true })); };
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
      else if (m && ["1", "2", "3"].includes(k)) { e.preventDefault(); goPlace(PLACES[+k - 1]); }
      else if (e.key === "Escape") {
        if (zoom) setZoom(null);
        else if (dialog) setDialog(null);
        else if (s?.agent.status === "working") void lathe.stop();
      }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  // Figures already show in the thread, so a new one never moves the panel off what you're reading.
  const plots = useMemo<PlotItem[]>(() => (s ? s.items.flatMap((i) => (i.kind === "step" ? s.steps[i.id].plots.map((p) => ({ p, step: s.steps[i.id] })) : [])) : []), [s]);

  const building = s?.paper.status === "building";
  useEffect(() => {
    if (building) { setTab("paper"); setRes(r => ({ ...r, show: true })); }
  }, [building, threadKey]);

  // What [[links]] can name. Kept the same object until a name changes, so answers aren't rendered again for nothing.
  const nameKey = s ? JSON.stringify([s.items.flatMap((i) => (i.kind === "step" ? [[i.id, s.steps[i.id].n, s.steps[i.id].title]] : [])), Object.keys(s.tables), s.workspace.threads.map((t) => [t.id, t.title]), s.workspace.active]) : "";
  const names = useMemo<Names>(() => !s ? { steps: [], tables: [], threads: [] } : {
    steps: s.items.flatMap((i) => (i.kind === "step" ? [{ id: i.id, n: s.steps[i.id].n, title: s.steps[i.id].title }] : [])),
    tables: Object.keys(s.tables), threads: s.workspace.threads.filter((t) => t.id !== s.workspace.active).map((t) => ({ id: t.id, title: t.title })),
  }, [nameKey]);

  if (!s) return <div className="app" />;
  const go = (link: string) => {
    const t = target(link, names);
    if (t?.kind === "step") revealInThread(`step-${t.id}`);
    else if (t?.kind === "table") openTable(t.name);
    else if (t) void lathe.openThread(t.id);
  };
  const openNotebook = async (file?: string) => {
    const r = await lathe.openNotebook(file);
    if (r.error) toast(r.error);
    else if (r.title) toast(`Opened ${r.title} as a new thread. ${r.steps ? "Nothing has run yet." : ""}${r.left?.length ? ` Shown as text: ${r.left.join(", ")}.` : ""}`);
  };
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
        const docs = paths.filter((p) => NOTEBOOK.test(p)), data = paths.filter((p) => !NOTEBOOK.test(p));
        for (const d of docs) await openNotebook(d);
        if (docs.length && !data.length) return;
        const r = await lathe.addFiles(data);
        const all = [...r.added, ...r.databases];
        toast(all.length ? `Added ${all.join(", ")}` : "Lathe reads CSV, TSV, Parquet, JSON, Excel, DuckDB and SQLite files, and .Rmd, .qmd, .ipynb and .md notebooks");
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
          <Thread key={threadKey} s={s} a={{
            names, go, openNotebook: () => void openNotebook(), suggest, paper: openPaper, showModels: () => { setModel(null); setTab("models"); setRes(r => ({ ...r, show: true })); }, showPlot: p => { setPlot(p); setTab("plot"); setRes(r => ({ ...r, show: true })); },
            showTable: openTable, edit, addDb: () => setDialog("db"),
          }} />
          <Composer openNotebook={() => void openNotebook()} paper={openPaper} s={s} mode={mode} setMode={setMode} draft={draft} setDraft={setDraft} inputRef={composer} />
        </main>}
        {res.show && !homeOn && (
          <section className="results pane-wrap">
            <div className="handle l" onPointerDown={drag("res")} onDoubleClick={() => setRes({ ...res, w: 540 })} />
            <div className="tabs">
              {PLACES.map((p, i) => {
                const count = [plots.length + modelCount, tables.length + okDbs, 0][i];
                return <button key={p.name} aria-pressed={p === place} className={p === place ? "on" : ""} onClick={() => goPlace(p)} title={keys(`${p.name}  ⌘${i + 1}`)}>
                  {p.name}{count > 0 && <i>{count}</i>}
                </button>;
              })}
            </div>
            <div className="pane" key={tab}>
              {(tab === "plot" || tab === "models" || tab === "table") && <button className="crumb-back" onClick={() => setTab(place.pages[0])}><Icon.chev />All {place.name.toLowerCase()}</button>}
              {tab === "results" && <ResultsList s={s} plots={plots} openPlot={(p) => { setPlot(p); setTab("plot"); }} openModel={(i) => { setModel(i); setTab("models"); }} />}
              {tab === "plot" && <Plots plots={plots} current={plot} pick={setPlot} zoom={setZoom} />}
              {tab === "table" && <TableView key={threadKey} s={s} view={view} pick={setView}
                onSql={(sql) => { setMode("sql"); setDraft(sql); setTimeout(() => composer.current?.focus()); }}
                onLoad={(sql, name, title) => { void lathe.runCode("sql", sql, name, title); toast(`Loading ${name} into this thread`); }}  onAsk={suggest}/>}
              {tab === "data" && <DataView s={s} open={openTable} openDb={openDb} onSql={(code) => edit("sql", code)} />}
              {tab === "models" && <ModelsView s={s} start={model} onAsk={suggest} />}
              {(tab === "paper" || tab === "tex") && <PaperView key={threadKey} s={s} source={tab === "tex"} toPdf={() => setTab("paper")} forms={<Forms tab={tab} pick={setTab} />} />}
              {tab === "script" && <ScriptView s={s} forms={<Forms tab={tab} pick={setTab} />} />}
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

      {drop && <div className="drop"><div><Icon.upload /><b>Drop to add to {s.project.name}</b><small>Data files are copied in. DuckDB and SQLite files are connected where they are. Notebooks open as a new thread.</small></div></div>}
      {dialog === "settings" && <SettingsDialog s={s} section={section} setSection={setSection} close={() => setDialog(null)} systemDark={systemDark} />}
      {dialog === "db" && <AddDatabase s={s} close={() => setDialog(null)} />}
      {dialog === "env" && <EnvDialog s={s} lang={envLang} setLang={setEnvLang} close={() => setDialog(null)} />}
      {dialog === "project" && <NewProject close={() => setDialog(null)} />}
      {(dialog === "palette" || dialog === "switch") && <Palette key={dialog} projectsOnly={dialog === "switch"} s={s} close={() => setDialog(null)} a={{
        mode: (m) => { setMode(m); setTimeout(() => composer.current?.focus()); }, tab: (t) => { setHome(false); setTab(t); setRes((r) => ({ ...r, show: true })); },
        thread: () => setHome(false), openNotebook: () => void openNotebook(), settings: openSettings, switchProject: () => setDialog("switch"), addDb: () => setDialog("db"), newProject: () => setDialog("project"), openDb, openTable, env: openEnv,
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
