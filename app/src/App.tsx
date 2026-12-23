import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Figure, State, StepLang } from "./types";
import { applyTheme, plotTheme } from "./theme";
import { Icon } from "./icons";
import { Dot, IS_MAC, Kbd, Toasts, revealInThread, fileUrl, keys, lathe, modKey, plain, toast, useLocal } from "./ui";
import { Sidebar } from "./Sidebar";
import { ProjectHome } from "./ProjectHome";
import { Dashboard } from "./Dashboard";
import { EnvDialog } from "./Environment";
import { MAX_PICTURES, isPicture, keepPictures } from "./pictures";
import { GitHubPane } from "./GitHubPane";
import { Composer, Thread, type Mode } from "./Thread";
import { Forms, ModelsView, PaperView, ScriptView, TableView, printTheme } from "./Results";
import { CLOSED, Launcher, PanelTabs, StepPane, openIn, paneKey, type Form, type Pane, type PanelState } from "./Panel";
import { Scratchpad } from "./Scratch";
import { ProjectNotesView } from "./ProjectNotesView";
import { MapView } from "./MapView";
import { Find } from "./Find";
import { ArticleView } from "./ArticleView";
import { ReportView } from "./Report";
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
  const [panels, setPanels] = useState<Record<string, PanelState>>({}); // what each thread has open on the right
  const [dialog, setDialog] = useState<null | "settings" | "db" | "project" | "palette" | "switch" | "env">(null);
  const [envLang, setEnvLang] = useState<"python" | "r">("python");
  const [section, setSection] = useState<SettingsSection>("appearance");
  const [zoom, setZoom] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("ai");
  const [draft, setDraft] = useState("");
  const [drop, setDrop] = useState(false);
  const [pictures, setPictures] = useState<string[]>([]); // to go with the next question
  const [full, setFull] = useState(false); // the side panel over the whole window
  const [jump, setJump] = useState<{ key: string; at: number; text: string } | null>(null);
  const [finding, setFinding] = useState(false);
  const stay = useRef(""); // the project being opened from the library, which stays in view
  const [homeOn, setHome] = useState(false); // the project overview, in place of the thread and its results
  const [side, setSide] = useLocal("lathe.side", { show: true, w: 248 });
  const [res, setRes] = useLocal("lathe.panel", { w: 560 });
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
  useEffect(() => setPictures([]), [threadKey]); // they are kept with the thread they were added in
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
    setHome(!!stay.current && stay.current === s?.project.dir); stay.current = ""; setFinding(false);
    setDraft(saved?.draft ?? ""); setMode(saved?.mode ?? "ai");
  }, [threadKey, draft, mode]);
  useEffect(() => { composer.current?.focus(); }, [threadKey]);

  useEffect(() => {
    if (!jump || threadKey !== jump.key || homeOn) return;
    const frame = requestAnimationFrame(() => {
      const item = s?.items[jump.at];
      const target = document.querySelector<HTMLElement>(`.thread .ins[data-position="${jump.at}"]`)?.nextElementSibling;
      if (target && item && "text" in item && item.text === jump.text) {
        target.scrollIntoView({ block: "center" });
        target.animate([{ backgroundColor: "var(--soft)" }, { backgroundColor: "transparent" }], 1800);
      } else toast("This message changed. Search again to find it.");
      setJump(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [jump, threadKey, homeOn]);
  const panel = panels[threadKey] ?? CLOSED;
  const setPanel = (f: (p: PanelState) => PanelState) => setPanels((all) => ({ ...all, [threadKey]: f(all[threadKey] ?? CLOSED) }));
  const openPane = (pane: Pane) => { setHome(false); setPanel((p) => openIn(p, pane)); };
  /** A figure opens beside the thread that drew it, going there first if need be. */
  const openFigure = (f: Pick<Figure, "step" | "thread">) => {
    setHome(false);
    const key = `${s!.project.dir}#${f.thread}`;
    setPanels((all) => ({ ...all, [key]: openIn(all[key] ?? CLOSED, { kind: "step", id: f.step }) }));
    if (f.thread !== s!.workspace.active) void lathe.openThread(f.thread);
  };
  const openForm = (form: Form) => openPane({ kind: "report", form });
  const togglePanel = () => { if (panel.open && !homeOn) composer.current?.focus(); setHome(false); setPanel((p) => ({ ...p, open: homeOn || !p.open })); };

  const suggest = (text: string) => {
    setFull(false);
    if (draft && mode !== "ai") { toast("Finish your code draft before adding a question"); return; }
    setMode("ai");
    setDraft(old => old ? old + "\n" + text : text);
    composer.current?.focus();
  };
  const openEnv = (l: "python" | "r") => { setEnvLang(l); setDialog("env"); };
  const openSettings = (x?: string) => { if (x) setSection(x as SettingsSection); setDialog("settings"); };
  const openTable = (name: string) => openPane({ kind: "table", view: { kind: "table", name } });
  const openDb = (conn: string, schema: string, table: string) => openPane({ kind: "table", view: { kind: "db", conn, schema, table } });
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
      else if (m && !e.shiftKey && k === "f" && !homeOn) { e.preventDefault(); setFinding(true); dispatchEvent(new Event("lathe-find")); }
      else if (m && k === "n") { e.preventDefault(); void lathe.newThread(); }
      else if (m && k === "o") { e.preventDefault(); void lathe.openProject(); }
      else if (m && k === ",") { e.preventDefault(); openSettings(); }
      else if (m && k === "b") { e.preventDefault(); setSide((x) => ({ ...x, show: !x.show })); }
      else if (m && e.shiftKey && k === "j") { e.preventDefault(); openPane({ kind: "scratch" }); }
      else if (m && k === "j") { e.preventDefault(); togglePanel(); }
      else if (m && k === "l") { e.preventDefault(); setMode("ai"); composer.current?.focus(); }
      else if (m && !homeOn && /^[1-9]$/.test(k) && panel.panes[+k - 1]) { e.preventDefault(); openPane(panel.panes[+k - 1]); }
      else if (e.key === "Escape") {
        if (zoom) setZoom(null);
        else if (dialog) setDialog(null);
        else if (!e.defaultPrevented && s?.agent.status === "working") void lathe.stop();
      }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  // What is written there is seen there: the page opens when the AI writes, or you add something to it.
  const openPaneNow = useRef(openPane); openPaneNow.current = openPane;
  useEffect(() => lathe.onArticle((_, edit) => { if (edit) openPaneNow.current({ kind: "article" }); }), []);

  const building = s?.paper.status === "building";
  useEffect(() => {
    if (building) openForm("pdf");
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
  const resultsOn = panel.open && !homeOn, wide = resultsOn && full;
  const sidebar = side.show ? (resultsOn ? `min(${side.w}px, 100% - 780px)` : `${side.w}px`) : "0px";
  const results = `min(${res.w}px, 100% - ${sidebar} - 420px)`;
  const cols = [side.show && sidebar, !wide && "minmax(420px, 1fr)", resultsOn && (wide ? "minmax(0, 1fr)" : results)].filter(Boolean).join(" ");

  const front = () => {
    const pane = panel.panes.find((p) => paneKey(p) === panel.at);
    if (!pane) return <Launcher s={s} open={openPane} />;
    if (pane.kind === "step") return s.steps[pane.id] && <StepPane step={s.steps[pane.id]} print={printTheme(s)} zoom={setZoom} onAsk={suggest} openTable={openTable} />;
    if (pane.kind === "scratch") return <Scratchpad s={s} id={threadKey} zoom={setZoom} />;
    if (pane.kind === "map") return <MapView s={s} openStep={(id) => openPane({ kind: "step", id })} />;
    if (pane.kind === "dashboard") return <Dashboard s={s} ask={suggest} open={view => openPane({ kind: "table", view })} />;
    if (pane.kind === "projectNotes") return <ProjectNotesView s={s} />;
    if (pane.kind === "github") return <GitHubPane s={s} />;
    if (pane.kind === "article") return <ArticleView s={s} onAsk={suggest} openPart={(p) => openFigure({ step: p.step, thread: p.thread })} />;
    if (pane.kind === "models") return <ModelsView key={pane.start} s={s} start={pane.start} onAsk={suggest} />;
    if (pane.kind === "table") return <TableView dashboard={() => openPane({ kind: "dashboard" })} s={s} view={pane.view} pick={(view) => openPane({ kind: "table", view })} onSql={(sql) => edit("sql", sql)}
      onLoad={(sql, name, title) => { void lathe.runCode("sql", sql, name, title); toast(`A new step makes ${name}`); }} onAsk={suggest} />;
    const forms = <Forms form={pane.form} pick={openForm} />;
    return pane.form === "report" ? <ReportView s={s} names={names} forms={forms} systemDark={systemDark} />
      : pane.form === "script" ? <ScriptView s={s} forms={forms} />
      : <PaperView s={s} source={pane.form === "tex"} toPdf={() => openForm("pdf")} forms={forms} />;
  };

  return (
    <div className="app"
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrop(true); } }}
      onDragLeave={(e) => { if (!e.relatedTarget) setDrop(false); }}
      onDrop={async (e) => {
        e.preventDefault(); setDrop(false);
        const shown = [...e.dataTransfer.files].filter(isPicture).slice(0, MAX_PICTURES - pictures.length);
        if (shown.length) { try { const kept = await keepPictures(shown); setPictures((p) => [...p, ...kept]); setMode("ai"); composer.current?.focus(); } catch (err) { toast(plain(err)); } }
        if ([...e.dataTransfer.files].every(isPicture)) return;
        const paths = [...e.dataTransfer.files].filter((f) => !isPicture(f)).map((f) => lathe.pathFor(f)).filter(Boolean);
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
        <button className={`icon-b tb-toggle ${resultsOn ? "on" : ""}`} title={keys("Side panel  ⌘J")} aria-expanded={resultsOn} onClick={togglePanel}><Icon.panel /></button>
      </header>

      <div className="body" style={{ gridTemplateColumns: cols }}>
        {side.show && (
          <div className="pane-wrap">
            <Sidebar s={s} a={{ article: () => openPane({ kind: "article" }), projectNotes: () => openPane({ kind: "projectNotes" }), openTable, openFigure, figure: resultsOn && panel.at?.startsWith("step:") ? panel.at.slice(5) : undefined, openFile: (name) => openPane({ kind: "table", view: { kind: "file", name } }), openDb, addDb: () => setDialog("db"), newProject: () => setDialog("project"), env: openEnv, settings: openSettings, home: homeOn, showHome: setHome }} />
            <div className="handle r" onPointerDown={drag("side")} onDoubleClick={() => setSide({ ...side, w: 248 })} />
          </div>
        )}
        {homeOn ? (
          <main className="thread home-main"><ProjectHome s={s} open={(id) => { setHome(false); if (id !== s.workspace.active) void lathe.openThread(id); }} openProject={(dir) => { stay.current = dir; void lathe.openProject(dir); }} newProject={() => setDialog("project")} /></main>
        ) : <main className="thread" hidden={wide}>
          {finding && <Find changed={s.items} close={() => { setFinding(false); composer.current?.focus(); }} />}
          <Thread key={threadKey} s={s} a={{
            thread: s.workspace.active, print: printTheme(s), toArticle: (md) => void lathe.addToArticle(md), names, go, openNotebook: () => void openNotebook(), suggest, paper: () => openForm("pdf"), showModels: () => openPane({ kind: "models", start: null }),
            showMap: () => openPane({ kind: "map" }), showEnv: () => openEnv("python"), showArticle: () => openPane({ kind: "article" }), showDashboard: () => openPane({ kind: "dashboard" }), showProjectNotes: () => openPane({ kind: "projectNotes" }), openStep: (id) => openPane({ kind: "step", id }), beside: panel.open && panel.at?.startsWith("step:") ? panel.at.slice(5) : undefined, showTable: openTable, addDb: () => setDialog("db"),
          }} />
          <Composer pictures={pictures} setPictures={setPictures} privacy={() => openSettings("privacy")} openNotebook={() => void openNotebook()} report={() => openForm("report")} paper={() => openForm("pdf")} s={s} mode={mode} setMode={setMode} draft={draft} setDraft={setDraft} inputRef={composer} />
        </main>}
        {resultsOn && (
          <section className="results pane-wrap">
            <div className="handle l" onPointerDown={drag("res")} onDoubleClick={() => setRes({ ...res, w: 560 })} />
            <PanelTabs s={s} p={panel} set={setPanel} full={full} setFull={setFull} />
            <div className="pane" key={threadKey + panel.at}>{front()}</div>
          </section>
        )}
      </div>

      <footer className="status" data-r={s.kernels.r.status} data-python={s.kernels.python.status}>
        {(["r", "python"] as const).filter((l) => s.kernels[l].status === "stopped" || s.kernels[l].problem).map((l) => (
          <button key={l} className="link-b" onClick={() => openEnv(l)}><Dot status="error" />{l === "r" ? "R" : "Python"} needs attention</button>
        ))}
        {s.workspace.connections.length > 0 && <span><Icon.db />{okDbs} of {s.workspace.connections.length} databases</span>}
        <span className="grow" />
        <button className="link-b" onClick={() => openSettings("privacy")}><Icon.shield />{s.settings.shareRows ? "AI sees column names + 20 rows" : "AI sees column names only"}</button>
      </footer>

      {drop && <div className="drop"><div><Icon.upload /><b>Drop to add to {s.project.name}</b><small>Data files are copied in. DuckDB and SQLite files are connected where they are. Notebooks open as a new thread.</small></div></div>}
      {dialog === "settings" && <SettingsDialog s={s} section={section} setSection={setSection} close={() => setDialog(null)} systemDark={systemDark} />}
      {dialog === "db" && <AddDatabase s={s} close={() => setDialog(null)} />}
      {dialog === "env" && <EnvDialog s={s} lang={envLang} setLang={setEnvLang} close={() => setDialog(null)} />}
      {dialog === "project" && <NewProject close={() => setDialog(null)} />}
      {(dialog === "palette" || dialog === "switch") && <Palette key={dialog + s.project.dir} projectsOnly={dialog === "switch"} s={s} close={() => setDialog(null)} a={{
        template: text => { setHome(false); suggest(text); requestAnimationFrame(() => composer.current?.focus()); },
        message: (id, at, text) => {
          setFinding(false); setHome(false); setJump({ key: `${s.project.dir}#${id}`, at, text });
          if (id !== s.workspace.active) void lathe.openThread(id);
        },
        openFigure, find: () => { setHome(false); setFinding(true); }, mode: (m) => { setMode(m); setTimeout(() => composer.current?.focus()); }, open: openPane,
        thread: () => setHome(false), openNotebook: () => void openNotebook(), settings: openSettings, switchProject: () => setDialog("switch"), addDb: () => setDialog("db"), newProject: () => setDialog("project"), openDb, openTable, env: openEnv,
        toggleSide: () => setSide((x) => ({ ...x, show: !x.show })), toggleResults: togglePanel, flipMode, home: () => setHome(true),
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
