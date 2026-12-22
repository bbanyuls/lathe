import { useLayoutEffect, useRef, useState } from "react";
import type { PlotTheme, State, Step } from "./types";
import { paint } from "./paint";
import { Icon } from "./icons";
import { missingPackage } from "./Environment";
import { DataList, ResultsList, type View } from "./Results";
import { LANG, Menu, fileUrl, keys, lathe, modKey, num, revealInThread, saved, toast } from "./ui";

export type Form = "report" | "pdf" | "tex" | "script";
/** Something open on the right. Each is a tab; closing the last one closes the panel. */
export type Pane = { kind: "step"; id: string } | { kind: "table"; view: View } | { kind: "models"; start: number | null } | { kind: "report"; form: Form };
export type PanelState = { open: boolean; panes: Pane[]; at: string | null }; // at: the pane in front, or null for the list of what can be opened
export const CLOSED: PanelState = { open: false, panes: [], at: null };

export const paneKey = (p: Pane) => p.kind === "step" ? `step:${p.id}` : p.kind === "table" ? (p.view.kind === "table" ? `table:${p.view.name}` : `db:${p.view.conn}:${p.view.schema}.${p.view.table}`) : p.kind;

export function openIn(p: PanelState, pane: Pane): PanelState {
  const k = paneKey(pane), has = p.panes.some((x) => paneKey(x) === k);
  return { open: true, at: k, panes: has ? p.panes.map((x) => (paneKey(x) === k ? pane : x)) : [...p.panes, pane] };
}
export function closeIn(p: PanelState, k: string): PanelState {
  const i = p.panes.findIndex((x) => paneKey(x) === k), panes = p.panes.filter((_, j) => j !== i);
  const next = panes[Math.min(i, panes.length - 1)];
  return { open: panes.length > 0, panes, at: p.at === k ? (next ? paneKey(next) : null) : p.at };
}

export function PanelTabs({ s, p, set }: { s: State; p: PanelState; set: (f: (p: PanelState) => PanelState) => void }) {
  const label = (x: Pane) => x.kind === "step" ? s.steps[x.id]?.title ?? "Step" : x.kind === "table" ? (x.view.kind === "table" ? x.view.name : x.view.table) : x.kind === "models" ? "Models" : "Report";
  const icon = (x: Pane) => x.kind === "step" ? (s.steps[x.id]?.plots.length ? <Icon.plot /> : <Icon.terminal />) : x.kind === "table" ? <Icon.table /> : x.kind === "models" ? <Icon.models /> : <Icon.doc />;
  return <div className="tabs" role="tablist">
    {p.panes.map((x) => { const k = paneKey(x); return (
      <div key={k} className={`tab ${p.at === k ? "on" : ""}`} onAuxClick={(e) => { if (e.button === 1) set((o) => closeIn(o, k)); }}>
        <button role="tab" aria-selected={p.at === k} title={label(x)} onClick={() => set((o) => ({ ...o, at: k }))}>{icon(x)}<span className="ell">{label(x)}</span></button>
        <button className="tab-x" aria-label={`Close ${label(x)}`} onClick={() => set((o) => closeIn(o, k))}><Icon.x /></button>
      </div>); })}
    <button className={`icon-btn tab-new ${p.at === null ? "on" : ""}`} title="Open something" onClick={() => set((o) => ({ ...o, at: null }))}><Icon.plus /></button>
    <span className="grow" />
    <button className="icon-btn" title={keys("Close panel  ⌘J")} onClick={() => set((o) => ({ ...o, open: false }))}><Icon.x /></button>
  </div>;
}

/** What there is to open: the report, then what the thread found, then its data. */
export function Launcher({ s, open, onSql }: { s: State; open: (p: Pane) => void; onSql: (code: string) => void }) {
  return <div className="r-list">
    <button className="to-report" onClick={() => open({ kind: "report", form: "report" })}>
      <Icon.doc /><span><b>Report</b><small>This thread as a document. Export it as a PDF, web page, LaTeX or Quarto.</small></span><Icon.chev />
    </button>
    <ResultsList s={s} openStep={(id) => open({ kind: "step", id })} openModel={(start) => open({ kind: "models", start })} />
    <DataList s={s} open={(view) => open({ kind: "table", view })} onSql={onSql} />
  </div>;
}

