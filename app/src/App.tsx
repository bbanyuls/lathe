import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Attached, Figure, State, StepLang } from "./types";
import { applyTheme, plotTheme } from "./theme";
import { Icon } from "./icons";
import { Dot, IS_MAC, Kbd, Toasts, addFiles, revealInThread, fileUrl, keys, lathe, modKey, plain, toast, useLocal, unfold } from "./ui";
import { Sidebar, type Page } from "./Sidebar";
import { ProjectHome } from "./ProjectHome";
import { Dashboard } from "./Dashboard";
import { EnvDialog } from "./Environment";
import { MAX_PICTURES, isPicture, keepPictures } from "./pictures";
import { GitHubPane } from "./GitHubPane";
import { Composer, Start, Thread, type Mode, attach } from "./Thread";
import { Forms, ModelsView, PaperView, ScriptView, TableView, printTheme } from "./Results";
import { CLOSED, Launcher, PanelTabs, StepPane, openIn, paneKey, type Form, type Pane, type PanelState } from "./Panel";
import { Scratchpad } from "./Scratch";
import { ProjectNotesView } from "./ProjectNotesView";
import { MapView } from "./MapView";
import { Find } from "./Find";
import { Glance } from "./Glance";
import { ArticleView } from "./ArticleView";
import { ReportView } from "./Report";
import { NOTEBOOK } from "./notebook";
import { target, type Names } from "./links";
import { AddDatabase, Lightbox, NewProject, Palette, SettingsPage, type SettingsSection } from "./dialogs";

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

/** How wide the window is, to tell whether something fits beside the thread. */
function useWindowWidth() {
  const [width, set] = useState(innerWidth);
  useEffect(() => { const f = () => set(innerWidth); addEventListener("resize", f); return () => removeEventListener("resize", f); }, []);
  return width;
}

