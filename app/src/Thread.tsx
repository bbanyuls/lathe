import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { Item, State, Step, StepLang } from "./types";
import { Answer } from "./MathView";
import { paint } from "./paint";
import { Icon } from "./icons";
import { missingPackage } from "./Environment";
import { LANG, MODELS, Tag, Menu, fileUrl, keys, lathe, modKey, num, toast } from "./ui";
import { staleSteps } from "./stale";
import { nextAsks } from "./nextAsks";
import { evidence, facts, type Source } from "./trace";
import { Note } from "./Note";
import type { Names } from "./links";

export type Mode = "ai" | StepLang;
export type ThreadActions = { names: Names; go: (link: string) => void; openNotebook: () => void; showModels: () => void; paper: () => void; suggest: (text: string) => void; openStep: (id: string) => void; showTable: (n: string) => void; addDb: () => void };

export function Thread({ s, a }: { s: State; a: ThreadActions }) {
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const [away, setAway] = useState(false);
  const latest = () => {
    following.current = true;
    setAway(false);
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  };
  const [spot, setSpot] = useState<{ step: string; raws: string[]; k: number } | null>(null); // the number to point at in a step's output
  const show = (step: string, raws: string[], model: boolean) => { setSpot({ step, raws, k: Date.now() }); if (model) a.showModels(); };
  // What each answer could draw on. Worked out again only when a step's results or the thread change.
  const results = s.items.map((i) => (i.kind === "step" ? `${i.id}${s.steps[i.id].status}${s.steps[i.id].stdout.length}${s.steps[i.id].ms}` : i.kind === "note" ? `n${i.text}` : i.kind)).join();
  const sources = useMemo(() => new Map<number, Source[]>(s.items.flatMap((it, n) => (it.kind === "say" ? [[n, evidence(s.items.slice(0, n), s.steps, s.looks)] as const] : []))), [results, s.looks?.length]);
  // A note may talk about results anywhere in the thread, above or below it.
  const whole = useMemo(() => evidence(facts(s.items), s.steps, s.looks), [results, s.looks?.length]);
  const statuses = s.items.map((i) => (i.kind === "step" ? s.steps[i.id].status : "")).join();
  useEffect(() => {
    if (following.current || s.items.at(-1)?.kind === "you") latest();
  }, [s.items.length - s.items.filter((i) => i.kind === "note").length, s.agent.status, statuses, s.paper.status]);
  if (s.items.length === 0) return <Welcome s={s} a={a} />;
  const saved = s.restored && new Date(s.restored.saved).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const lastSteps = new Set(s.items.filter((i) => i.kind === "step").slice(-3).map((i) => (i as { id: string }).id));
  const waiting = s.items.some((i) => i.kind === "step" && s.steps[i.id].status === "proposed");
  const order = s.items.flatMap((i) => (i.kind === "step" ? [s.steps[i.id]] : []));
  const ready = order.filter((x) => x.status === "ready").length;
  const stale = staleSteps(order, s.tables, s.steps);
  const asks = stale.size || s.paper.status === "building" ? [] : nextAsks(s); // rerun first: ideas from old results would mislead
  const lastSay = s.items.findLastIndex((i) => i.kind === "say");
  const item = (it: Item, n: number) => {
    if (it.kind === "you") return <div className="you">{it.text}</div>;
    if (it.kind === "say") return <Answer last={n === lastSay} suggest={a.suggest} text={it.text} from={sources.get(n) ?? []} show={show} names={a.names} go={a.go} />;
    if (it.kind === "note") return <Note id={it.id} text={it.text} from={whole} names={a.names} go={a.go} show={show} />;
    if (it.kind === "error") return <p className="say err">{it.text}</p>;
    const step = s.steps[it.id], old = stale.get(step.id);
    return step.status === "proposed"
      ? <Proposal step={step} />
      : <Card step={step} spot={spot?.step === step.id ? spot : null} open={lastSteps.has(step.id)} a={a} stale={old && { table: old.table, n: s.steps[old.by].n }} />;
  };
  const busy = s.agent.status === "working" || order.some((x) => x.status === "running");
  return (
    <>
    <div className="scroll" ref={scroller} onScroll={e => {
      const area = e.currentTarget;
      const distance = area.scrollHeight - area.clientHeight - area.scrollTop;
      following.current = distance < 64;
      setAway(distance > 140);
    }}>
      <div className="col">
        {saved && (
          <div className="restored">
            <Icon.rerun /><span>Saved {saved}. The tables aren’t loaded yet.</span><span className="grow" />
            <button className="btn pri sm" onClick={() => lathe.rebuild()}>Rerun the kept steps</button>
          </div>
        )}
        {s.items.map((it, n) => <Fragment key={it.kind === "step" || it.kind === "note" ? it.id : n}>
          <div className="ins"><button tabIndex={-1} onClick={() => lathe.addNote(n)}><Icon.plus />Note</button></div>
          {item(it, n)}
        </Fragment>)}
        {s.agent.status === "working" && !waiting && (
          <div className="working"><span className="pulse" /><span className="shimmer">Working</span><button className="ghost-b" onClick={() => lathe.stop()}>Stop <kbd>esc</kbd></button></div>
        )}
        {s.paper.status !== "idle" && <button className="thread-paper" onClick={a.paper}>
          {s.paper.status === "building" ? <span className="spin" /> : <Icon.doc />}
          <span className="ell">{s.paper.status === "building" ? "Preparing your paper…" :
            s.paper.status === "failed" ? "Paper build failed" : s.paper.pdf?.split(/[\\/]/).pop()}</span>
          <b>{s.paper.status === "failed" ? "View details" : "View paper"} ↗</b>
        </button>}
        {asks.length > 0 && (
          <div className="next-asks" role="group" aria-label="Ask next">
            {asks.map((x) => <button key={x.label} title={x.text} onClick={() => a.suggest(x.text)}>{x.label}</button>)}
          </div>
        )}
        {ready > 0 && !busy && (
          <div className="stale-bar ready-bar" role="status">
            <span><b>{ready === 1 ? "1 step hasn’t" : `${ready} steps haven’t`} run.</b> {order.some((x) => x.status === "error") ? "Running stops at the first error." : "Read the code first if someone else wrote it."}</span>
            <span className="grow" />
            <button className="btn sm pri" onClick={() => lathe.runReady()}>{ready === 1 ? "Run it" : ready < order.length ? "Run the rest" : "Run all"}</button>
          </div>
        )}
        {stale.size > 0 && !busy && !ready && (
          <div className="stale-bar" role="status">
            <span><b>{stale.size} {stale.size === 1 ? "step is" : "steps are"} out of date.</b> Something above {stale.size === 1 ? "it" : "them"} changed after {stale.size === 1 ? "it" : "they"} ran.</span>
            <span className="grow" />
            <button className="btn sm pri" onClick={() => lathe.rerunStale()}>Rerun in order</button>
          </div>
        )}

      </div>
    </div>
    {away && <div className="latest-wrap"><button onClick={latest}><Icon.down />Latest</button></div>}
    </>
  );
}

