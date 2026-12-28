import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Attached, Item, Live, PlotTheme, Queued, State, Step, StepLang } from "./types";
import { Answer, Writing } from "./MathView";
import { paint } from "./paint";
import { diffLines } from "./diff";
import { Editor } from "./Editor";
import { Permissions } from "./Permissions";
import { RISKS } from "./risk";
import { embed } from "./article";
import { Icon } from "./icons";
import { LANG, MODELS, CodexOptions, Menu, addFiles, fileUrl, keys, lathe, modKey, num, plain, toast } from "./ui";
import { staleSteps } from "./stale";
import { nextAsks, results as resultsOf } from "./nextAsks";
import { evidence, facts, type Source } from "./trace";
import { Note } from "./Note";
import { Setup } from "./Setup";
import { MAX_PICTURES, isPicture } from "./pictures";
import { StepError, StepOutput } from "./StepOutput";
import { FigureActions } from "./Share";
import type { Names } from "./links";
import { Picks, match, type Pick } from "./Picks";

export type Mode = "ai" | StepLang;
export type ThreadActions = { showEnv: () => void; thread: string; print: PlotTheme; toArticle: (md: string) => void; showArticle: () => void; showDashboard: () => void; names: Names; go: (link: string) => void; openNotebook: () => void; showModels: () => void; showMap: () => void; showProjectNotes: () => void; paper: () => void; suggest: (text: string) => void; openStep: (id: string) => void; beside?: string; showTable: (n: string) => void; addDb: () => void };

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
  // The room for the thread changes when the message box or the queue grows: stay at the end if you were there.
  const room = useRef(0), empty = s.items.length === 0;
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const seen = new ResizeObserver(() => { room.current = el.clientHeight; if (following.current) latest(); });
    seen.observe(el);
    return () => seen.disconnect();
  }, [empty]);
  if (empty) return <Welcome s={s} a={a} />;
  const saved = s.restored && new Date(s.restored.saved).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const lastSteps = new Set(s.items.filter((i) => i.kind === "step").slice(-3).map((i) => (i as { id: string }).id));
  const waiting = s.items.some((i) => i.kind === "step" && s.steps[i.id].status === "proposed");
  const order = s.items.flatMap((i) => (i.kind === "step" ? [s.steps[i.id]] : []));
  const ready = order.filter((x) => x.status === "ready").length;
  const stale = staleSteps(order, s.tables, s.steps);
  const asks = stale.size || s.paper.status === "building" ? [] : nextAsks(s); // rerun first: ideas from old results would mislead
  const lastSay = s.items.findLastIndex((i) => i.kind === "say");
  const working = s.agent.status === "working", lastStep = order.at(-1);
  // Failed, and the AI is at work on it: the error is its business, not yours.
  const fixing = (x: Step) => working && x.status === "error" && (s.agent.fixing === x.id || (x.by === "ai" && x === lastStep));
  // Said on the way to an answer: the AI goes on after it.
  const brief = (n: number) => { const next = s.items.slice(n + 1).find((i) => i.kind !== "note" && i.kind !== "learned" && i.kind !== "wrote" && i.kind !== "read"); return next ? next.kind === "say" || (next.kind === "step" && s.steps[next.id].by === "ai") : working; };
  const item = (it: Item, n: number) => {
    if (it.kind === "you") return <You files={it.files} pictures={it.pictures} saved={s.workspace.templates.includes(it.text)} text={it.text} again={it.at !== undefined && !working ? (text) => void lathe.askAgain(n, text) : undefined} />;
    if (it.kind === "say") return <Answer last={n === lastSay} brief={brief(n)} suggest={a.suggest} text={it.text} from={sources.get(n) ?? []} show={show} names={a.names} go={a.go} />;
    if (it.kind === "note") return <Note id={it.id} text={it.text} from={whole} names={a.names} go={a.go} show={show} />;
    if (it.kind === "learned") {
      const f = s.workspace.facts.find((x) => x.id === it.id);
      return f && <div className="learned"><Icon.doc /><button className="link" title="See what it knows about this project" onClick={a.showProjectNotes}>Noted for this project</button><span>{f.text}</span><button className="link" onClick={() => lathe.forgetFact(f.id)}>Forget</button></div>;
    }
    if (it.kind === "wrote" && it.to === "dashboard") return <div className="learned"><Icon.plot /><button className="link" onClick={a.showDashboard}>Added to the dashboard</button></div>;
    if (it.kind === "wrote") return <div className="learned"><Icon.pencil /><button className="link" onClick={a.showArticle}>Changed the article</button></div>;
    if (it.kind === "search") return <div className="learned"><Icon.search /><span>Web search</span><span className="ell" title={it.text}>{it.text}</span></div>;
    if (it.kind === "read") return <div className="learned"><Icon.link /><span>Read</span><button className="link ell" title={`Open ${it.url}`} onClick={() => void lathe.openLink(it.url.replace(/^http:/, "https:"))}>{it.url.replace(/^https?:\/\/(www\.)?/, "")}</button></div>;
    if (it.kind === "error") return <><p className="say err">{it.text}</p>{n === s.items.length - 1 && <Setup s={s} only />}</>;
    const step = s.steps[it.id], old = stale.get(step.id);
    return step.status === "proposed" ? null // it waits right above the message box
      : <Card step={step} spot={spot?.step === step.id ? spot : null} open={lastSteps.has(step.id)} fixing={fixing(step)} busy={working} a={a} stale={old && { table: old.table, n: s.steps[old.by].n }} />;
  };
  const keyOf = (n: number) => { const it = s.items[n]; return it.kind === "step" || it.kind === "note" || it.kind === "learned" || it.kind === "wrote" || it.kind === "read" ? it.id : n; };
  // The thread in pieces: an item on its own, or steps that were only working, one after another, folded into a line.
  // What the AI said between them is news while it works. Once the answer is there it folds with them.
  const parts: { at: number; folded: number[] }[] = [], asked = s.items.findLastIndex((i) => i.kind === "you");
  s.items.forEach((it, n) => {
    const fold = it.kind === "step" ? !stale.has(it.id) && onlyWorking(s.steps[it.id]) : it.kind === "say" && (!working || n < asked) && brief(n), last = parts.findLast((p) => !["learned", "wrote", "read"].includes(s.items[p.at].kind)); // noting something doesn't break up the work around it
    if (fold && last?.folded.length) last.folded.push(n); else parts.push({ at: n, folded: fold ? [n] : [] });
  });
  const stepsIn = (folded: number[]) => folded.flatMap((n) => { const it = s.items[n]; return it.kind === "step" ? [s.steps[it.id]] : []; });
  const pieces = parts.flatMap((p) => (p.folded.length && !stepsIn(p.folded).length ? p.folded.map((at) => ({ at, folded: [] })) : [p])); // words alone stay in view
  const busy = s.agent.status === "working" || order.some((x) => x.status === "running");
  return (
    <>
    <div className="scroll" ref={scroller} onScroll={e => {
      const area = e.currentTarget;
      if (area.clientHeight !== room.current) return; // it was resized, you didn't scroll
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
        {pieces.map(({ at, folded }) => <Fragment key={keyOf(at)}>
          <div className="ins" data-position={at}><button tabIndex={-1} onClick={() => lathe.addNote(at)}><Icon.plus />Note</button></div>
          {folded.length ? <Work steps={stepsIn(folded)} spot={spot?.step}>{folded.map((n) => <div key={keyOf(n)} data-at={n}>{item(s.items[n], n)}</div>)}</Work> : item(s.items[at], at)}
        </Fragment>)}
        {working && !waiting && <Now s={s} names={a.names} grew={() => { if (following.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; }} />}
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
          <div className="stale-bar" role="status" title="Something above them changed after they ran">
            <span><b>{stale.size} {stale.size === 1 ? "step is" : "steps are"} out of date.</b></span>
            <span className="grow" />
            <button className="btn sm ghost" onClick={a.showMap}>See which</button>
            <button className="btn sm pri" onClick={() => lathe.rerunStale()}>Rerun in order</button>
          </div>
        )}

      </div>
    </div>
    <div className="latest-wrap">
      {away && <button onClick={latest}><Icon.down />Latest</button>}
      {working && !waiting && <Working s={s} />}
    </div>
    </>
  );
}

