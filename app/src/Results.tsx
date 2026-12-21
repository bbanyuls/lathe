import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import type { Grid, State, Step, Table } from "./types";
import { paint } from "./paint";
import { plotTheme } from "./theme";
const PdfPages = lazy(() => import("./PdfPages").then((m) => ({ default: m.PdfPages })));
import { paperKey } from "./paperKey";
import { ChartPreview } from "./ChartPreview";
import { ColumnsView } from "./Columns";
import { ModelDetail } from "./ModelDetail";
import { evidence, proseOnly, trace } from "./trace";
import { checks, ranking } from "./modelChecks";
import { Icon } from "./icons";
import { saveTable } from "./Sidebar";
import { revealInThread, Empty, IS_MAC, LANG, Tag, ago, fileUrl, home, lathe, num, toast } from "./ui";

/** Where you are on the right: a list, or one thing opened from it. */
export type Tab = "results" | "plot" | "models" | "data" | "table" | "paper" | "tex" | "script";
/** The three places. The first page of each is its list; Write-up holds three forms of the same document. */
export const PLACES: { name: string; pages: Tab[] }[] = [
  { name: "Results", pages: ["results", "plot", "models"] },
  { name: "Data", pages: ["data", "table"] },
  { name: "Write-up", pages: ["paper", "tex", "script"] },
];
const FORMS: [Tab, string][] = [["paper", "PDF"], ["tex", "LaTeX"], ["script", "Quarto"]];
export const Forms = ({ tab, pick }: { tab: Tab; pick: (t: Tab) => void }) => (
  <div className="seg mini">{FORMS.map(([t, name]) => <button key={t} aria-pressed={t === tab} className={t === tab ? "on" : ""} onClick={() => pick(t)}>{name}</button>)}</div>
);
export type View = { kind: "table"; name: string } | { kind: "db"; conn: string; schema: string; table: string };
export type PlotItem = { p: string; step: Step };

const modelsOf = (s: State) => s.items.flatMap((i) => (i.kind === "step" ? (s.steps[i.id].models ?? []).map((m) => ({ ...m, stepTitle: s.steps[i.id].title, n0: s.steps[i.id].n })) : []));

/** Everything the thread found, newest first: its figures, then its models. */
export function ResultsList({ s, plots, openPlot, openModel }: { s: State; plots: PlotItem[]; openPlot: (p: string) => void; openModel: (i: number) => void }) {
  const models = modelsOf(s);
  if (!plots.length && !models.length) return <Empty icon={<Icon.plot />} title="No results yet" text="Figures and models from your steps collect here, so you can find them without scrolling the thread." />;
  return <div className="r-list">
    {plots.length > 0 && <section>
      <h4>Figures</h4>
      <div className={`r-figs ${plots.length === 1 ? "one" : ""}`}>{[...plots].reverse().map(({ p, step }) => (
        <button key={p} onClick={() => openPlot(p)}><img src={fileUrl(p)} alt="" loading="lazy" /><span><b>{step.n}</b><span className="ell">{step.title}</span></span></button>
      ))}</div>
    </section>}
    {models.length > 0 && <section>
      <h4>Models</h4>
      <div className="vars">{models.map((m, i) => {
        const k = ORDER.find((x) => m.metrics[x] != null), bad = checks(m).filter((x) => !x.ok).length;
        return <button className="var" key={i} onClick={() => openModel(i)}>
          <b>{m.name}</b>{m.target && <span className="dim ell">{m.target}</span>}<span className="grow" />
          {bad > 0 && <span className="m-flag warn">{bad} to check</span>}
          {k && <span className="r-metric">{LABEL[k]} {metric(k, m.metrics[k])}</span>}
        </button>;
      })}</div>
    </section>}
  </div>;
}