function Welcome({ s, a }: { s: State; a: ThreadActions }) {
  const files = s.project.files;
  const dbs = s.workspace.connections.filter((c) => c.status === "ok");
  const sources = [
    ...files.map(f => ({ id: "file:" + f.name, name: f.name, database: false })),
    ...dbs.map(c => ({ id: "db:" + c.id, name: c.name, database: true })),
  ];
  const [picked, pick] = useState("");
  const source = sources.find(x => x.id === picked) ?? sources.find(x => !x.database && /\.(csv|parquet|tsv)$/i.test(x.name)) ?? sources[0];
  const target = source?.database ? `the ${source.name} database` : source?.name;
  const ideas = [
    [source?.database ? "Find related tables" : "Explore the data", source?.database
      ? `Explore ${target}. Which tables can I join, and which keys should I check first?`
      : `Summarise ${target}. Check for missing values, duplicates and unusual ranges.`],
    ["Make a chart", `Suggest a chart for ${target}. Check the units and explain what the chart shows.`],
    ["Test a hypothesis", target === "gdp.csv" ? "Using gdp.csv, do poorer countries catch up with richer ones? Show the assumptions and check residuals."
      : `Suggest a testable hypothesis for ${target}. Explain the assumptions before fitting a model.`],
    ["Plan a LaTeX paper", `Prepare a short research paper using ${target}. Start by proposing a question, then check data quality and plan a figure and a results table for LaTeX export. Ask me before fitting a model.`],
  ];
  const hasData = !!source;
  return (
    <div className="scroll">
      <div className="welcome">
        <h1>What do you want to find out?</h1>
        <p>Ask in plain language. Lathe chooses the tools and shows its work. You can review each step before it runs.</p>
        {hasData ? (
          <>
            <div className="sources">
              <label>Draft about <select value={source.id} onChange={e => pick(e.target.value)}>
                {sources.map(x => <option key={x.id} value={x.id}>{x.name}{x.database ? " · Database" : ""}</option>)}
              </select></label>
            </div>
            <div className="ideas">
              <small>Choose a draft to edit before sending</small>
              {ideas.map(([label, prompt]) => <button key={label} title={prompt} onClick={() => a.suggest(prompt)}>
                <Icon.sparkle /><span>{label}</span><Icon.pencil />
              </button>)}
            </div>
            <p className="or">Or <button onClick={() => lathe.addNote()}>write a note</button> or <button onClick={a.openNotebook}>open a notebook</button> (.Rmd, .qmd, .ipynb, .md).</p>
          </>
        ) : (
          <div className="starts">
            <button onClick={async () => { const r = await lathe.addFiles(); if (r.added.length) toast(`Added ${r.added.join(", ")}`); }}>
              <Icon.upload /><b>Add data files</b><small>CSV, Parquet, Excel or JSON. Or drop them on the window.</small>
            </button>
            <button onClick={a.openNotebook}><Icon.doc /><b>Open a notebook</b><small>R Markdown, Quarto, Jupyter or Markdown. Nothing runs until you say so.</small></button>
            <button onClick={a.addDb}><Icon.db /><b>Connect a database</b><small>DuckDB, SQLite, Postgres or MySQL, read-only.</small></button>
          </div>
        )}
      </div>
    </div>
  );
}