const drafts = new Map<string, string>(); // code you changed but haven't run, kept while you look at something else

/** One step to work on: its figure or output, with the code right there to change and run again. */
export function StepPane({ step, print, zoom, onAsk, openTable }: { step: Step; print: PlotTheme; zoom: (p: string) => void; onAsk: (text: string) => void; openTable: (n: string) => void }) {
  const [code, setCode] = useState(drafts.get(step.id) ?? step.code);
  const [was, setWas] = useState(step.code);
  if (was !== step.code) { setWas(step.code); setCode(drafts.get(step.id) ?? step.code); } // changed from elsewhere
  const [saving, setSaving] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const changed = code !== step.code, running = step.status === "running";
  useLayoutEffect(() => { const el = area.current!; el.style.height = "0"; el.style.height = el.scrollHeight + "px"; }, [code]);
  const edit = (t: string) => { setCode(t); if (t === step.code) drafts.delete(step.id); else drafts.set(step.id, t); };
  const run = () => { if (running || !code.trim()) return; drafts.delete(step.id); void lathe.rerun(step.id, code); };
  const out = step.stdout.trim(), missing = step.error ? missingPackage(step.error) : null;
  return <div className={`step-pane ${running ? "busy" : ""}`}>
    {step.plots.map((p, i) => <figure key={p}>
      <button className="plot-frame" onClick={() => zoom(p)} title="Click to enlarge"><img src={fileUrl(p)} alt={`Figure ${i + 1} from step ${step.n}: ${step.title}`} /></button>
      <figcaption>
        <button onClick={async () => { await lathe.copyPlot(p); toast("Copied the figure"); }}><Icon.copy />Copy</button>
        <Menu align="right" button={(open, on) => <button aria-expanded={on} disabled={!!saving} onClick={open}>{saving === p ? <><span className="spin" />Drawing it for print</> : <><Icon.upload className="down" />Save<Icon.down /></>}</button>}>{(close) => <>
          <button className="m-i" onClick={async () => { close(); saved(await lathe.exportFigure(p, step.title)); }}>Image, as shown<small>PNG</small></button>
          <button className="m-i" onClick={async () => {
            close(); setSaving(p);
            try { saved(await lathe.exportFigure(p, step.title, { ...print, format: "pdf" })); } catch (e) { toast(String((e as Error).message ?? e).replace(/^Error invoking remote method '\w+': (Error: )?/, "")); } finally { setSaving(null); }
          }}>Vector, for a journal<small>PDF on white</small></button>
        </>}</Menu>
      </figcaption>
    </figure>)}
    <div className="ed-h">
      <button className="origin" title="Show in the thread" onClick={() => revealInThread(`step-${step.id}`)}>Step {step.n} · {LANG[step.lang]}</button>
      <span className="grow" />
      {changed && <button className="btn sm ghost" onClick={() => edit(step.code)}>Undo changes</button>}
      <button className="btn sm ghost" onClick={() => onAsk(`Change step ${step.n} (${step.title}): `)}>Ask for a change</button>
      <button className={`btn sm ${changed || step.status === "ready" ? "pri" : ""}`} disabled={running} onClick={run} title={keys("Run  ⌘↵")}>{running ? <><span className="spin" />Running</> : step.status === "ready" ? "Run" : "Run again"}</button>
    </div>
    <div className="ed">
      <pre aria-hidden dangerouslySetInnerHTML={{ __html: paint(code, step.lang) + "\n" }} />
      <textarea ref={area} aria-label={`Code of step ${step.n}`} value={code} spellCheck={false} onChange={(e) => edit(e.target.value)} onKeyDown={(e) => {
        if (e.key === "Enter" && modKey(e)) { e.preventDefault(); e.stopPropagation(); run(); }
        if (e.key === "Tab" && !e.shiftKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); document.execCommand("insertText", false, "  "); }
      }} />
    </div>
    {step.error && <pre className="out error">{step.error}</pre>}
    {missing && <p className="dim">Install <code>{missing.name}</code> from the step in the thread.</p>}
    {out && <pre className="out">{out}</pre>}
    {step.made.length > 0 && <div className="vars">{step.made.map((t) => <button className="var" key={t.name} onClick={() => openTable(t.name)}><Icon.table /><code>{t.name}</code><span className="dim">{num(t.rows)} × {t.cols}</span></button>)}</div>}
  </div>;
}