export function Plots({ plots, current, pick, zoom }: { plots: PlotItem[]; current: string | null; pick: (p: string) => void; zoom: (p: string) => void }) {
  if (!plots.length) return <Empty icon={<Icon.plot />} title="No figures yet" text="Plots from R or Python steps show up here." />;
  const at = Math.max(0, plots.findIndex((x) => x.p === current)), cur = plots[at];
  return (
    <>
      <div className="p-head">
        <h3 className="ell">{cur.step.title}</h3>
        <span className="grow" />
        {plots.length > 1 && <>
          <button className="icon-btn back" title="Previous figure" disabled={at === 0} onClick={() => pick(plots[at - 1].p)}><Icon.chev /></button>
          <span className="dim">{at + 1} of {plots.length}</span>
          <button className="icon-btn" title="Next figure" disabled={at === plots.length - 1} onClick={() => pick(plots[at + 1].p)}><Icon.chev /></button>
        </>}
        <button className="icon-btn" title="Copy image" onClick={async () => { await lathe.copyPlot(cur.p); toast("Copied the plot"); }}><Icon.copy /></button>
        <button className="icon-btn" title={IS_MAC ? "Show in Finder" : "Show in folder"} onClick={() => lathe.reveal(cur.p)}><Icon.folder /></button>
      </div>
      <button className="plot-frame" onClick={() => zoom(cur.p)} title="Click to enlarge"><img src={fileUrl(cur.p)} alt={`Plot from step ${cur.step.n}: ${cur.step.title}`} /></button>
      <button className="origin" onClick={() => revealInThread(`step-${cur.step.id}`)}>Drawn in {LANG[cur.step.lang]} by step {cur.step.n}<b>Show the step</b></button>
    </>
  );
}