function InlinePlot({ src, label, open, ask }: { src: string; label: string; open: () => void; ask: () => void }) {
  const [missing, setMissing] = useState(false);
  if (missing) return <div className="result">Figure unavailable. Rerun this step to recreate it.</div>;
  return <div className="inline-plot">
    <button className="figure-image" onClick={open} title="Open the figure">
    <img loading="lazy" src={fileUrl(src)} alt={label} onError={() => setMissing(true)} />
    </button>
    <span>{label}<button onClick={ask}>Ask about this</button><button onClick={open}>Open</button></span>
  </div>;
}

const lines = (t: string) => t.split("\n");

function Card({ step, open, a, stale, spot }: { spot: { raws: string[]; k: number } | null; step: Step; open: boolean; a: ThreadActions; stale?: { table: string; n: number } }) {
  const [shown, setShown] = useState<boolean | null>(null);
  // The AI's code stays folded, its results never do. Your own recent code, failures and code that hasn't run are in view.
  const isOpen = shown ?? (step.status === "error" || step.status === "ready" || (open && step.by === "you"));
  const out = step.stdout.trim();
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!spot) return;
    requestAnimationFrame(() => (card.current?.querySelector("mark") ?? card.current)?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  }, [spot?.k]);
  const act = (e: React.MouseEvent, f: () => void) => { e.stopPropagation(); f(); };
  return (
    <div ref={card} id={`step-${step.id}`} className={`card ${step.status} ${step.kept ? "" : "left-out"} ${isOpen ? "open" : ""} ${stale ? "stale" : ""}`}>
      <div className="card-h" role="button" tabIndex={0} aria-expanded={isOpen} title={isOpen ? "Hide code" : "Show code"} onClick={() => setShown(!isOpen)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) setShown(!isOpen); }}>
        <span className="n">{step.n}</span>
        <span className="card-t">{step.title}</span>
        <span className="acts">
          <button title="Copy code" onClick={(e) => act(e, () => { void navigator.clipboard.writeText(step.code); toast("Copied the code"); })}><Icon.copy /></button>
          <button title="Open to edit" onClick={(e) => act(e, () => a.openStep(step.id))}><Icon.pencil /></button>
          {step.status !== "skipped" && step.status !== "ready" && <button title="Run again" onClick={(e) => act(e, () => lathe.rerun(step.id))}><Icon.rerun /></button>}
          {step.status === "done" && <button className={step.kept ? "" : "out"} title={step.kept ? "Leave out of the script" : "Put back in the script"} onClick={(e) => act(e, () => lathe.keep(step.id, !step.kept))}>{step.kept ? "Leave out" : "Left out"}</button>}
        </span>
        {step.uses.length > 0 && <span className="uses">{step.uses.slice(0, 3).map((u) => <code key={u}>{u}</code>)}</span>}
        {!step.kept && step.status === "done" && <span className="badge">left out</span>}
        <span className="lang-m">{LANG[step.lang]}</span>
        {step.status === "ready"
          ? <button className="run-one" title="Run this step" onClick={(e) => act(e, () => lathe.rerun(step.id))}>Run</button>
          : <span className="time">{step.status === "running" ? "running" : step.status === "skipped" ? "skipped" : step.ms < 1000 ? `${step.ms} ms` : `${(step.ms / 1000).toFixed(1)} s`}</span>}
        {step.status !== "ready" && <span className={`stat ${step.status}`}>{step.status === "done" ? <Icon.check /> : step.status === "error" ? "!" : step.status === "running" ? <span className="spin" /> : "–"}</span>}
      </div>
      {stale && (
        <div className="stale-l">
          <span><code>{stale.table}</code> changed in step {stale.n} after this ran, so these results may be out of date.</span>
          <button className="link-b" onClick={() => lathe.rerun(step.id)}>Rerun</button>
        </div>
      )}
      {isOpen && step.status !== "skipped" && <Code code={step.code} lang={step.lang} whole={shown === true} />}
      {out && <Output key={spot?.k} out={out} raws={spot?.raws} />}
      {step.error && <pre className="out error">{step.error}</pre>}
      {step.status === "error" && <InstallMissing step={step} />}
      {step.plots.map((p, i) => <InlinePlot key={p} src={p} label={`Figure ${i + 1} of step ${step.n}`} open={() => a.openStep(step.id)}
        ask={() => a.suggest(`Explain figure ${i+1} from step ${step.n} (${step.title}). What pattern matters most, and what should I check next?`)} />)}
      {step.made.length > 0 && (
        <div className="result">
          {step.made.map((t) => <TableResult key={t.name} table={t} show={a.showTable} />)}
        </div>
      )}
    </div>
  );
}

