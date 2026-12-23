import { useEffect, useRef, useState } from "react";
import type { PlotTheme, State, Step } from "./types";
import { Editor } from "./Editor";
import { StepError, StepOutput } from "./StepOutput";
import { FigureActions } from "./Share";
import { Icon } from "./icons";
import { DataList, ResultsList, type View } from "./Results";
import { LANG, Menu, fileUrl, keys, lathe, num, revealInThread, saved, toast, useLocal } from "./ui";

export type Form = "report" | "pdf" | "tex" | "script";
/** Something open on the right. Each is a tab; closing the last one closes the panel. */
export type Pane = { kind: "step"; id: string } | { kind: "table"; view: View } | { kind: "models"; start: number | null } | { kind: "report"; form: Form } | { kind: "scratch" } | { kind: "map" } | { kind: "dashboard" } | { kind: "projectNotes" } | { kind: "article" } | { kind: "github" };
export type PanelState = { open: boolean; panes: Pane[]; at: string | null }; // at: the pane in front, or null for the list of what can be opened
export const CLOSED: PanelState = { open: false, panes: [], at: null };

export const paneKey = (p: Pane) => p.kind === "step" ? `step:${p.id}` : p.kind === "table" ? (p.view.kind !== "db" ? `${p.view.kind}:${p.view.name}` : `db:${p.view.conn}:${p.view.schema}.${p.view.table}`) : p.kind;

const NAMES = { dashboard: "Dashboard", models: "Models", scratch: "Scratchpad", map: "Step map", projectNotes: "Project notes", article: "Article", github: "GitHub" };

/** One tab of each kind: another step or table takes the place of the one that was open, so looking around doesn't fill the row. */
export function openIn(p: PanelState, pane: Pane): PanelState {
  const at = p.panes.findIndex((x) => x.kind === pane.kind);
  return { open: true, at: paneKey(pane), panes: at < 0 ? [...p.panes, pane] : p.panes.map((x, i) => (i === at ? pane : x)) };
}
export function closeIn(p: PanelState, k: string): PanelState {
  const i = p.panes.findIndex((x) => paneKey(x) === k), panes = p.panes.filter((_, j) => j !== i);
  const next = panes[Math.min(i, panes.length - 1)];
  return { open: panes.length > 0, panes, at: p.at === k ? (next ? paneKey(next) : null) : p.at };
}

export function PanelTabs({ s, p, set, full, setFull }: { full: boolean; setFull: (on: boolean) => void; s: State; p: PanelState; set: (f: (p: PanelState) => PanelState) => void }) {
  const label = (x: Pane) => x.kind === "step" ? s.steps[x.id]?.title ?? "Step" : x.kind === "table" ? (x.view.kind === "db" ? x.view.table : x.view.name.split("/").pop()!) : x.kind === "report" ? "Report" : NAMES[x.kind];
  const icon = (x: Pane) => x.kind === "step" ? (s.steps[x.id]?.plots.length ? <Icon.plot /> : <Icon.terminal />) : x.kind === "table" ? <Icon.table /> : x.kind === "models" ? <Icon.models /> : x.kind === "scratch" ? <Icon.terminal /> : x.kind === "dashboard" ? <Icon.board /> : x.kind === "map" ? <Icon.map /> : x.kind === "github" ? <Icon.branch /> : x.kind === "article" ? <Icon.pencil /> : <Icon.doc />;
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { void strip.current?.querySelector(".tab.on")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [p.at, p.panes.length]);
  return <div className="tabs">
    <div className="tabs-s" role="tablist" ref={strip}>{p.panes.map((x) => { const k = paneKey(x); return (
      <div key={k} className={`tab ${p.at === k ? "on" : ""}`} onAuxClick={(e) => { if (e.button === 1) set((o) => closeIn(o, k)); }}>
        <button role="tab" aria-selected={p.at === k} title={label(x)} onClick={() => set((o) => ({ ...o, at: k }))}>{icon(x)}<span className="ell">{label(x)}</span></button>
        <button className="tab-x" aria-label={`Close ${label(x)}`} onClick={() => set((o) => closeIn(o, k))}><Icon.x /></button>
      </div>); })}</div>
    <button className={`icon-btn tab-new ${p.at === null ? "on" : ""}`} title="Open something" onClick={() => set((o) => ({ ...o, at: null }))}><Icon.plus /></button>
    <span className="grow" />
    {p.panes.length > 2 && <Menu align="right" button={(show, on) => <button className="icon-btn tab-all" title="Everything open" aria-expanded={on} onClick={show}>{p.panes.length}<Icon.down /></button>}>{(close) => <>
      {p.panes.map((x) => { const k = paneKey(x); return <button key={k} className="m-i" aria-current={p.at === k || undefined} onClick={() => { close(); set((o) => ({ ...o, at: k })); }}>{icon(x)}<span className="ell">{label(x)}</span></button>; })}
      <div className="m-sep" />
      {p.at && <button className="m-i" onClick={() => { close(); set((o) => ({ ...o, panes: o.panes.filter((x) => paneKey(x) === o.at) })); }}>Close the others</button>}
      <button className="m-i" onClick={() => { close(); set(() => CLOSED); }}>Close all</button></>}</Menu>}
    <button className="icon-btn" aria-pressed={full} title={full ? "Back beside the thread" : "Use the whole window"} onClick={() => setFull(!full)}>{full ? <Icon.shrink /> : <Icon.grow />}</button>
    <button className="icon-btn" title={keys("Close panel  ⌘J")} onClick={() => set((o) => ({ ...o, open: false }))}><Icon.x /></button>
  </div>;
}