export function TableView({ s, view, pick, onSql, onLoad, onAsk }: { s: State; view: View | null; pick: (v: View) => void; onSql: (sql: string) => void; onLoad: (sql: string, name: string, title: string) => void; onAsk: (text: string) => void }) {
  const [show, setShow] = useState<"rows" | "columns" | "chart">(() => (localStorage.getItem("lathe.tableShow") === "chart" ? "chart" : localStorage.getItem("lathe.tableShow") === "columns" ? "columns" : "rows"));
  const pickShow = (x: "rows" | "columns" | "chart") => { localStorage.setItem("lathe.tableShow", x); setShow(x); };
  const tables = Object.values(s.tables);
  const v: View | null = view ?? (tables.at(-1) ? { kind: "table", name: tables.at(-1)!.name } : null);
  const t = v?.kind === "table" ? s.tables[v.name] : undefined;
  const conn = v?.kind === "db" ? s.workspace.connections.find((c) => c.id === v.conn) : undefined;
  const dbt = v?.kind === "db" ? conn?.tables.find((x) => x.schema === v.schema && x.name === v.table) : undefined;
  const key = v ? (v.kind === "table" ? `t:${v.name}:${t?.version}` : `d:${v.conn}:${v.schema}.${v.table}`) : "";
  const [data, setData] = useState<Grid | null>(null);
  useEffect(() => {
    setData(null);
    if (!v) return;
    let live = true;
    (v.kind === "table" ? (t ? lathe.sample(v.name) : Promise.resolve({ error: `${v.name} isn't in this thread any more.` })) : lathe.peekDb(v.conn, v.schema, v.table)).then((d) => live && setData(d));
    return () => { live = false; };
  }, [key]);

  if (!v) return <Empty icon={<Icon.table />} title="No tables yet" text="Tables that steps make show up here, whichever language made them. Database tables open here too." />;
  const qname = v.kind === "db" && conn ? (v.schema === "main" ? `${conn.name}.${v.table}` : `${conn.name}.${v.schema}.${v.table}`) : "";
  const options = [
    ...tables.map((x) => ({ id: `t:${x.name}`, label: x.name, view: { kind: "table", name: x.name } as View })),
    ...s.workspace.connections.flatMap((c) => c.tables.map((x) => ({ id: `d:${c.id}:${x.schema}.${x.name}`, label: x.schema === "main" ? `${c.name}.${x.name}` : `${c.name}.${x.schema}.${x.name}`, view: { kind: "db", conn: c.id, schema: x.schema, table: x.name } as View }))),
  ];
  const cur = v.kind === "table" ? `t:${v.name}` : `d:${v.conn}:${v.schema}.${v.table}`;
  return (
    <div className="tv">
      <div className="t-head">
        <label className="t-pick">
          {v.kind === "db" ? <Icon.db /> : <Icon.table />}
          <select value={cur} onChange={(e) => { const o = options.find((x) => x.id === e.target.value); if (o) pick(o.view); }}>
            {tables.length > 0 && <optgroup label="In this thread">{options.filter((o) => o.id.startsWith("t:")).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>}
            {s.workspace.connections.map((c) => <optgroup key={c.id} label={`${c.name} (${c.kind})`}>{options.filter((o) => o.id.startsWith(`d:${c.id}:`)).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>)}
          </select>
          <Icon.down />
        </label>
        <span className="dim t-meta">
          {t && <>{t.cols} columns</>}
          {dbt && <>{dbt.rows != null ? `${num(dbt.rows)} rows × ` : ""}{dbt.columns.length} columns · {conn?.kind}, read-only</>}
        </span>
        {t && (
          <div className="seg mini">
            <button className={show === "rows" ? "on" : ""} onClick={() => pickShow("rows")}>Rows</button>
            <button className={show === "columns" ? "on" : ""} onClick={() => pickShow("columns")}>Columns</button>
            <button className={show === "chart" ? "on" : ""} onClick={() => pickShow("chart")}>Chart</button>
          </div>
        )}
        <span className="grow" />
        {v.kind === "table" && t && <button className="btn sm" title="Write it to data/derived/ as Parquet, so every thread in the project can use it" onClick={() => saveTable(t.name)}><Icon.keep />{s.workspace.saved.some((x) => x.name === t.name && x.thread === s.workspace.active) ? "Save again" : "Save to project"}</button>}
        {v.kind === "db" && conn && (
          <>
            <button className="btn sm" onClick={() => onSql(`select *\nfrom ${qname}\nlimit 100`)}>Query in SQL</button>
            <button className="btn sm pri" onClick={() => onLoad(`select * from ${qname}`, v.table.replace(/[^A-Za-z0-9_]/g, "_"), `Load ${v.table} from ${conn.name}`)}>Load into thread</button>
          </>
        )}
      </div>
      {t && show === "columns" ? <ColumnsView name={t.name} version={t.version} onAsk={onAsk} /> : <>
        {!data && <div className="loading"><span className="spin" />Loading</div>}
        {data && "error" in data && <p className="say err">{data.error}</p>}
        {data && "rows" in data && (t && show === "chart"
          ? <ChartPreview key={key} grid={data} name={t.name} onAsk={onAsk} />
          : <DataGrid grid={data} total={data.total ?? t?.rows ?? null} />)}
      </>}
    </div>
  );
}

function DataGrid({ grid, total }: { grid: Extract<Grid, { rows: string[][] }>; total: number | null }) {
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const [q, setQ] = useState("");
  const numeric = useMemo(() => grid.header.map((_, j) => grid.rows.every((r) => r[j] === "" || r[j] === "NA" || /^-?[\d.]+(e[+-]?\d+)?$/i.test(r[j]))), [grid]);
  const rows = useMemo(() => {
    let r = grid.rows;
    if (q.trim()) { const needle = q.toLowerCase(); r = r.filter((row) => row.some((c) => c.toLowerCase().includes(needle))); }
    if (sort) {
      const { col, dir } = sort;
      r = [...r].sort((a, b) => numeric[col] ? dir * ((parseFloat(a[col]) || 0) - (parseFloat(b[col]) || 0)) : dir * a[col].localeCompare(b[col]));
    }
    return r;
  }, [grid, q, sort, numeric]);
  // One number of decimals per column, so the digits line up: the most any value needs, at most 4.
  const dec = useMemo(() => grid.header.map((_, j) => numeric[j] ? Math.min(4, Math.max(0, ...grid.rows.map((r) => (/\.(\d+)$/.exec(r[j] ?? "")?.[1].length ?? 0)))) : 0), [grid, numeric]);
  const fmt = (c: string, j: number) => {
    if (c === "" || c === "NA") return <span className="na">NA</span>;
    if (numeric[j] && dec[j] > 0 && !Number.isNaN(Number(c))) return Number(c).toFixed(dec[j]);
    return c;
  };
  const copy = () => {
    const tsv = [grid.header, ...rows].map((r) => r.join("\t")).join("\n");
    void navigator.clipboard.writeText(tsv);
    toast(`Copied ${num(rows.length)} rows`);
  };
  return (
    <>
      <div className="g-tools">
        <label className="filter"><Icon.search /><input value={q} placeholder="Filter rows" onChange={(e) => setQ(e.target.value)} /></label>
        <span className="dim">{q ? `${num(rows.length)} match · ` : ""}first {num(grid.rows.length)}{total != null && total > grid.rows.length ? ` of ${num(total)}` : ""} rows</span>
        <span className="grow" />
        <button className="icon-btn" title="Copy as tab-separated text (pastes into Excel)" onClick={copy}><Icon.copy /></button>
      </div>
      <div className="dt-wrap">
        <table className="dt">
          <thead><tr>
            <th className="ix">#</th>
            {grid.header.map((h, j) => (
              <th key={j} className={numeric[j] ? "n" : ""} onClick={() => setSort(sort?.col === j ? (sort.dir === 1 ? { col: j, dir: -1 } : null) : { col: j, dir: 1 })}>
                <span>{h}{sort?.col === j && <i className="arr">{sort.dir === 1 ? "↑" : "↓"}</i>}</span><small>{grid.types?.[j] ?? ""}</small>
              </th>
            ))}
            <th className="fill" />
          </tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}><td className="ix">{i + 1}</td>{r.map((c, j) => <td key={j} className={numeric[j] ? "n" : ""}>{fmt(c, j)}</td>)}<td className="fill" /></tr>)}</tbody>
        </table>
      </div>
    </>
  );
}