function Code({ code, lang, whole }: { code: string; lang: StepLang; whole: boolean }) {
  const [all, setAll] = useState(false);
  const rows = lines(code), cut = !whole && !all && rows.length > 16;
  return <div className="code-w">
    <pre className="code" dangerouslySetInnerHTML={{ __html: paint(cut ? rows.slice(0, 12).join("\n") : code, lang) }} />
    {cut && <button className="more" onClick={() => setAll(true)}>Show all {rows.length} lines</button>}
  </div>;
}

/** A step's printed output, cut when it's long, unless it holds the numbers being pointed at. */
function Output({ out, raws = [] }: { out: string; raws?: string[] }) {
  const [all, setAll] = useState(false);
  const parts = raws.length ? out.split(new RegExp(`(?<![\\w.])(${raws.map((r) => r.replace(/[.+]/g, "\\$&")).join("|")})(?![\\w]|\\.\\d)`)) : [out];
  if (parts.length > 1) return <pre className="out">{parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}</pre>;
  const rows = lines(out), cut = !all && rows.length > 14;
  return <>
    <pre className={`out ${all ? "all" : ""}`}>{cut ? rows.slice(0, 10).join("\n") : out}</pre>
    {cut && <button className="more" onClick={() => setAll(true)}>Show all {num(rows.length)} lines</button>}
  </>;
}