/** Data that goes with a message. Taking it off the message leaves it in the project. */
function Files({ files, remove }: { files: Attached[]; remove?: (f: Attached) => void }) {
  return <div className="files">{files.map((f) => <span key={thing(f)} title={f.files.join("\n")}><Icon.file /><b className="ell">{f.name}</b>{f.files.length > 1 && <small>{f.files.length} files</small>}
    {remove && <button title="Leave it out of this message. It stays in the project" aria-label={`Leave ${f.name} out of this message`} onClick={() => remove(f)}><Icon.x /></button>}</span>)}</div>;
}
/** The same thing added twice goes once. */
const thing = (f: Attached) => [f.name, ...f.files].join("\n");
export const attach = (now: Attached[], more: Attached[]) => [...now.filter((a) => !more.some((b) => thing(a) === thing(b))), ...more];

/** What you asked. Asked again, it opens in a thread of its own that starts from what came before it. */
function You({ text, again, saved, pictures, files }: { files?: Attached[]; pictures?: string[]; saved: boolean; text: string; again?: (text: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null || !again) return <div className="you-w">{pictures && <div className="pics">{pictures.map((p) => <img key={p} src={fileUrl(p)} alt="Picture you sent" onError={(e) => { e.currentTarget.hidden = true; }} />)}</div>}{files && <Files files={files} />}<div className="you">{text}</div><div className="you-a">
    <button className="icon-b" title="Copy" aria-label="Copy what you asked" onClick={() => void navigator.clipboard.writeText(text).then(() => toast("Copied"))}><Icon.copy /></button>
    <button className="icon-b" aria-pressed={saved} title={saved ? "Remove from project templates" : "Save as a project template"} onClick={async () => {
      await lathe.template(text, !saved);
      toast(saved ? "Template removed" : "Saved in this project. Search for Templates to reuse it.");
    }}><Icon.star /></button>
    {again && <button className="icon-b" title="Edit and ask again" aria-label="Edit and ask again" onClick={() => setDraft(text)}><Icon.pencil /></button>}
  </div></div>;
  const send = () => { if (draft.trim()) { setDraft(null); again(draft.trim()); } };
  return <div className="you-e">
    <textarea autoFocus aria-label="Ask it another way" value={draft} onFocus={(e) => e.target.setSelectionRange(draft.length, draft.length)} onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === "Escape") { e.stopPropagation(); setDraft(null); } if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
    <div>Opens a new thread from this point. This one stays as it is.<span className="grow" /><button className="btn sm ghost" onClick={() => setDraft(null)}>Cancel</button><button className="btn sm pri" disabled={!draft.trim()} onClick={send}>Ask</button></div>
  </div>;
}

/** What the AI is writing right now. Once it's in the thread, the thread is longer than it was when this was written, and this copy is over. */
function useLive(s: State) {
  const [live, setLive] = useState<Live | null>(null);
  useEffect(() => lathe.onLive(setLive), []);
  return live && live.thread === s.workspace.active && live.at === s.items.length ? live : null;
}

/** Its answer, as it writes it. */
function Now({ s, names, grew }: { s: State; names: Names; grew: () => void }) {
  const live = useLive(s);
  useLayoutEffect(grew, [live?.text]);
  return live?.text ? <Writing text={live.text} names={names} /> : null;
}