export function DataView({ s, open, openDb, onSql }: { s: State; open: (n: string) => void; openDb: (conn: string, schema: string, table: string) => void; onSql: (code: string) => void }) {
  const tables = Object.values(s.tables);
  const conns = s.workspace.connections;
  const files = s.project.files.filter((f) => /\.(csv|tsv|parquet|json|xlsx?)$/i.test(f.name));
  if (!tables.length && !conns.length && !files.length) return <Empty icon={<Icon.layers />} title="No data yet" text="Add files or connect a database. Each table made in R, Python or SQL is listed here, and every language can use it by name." />;
  if (!tables.length && !conns.length) return (
    <>
      <p className="models-lead">Files in this project. Nothing is loaded yet: ask about one, or open it in SQL.</p>
      <div className="vars">{files.map((f) => (
        <button className="var" key={f.name} onClick={() => onSql(`select *\nfrom '${f.name}'\nlimit 100`)}>
          <span className="f-name">{f.name}</span><span className="f-size">{f.size >= 1e6 ? `${(f.size / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1e3))} kB`}</span><span className="grow" /><span className="go-l">Open in SQL</span>
        </button>
      ))}</div>
    </>
  );
  const readers = (t: Table) => {
    const by = new Set(Object.values(s.steps).filter((st) => st.uses.includes(t.name)).map((st) => LANG[st.lang]));
    by.delete(t.owner === "r" ? "R" : "Python");
    return [...by];
  };
  return (
    <>
      {tables.length > 0 && (
        <>
          <p className="models-lead">Tables in this thread. R, Python and SQL all use them by name.</p>
          <div className="vars">
            {tables.map((t) => {
              const made = t.madeBy ? s.steps[t.madeBy] : undefined;
              const r = readers(t);
              return (
                <button className="var" key={t.name} onClick={() => open(t.name)}>
                  <code>{t.name}</code>{made && <Tag lang={made.lang} />}<span className="dim">{num(t.rows)} × {t.cols}</span><span className="grow" />
                  {made && <span className="dim">step {made.n}</span>}
                  {r.length > 0 && <span className="shared">read by {r.join(" and ")}</span>}
                </button>
              );
            })}
          </div>
        </>
      )}
      {conns.map((c) => (
        <div key={c.id} className="db-block">
          <h3><Icon.db />{c.name}<span className="dim">{c.kind} · {c.label}</span></h3>
          {c.status === "error" && <p className="say err">{c.error}</p>}
          <div className="vars">
            {c.tables.map((t) => (
              <button className="var" key={t.schema + t.name} onClick={() => openDb(c.id, t.schema, t.name)}>
                <code>{t.schema === "main" ? t.name : `${t.schema}.${t.name}`}</code>
                <span className="dim">{t.rows != null ? `${num(t.rows)} × ` : ""}{t.columns.length}</span>
                <span className="grow" /><span className="cols-prev">{t.columns.slice(0, 4).map((x) => x.name).join(", ")}{t.columns.length > 4 ? ", …" : ""}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

export function ScriptView({ s, forms }: { s: State; forms: React.ReactNode }) {
  const keptCount = Object.values(s.steps).filter(x => x.kept && x.status === "done").length;
  return keptCount ? <QuartoView s={s} keptCount={keptCount} forms={forms} /> :
    <Empty icon={<Icon.file />} title="No script yet" text="The steps you keep become a Quarto script you can rerun." />;
}

/** The kept steps written up as a paper: LaTeX source in the project's paper/ folder, compiled to PDF and shown here. */
export function PaperView({ s, forms, source, toPdf }: { s: State; forms: React.ReactNode; source: boolean; toPdf: () => void }) {
  const keptCount = Object.values(s.steps).filter(x => x.kept && x.status === "done").length;
  const p = s.paper;
  const [tex, setTex] = useState("");
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const file = await lathe.saveLatex();
      toast("Saved main.tex and figures in paper/" + file.split(/[\\/]/).at(-2), { label: "Show file", run: () => void lathe.reveal(file) });
    } catch (error) { toast(String(error)); }
    finally { setSaving(false); }
  };
  useEffect(() => {
    let current = true;
    if (source) void lathe.paper().then(text => { if (current) setTex(text); });
    return () => { current = false; };
  }, [source, p.pdf, s.project.dir, s.workspace.active, s.items, keptCount, s.restored?.saved]);
  const building = p.status === "building";
  const stale = !!p.pdf && p.key !== paperKey(s.items.flatMap((i) => (i.kind === "step" ? [s.steps[i.id]] : [])).filter((x) => x.kept && x.status === "done"), s.items);
  // Numbers in the answers that no kept step printed: worth settling before the paper is shared.
  const lost = useMemo(() => {
    const kept = Object.fromEntries(Object.entries(s.steps).filter(([, x]) => x.kept));
    return [...new Set(s.items.flatMap((it, n) => it.kind === "say" || it.kind === "note" ? trace(proseOnly(it.text), evidence(it.kind === "say" ? s.items.slice(0, n) : s.items.filter((x) => x.kind !== "note"), kept, s.looks)).filter((x) => !x.source).map((x) => x.text) : []))];
  }, [s.items, s.steps, s.looks]);
  if (!keptCount && !p.pdf) return <Empty icon={<Icon.doc />} title="Your paper will appear here"
    text="Ask Lathe to analyse your data. Once a step runs, you can build a paper from the results, figures and code." />;
  return (
    <div className="paper">
      <div className="paper-intro">
        {forms}
        <span className="grow"/>
        <button className="btn sm" title="Save main.tex and figures in a new folder under paper/" disabled={saving || building || !keptCount} onClick={save}>{saving ? "Saving…" : "Save LaTeX"}</button>
        {p.pdf && <button className="icon-btn" title={IS_MAC ? "Show PDF in Finder" : "Show PDF in folder"} onClick={() => lathe.reveal(p.pdf!)}><Icon.folder /></button>}
      </div>
      {lost.length > 0 && <p className="paper-lost" role="note"><b>Check before you share it.</b> The text gives {lost.slice(0, 5).join(", ")}{lost.length > 5 ? ` and ${lost.length - 5} more` : ""}, which no kept step printed.</p>}
      {!source ? p.pdf && !building
        ? <Suspense fallback={<div className="pdf-pages" />}><PdfPages file={p.pdf} version={p.built} /></Suspense>
        : <div className="paper-start"><Empty icon={<Icon.doc />} title={building ? "Typesetting…" : "Preview your paper"}
          text={building ? p.detail : p.status === "failed" ? p.detail : `Build a PDF from ${keptCount} kept ${keptCount === 1 ? "step" : "steps"}, including figures, tables and a code appendix. You can also view the LaTeX source without compiling.`} /></div>
        : <>
            <div className="file-h"><Icon.file /><span>{p.tex ? p.tex.split("/").pop() : "paper.tex"}</span><span className="grow" /><span className="dim">{tex.split("\n").length} lines</span>
              <button className="icon-btn" title="Copy" onClick={() => { void navigator.clipboard.writeText(tex); toast("Copied the LaTeX"); }}><Icon.copy /></button>
            </div>
            <pre className="code big tex">{tex}</pre>
          </>}
      <div className="foot">
        <span className={`verified ${p.status === "failed" ? "failed" : ""}`} title={p.detail}>
          {building && <span className="spin" />}
          <span className="ell">{building ? p.detail || "Typesetting…" : p.status === "failed" ? p.detail : p.pdf ? (stale ? "Thread changed since this was built" : ago(p.built ?? 0) === "now" ? "Built just now" : `Built ${ago(p.built ?? 0)} ago`) : "Builds with Tectonic or pdflatex, if installed."}</span>
        </span>
        <span className="grow" />
        <button className={`btn ${!p.pdf || stale ? "pri" : ""}`} disabled={building || !keptCount} onClick={() => { toPdf(); void lathe.buildPaper(printTheme(s)); }}>{p.pdf ? "Rebuild PDF" : "Build PDF"}</button>
      </div>
    </div>
  );
}

function QuartoView({ s, keptCount, forms }: { forms: React.ReactNode; s: State; keptCount: number }) {
  const [text, setText] = useState("");
  useEffect(() => { lathe.script().then(setText); }, [s.items.length, keptCount, s.items, JSON.stringify(Object.values(s.steps).map((x) => [x.kept, x.status, x.code.length]))]);
  return (
    <>
      <div className="paper-intro">{forms}</div>
      <p className="models-lead">Your notes and the {keptCount} kept {keptCount === 1 ? "step" : "steps"} as one Quarto file anyone can rerun. Lathe can open it again too.</p>
      <div className="file-h"><Icon.file /><span>Quarto script</span><span className="grow" /><span className="dim">{text.split("\n").length} lines</span>
        <button className="icon-btn" title="Copy" onClick={() => { void navigator.clipboard.writeText(text); toast("Copied the script"); }}><Icon.copy /></button>
      </div>
      <pre className="code big" dangerouslySetInnerHTML={{ __html: paint(text, "qmd") }} />
      <div className="foot">
        <span className={`verified ${s.check.status}`}>
          {s.check.status === "running" && <span className="spin" />}
          {s.check.status === "same" && <Icon.check />}
          {s.check.detail || "Check that it runs top to bottom in fresh sessions."}
        </span>
        <span className="grow" />
        <button className="btn" onClick={() => lathe.check()} disabled={s.check.status === "running"}><Icon.rerun />Rerun from scratch</button>
        <button className="btn pri" onClick={async () => {
          const file = await lathe.saveScript();
          if (file) toast(`Saved ${home(file)}`, { label: "Show", run: () => lathe.reveal(file) });
        }}>Save .qmd</button>
      </div>
    </>
  );
}

/* ---------------- models ---------------- */

const ORDER = ["r2", "adj_r2", "accuracy", "f1", "auc", "rmse", "mae", "aic", "bic"];
const LABEL: Record<string, string> = { r2: "R²", adj_r2: "Adj. R²", accuracy: "Accuracy", f1: "F1", auc: "AUC", rmse: "RMSE", mae: "MAE", aic: "AIC", bic: "BIC" };

const metric = (k: string, v: number | undefined) => v == null ? "–" : Math.abs(v) >= 1000 ? num(Math.round(v)) : ["r2", "adj_r2", "accuracy", "f1", "auc"].includes(k) ? v.toFixed(3) : v.toPrecision(3);

/** Every model the thread's steps logged with log_model(), side by side, best value per metric marked. */
export function ModelsView({ s, onAsk, start }: { start: number | null; s: State; onAsk: (text: string) => void }) {
  const [pick, setPick] = useState<number | null>(start);
  const models = modelsOf(s);
  if (!models.length) return <Empty icon={<Icon.models />} title="No models yet" text="Ask to fit a few models and compare them. Each one the AI logs with log_model() shows up here, side by side, measured on the same test set." />;
  const keys = [...new Set(models.flatMap((m) => Object.keys(m.metrics)))].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
  const { best, why } = ranking(models);
  // Open the newest model that has something to check; a click on a row opens another.
  const sel = pick != null && pick < models.length ? pick : Math.max(0, models.map((m) => !!(m.resid || m.coefs?.length)).lastIndexOf(true));
  return (
    <div className="model-board">
      <p className="models-lead">{models.length} {models.length === 1 ? "model" : "models"}{models[0].target && models.every((m) => m.target === models[0].target) && <> predicting <code>{models[0].target}</code></>}{models.every((m) => m.resid?.test) ? ", measured on held-out data" : models.every((m) => m.resid && !m.resid.test) ? ", measured on the data they were fit to" : ""}. Pick one to check it.{why && <> The best values aren’t marked because {why}.</>}</p>
      <table className="mt">
        <thead><tr><th>Model</th>{keys.map((k) => <th key={k} className="num">{LABEL[k] ?? k}</th>)}<th className="num">n</th></tr></thead>
        <tbody>
          {models.map((m, i) => (
            <tr key={i} className={i === sel ? "sel" : ""} aria-selected={i === sel} onClick={() => setPick(i)} title={`Step ${m.n0}: ${m.stepTitle}\n${Object.entries(m.params).map(([k, v]) => `${k} = ${v}`).join("\n")}`}>
              <td><div className="m-name"><b>{m.name}</b>{(() => { const c = checks(m); const bad = c.filter((x) => !x.ok).length; return c.length ? <span className={`m-flag ${bad ? "warn" : "ok"}`} title={bad ? `${bad} ${bad === 1 ? "problem" : "problems"} in the checks` : "Checks look fine"}>{bad ? `${bad} to check` : "✓"}</span> : null; })()}</div><small className="dim">{m.params.model ?? m.task} · {m.lang === "r" ? "R" : "Python"}</small></td>
              {keys.map((k) => <td key={k} className={`num ${m.metrics[k] != null && m.metrics[k] === best[k] ? "best" : ""}`}>{metric(k, m.metrics[k])}</td>)}
              <td className="num dim">{m.n != null ? num(m.n) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ModelDetail key={sel} m={models[sel]} onAsk={onAsk} onStep={() => document.getElementById(`step-${models[sel].step}`)?.scrollIntoView({ behavior: "smooth", block: "center" })} />
    </div>
  );
}

/** Figures in a paper are drawn on white, whatever the app's theme. */
export const printTheme = (s: State) => plotTheme({ ...s.settings, plotStyle: "white" }, false);