/** A step failed because a package isn't installed: offer to install it into this project's environment and run the step again. */
function InstallMissing({ step }: { step: Step }) {
  const m = missingPackage(step.error);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!m) return null;
  return (
    <div className="fix">
      <Icon.bolt />
      <span>{error ?? <><code>{m.name}</code> isn't installed in this project's {m.lang === "r" ? "R" : "Python"}.</>}</span>
      <button className="btn sm pri" disabled={busy} onClick={async () => {
        setBusy(true); setError(null);
        const r = await lathe.install(m.lang, [m.name]);
        if (r.ok) await lathe.rerun(step.id); else setError(r.error ?? "The install failed.");
        setBusy(false);
      }}>{busy ? <><span className="spin" />Installing {m.name}</> : `Install ${m.name} and run again`}</button>
    </div>
  );
}

function TableResult({ table, show }: { table: Step["made"][number]; show: ThreadActions["showTable"] }) {
  const { name, rows, cols, diff: d } = table;
  const before = d && (d.cols_before ?? cols - d.added_columns.length + d.removed_columns.length);
  const names = d ? [...d.added_columns.map(c => "+" + c), ...d.removed_columns.map(c => "−" + c)] : [];
  const delta = (n: number) => n ? (n > 0 ? "+" : "−") + num(Math.abs(n)) : "—";
  return (
    <div className="table-result">
      <button className="made" title="Open current table" onClick={() => show(name)}>
        <Icon.table /><code>{name}</code><span>{num(rows)} × {num(cols)}</span>
      </button>
      {d && before !== null && (
        <details className="comparison" onToggle={(e) => { if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: "nearest" }); }}>
          <summary>Compare{rows !== d.rows_before && ` · ${delta(rows - d.rows_before)} rows`}
            {names.length > 0 && ` · ${names.slice(0, 2).join(", ")}${names.length > 2 ? " …" : ""}`}
          </summary>
          <table aria-label={`Changes to ${name}`}>
            <thead><tr><th></th><th>Before</th><th>After</th><th>Change</th></tr></thead>
            <tbody>
              <tr><th>Rows</th><td>{num(d.rows_before)}</td><td>{num(rows)}</td><td>{delta(rows - d.rows_before)}</td></tr>
              <tr><th>Columns</th><td>{num(before)}</td><td>{num(cols)}</td><td>{delta(cols - before)}</td></tr>
            </tbody>
          </table>
          {d.added_columns.length > 0 && <div><b>Added</b> <code>{d.added_columns.join(", ")}</code></div>}
          {d.removed_columns.length > 0 && <div><b>Removed</b> <code>{d.removed_columns.join(", ")}</code></div>}
          {!d.added_columns.length && !d.removed_columns.length && <div>Same column names</div>}
        </details>
      )}
    </div>
  );
}

function Proposal({ step }: { step: Step }) {
  const [code, setCode] = useState(step.code);
  const [editing, setEditing] = useState(false);
  const run = () => lathe.decide(step.id, "run", code);
  useEffect(() => {
    if (editing) return;
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.("textarea, input");
      if (typing) return;
      if (e.key === "Enter") { e.preventDefault(); run(); }
      if (e.key === "e") { e.preventDefault(); setEditing(true); }
      if (e.key === "s") { e.preventDefault(); void lathe.decide(step.id, "skip"); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });
  return (
    <div className="next">
      <div className="next-t"><span className="n">{step.n}</span><Tag lang={step.lang} /><b>{step.title}</b><span className="grow" /><span className="dim">The AI wants to run this</span></div>
      {editing
        ? <textarea className="code edit" value={code} spellCheck={false} autoFocus rows={Math.min(16, code.split("\n").length + 1)}
            onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && modKey(e)) run(); if (e.key === "Escape") setEditing(false); }} />
        : <pre className="code" dangerouslySetInnerHTML={{ __html: paint(code, step.lang) }} />}
      <div className="btns">
        <button className="btn pri" onClick={run}>Run <kbd>{editing ? keys("⌘↵") : "↵"}</kbd></button>
        {!editing && <button className="btn" onClick={() => setEditing(true)}>Edit <kbd>E</kbd></button>}
        <button className="btn ghost" onClick={() => lathe.decide(step.id, "skip")}>Skip <kbd>S</kbd></button>
      </div>
    </div>
  );
}