const PAGES: Record<Page, string> = { home: "Overview", dashboard: "Dashboard", article: "Article" };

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
  const [files, setFiles] = useState<Attached[]>([]); // the same, for data
  const [full, setFull] = useState(false); // the side panel over the whole window
  const [jump, setJump] = useState<{ key: string; at: number; text: string } | null>(null);
  const [finding, setFinding] = useState(false);
  const stay = useRef(""); // the project being opened from the library, which stays in view
  const [page, turnTo] = useState<Page | null>(null); // a page of the project, in place of the thread and its results
  const setPage: typeof turnTo = (p) => { setDialog((d) => (d === "settings" ? null : d)); turnTo(p); }; // going anywhere leaves the settings
  const [side, setSide] = useLocal("lathe.side", { show: true, w: 248 });
  const [res, setRes] = useLocal("lathe.panel", { w: 560 });
  const [glance, setGlance] = useLocal("lathe.glance", true), [peek, setPeek] = useState(false); // the card beside the thread; peek: over it, in a narrow window
  const width = useWindowWidth();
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
  const drafts = useRef(new Map<string, { draft: string; mode: Mode; files: Attached[]; pictures: string[] }>());
  const editing = useRef("");
  useLayoutEffect(() => {
    if (!threadKey) return;
    if (editing.current === threadKey) {
      if (draft || pictures.length || files.length || mode !== "ai") drafts.current.set(threadKey, { draft, mode, files, pictures });
      else drafts.current.delete(threadKey);
      return;
    }
    editing.current = threadKey;
    const saved = drafts.current.get(threadKey);
    setPage(stay.current && stay.current === s?.project.dir ? "home" : null); stay.current = ""; setFinding(false);
    setPictures(saved?.pictures ?? []);
    setFiles(saved?.files ?? []); setDraft(saved?.draft ?? ""); setMode(saved?.mode ?? "ai");
  }, [threadKey, draft, mode, files, pictures]);
  const settings = dialog === "settings";
  useEffect(() => { if (!settings) composer.current?.focus(); }, [threadKey, settings]);
  useEffect(() => setPeek(false), [threadKey, width]);

  useEffect(() => {
    if (!jump || threadKey !== jump.key || page) return;
    const frame = requestAnimationFrame(() => {
      const item = s?.items[jump.at];
      const target = document.querySelector(`.thread [data-at="${jump.at}"]`) ?? document.querySelector(`.thread .ins[data-position="${jump.at}"]`)?.nextElementSibling;
      if (target && item && "text" in item && item.text === jump.text) {
        unfold(target);
        requestAnimationFrame(() => target.scrollIntoView({ block: "center" }));
        target.animate([{ backgroundColor: "var(--soft)" }, { backgroundColor: "transparent" }], 1800);
      } else toast("This message changed. Search again to find it.");
      setJump(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [jump, threadKey, page]);
  const panel = panels[threadKey] ?? CLOSED;
  const setPanel = (f: (p: PanelState) => PanelState) => setPanels((all) => ({ ...all, [threadKey]: f(all[threadKey] ?? CLOSED) }));
  const openPane = (pane: Pane) => { setPage(null); setPanel((p) => openIn(p, pane)); };
  /** A figure opens beside the thread that drew it, going there first if need be. */
  const openFigure = (f: Pick<Figure, "step" | "thread">) => {
    setPage(null);
    const key = `${s!.project.dir}#${f.thread}`;
    setPanels((all) => ({ ...all, [key]: openIn(all[key] ?? CLOSED, { kind: "step", id: f.step }) }));
    if (f.thread !== s!.workspace.active) void lathe.openThread(f.thread);
  };
  const openForm = (form: Form) => openPane({ kind: "report", form });
  const togglePanel = () => {
    if (page === "dashboard" || page === "article") return openPane({ kind: page }); // the page moves beside the thread
    if (panel.open && !page) composer.current?.focus();
    setPage(null); setPanel((p) => ({ ...p, open: !!page || settings || !p.open }));
  };

  const suggest = (text: string) => {
    setFull(false);
    if (draft && mode !== "ai") { toast("Finish your code draft before adding a question"); return; }
    setMode("ai");
    setDraft(old => old ? old + "\n" + text : text);
    if (page === "dashboard" || page === "article") { // asked from there: it stays in view beside the question
      openPane({ kind: page });
      requestAnimationFrame(() => composer.current?.focus()); // the question box isn't on screen until then
    } else composer.current?.focus();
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
      else if (m && e.shiftKey && k === "h") { e.preventDefault(); setPage((p) => (p === "home" ? null : "home")); }
      else if (m && !e.shiftKey && k === "f" && !page && !settings) { e.preventDefault(); setFinding(true); dispatchEvent(new Event("lathe-find")); }
      else if (m && k === "n") { e.preventDefault(); void lathe.newThread(); }
      else if (m && k === "o") { e.preventDefault(); void lathe.openProject(); }
      else if (m && k === ",") { e.preventDefault(); openSettings(); }
      else if (m && k === "b") { e.preventDefault(); setSide((x) => ({ ...x, show: !x.show })); }
      else if (m && e.shiftKey && k === "j") { e.preventDefault(); openPane({ kind: "scratch" }); }
      else if (m && k === "j") { e.preventDefault(); togglePanel(); }
      else if (m && k === "l") { e.preventDefault(); setMode("ai"); composer.current?.focus(); }
      else if (m && !page && /^[1-9]$/.test(k) && panel.panes[+k - 1]) { e.preventDefault(); openPane(panel.panes[+k - 1]); }
      else if (e.key === "Escape") {
        if (zoom) setZoom(null);
        else if (dialog) setDialog(null);
        else if (!e.defaultPrevented && s?.agent.status === "working") void lathe.stop();
      }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  // What is written there is seen there: it opens beside the thread when the AI writes, or you add something to it. A page you are on stays.
  const beside = useRef(setPanel); beside.current = setPanel;
  useEffect(() => lathe.onArticle((_, edit) => { if (edit) beside.current((p) => openIn(p, { kind: "article" })); }), []);

  const building = s?.paper.status === "building";
  useEffect(() => {
    if (building) openForm("pdf");
  }, [building, threadKey]);

  // What [[links]] can name. Kept the same object until a name changes, so answers aren't rendered again for nothing.
  const nameKey = s ? JSON.stringify([s.items.flatMap((i) => (i.kind === "step" ? [[i.id, s.steps[i.id].n, s.steps[i.id].title, s.steps[i.id].plots]] : [])), Object.keys(s.tables), s.workspace.threads.map((t) => [t.id, t.title]), s.workspace.active]) : "";
  const names = useMemo<Names>(() => !s ? { steps: [], tables: [], threads: [] } : {
    steps: s.items.flatMap((i) => (i.kind === "step" ? [{ id: i.id, n: s.steps[i.id].n, title: s.steps[i.id].title, plots: s.steps[i.id].plots }] : [])),
    tables: Object.keys(s.tables), threads: s.workspace.threads.filter((t) => t.id !== s.workspace.active).map((t) => ({ id: t.id, title: t.title })),
  }, [nameKey]);

  if (!s) return <div className="app" />;
  const addPictures = async (images: File[]) => {
    try {
      const current = () => editing.current === threadKey;
      const kept = await keepPictures(images.slice(0, MAX_PICTURES - pictures.length), current);
      if (!current()) return;
      setPictures(p => [...p, ...kept].slice(0, MAX_PICTURES));
      setMode("ai");
      composer.current?.focus();
    } catch (err) { toast(plain(err)); }
  };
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
  const fresh = s.items.length === 0; // nothing asked yet: the question box sits under the question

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
  const resultsOn = panel.open && !page && !settings, wide = resultsOn && full;
  const sidebar = side.show ? (resultsOn ? `min(${side.w}px, 100% - 780px)` : `${side.w}px`) : "0px";
  const results = `min(${res.w}px, 100% - ${sidebar} - 420px)`;
  const cols = [side.show && sidebar, !wide && "minmax(420px, 1fr)", resultsOn && (wide ? "minmax(0, 1fr)" : results)].filter(Boolean).join(" ");

  const roomy = width - (side.show ? side.w : 0) >= 1080, carded = !page && !settings && !fresh && !resultsOn, card = carded && (roomy ? glance : peek);

  /** The project's own pages: whole when you go to them, beside the thread when you want both. */
  const pageView = (p: "dashboard" | "article") => p === "dashboard"
    ? <Dashboard s={s} ask={suggest} open={(view) => openPane({ kind: "table", view })} />
    : <ArticleView s={s} onAsk={suggest} openPart={(x) => openFigure({ step: x.step, thread: x.thread })} />;
  const front = () => {
    const pane = panel.panes.find((p) => paneKey(p) === panel.at);
    if (!pane) return <Launcher s={s} open={openPane} />;
    if (pane.kind === "step") return s.steps[pane.id] && <StepPane step={s.steps[pane.id]} print={printTheme(s)} zoom={setZoom} onAsk={suggest} openTable={openTable} />;
    if (pane.kind === "scratch") return <Scratchpad s={s} id={threadKey} zoom={setZoom} />;
    if (pane.kind === "map") return <MapView s={s} openStep={(id) => openPane({ kind: "step", id })} />;
    if (pane.kind === "dashboard" || pane.kind === "article") return pageView(pane.kind);
    if (pane.kind === "projectNotes") return <ProjectNotesView s={s} />;
    if (pane.kind === "github") return <GitHubPane s={s} />;
    if (pane.kind === "models") return <ModelsView key={pane.start} s={s} start={pane.start} onAsk={suggest} />;
    if (pane.kind === "table") return <TableView dashboard={() => openPane({ kind: "dashboard" })} s={s} view={pane.view} pick={(view) => openPane({ kind: "table", view })} onSql={(sql) => edit("sql", sql)}
      onLoad={(sql, name, title) => { void lathe.runCode("sql", sql, name, title); toast(`A new step makes ${name}`); }} onAsk={suggest} />;
    const forms = <Forms form={pane.form} pick={openForm} />;
    return pane.form === "report" ? <ReportView s={s} names={names} forms={forms} systemDark={systemDark} />
      : pane.form === "script" ? <ScriptView s={s} forms={forms} />
      : <PaperView s={s} source={pane.form === "tex"} toPdf={() => openForm("pdf")} forms={forms} />;
  };

  return (
    <div className="app" data-r={s.kernels.r.status} data-python={s.kernels.python.status}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrop(true); } }}
      onDragLeave={(e) => { if (!e.relatedTarget) setDrop(false); }}
      onDrop={async (e) => {
        e.preventDefault(); setDrop(false);
        const shown = [...e.dataTransfer.files].filter(isPicture);
        if (shown.length) void addPictures(shown);
        if ([...e.dataTransfer.files].every(isPicture)) return;
        const paths = [...e.dataTransfer.files].filter((f) => !isPicture(f)).map((f) => lathe.pathFor(f)).filter(Boolean);
        const docs = paths.filter((p) => NOTEBOOK.test(p)), data = paths.filter((p) => !NOTEBOOK.test(p));
        for (const d of docs) await openNotebook(d);
        if (docs.length && !data.length) return;
        const from = await addFiles(data);
        if (from.length && editing.current === threadKey) { setFiles((f) => attach(f, from)); setMode("ai"); } composer.current?.focus();
      }}>
      <div className="body" style={{ gridTemplateColumns: cols }}>
        {side.show && (
          <div className="pane-wrap">
            <Sidebar s={s} a={{ projectNotes: () => openPane({ kind: "projectNotes" }), openTable, openFigure, figure: resultsOn && panel.at?.startsWith("step:") ? panel.at.slice(5) : undefined, openFile: (name) => openPane({ kind: "table", view: { kind: "file", name } }), openDb, addDb: () => setDialog("db"), newProject: () => setDialog("project"), env: openEnv, settings: openSettings, page, show: setPage, search: () => setDialog("palette"), hide: () => setSide({ ...side, show: false }), flipMode }} />
            <div className="handle r" onPointerDown={drag("side")} onDoubleClick={() => setSide({ ...side, w: 248 })} />
          </div>
        )}
        <div className="center" hidden={wide}>
          <header className="titlebar">
            {!side.show && <button className="icon-b" title={keys("Sidebar  ⌘B")} onClick={() => setSide({ ...side, show: true })}><Icon.sidebar /></button>}
            {settings ? <span className="crumb-now">Settings</span> : <><button className="crumb" title={keys("Switch project  ⌘⇧P")} aria-haspopup="dialog" onClick={() => setDialog("switch")}><b>{s.project.name}</b><Icon.down /></button>
            <span className="sep">/</span>
            {page ? <span className="crumb-now">{PAGES[page]}</span> : <ThreadTitle id={s.workspace.active} title={thread?.title ?? "New thread"} />}</>}
            <span className="grow" />
            {!side.show && (["r", "python"] as const).filter((l) => s.kernels[l].status === "stopped" || s.kernels[l].problem).map((l) => (
              <button key={l} className="link-b" onClick={() => openEnv(l)}><Dot status="error" />{l === "r" ? "R" : "Python"} needs attention</button>
            ))}
            {!page && !settings && !fresh && <button className="paper-link" title="See this thread as a report" onClick={() => openForm("report")}><Icon.doc />Report</button>}
            {carded && <button className="icon-b glance-b" title="At a glance: what this thread found, and what is left of your plan" aria-label="At a glance" aria-pressed={card} onClick={() => (roomy ? setGlance(!glance) : setPeek(!peek))}><Icon.thread /></button>}
            {!resultsOn && !settings && <button className="icon-b" title={keys(page === "dashboard" || page === "article" ? "Beside the thread  ⌘J" : "Side panel  ⌘J")} onClick={togglePanel}><Icon.panel /></button>}
          </header>
          {settings ? <SettingsPage s={s} section={section} setSection={setSection} close={() => setDialog(null)} systemDark={systemDark} />
          : page === "home" ? (
            <main className="thread home-main"><ProjectHome s={s} open={(id) => { setPage(null); if (id !== s.workspace.active) void lathe.openThread(id); }} openProject={(dir) => { stay.current = dir; void lathe.openProject(dir); }} newProject={() => setDialog("project")} /></main>
          ) : page ? (
            <main className="thread"><div className="pane whole" key={threadKey + page}>{pageView(page)}</div></main>
          ) : <main className={`thread ${fresh ? "fresh" : ""} ${card && roomy ? "carded" : ""}`}>
            {card && <Glance s={s} open={openPane} usage={() => openSettings("usage")} />}
            {finding && <Find changed={s.items} close={() => { setFinding(false); composer.current?.focus(); }} />}
            <Thread key={threadKey} s={s} a={{
              thread: s.workspace.active, print: printTheme(s), toArticle: (md) => void lathe.addToArticle(md), names, go, openNotebook: () => void openNotebook(), suggest, paper: () => openForm("pdf"), showModels: () => openPane({ kind: "models", start: null }),
              showMap: () => openPane({ kind: "map" }), showEnv: () => openEnv("python"), showArticle: () => openPane({ kind: "article" }), showDashboard: () => openPane({ kind: "dashboard" }), showProjectNotes: () => openPane({ kind: "projectNotes" }), openStep: (id) => openPane({ kind: "step", id }), beside: panel.open && panel.at?.startsWith("step:") ? panel.at.slice(5) : undefined, showTable: openTable, addDb: () => setDialog("db"),
            }} />
            <Composer key={"composer:" + threadKey} add={addPictures} files={files} setFiles={setFiles} pictures={pictures} setPictures={setPictures} privacy={() => openSettings("privacy")} openNotebook={() => void openNotebook()} paper={() => openForm("pdf")} s={s} mode={mode} setMode={setMode} draft={draft} setDraft={setDraft} inputRef={composer} />
            {fresh && <Start s={s} suggest={suggest} openNotebook={() => void openNotebook()} addDb={() => setDialog("db")} />}
          </main>}
        </div>
        {resultsOn && (
          <section className="results pane-wrap">
            <div className="handle l" onPointerDown={drag("res")} onDoubleClick={() => setRes({ ...res, w: 560 })} />
            <PanelTabs s={s} p={panel} set={setPanel} full={full} setFull={setFull} />
            <div className="pane" key={threadKey + panel.at}>{front()}</div>
          </section>
        )}
      </div>

      {drop && <div className="drop"><div><Icon.upload /><b>Drop to add to {s.project.name}</b><small>Data files are copied in. DuckDB and SQLite files are connected where they are. Notebooks open as a new thread.</small></div></div>}
      {dialog === "db" && <AddDatabase s={s} close={() => setDialog(null)} />}
      {dialog === "env" && <EnvDialog s={s} lang={envLang} setLang={setEnvLang} close={() => setDialog(null)} />}
      {dialog === "project" && <NewProject close={() => setDialog(null)} />}
      {(dialog === "palette" || dialog === "switch") && <Palette key={dialog + s.project.dir} projectsOnly={dialog === "switch"} s={s} close={() => setDialog(null)} a={{
        template: text => { setPage(null); suggest(text); requestAnimationFrame(() => composer.current?.focus()); },
        message: (id, at, text) => {
          setFinding(false); setPage(null); setJump({ key: `${s.project.dir}#${id}`, at, text });
          if (id !== s.workspace.active) void lathe.openThread(id);
        },
        openFigure, find: () => { setPage(null); setFinding(true); }, mode: (m) => { setMode(m); setTimeout(() => composer.current?.focus()); }, open: openPane, show: setPage,
        thread: () => setPage(null), openNotebook: () => void openNotebook(), settings: openSettings, switchProject: () => setDialog("switch"), addDb: () => setDialog("db"), newProject: () => setDialog("project"), openDb, openTable, env: openEnv,
        toggleSide: () => setSide((x) => ({ ...x, show: !x.show })), toggleResults: togglePanel, flipMode,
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