const TOOLS: { name: string; text: string; icon: React.ReactNode; pane: Pane }[] = [
  { name: "Dashboard", text: "Your charts on one page, with shared filters", icon: <Icon.board />, pane: { kind: "dashboard" } },
  { name: "Article", text: "Write up the project, with the AI’s help", icon: <Icon.pencil />, pane: { kind: "article" } },
  { name: "Report", text: "This thread as a PDF, web page or LaTeX", icon: <Icon.doc />, pane: { kind: "report", form: "report" } },
  { name: "Scratchpad", text: "Try code without adding a step", icon: <Icon.terminal />, pane: { kind: "scratch" } },
];
/** Less often needed, so after what is in the thread. */
const MORE: typeof TOOLS = [
  { name: "GitHub", text: "Versions, and a private copy online", icon: <Icon.branch />, pane: { kind: "github" } },
  { name: "Project notes", text: "Definitions and units for every thread", icon: <Icon.doc />, pane: { kind: "projectNotes" } },
  { name: "Step map", text: "What builds on what", icon: <Icon.map />, pane: { kind: "map" } },
];

/** What there is to open: the report, then what the thread found, then its data. */
export function Launcher({ s, open }: { s: State; open: (p: Pane) => void }) {
  const [q, setQ] = useState("");
  const all = useRef<HTMLDivElement>(null);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (...text: string[]) => { const t = text.join(" ").toLowerCase(); return words.every((w) => t.includes(w)); };
  const tools = (list: typeof TOOLS, more = "") => { const found = list.filter((t) => has(t.name, t.text)); return found.length > 0 && <div className={`tools ${more}`}>{found.map((t) => <button key={t.name} onClick={() => open(t.pane)}>{t.icon}<span><b>{t.name}</b><small>{t.text}</small></span></button>)}</div>; };
  const hits = () => [...(all.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
  return <div className="r-list">
    <label className="find"><Icon.search /><input autoFocus value={q} placeholder="Find a figure, model or table" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => {
      if (e.key === "Enter" && q.trim()) { e.preventDefault(); hits()[0]?.click(); }
      if (e.key === "ArrowDown") { e.preventDefault(); hits()[0]?.focus(); }
      if (e.key === "Escape" && q) { e.stopPropagation(); setQ(""); }
    }} /></label>
    <div ref={all} className="r-all">
      {tools(TOOLS)}
      <ResultsList s={s} has={has} openStep={(id) => open({ kind: "step", id })} openModel={(start) => open({ kind: "models", start })} />
      <DataList s={s} has={has} open={(view) => open({ kind: "table", view })} />
      {tools(MORE, "more")}
      <p className="none">Nothing here matches “{q}”.</p>
    </div>
  </div>;
}

const drafts = new Map<string, string>(); // code you changed but haven't run, kept while you look at something else

/** One step to work on: its figure or output, with the code right there to change and run again. */
export function StepPane({ step, print, zoom, onAsk, openTable }: { step: Step; print: PlotTheme; zoom: (p: string) => void; onAsk: (text: string) => void; openTable: (n: string) => void }) {
  const [code, setCode] = useState(drafts.get(step.id) ?? step.code);
  const [was, setWas] = useState(step.code);
  if (was !== step.code) { setWas(step.code); setCode(drafts.get(step.id) ?? step.code); } // changed from elsewhere
  const changed = code !== step.code, running = step.status === "running";
  const edit = (t: string) => { setCode(t); if (t === step.code) drafts.delete(step.id); else drafts.set(step.id, t); };
  const run = () => { if (running || !code.trim()) return; drafts.delete(step.id); void lathe.rerun(step.id, code); };
  const drawn = step.plots.length > 0, [showCode, setShowCode] = useLocal("lathe.figure-code", false);
  const coding = !drawn || showCode || changed || step.status === "error"; // a figure comes first; its code when you want it
  return <div className={`step-pane ${running ? "busy" : ""}`}>
    <header className="p-h"><h2>{step.title}</h2></header>
    {step.plots.map((p, i) => <figure key={p}>
      <button className="plot-frame" onClick={() => zoom(p)} title="Click to enlarge"><img src={fileUrl(p)} alt={`Figure ${i + 1} from step ${step.n}: ${step.title}`} /></button>
      <figcaption>
        <FigureActions file={p} title={step.title} print={print} />
      </figcaption>
    </figure>)}
    <div className="ed-h">
      <button className="origin" title="Show in the thread" onClick={() => revealInThread(`step-${step.id}`)}>Step {step.n} · {LANG[step.lang]}</button>
      <span className="grow" />
      {drawn && !changed && step.status !== "error" && <button className="btn sm ghost" aria-expanded={coding} onClick={() => setShowCode(!showCode)}>{coding ? "Hide code" : "Show code"}</button>}
      {changed && <button className="btn sm ghost" onClick={() => edit(step.code)}>Undo changes</button>}
      <button className="btn sm ghost" onClick={() => onAsk(`Change step ${step.n} (${step.title}): `)}>Ask for a change</button>
      {(coding || running) && <button className={`btn sm ${changed || step.status === "ready" ? "pri" : ""}`} disabled={running} onClick={run} title={keys("Run  ⌘↵")}>{running ? <><span className="spin" />Running</> : step.status === "ready" ? "Run" : "Run again"}</button>}
    </div>
    {coding && <Editor lang={step.lang} code={code} edit={edit} run={run} label={`Code of step ${step.n}`} />}
    <StepError step={step} />
    <StepOutput step={step} open={openTable} />
    {step.made.length > 0 && <div className="vars">{step.made.map((t) => <button className="var" key={t.name} onClick={() => openTable(t.name)}><Icon.table /><code>{t.name}</code><span className="dim">{num(t.rows)} × {t.cols}</span></button>)}</div>}
  </div>;
}