export function Composer({ s, openNotebook, report, paper, mode, setMode, draft, setDraft, inputRef }: {
  s: State; openNotebook: () => void; report: () => void; paper: () => void; mode: Mode; setMode: (m: Mode) => void; draft: string; setDraft: (t: string) => void; inputRef: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const working = s.agent.status === "working";
  const blocked = s.items.some((i) => i.kind === "step" && s.steps[i.id].status === "proposed");
  const send = () => {
    const t = draft.trim();
    if (!t) return;
    if (mode === "ai" && t === "/paper") {
      if (s.paper.status === "building") { paper(); return; }
      if (!Object.values(s.steps).some(step => step.kept && step.status === "done")) {
        toast("Run and keep an analysis step before building a paper");
        return;
      }
    }
    if (mode === "ai") { if (working) return; void lathe.ask(t); } else { void lathe.runCode(mode, t); setMode("ai"); }
    setDraft("");
  };
  useEffect(() => { const el = inputRef.current; if (el) { el.style.height = "auto"; el.style.height = Math.min(260, el.scrollHeight) + "px"; } }, [draft, mode]);
  const placeholder = mode === "ai"
    ? working ? (blocked ? "Run or skip the step above to continue" : "Working… press Esc to stop") : s.items.length ? "Ask a follow-up" : "Ask about your data"
    : `Write ${LANG[mode]} · ${keys("⌘↵")} runs it in this thread`;
  return (
    <div className="composer-wrap">
      <div className={`composer ${mode !== "ai" ? "code-mode" : ""}`}>
        {mode === "ai" && draft.startsWith("/") && "/paper".startsWith(draft) &&
          <button className="slash-paper" onClick={() => { setDraft("/paper"); inputRef.current?.focus(); }}>
            <Icon.doc /><b>/paper</b> Build a PDF from the current results
          </button>}
        <textarea ref={inputRef} value={draft} placeholder={placeholder} spellCheck={mode === "ai"} rows={mode === "ai" ? 1 : 3}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (!e.nativeEvent.isComposing && e.key === "Enter" && (mode === "ai" ? !e.shiftKey : modKey(e))) { e.preventDefault(); send(); }
          }} />
        <div className="cbar">
          <Menu className="compose-menu" button={(open, shown) => (
            <button className="icon-btn compose-tools" title="Add data or write code" aria-label="Message tools" aria-expanded={shown} onClick={open}><Icon.plus /></button>
          )}>{close => <>
            <button className="m-i" onClick={async () => { close(); await lathe.addFiles(); }}><Icon.upload />Add data files…</button>
            <button className="m-i" onClick={() => { close(); openNotebook(); }}><Icon.doc />Open a notebook…</button>
            <button className="m-i" onClick={() => { close(); void lathe.addNote(); }}><Icon.pencil />Write a note</button>
            <div className="m-sep" />
            <div className="m-h">Write code yourself</div>
            {(["sql", "r", "python"] as const).map(lang =>
              <button className="m-i" key={lang} onClick={() => { close(); setMode(lang); inputRef.current?.focus(); }}>{LANG[lang]}</button>)}
          </>}</Menu>
          {mode === "ai" ? <button className="paper-link" title="See this thread as a report" onClick={report}><Icon.doc />Report</button> :
            <button className="paper-link" onClick={() => { setMode("ai"); inputRef.current?.focus(); }} title="Return to chat">{LANG[mode]} <Icon.x /></button>}
          <span className="grow" />
          {mode === "ai" && (
            <label className="model">
              <select value={s.settings.model} onChange={(e) => lathe.settings({ model: e.target.value })}>
                {MODELS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
              <Icon.down />
            </label>
          )}
          {mode === "ai" && working
            ? <button className="send stop" onClick={() => lathe.stop()} title="Stop  Esc"><Icon.stop /></button>
            : <button className="send" onClick={send} disabled={!draft.trim()} title={mode === "ai" ? "Send  ↵" : keys("Run  ⌘↵")}><Icon.send /></button>}
        </div>
      </div>
    </div>
  );
}