/** What the AI is doing and for how long, over the end of the thread: in view wherever you have scrolled to. */
function Working({ s }: { s: State }) {
  const live = useLive(s), [now, tick] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => tick(Date.now()), 1000); return () => clearInterval(t); }, []);
  const running = Object.values(s.steps).some((x) => x.status === "running"), secs = Math.max(0, Math.floor((now - (s.agent.since ?? now)) / 1000));
  return <div className="working at-work"><span className="spin" /><span className="ell">{s.agent.loading ? "Bringing back the tables from last time" : running ? "Working" : live?.doing || (live?.text ? "Writing" : "Thinking")}</span>
    <time>{secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${secs % 60}s`}</time></div>;
}

function Welcome({ s, a }: { s: State; a: ThreadActions }) {
  return <div className="scroll"><div className="welcome">
    <h1>What do you want to find out?</h1>
    <Setup s={s} showEnv={a.showEnv} />
  </div></div>;
}

/** Under the question box of a new thread: first questions to edit, or ways to bring in data when there is none. */
export function Start({ s, suggest, openNotebook, addDb }: { s: State; suggest: (text: string) => void; openNotebook: () => void; addDb: () => void }) {
  const files = s.project.files;
  const dbs = s.workspace.connections.filter((c) => c.status === "ok");
  const sources = [
    ...files.map(f => ({ id: "file:" + f.name, name: f.name, database: false })),
    ...dbs.map(c => ({ id: "db:" + c.id, name: c.name, database: true })),
  ];
  const [picked, pick] = useState("");
  const source = sources.find(x => x.id === picked) ?? sources.find(x => !x.database && /\.(csv|parquet|tsv)$/i.test(x.name)) ?? sources[0];
  const target = source?.database ? `the ${source.name} database` : source?.name;
  const ideas: [React.ReactNode, string, string][] = [
    [<Icon.table />, source?.database ? "Find related tables" : "Explore the data", source?.database
      ? `Explore ${target}. Which tables can I join, and which keys should I check first?`
      : `Summarise ${target}. Check for missing values, duplicates and unusual ranges.`],
    [<Icon.plot />, "Make a chart", `Suggest a chart for ${target}. Check the units and explain what the chart shows.`],
    [<Icon.models />, "Test a hypothesis", target === "gdp.csv" ? "Using gdp.csv, do poorer countries catch up with richer ones? Show the assumptions and check residuals."
      : `Suggest a testable hypothesis for ${target}. Explain the assumptions before fitting a model.`],
    [<Icon.doc />, "Plan a LaTeX paper", `Prepare a short research paper using ${target}. Start by proposing a question, then check data quality and plan a figure and a results table for LaTeX export. Ask me before fitting a model.`],
  ];
  if (!source) return <div className="ideas">
    <button title="CSV, Parquet, Excel, JSON, or a zip of them. Or drop them on the window" onClick={() => addFiles()}><Icon.upload />Add data files</button>
    <button title="DuckDB, SQLite, Postgres or MySQL, read-only" onClick={addDb}><Icon.db />Connect a database</button>
    <button title="R Markdown, Quarto, Jupyter or Markdown. Nothing runs until you say so" onClick={openNotebook}><Icon.doc />Open a notebook</button>
  </div>;
  return <div className="ideas">
    {sources.length > 1 && <label className="sources" title="What these questions are about">
      <select aria-label="What these questions are about" value={source.id} onChange={(e) => pick(e.target.value)}>
        {sources.map((x) => <option key={x.id} value={x.id}>{x.name.replace(/^data\//, "")}</option>)}
      </select><Icon.down />
    </label>}
    {ideas.map(([icon, label, prompt]) => <button key={label} title={prompt} onClick={() => suggest(prompt)}>{icon}{label}</button>)}
  </div>;
}

function InlinePlot({ src, label, title, print, open, ask, add, beside, numbers }: { numbers?: { on: boolean; flip: () => void }; title: string; print: PlotTheme; add: () => void; beside: boolean; src: string; label: string; open: () => void; ask: () => void }) {
  const [missing, setMissing] = useState(false);
  if (missing) return <div className="result">Figure unavailable. Rerun this step to recreate it.</div>;
  return <div className={`inline-plot ${beside ? "beside" : ""}`}>
    <button className="figure-image" onClick={open} title="Edit the figure">
    <img loading="lazy" src={fileUrl(src)} alt={label} onLoad={(e) => { const el = e.currentTarget; el.style.maxWidth = `${Math.round(el.naturalWidth / 1.4)}px`; }} onError={() => setMissing(true)} />
    </button>
    <div className="fig-f"><span className="ell">{label}</span>{beside && <em>Open on the right</em>}{numbers && <button className="add" aria-expanded={numbers.on} title="The table this figure was drawn from" onClick={numbers.flip}>Numbers</button>}<button className="add" onClick={ask}>Ask about this</button><button className="add" onClick={add}>Add to article</button><FigureActions file={src} title={title} print={print} />{!beside && <button className="icon-b" title="Edit figure" aria-label="Edit figure" onClick={open}><Icon.pencil /></button>}</div>
  </div>;
}

const lines = (t: string) => t.split("\n");

/** A step of the AI's that ran and has nothing to show for itself: the AI said so, or it only printed text, which the answer puts in words. */
const onlyWorking = (x: Step) => x.by === "ai" && (x.kept || !!x.install) && x.status === "done"
  && (x.show === false || !(x.plots.length || x.models?.length || (x.show && x.made.length) || x.blocks?.some((b) => b.kind !== "text")));

/** A figure of the AI's that came with nothing but the numbers it was drawn from. Models, tests and warnings are results of their own. */
const onlyFigure = (x: Step) => x.by === "ai" && x.status === "done" && x.plots.length > 0 && (!!x.stdout.trim() || resultsOf(x).length > 0)
  && !x.models?.length && !x.blocks?.some((b) => b.kind === "stats") && !/^Warning: /m.test(x.stdout);

/** Working steps in one quiet line; click to see them. `spot`: a step inside that something points at. */
function Work({ steps, spot, children }: { steps: Step[]; spot?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const shown = open || steps.some((x) => x.id === spot);
  return <div className="work">
    <button className="work-h" aria-expanded={shown} onClick={() => setOpen(!shown)} title={steps.map((x) => `${x.n}. ${x.title}`).join("\n")}>
      <span className="ell">{steps.slice(0, 2).map((x, i) => (i ? x.title.replace(/^[A-Z](?=[a-z])/, (l) => l.toLowerCase()) : x.title)).join(", ")}{steps.length > 2 && ` and ${steps.length - 2} more`}</span><Icon.down />
    </button>
    <div className="work-b" hidden={!shown}>{children}</div>
  </div>;
}

function Card({ step, open, a, stale, spot, fixing, busy }: { fixing: boolean; busy: boolean; spot: { raws: string[]; k: number } | null; step: Step; open: boolean; a: ThreadActions; stale?: { table: string; n: number } }) {
  const [shown, setShown] = useState<boolean | null>(null);
  // The AI's code stays folded, its results never do. Your own recent code, failures and code that hasn't run are in view.
  const isOpen = step.typed || (shown ?? (!fixing && (step.status === "error" || step.status === "ready" || (open && step.by === "you"))));
  // In the conversation the result comes first, and where it came from is a quiet line under it. A notebook's steps keep their headings.
  const talk = step.typed || step.by === "ai";
  const card = useRef<HTMLDivElement>(null);
  const [numbers, setNumbers] = useState(false); // what a figure was drawn from, in view
  useEffect(() => {
    if (!spot) return;
    if (spot.raws.length) setNumbers(true);
    requestAnimationFrame(() => (card.current?.querySelector("mark") ?? card.current)?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  }, [spot?.k]);
  const output = <StepOutput key={spot?.k} step={step} raws={spot?.raws} open={a.showTable} add={(part) => a.toArticle(embed(`${a.thread}/${step.id}/${part}`, step.title))} />;
  const tables = resultsOf(step).length > 0 && <div className="result">{resultsOf(step).map((t) => <TableResult key={t.name} table={t} show={a.showTable} />)}</div>;
  const behind = !fixing && onlyFigure(step);
  const act = (e: React.MouseEvent, f: () => void) => { e.stopPropagation(); f(); };
  const code = isOpen && step.status !== "skipped" && <><Code code={step.code} lang={step.lang} whole={shown === true} />{!step.typed && <Tried step={step} />}</>;
  const head = (
      <div className="card-h" role="button" tabIndex={0} aria-expanded={isOpen} title={isOpen ? "Hide code" : "Show code"} onClick={() => setShown(!isOpen)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) setShown(!isOpen); }}>
        <span className="n">{talk ? `Step ${step.n}` : step.n}</span>
        <span className="card-t">{step.title}</span>
        <span className="acts">
          <button title="Copy code" onClick={(e) => act(e, () => { void navigator.clipboard.writeText(step.code); toast("Copied the code"); })}><Icon.copy /></button>
          <button title="Open to edit" onClick={(e) => act(e, () => a.openStep(step.id))}><Icon.pencil /></button>
          {step.status !== "skipped" && step.status !== "ready" && <button title="Run again" onClick={(e) => act(e, () => lathe.rerun(step.id))}><Icon.rerun /></button>}
          {step.status === "done" && !step.install && <button className={step.kept ? "" : "out"} title={step.kept ? "Leave out of the script" : "Put back in the script"} onClick={(e) => act(e, () => lathe.keep(step.id, !step.kept))}>{step.kept ? "Leave out" : "Left out"}</button>}
        </span>
        {step.uses.length > 0 && <span className="uses">{step.uses.slice(0, 3).map((u) => <code key={u}>{u}</code>)}</span>}
        {!step.kept && step.status === "done" && !step.install && <span className="badge">left out</span>}
        <span className="lang-m">{LANG[step.lang]}</span>
        {step.status === "ready"
          ? <button className="run-one" title="Run this step" onClick={(e) => act(e, () => lathe.rerun(step.id))}>Run</button>
          : <span className="time">{step.status === "running" ? "running" : step.status === "skipped" ? "skipped" : step.ms < 1000 ? `${step.ms} ms` : `${(step.ms / 1000).toFixed(1)} s`}</span>}
        {step.status !== "ready" && <span className={`stat ${step.status}`}>{step.status === "done" ? <Icon.check /> : step.status === "error" ? "!" : step.status === "running" ? <span className="spin" /> : "–"}</span>}
      </div>
  );
  return (
    <div ref={card} id={`step-${step.id}`} className={`card ${step.status} ${talk ? "talk" : ""} ${step.typed ? "typed" : ""} ${step.kept || step.install ? "" : "left-out"} ${isOpen ? "open" : ""} ${stale ? "stale" : ""}`}>
      {stale && (
        <div className="stale-l">
          <span><code>{stale.table}</code> changed in step {stale.n} after this ran, so these results may be out of date.</span>
          <button className="link-b" onClick={() => lathe.rerun(step.id)}>Rerun</button>
        </div>
      )}
      {step.cut?.length ? <p className="cut" role="note">This used only part of the data: {step.cut.map((c) => `${num(c.rows)} of ${num(c.of)} rows in ${c.name}`).join(", ")}.</p> : null}
      {(step.typed || !talk) && <>{!talk && head}{code}</>}
      {fixing ? <div className="working"><span className="pulse" />Correcting the code</div> : <>
      {!behind && output}
      <StepError step={step} busy={busy} /></>}
      {step.plots.length > 0 && <div className={step.plots.length > 1 ? "plots many" : "plots"}>{step.plots.map((p, i) => <InlinePlot key={p} src={p} title={step.title} print={a.print} label={`Figure ${i + 1} of step ${step.n}`} add={() => a.toArticle(embed(`${a.thread}/${step.id}/plot-${i + 1}`, step.title))} beside={a.beside === step.id} numbers={behind && i === step.plots.length - 1 ? { on: numbers, flip: () => setNumbers(!numbers) } : undefined} open={() => a.openStep(step.id)}
        ask={() => a.suggest(`Explain figure ${i+1} from step ${step.n} (${step.title}). What pattern matters most, and what should I check next?`)} />)}</div>}
      {!behind && tables}
      {!!step.models?.length && <button className="link-b see-models" onClick={a.showModels}><Icon.models />Check and compare models</button>}
      {talk && head}
      {behind && numbers && <>{output}{tables}</>}
      {step.typed ? shown && <Tried step={step} /> : talk && code}
    </div>
  );
}

/** The attempts before the code that works, for who wants to know. */
function Tried({ step }: { step: Step }) {
  if (!step.tries?.length || step.status === "error") return null;
  return <details className="tried"><summary>Corrected {step.tries.length === 1 ? "once" : `${step.tries.length} times`}</summary>
    {step.tries.map((t, i) => <div key={i}><pre className="out error">{t.error}</pre><Diff before={t.code} after={step.tries![i + 1]?.code ?? step.code} lang={step.lang} /></div>)}
  </details>;
}

function Diff({ before, after, lang }: { before: string; after: string; lang: StepLang }) {
  const rows = useMemo(() => diffLines(before, after), [before, after]);
  return <pre className="code diff">{rows.map((r, i) => <span key={i} className={r.kind}><i aria-hidden>{r.kind === "add" ? "+" : r.kind === "del" ? "−" : " "}</i><span dangerouslySetInnerHTML={{ __html: paint(r.text, lang) || " " }} /></span>)}</pre>;
}

function Code({ code, lang, whole }: { code: string; lang: StepLang; whole: boolean }) {
  const [all, setAll] = useState(false);
  const rows = lines(code), cut = !whole && !all && rows.length > 16;
  return <div className="code-w">
    <pre className="code" dangerouslySetInnerHTML={{ __html: paint(cut ? rows.slice(0, 12).join("\n") : code, lang) }} />
    {cut && <button className="more" onClick={() => setAll(true)}>Show all {rows.length} lines</button>}
  </div>;
}

function TableResult({ table, show }: { table: Step["made"][number]; show: ThreadActions["showTable"] }) {
  const { name, rows, cols, diff: d, of } = table;
  const before = d && (d.cols_before ?? cols - d.added_columns.length + d.removed_columns.length);
  const names = d ? [...d.added_columns.map(c => "+" + c), ...d.removed_columns.map(c => "−" + c)] : [];
  const delta = (n: number) => n ? (n > 0 ? "+" : "−") + num(Math.abs(n)) : "—";
  return (
    <div className="table-result">
      <button className="made" title="Open current table" onClick={() => show(name)}>
        <Icon.table /><code>{name}</code><span>{num(rows)} × {num(cols)}</span>{of && <span className="cut">only {num(rows)} of {num(of)} rows</span>}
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

/** The code to approve: all of it when short, or its start and how much more there is. */
function Peek({ code, lang }: { code: string; lang: StepLang }) {
  const [all, setAll] = useState(false), rows = lines(code), cut = !all && rows.length > 12;
  return <><pre className="code" dangerouslySetInnerHTML={{ __html: paint(cut ? rows.slice(0, 9).join("\n") : code, lang) }} />{cut && <button className="more" onClick={() => setAll(true)}>{rows.length - 9} more lines</button>}</>;
}

/** A step the AI wants to run, right above the message box: it is always in view, and the answer to it is where you type. */
function Proposal({ step, ask }: { step: Step; ask: State["settings"]["ask"] }) {
  const risks = step.risks ?? [];
  const [code, setCode] = useState(step.code);
  const [editing, setEditing] = useState(false);
  const failed = step.tries?.at(-1); // this corrects code that failed
  const run = () => lathe.decide(step.id, "run", code);
  // Words first when all it does is analyse. Code that reaches further, or that replaces yours, is always in view.
  const plain = !risks.length && !failed;
  const [peek, setPeek] = useState(() => localStorage.getItem("lathe.showCode") === "1");
  const look = () => { localStorage.setItem("lathe.showCode", peek ? "0" : "1"); setPeek(!peek); };
  const card = useRef<HTMLDivElement>(null), since = useRef(Date.now());
  // After a question the message box still has the focus, so the keys on the buttons would type into it. Take it, unless something is being written.
  useEffect(() => { const at = document.activeElement; if (at === document.body || (at instanceof HTMLTextAreaElement && at.closest(".composer") && !at.value)) card.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { if (editing) card.current?.scrollIntoView({ block: "nearest" }); }, [editing]);
  const change = () => document.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus();
  useEffect(() => {
    if (editing) return;
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.("textarea, input");
      if (typing || modKey(e) || document.querySelector("dialog, [role=dialog]")) return;
      if (Date.now() - since.current < 400) { e.preventDefault(); return; } // a key meant for what was on screen before
      if (e.key === "Enter") { e.preventDefault(); run(); }
      if (e.key === "e") { e.preventDefault(); setEditing(true); }
      if (e.key === "s") { e.preventDefault(); void lathe.decide(step.id, "skip"); }
      if (e.key === "c") { e.preventDefault(); change(); }
      if (e.key === "v" && plain) { e.preventDefault(); look(); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });
  return (
    <div className="next" id={`step-${step.id}`} ref={card} tabIndex={-1}>
      <div className="next-t"><b title={step.title}>{step.title}</b><span className="grow" />{plain && !editing && <button className="link-b" aria-expanded={peek} onClick={look}>{peek ? "Hide code" : "View code"} <kbd>V</kbd></button>}<span className="dim">{step.install ? "Install" : failed ? "Corrected" : LANG[step.lang]}</span></div>
      {step.install ? <p className="risk"><Icon.shield />Downloads and installs a package from the internet.</p>
        : risks.length > 0 && <p className="risk"><Icon.shield />{risks.map((r) => RISKS[r]).join(". ")}.</p>}
      {plain && <p className="risk none">Only analyses data in this thread.</p>}
      {editing
        ? <div onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setEditing(false); card.current?.focus(); } }}><Editor lang={step.lang} code={code} edit={setCode} run={run} label="Code to run" focus /></div>
        : failed ? <Diff before={failed.code} after={code} lang={step.lang} />
        : (!plain || peek) && <Peek code={code} lang={step.lang} />}
      <div className="btns">
        <button className="btn pri" onClick={run}>Run <kbd>{editing ? keys("⌘↵") : "↵"}</kbd></button>
        {!editing && <button className="btn" onClick={() => setEditing(true)}>Edit code <kbd>E</kbd></button>}
        <button className="btn" title="Say what it should do instead" onClick={change}>Ask for a change {!editing && <kbd>C</kbd>}</button>
        <button className="btn ghost" onClick={() => lathe.decide(step.id, "skip")}>Skip {!editing && <kbd>S</kbd>}</button>
        <span className="grow" />
        {!editing && (risks.length ? ask === "risky" && <button className="btn ghost quiet" title="Until you close the app" onClick={() => lathe.decide(step.id, "allow")}>Run, and don’t ask for this again here</button>
          : ask === "always" && <button className="btn ghost quiet" title="Steps that only analyse data will run. Files, the internet and other programs still need you." onClick={() => { void lathe.settings({ ask: "risky" }); run(); }}>Run, and ask only when it matters</button>)}
      </div>
    </div>
  );
}

const effortNames: Record<string, string> = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max", ultra: "Ultra", persistent: "Persistent" };
const fallbackEffort = ["low", "medium", "high", "xhigh", "max"];

const commands: Pick[] = [
  { insert: "/search ", name: "/search", detail: "Search the web" },
  { insert: "/paper", name: "/paper", detail: "Build a PDF from the current results" },
  ...(["sql", "python", "r"] as const).map(lang => ({ insert: lang, name: "/" + lang, detail: "Write " + LANG[lang] + " code" })),
];

export function Composer({ add, s, privacy, openNotebook, paper, mode, setMode, draft, setDraft, inputRef, pictures, setPictures, files, setFiles }: {
  add: (files: File[]) => void;
  files: Attached[]; setFiles: (f: (p: Attached[]) => Attached[]) => void;
  pictures: string[]; setPictures: (f: (p: string[]) => string[]) => void;
  s: State; privacy: () => void; openNotebook: () => void; paper: () => void; mode: Mode; setMode: (m: Mode) => void; draft: string; setDraft: (t: string) => void; inputRef: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const { model, efforts } = s.settings;
  const effortMenu = useRef<HTMLSelectElement>(null);
  const [catalog, setCatalog] = useState<Record<string, string[]>>({});
  useEffect(() => {
    let current = true;
    void lathe.effortLevels(model).then((levels) => {
      if (current && levels) setCatalog((old) => ({ ...old, [model]: levels }));
    });
    return () => { current = false; };
  }, [model]);
  const levels = ["auto", ...(catalog[model] ?? fallbackEffort)];
  const savedEffort = efforts?.[model] ?? "auto";
  const effort = levels.includes(savedEffort) ? savedEffort : "auto";
  const setEffort = (level: string) => lathe.settings({ efforts: { ...efforts, [model]: level } });
  const [mention, setMention] = useState<{ from: number; q: string } | null>(null); // an @ being typed
  const [at, setAt] = useState(0);
  const [slash, setSlash] = useState(false);
  const history = useRef<string[]>([]);
  const historyIndex = useRef(-1);
  const options = slash && draft.startsWith("/") && mode === "ai" ? commands.filter(c => c.name.startsWith(draft.toLowerCase())) : !mention ? [] : match([
    ...Object.values(s.tables).reverse().map((t) => ({ insert: t.name, name: t.name, detail: `table, ${num(t.rows)} × ${t.cols}` })),
    ...s.items.flatMap((i) => (i.kind === "step" ? [s.steps[i.id]] : [])).reverse().map((x) => ({ insert: `step ${x.n} (${x.title})`, name: `Step ${x.n}`, detail: x.title })),
    ...s.project.files.map((f) => ({ insert: f.name, name: f.name.replace(/^data\//, ""), detail: "file" })),
    ...s.workspace.connections.flatMap((c) => c.tables.map((t) => { const name = `${c.name}.${t.schema === "main" ? "" : t.schema + "."}${t.name}`; return { insert: name, name, detail: c.kind }; })),
  ], mention.q);
  const type = (el: HTMLTextAreaElement) => {
    historyIndex.current = -1;
    setSlash(/^\/[a-z]*$/i.test(el.value) && el.value !== "/paper");
    setDraft(el.value);
    const open = mode === "ai" ? /(?:^|\s)@([\w./ -]{0,40})$/.exec(el.value.slice(0, el.selectionStart)) : null;
    setMention(open ? { from: el.selectionStart - open[1].length - 1, q: open[1] } : null); setAt(0);
  };
  const file = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const choose = (o: Pick) => {
    if (!mention) {
      setSlash(false);
      if (o.insert === "python" || o.insert === "r" || o.insert === "sql") {
        setMode(o.insert);
        setDraft("");
      } else setDraft(o.insert);
      inputRef.current?.focus();
      return;
    }
    const el = inputRef.current!, head = draft.slice(0, mention.from) + o.insert + " ";
    caret.current = head.length;
    setDraft(head + draft.slice(el.selectionStart).replace(/^ /, "")); setMention(null);
  };
  // Placed before the next key press can land in the wrong spot.
  useLayoutEffect(() => { if (caret.current != null) { inputRef.current?.focus(); inputRef.current?.setSelectionRange(caret.current, caret.current); caret.current = null; } }, [draft]);
  const working = s.agent.status === "working";
  const waiting = s.items.find((i) => i.kind === "step" && s.steps[i.id].status === "proposed"); // a step the AI wants to run
  const send = () => {
    const t = draft.trim();
    if (!t) return;
    if (mode === "ai" && t.toLowerCase() === "/search") {
      toast("Add a search query after /search");
      inputRef.current?.focus();
      return;
    }
    if (mode === "ai" && t === "/paper") {
      if (s.paper.status === "building") { paper(); return; }
      if (!Object.values(s.steps).some(step => step.kept && step.status === "done")) {
        toast("Run and keep an analysis step before building a paper");
        return;
      }
    }
    if (mode === "ai" && waiting && (pictures.length || files.length)) { toast(`Decide on the step above first, then send the ${files.length ? "data" : "picture"}`); return; }
    if (mode === "ai") { if (waiting?.kind === "step") void lathe.decide(waiting.id, "change", t); else { void lathe.ask(t, pictures.length ? pictures : undefined, files.length ? files : undefined); setPictures(() => []); setFiles(() => []); } } else { void lathe.runCode(mode, t); setMode("ai"); }
    setDraft("");
  };
  const importPage = async () => {
    const link = draft.match(/https:\/\/[^\s<>"]+/i)?.[0].replace(/[.,;:!?)\]}']+$/, "");
    if (!link) return toast("Paste an HTTPS link into your message first");
    try {
      const excerpt = await lathe.readInBrowser(link);
      if (excerpt) setDraft(draft.trimEnd() + "\n\n" + excerpt.split(/\r\n?|[\n\u2028\u2029]/).map((line) => "> " + line).join("\n") + "\n\n");
    } catch (e) { toast(plain(e)); }
    inputRef.current?.focus();
  };
  const back = (q: Queued) => {
    if (mode !== "ai" || draft || pictures.length || files.length) {
      toast("Use an empty chat box to edit a queued message");
      inputRef.current?.focus();
      return;
    }
    void lathe.unqueue(q.id);
    setPictures(() => q.pictures ?? []);
    setFiles(() => q.files ?? []);
    caret.current = q.text.length;
    setDraft(q.text);
  };
  const removeQueued = async (id: string) => {
    if (!await lathe.unqueue(id, true)) return;
    toast("Message removed from queue", { label: "Undo", run: async () => {
      if (!await lathe.restoreQueued(id)) toast("Couldn’t restore the message in this thread");
    } });
  };
  const placeholder = mode === "ai"
    ? working ? (waiting ? "Say what to do instead, or run the step above" : "Write what to do next. Esc stops the AI") : s.items.length ? "Ask a follow-up. Type @ for context or / for commands" : "Ask about your data. Type @ for data or / for commands"
    : `Write ${LANG[mode]} · ${keys("⌘↵")} runs it in this thread`;
  return (
    <div className="composer-wrap">
      {s.queue.length > 0 && <div className="queue" role="group" aria-label={working ? "Sent next" : "Not sent"}>
        {!working && <p>Not sent, because the AI stopped before it got here.</p>}
        {s.queue.map((q, index) => <div className="queued" key={q.id}>
          <span className="ell" title={q.text}>{q.text}</span>
          {s.queue.length > 1 && <>
            <button className="icon-btn" title="Move up" aria-label="Move up" disabled={!index} onClick={() => lathe.moveQueued(q.id, -1)}><Icon.down style={{ transform: "rotate(180deg)" }} /></button>
            <button className="icon-btn" title="Move down" aria-label="Move down" disabled={index === s.queue.length - 1} onClick={() => lathe.moveQueued(q.id, 1)}><Icon.down /></button>
          </>}
          <button className="link-b" title={working ? "Stop what it’s doing and send this" : undefined} onClick={() => lathe.sendNow(q.id)}>Send now</button>
          <button className="icon-btn" title="Edit" aria-label="Edit this message" onClick={() => back(q)}><Icon.pencil /></button>
          <button className="icon-btn" title="Remove" aria-label="Remove this message" onClick={() => removeQueued(q.id)}><Icon.x /></button>
        </div>)}
      </div>}
      {waiting?.kind === "step" && <Proposal key={waiting.id} step={s.steps[waiting.id]} ask={s.settings.ask} />}
      <div className={`composer ${mode !== "ai" ? "code-mode" : ""}`}>
        <Picks options={options} at={at} choose={choose} above />
        {pictures.length > 0 && mode === "ai" && <div className="pics">{pictures.map((p, i) => <span key={p}><img src={fileUrl(p)} alt={`Picture ${i + 1} to send`} /><button aria-label={`Remove picture ${i + 1}`} onClick={() => setPictures((all) => all.filter((x) => x !== p))}><Icon.x /></button></span>)}</div>}
        {files.length > 0 && mode === "ai" && <Files files={files} remove={(f) => setFiles((all) => all.filter((x) => x !== f))} />}
        <input ref={file} type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { add([...e.target.files ?? []].filter(isPicture)); e.target.value = ""; }} />
        <div className="c-in">
          <Menu className="compose-menu" button={(open, shown) => (
            <button className="icon-btn compose-tools" title="Add data or write code" aria-label="Message tools" aria-expanded={shown} onClick={open}><Icon.plus /></button>
          )}>{close => <>
            <button className="m-i" onClick={() => { close(); void addFiles().then((from) => { setFiles((f) => attach(f, from)); inputRef.current?.focus(); }); }}><Icon.upload />Add data files…</button>
            {mode === "ai" && <button className="m-i" onClick={() => { close(); setDraft("/search " + draft.replace(/^\/search\s*/i, "")); inputRef.current?.focus(); }}><Icon.search />Search the web…</button>}
            {mode === "ai" && <button className="m-i" onClick={() => { close(); void importPage(); }}><Icon.link />Read link in browser…</button>}
            {mode === "ai" && <button className="m-i" disabled={pictures.length >= MAX_PICTURES} onClick={() => { close(); file.current?.click(); }}><Icon.plot />Show it a picture…</button>}
            <button className="m-i" onClick={() => { close(); openNotebook(); }}><Icon.doc />Open a notebook…</button>
            <button className="m-i" onClick={() => { close(); void lathe.addNote(); }}><Icon.pencil />Write a note</button>
            <div className="m-sep" />
            <div className="m-h">Write code yourself</div>
            {(["sql", "r", "python"] as const).map(lang =>
              <button className="m-i" key={lang} onClick={() => { close(); setMode(lang); inputRef.current?.focus(); }}>{LANG[lang]}</button>)}
          </>}</Menu>
          <textarea ref={inputRef} aria-label={mode === "ai" ? "Message" : LANG[mode] + " code"}
          aria-autocomplete="list" aria-controls={options.length ? "composer-picks" : undefined}
          aria-activedescendant={options[at] ? "composer-pick-" + at : undefined} value={draft} placeholder={placeholder} spellCheck={mode === "ai"}
          onChange={(e) => type(e.currentTarget)} onBlur={() => { setMention(null); setSlash(false); }}
          onPaste={(e) => { const files = [...e.clipboardData.files].filter(isPicture); if (files.length && mode === "ai") { e.preventDefault(); add(files); } }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (mode === "ai" && e.shiftKey && effortMenu.current) {
              if (modKey(e) && e.key.toLowerCase() === "e") {
                e.preventDefault(); effortMenu.current.focus(); effortMenu.current.showPicker(); return;
              }
              if (e.ctrlKey && (e.code === "Comma" || e.code === "Period")) {
                e.preventDefault();
                const next = levels[levels.indexOf(effort) + (e.code === "Period" ? 1 : -1)];
                if (!e.repeat && next) void setEffort(next);
                return;
              }
            }
            if (options.length) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt((at + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length); return; }
              if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); choose(options[at] ?? options[0]); return; }
              if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setSlash(false); setMention(null); return; }
            }
            // Start in an empty box. Editing a recalled question resumes normal cursor movement.
            if (mode === "ai" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
              const up = e.key === "ArrowUp";
              const last = s.queue.at(-1);
              if (up && !draft && last) { e.preventDefault(); back(last); return; }
              if (up && !draft) {
                history.current = s.items.flatMap(item => item.kind === "you" ? [item.text] : []).reverse();
                historyIndex.current = -1;
              }
              const i = historyIndex.current;
              if ((up && !draft && history.current.length) || (i >= 0 && draft === history.current[i])) {
                e.preventDefault();
                historyIndex.current = Math.min(history.current.length - 1, i + (up ? 1 : -1));
                const text = history.current[historyIndex.current] ?? "";
                caret.current = text.length;
                setDraft(text);
                return;
              }
            }
            if (!e.nativeEvent.isComposing && e.key === "Enter" && (mode === "ai" ? !e.shiftKey : modKey(e))) { e.preventDefault(); send(); }
          }} />
          {mode === "ai" && working && !draft.trim()
            ? <button className="send stop" onClick={() => lathe.stop()} title="Stop  Esc"><Icon.stop /></button>
            : <button className="send" onClick={send} disabled={!draft.trim()} title={mode === "ai" ? (working && !waiting ? "Send when it’s done  ↵" : "Send  ↵") : keys("Run  ⌘↵")}><Icon.send /></button>}
        </div>
        <div className="cbar">
          {mode !== "ai" &&
            <button className="mode-off" onClick={() => { setMode("ai"); inputRef.current?.focus(); }} title="Return to chat">{LANG[mode]} <Icon.x /></button>}
          {mode === "ai" && <Permissions s={s} privacy={privacy} />}
          <span className="grow" />
          {mode === "ai" && <>
            <label className="model" title="Model">
              <select aria-label="Model" value={s.settings.model} onChange={(e) => lathe.settings({ model: e.target.value })}>
                <optgroup label="Claude">{MODELS.filter(([id]) => id !== "codex").map(([id, name]) => <option key={id} value={id}>{name}</option>)}</optgroup>
                <optgroup label="Codex">
                  <CodexOptions model={model} />
                </optgroup>
              </select>
              <Icon.down />
            </label>
            {levels.length > 1 && <label className="effort" title={keys("Reasoning effort · ⌘⇧E · Ctrl⇧, / Ctrl⇧.")}>
              <select ref={effortMenu} aria-label="Reasoning effort" value={effort} onChange={(e) => void setEffort(e.target.value)}>
                {levels.map((level) => <option key={level} value={level}>{level === "auto" ? "Auto effort" : effortNames[level] ?? level}</option>)}
              </select>
              <Icon.down />
            </label>}
          </>}
        </div>
      </div>
    </div>
  );
}
