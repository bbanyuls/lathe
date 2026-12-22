import { sqlName } from "./sqlName";
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import type { Grid, Model, Place, State, Step, Table } from "./types";
import { paint } from "./paint";
import { cells, readable } from "./cells";
import { plotTheme } from "./theme";
const PdfPages = lazy(() => import("./PdfPages").then((m) => ({ default: m.PdfPages })));
import { paperKey } from "./paperKey";
import { ChartPreview } from "./ChartPreview";
import { ColumnsView } from "./Columns";
import { ModelDetail } from "./ModelDetail";
import { evidence, facts, proseOnly, trace } from "./trace";
import { STARS, estimates, termName, type Below } from "./estimates";
import { checks, ranking } from "./modelChecks";
import type { Form } from "./Panel";
import { Icon } from "./icons";
import { isNumber, isText, kindOf } from "./kinds";
import { saveTable } from "./Sidebar";
import { bytes, useLocal, Menu, saved, Empty, IS_MAC, LANG, Tag, ago, fileUrl, home, lathe, num, copyTable, toast, revealInThread } from "./ui";

const FORMS: [Form, string][] = [["report", "Report"], ["pdf", "Paper"], ["tex", "LaTeX"], ["script", "Quarto"]];
/** The same document four ways. */
export const Forms = ({ form, pick }: { form: Form; pick: (f: Form) => void }) => (
  <div className="seg mini">{FORMS.map(([f, name]) => <button key={f} aria-pressed={f === form} className={f === form ? "on" : ""} onClick={() => pick(f)}>{name}</button>)}</div>
);
export type View = Place;

const modelsOf = (s: State) => s.items.flatMap((i) => (i.kind === "step" ? (s.steps[i.id].models ?? []).map((m, at) => ({ ...m, at, stepTitle: s.steps[i.id].title, n0: s.steps[i.id].n })) : []));

/** The thread's figures, newest first, and its models. */
export function ResultsList({ s, has, openStep, openModel }: { s: State; has: (...text: string[]) => boolean; openStep: (id: string) => void; openModel: (i: number) => void }) {
  const models = modelsOf(s).map((m, i) => ({ m, i })).filter(({ m }) => has(m.name, m.target, "model"));
  const plots = s.items.flatMap((i) => (i.kind === "step" ? s.steps[i.id].plots.map((p) => ({ p, step: s.steps[i.id] })) : [])).filter((x) => has(x.step.title, "figure"));
  return <>
    {plots.length > 0 && <section>
      <h4>Figures</h4>
      <div className="r-figs">{plots.reverse().map(({ p, step }) => (
        <button key={p} onClick={() => openStep(step.id)}><img src={fileUrl(p)} alt="" loading="lazy" /><span><b>{step.n}</b><span className="ell">{step.title}</span></span></button>
      ))}</div>
    </section>}
    {models.length > 0 && <section>
      <h4>Models</h4>
      <div className="vars">{models.map(({ m, i }) => {
        const k = ORDER.find((x) => m.metrics[x] != null), bad = checks(m).filter((x) => !x.ok).length;
        return <button className="var" key={i} onClick={() => openModel(i)}>
          <b>{m.name}</b>{m.target && <span className="dim ell">{m.target}</span>}<span className="grow" />
          {bad > 0 && <span className="m-flag warn">{bad} to check</span>}
          {k && <span className="r-metric">{LABEL[k]} {metric(k, m.metrics[k])}</span>}
        </button>;
      })}</div>
    </section>}
  </>;
}

/** A table's name for a file: "data/House prices.csv" becomes House_prices. */
const tableName = (file: string) => sqlName(file.split("/").pop()!.replace(/\.[^.]+$/, ""), "data");
/** A name no other table has, unless that table came from this same code. */
function freeName(s: State, base: string, code: string) {
  const taken = (n: string) => n in s.tables && !Object.values(s.steps).some((x) => x.saveAs === n && x.code === code);
  let name = base;
  for (let i = 2; taken(name); i++) name = `${base}_${i}`;
  return name;
}

/** The first rows of a data file, and how many there are. Nothing is loaded into the thread. */
async function peekFile(name: string): Promise<Grid> {
  const from = `'${name.replace(/'/g, "''")}'`;
  const rows = await lathe.tryCode("sql", `select * from ${from} limit 200`);
  if (!rows.grid || "error" in rows.grid) return { error: rows.error ?? "This file couldn't be read." };
  const count = await lathe.tryCode("sql", `select count(*) as n from ${from}`);
  return { ...rows.grid, total: count.grid && "rows" in count.grid ? Number(count.grid.rows[0]?.[0]) : null };
}

export function TableView({ s, view, pick, onSql, onLoad, onAsk, dashboard }: { dashboard: () => void; s: State; view: View | null; pick: (v: View) => void; onSql: (sql: string) => void; onLoad: (sql: string, name: string, title: string) => void; onAsk: (text: string) => void }) {
  const [show, setShow] = useState<"rows" | "columns" | "chart">(() => (localStorage.getItem("lathe.tableShow") === "chart" ? "chart" : localStorage.getItem("lathe.tableShow") === "columns" ? "columns" : "rows"));
  const pickShow = (x: "rows" | "columns" | "chart") => { localStorage.setItem("lathe.tableShow", x); setShow(x); };
  const tables = Object.values(s.tables);
  const v: View | null = view ?? (tables.at(-1) ? { kind: "table", name: tables.at(-1)!.name } : null);
  const t = v?.kind === "table" ? s.tables[v.name] : undefined;
  const conn = v?.kind === "db" ? s.workspace.connections.find((c) => c.id === v.conn) : undefined;
  const dbt = v?.kind === "db" ? conn?.tables.find((x) => x.schema === v.schema && x.name === v.table) : undefined;
  const key = v ? (v.kind === "file" ? `f:${v.name}` : v.kind === "table" ? `t:${v.name}:${t?.version}` : `d:${v.conn}:${v.schema}.${v.table}`) : "";
  const [previewKey, setPreviewKey] = useState("");
  const chart = t ? show === "chart" : previewKey === key;
  const [data, setData] = useState<Grid | null>(null);
  useEffect(() => {
    setData(null);
    if (!v) return;
    let live = true;
    (v.kind === "file" ? peekFile(v.name) : v.kind === "table" ? (t ? lathe.sample(v.name) : Promise.resolve({ error: `${v.name} isn't in this thread any more.` })) : lathe.peekDb(v.conn, v.schema, v.table)).then((d) => live && setData(d));
    return () => { live = false; };
  }, [key]);

  if (!v) return <Empty icon={<Icon.table />} title="No tables yet" text="Tables that steps make show up here, whichever language made them. Database tables open here too." />;
  const qname = v.kind === "file" ? `'${v.name.replace(/'/g, "''")}'` : v.kind === "db" && conn ? (v.schema === "main" ? `${conn.name}.${v.table}` : `${conn.name}.${v.schema}.${v.table}`) : "";
  const options = [
    ...tables.map((x) => ({ id: `t:${x.name}`, label: x.name, view: { kind: "table", name: x.name } as View })),
    ...s.project.files.map((f) => ({ id: `f:${f.name}`, label: f.name.replace(/^data\//, ""), view: { kind: "file", name: f.name } as View })),
    ...s.workspace.connections.flatMap((c) => c.tables.map((x) => ({ id: `d:${c.id}:${x.schema}.${x.name}`, label: x.schema === "main" ? `${c.name}.${x.name}` : `${c.name}.${x.schema}.${x.name}`, view: { kind: "db", conn: c.id, schema: x.schema, table: x.name } as View }))),
  ];
  const cur = v.kind === "file" ? `f:${v.name}` : v.kind === "table" ? `t:${v.name}` : `d:${v.conn}:${v.schema}.${v.table}`;
  return (
    <div className="tv">
      <div className="t-head">
        <label className="t-pick">
          {v.kind === "db" ? <Icon.db /> : v.kind === "file" ? <Icon.file /> : <Icon.table />}
          <select value={cur} onChange={(e) => { const o = options.find((x) => x.id === e.target.value); if (o) pick(o.view); }}>
            {tables.length > 0 && <optgroup label="In this thread">{options.filter((o) => o.id.startsWith("t:")).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>}
            {s.project.files.length > 0 && <optgroup label="Files">{options.filter((o) => o.id.startsWith("f:")).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>}
            {s.workspace.connections.map((c) => <optgroup key={c.id} label={`${c.name} (${c.kind})`}>{options.filter((o) => o.id.startsWith(`d:${c.id}:`)).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>)}
          </select>
          <Icon.down />
        </label>
        {(t || dbt) && <span className="dim t-meta">
          {t && <>{t.cols} columns</>}
          {dbt && <>{dbt.rows != null ? `${num(dbt.rows)} rows × ` : ""}{dbt.columns.length} columns · {conn?.kind}, read-only</>}
        </span>}
        {!t && data && "rows" in data && (
          <div className="seg mini">
            <button aria-pressed={!chart} className={chart ? "" : "on"} onClick={() => setPreviewKey("")}>Rows</button>
            <button aria-pressed={chart} className={chart ? "on" : ""} onClick={() => setPreviewKey(key)}>Chart</button>
          </div>
        )}
        {t && (
          <div className="seg mini">
            <button className={show === "rows" ? "on" : ""} onClick={() => pickShow("rows")}>Rows</button>
            <button className={show === "columns" ? "on" : ""} onClick={() => pickShow("columns")}>Columns</button>
            <button className={show === "chart" ? "on" : ""} onClick={() => pickShow("chart")}>Chart</button>
          </div>
        )}
        <span className="grow" />
        {v.kind === "table" && t && <Menu align="right" button={(open, on) => <button className="btn sm" aria-expanded={on} onClick={open}>Export<Icon.down /></button>}>{(close) => <>
          <button className="m-i" onClick={async () => { close(); const r = await lathe.exportTable(t.name); r.file ? saved(r.file) : toast(r.error ?? "The export failed"); }}>CSV file</button>
          <button className="m-i" onClick={async () => { close(); await navigator.clipboard.writeText(await lathe.tableTex(t.name)); toast(t.rows > 12 ? "Copied the first 12 rows as a LaTeX table" : "Copied as a LaTeX table"); }}>Copy as LaTeX</button>
          <div className="m-sep" />
          <button className="m-i" title="Written to data/derived/ as Parquet, so every thread in the project can use it" onClick={() => { close(); void saveTable(t.name); }}>{s.workspace.saved.some((x) => x.name === t.name && x.thread === s.workspace.active) ? "Save to project again" : "Save to project"}</button>
        </>}</Menu>}
        {v.kind === "file" && <>
          <button className="btn sm" onClick={() => onSql(`select *\nfrom ${qname}\nlimit 100`)} title="Start a query on it in SQL">Query</button>
          <button className="btn sm" title="Keep it as a table this thread can use" onClick={() => { const code = `select * from ${qname}`; onLoad(code, freeName(s, tableName(v.name), code), `Load ${v.name.split("/").pop()}`); }}>Load into thread</button>
        </>}
        {v.kind === "db" && conn && (
          <>
            <button className="btn sm" onClick={() => onSql(`select *\nfrom ${qname}\nlimit 100`)} title="Start a query on it in SQL">Query</button>
            <button className="btn sm" title="Keep it as a table this thread can use" onClick={() => { const code = `select * from ${qname}`; onLoad(code, freeName(s, v.table.replace(/[^A-Za-z0-9_]/g, "_"), code), `Load ${v.table} from ${conn.name}`); }}>Load into thread</button>
          </>
        )}
      </div>
      {t && show === "columns" ? <ColumnsView name={t.name} version={t.version} onAsk={onAsk} /> : <>
        {!data && <div className="loading"><span className="spin" />Loading</div>}
        {data && "error" in data && <p className="say err">{data.error}</p>}
        {data && "rows" in data && (chart
          ? <ChartPreview pin={(spec, style, fields) => void lathe.pin({ ...style, spec, fields, source: v, thread: v.kind === "table" ? s.workspace.active : undefined }).then((isNew) => toast(isNew ? "Pinned" : "Already on the dashboard", { label: "Open dashboard", run: dashboard }))} key={key} source={t ? `"${t.name}"` : qname} what={t ? `table ${t.name}` : v.kind === "file" ? `file ${qname}` : `database table ${qname}`} table={t?.name} onAsk={onAsk} />
          : <DataGrid key={key + data.header.join()} grid={data} total={data.total ?? t?.rows ?? null} source={t ? quoted(t.name) : qname} ask={v.kind === "db"} keep={(where, order) => {
            const base = v.kind === "db" ? v.table : v.kind === "file" ? tableName(v.name) : v.name, taken = new Set(Object.keys(s.tables));
            let name = `${base.replace(/[^A-Za-z0-9_]/g, "_")}_${where ? "filtered" : "sorted"}`;
            for (let i = 2; taken.has(name); i++) name = name.replace(/(_\d+)?$/, `_${i}`);
            onLoad(["select *", `from ${v.kind === "table" ? v.name : qname}`, where, order].filter(Boolean).join("\n"), name, `${where ? "Filter" : "Sort"} ${base}`);
          }} />)}
      </>}
    </div>
  );
}

type Rows = Extract<Grid, { rows: string[][] }>;
const quoted = (c: string) => `"${c.replace(/"/g, '""')}"`;
/** What a column can be summed up as, and how SQL says it. `n`: only for numbers. */
const CALCS: { id: string; label: string; n?: boolean; sql: (c: string) => string }[] = [
  { id: "avg", label: "Average", n: true, sql: (c) => `avg(${c})` }, { id: "median", label: "Median", n: true, sql: (c) => `median(${c})` }, { id: "sum", label: "Total", n: true, sql: (c) => `sum(${c})` },
  { id: "sd", label: "Std. deviation", n: true, sql: (c) => `stddev_samp(${c})` }, { id: "min", label: "Lowest", n: true, sql: (c) => `min(${c})` }, { id: "max", label: "Highest", n: true, sql: (c) => `max(${c})` },
  { id: "range", label: "Range", n: true, sql: (c) => `min(${c}) || ' to ' || max(${c})` }, { id: "mode", label: "Most common", sql: (c) => `mode(${c})` },
  { id: "distinct", label: "Different values", sql: (c) => `count(distinct ${c})` }, { id: "missing", label: "Missing", sql: (c) => `count(*) - count(${c})` },
];
const usual = (name: string, number: boolean) => (!number || /(^|[^a-z])(id|code|zip)$/i.test(name) ? "distinct" : /(^|[^a-z])year$/i.test(name) ? "range" : "avg");

const said = (v: string) => (/^-?[\d.e+-]+ to -?[\d.e+-]+$/i.test(v) ? v.split(" to ") : [v]).map((x) => readable([""], [[x]]).text(x, 0) ?? "–").join(" to ");

/** Rows to sort, filter and copy. With `source`, its name in SQL, sorting and filtering reach every row and not only the first ones shown,
 *  and a line below sums up each column. `ask`: that line waits until you choose something. `keep` offers to turn a filter or sort into a step. */
export function DataGrid({ grid, total, source, ask, keep }: { grid: Rows; total: number | null; source?: string; ask?: boolean; keep?: (where: string, order: string) => void }) {
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const [q, setQ] = useState("");
  const { numeric, text } = useMemo(() => cells(grid.header, grid.rows), [grid]);
  const here = useMemo(() => {
    let r = grid.rows;
    if (q.trim()) { const needle = q.trim().toLowerCase(); r = r.filter((row) => row.filter((c) => c !== "" && c !== "NA").join(" ").toLowerCase().includes(needle)); }
    if (sort) {
      const { col, dir } = sort;
      const missing = (v: string) => !v || v === "NA";
      r = [...r].sort((a, b) => {
        const x = a[col], y = b[col];
        if (missing(x) || missing(y)) return Number(missing(x)) - Number(missing(y));
        return dir * (numeric[col] ? Number(x) - Number(y) : x.localeCompare(y));
      });
    }
    return r;
  }, [grid, q, sort, numeric]);
  // One "NA" makes DuckDB read a whole column of a CSV as text: its numbers are still numbers, and NA is still missing.
  const number = grid.header.map((_, j) => isNumber(grid.types?.[j]) || (isText(grid.types?.[j]) && numeric[j] && grid.rows.some((r) => r[j] && r[j] !== "NA")));
  const value = (j: number) => { const c = quoted(grid.header[j]); return !isText(grid.types?.[j]) ? c : number[j] ? `try_cast(trim(${c}) as double)` : `nullif(${c}::varchar, 'NA')`; };
  const where = q.trim() ? `where contains(lower(concat_ws(' ', ${grid.header.map((h, j) => (isText(grid.types?.[j]) ? `nullif(${quoted(h)}::varchar, 'NA')` : quoted(h))).join(", ")})), '${q.trim().toLowerCase().replace(/'/g, "''")}')` : "";
  const order = sort ? `order by ${value(sort.col)}${sort.dir < 0 ? " desc" : ""} nulls last` : "";

  // The page holds the first rows. The highest of those is not the highest there is, so a sort or a filter asks for its own.
  const part = !!source && (total == null || total > grid.rows.length), wanted = part && (where || order) ? `select * from ${source} ${where} ${order} limit ${grid.rows.length}` : "";
  const [found, setFound] = useState<{ sql: string; rows?: string[][]; error?: string }>({ sql: "" });
  useEffect(() => {
    if (!wanted) return;
    let on = true;
    const t = setTimeout(() => void lathe.tryCode("sql", wanted).then((r) => on && setFound({ sql: wanted, rows: r.ok ? (r.grid && "rows" in r.grid ? r.grid.rows : []) : undefined, error: r.error ?? undefined })), 200);
    return () => { on = false; clearTimeout(t); };
  }, [wanted, grid]);
  const looking = !!wanted && found.sql !== wanted, rows = wanted && !looking && found.rows ? found.rows : here;

  const [calc, setCalc] = useState<string[]>(() => grid.header.map((h, j) => (ask ? "" : usual(h, number[j]))));
  const [sums, setSums] = useState<{ sql: string; n: number; values: string[]; insights: string[] } | null>(null);
  const metrics = grid.header.map((h, j) => number[j] && usual(h, true) === "avg" ? j : -1).filter(j => j >= 0).slice(0, 8);
  const checks = !source || ask ? "" : grid.header.map((h,j) => {
    const raw = quoted(h);
    const col = isText(grid.types?.[j]) ? `nullif(nullif(trim(${raw}::varchar), ''), 'NA')` : raw;
    const range = metrics.includes(j) ? `, min(${value(j)}) as lo${j}, max(${value(j)}) as hi${j}` : "";
    return `, count(*) - count(${col}) as missing${j}${range}`;
  }).join("");
  const summing = source && (calc.some(Boolean) || where) ? `select count(*) as n${checks}${calc.map((id, j) => { const c = CALCS.find((x) => x.id === id); return c ? `, ${c.sql(value(j))} as c${j}` : ""; }).join("")} from ${source} ${where}` : "";
  useEffect(() => {
    if (!summing) { setSums(null); return; }
    let on = true;
    const t = setTimeout(() => void lathe.tryCode("sql", summing).then((r) => {
      if (!on) return;
      const g = r.grid && "rows" in r.grid ? r.grid : undefined;
      const insights: string[] = [];
      if (checks && g?.rows[0] && Number(g.rows[0][0]) > 0) {
        const get = (key: string) => g.rows[0][g.header.indexOf(key)];
        const gaps = grid.header.map((h,j) => ({ h, n: Number(get("missing" + j)) })).filter(c => c.n > 0).sort((a,b) => b.n - a.n);
        for (const { h, n } of gaps.slice(0, 3)) insights.push(`${h} is missing in ${num(n)} of ${num(Number(g.rows[0][0]))} rows.`);
        for (const j of metrics) {
          const lo = get("lo" + j), hi = get("hi" + j);
          if (!lo || lo === "NA" || !hi || hi === "NA") continue;
          insights.push(lo === hi ? `${grid.header[j]} is always ${said(lo)} when present.` : `${grid.header[j]} ranges from ${said(lo)} to ${said(hi)}.`);
        }
      }
      setSums({ insights, sql: summing, n: Number(g?.rows[0]?.[0] ?? NaN), values: calc.map((_, j) => g?.rows[0]?.[g.header.indexOf(`c${j}`)] ?? "") });
    }), 200);
    return () => { on = false; clearTimeout(t); };
  }, [summing, grid]);
  const summed = sums?.sql === summing ? sums : null, all = summed && !Number.isNaN(summed.n) ? summed.n : total;
  const count = q.trim()
    ? summed || !part ? `${num(summed && !Number.isNaN(summed.n) ? summed.n : rows.length)} match${rows.length < (summed?.n ?? 0) ? ` · first ${num(rows.length)} shown` : ` of ${num(total ?? grid.rows.length)} rows`}` : "Looking in every row"
    : all != null && all > grid.rows.length ? `${sort ? "" : "first "}${num(grid.rows.length)} of ${num(all)} rows` : `${num(grid.rows.length)} rows`;
  return (
    <>
      <div className="g-tools">
        <label className="filter"><Icon.search /><input value={q} placeholder="Filter rows" onChange={(e) => setQ(e.target.value)} /></label>
        <span className="dim" role="status">{count}</span>
        <span className="grow" />
        {keep && (q.trim() || sort) && <button className="btn sm" title="Run this on every row and keep the result as a table" onClick={() => keep(where, order)}>Keep as a step</button>}
        <button className="icon-btn" title="Copy these rows, to paste in a spreadsheet or a document" onClick={() => copyTable(grid.header, rows)}><Icon.copy /></button>
      </div>
      {summed && summed.insights.length > 0 && <details className="grid-insights">
        <summary><span className="ell">{summed.insights[0]}</span><small>{where ? "Matching rows" : "All rows"}{summed.insights.length > 1 ? ` · +${summed.insights.length - 1}` : ""}</small></summary>
        {summed.insights.slice(1).map((text,i) => <div key={i}>{text}</div>)}
        <small>Ranges use available numbers. Missing counts include blanks and NA.</small>
      </details>}
      {wanted && !looking && found.error && <p className="cut">Only the first {num(grid.rows.length)} rows are sorted and filtered here: {found.error}</p>}
      <div className={`dt-wrap ${looking ? "looking" : ""}`}>
        <table className="dt">
          <thead><tr>
            <th className="ix">#</th>
            {grid.header.map((h, j) => (
              <th key={j} className={numeric[j] ? "n" : ""} aria-sort={sort?.col === j ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                <button onClick={() => setSort(sort?.col === j ? (sort.dir === 1 ? { col: j, dir: -1 } : null) : { col: j, dir: 1 })}>
                  <span>{h}{sort?.col === j && <i className="arr">{sort.dir === 1 ? "↑" : "↓"}</i>}</span><small title={grid.types?.[j]}>{kindOf(grid.types?.[j])}</small>
                </button>
              </th>
            ))}
          </tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}><td className="ix">{i + 1}</td>{r.map((c, j) => <td key={j} className={numeric[j] ? "n" : ""}>{text(c, j) ?? <span className="na">NA</span>}</td>)}</tr>)}</tbody>
          {source && <tfoot><tr title={where ? "Worked out from every row that matches" : "Worked out from every row"}>
            <td className="ix" />
            {grid.header.map((h, j) => {
              const c = CALCS.find((x) => x.id === calc[j]), v = sums?.values[j] ?? "";
              return <td key={j} className={numeric[j] ? "n" : ""}><label className={`calc ${c ? "" : "none"} ${summed ? "" : "old"}`}>
                <small>{c?.label ?? "Calculate"}</small>{c && <b>{!sums ? "…" : said(v)}</b>}
                <select aria-label={`Calculate from ${h}`} value={calc[j]} onChange={(e) => setCalc(calc.map((x, i) => (i === j ? e.target.value : x)))}>
                  {CALCS.filter((x) => !x.n || number[j]).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}<option value="">Nothing</option>
                </select>
              </label></td>;
            })}
          </tr></tfoot>}
        </table>
      </div>
    </>
  );
}

/** Tables in memory, databases and files: whatever can be looked into. */
export function DataList({ s, has, open }: { s: State; has: (...text: string[]) => boolean; open: (v: View) => void }) {
  const tables = Object.values(s.tables).filter((t) => has(t.name, "table"));
  const files = s.project.files.filter((f) => /\.(csv|tsv|parquet|json|xlsx?)$/i.test(f.name) && has(f.name, "file"));
  const databases = s.workspace.connections.map((c) => ({ ...c, tables: c.tables.filter((t) => has(c.name, t.name, "database")) })).filter((c) => c.tables.length || has(c.name, "database"));
  return <>
    {tables.length > 0 && <section>
      <h4>Tables</h4>
      <div className="vars">{tables.map((t) => {
        const made = t.madeBy ? s.steps[t.madeBy] : undefined;
        return <button className="var" key={t.name} onClick={() => open({ kind: "table", name: t.name })}>
          <code>{t.name}</code>{made && <Tag lang={made.lang} />}<span className="dim">{num(t.rows)} × {t.cols}</span><span className="grow" />{made && <span className="dim">step {made.n}</span>}
        </button>;
      })}</div>
    </section>}
    {databases.map((c) => <section key={c.id}>
      <h4>{c.name} · {c.kind}</h4>
      {c.status === "error" && <p className="say err">{c.error}</p>}
      {c.tables.length > 0 && <div className="vars">{c.tables.map((t) => (
        <button className="var" key={t.schema + t.name} onClick={() => open({ kind: "db", conn: c.id, schema: t.schema, table: t.name })}>
          <code>{t.schema === "main" ? t.name : `${t.schema}.${t.name}`}</code><span className="dim">{t.rows != null ? `${num(t.rows)} × ` : ""}{t.columns.length}</span>
          <span className="grow" /><span className="cols-prev">{t.columns.slice(0, 4).map((x) => x.name).join(", ")}{t.columns.length > 4 ? ", …" : ""}</span>
        </button>
      ))}</div>}
    </section>)}
    {files.length > 0 && <section>
      <h4>Files</h4>
      <div className="vars">{files.map((f) => (
        <button className="var" key={f.name} onClick={() => open({ kind: "file", name: f.name })}>
          <span className="f-name">{f.name}</span><span className="grow" /><span className="dim">{bytes(f.size)}</span>
        </button>
      ))}</div>
    </section>}
  </>;
}

/** Numbers in the text that no kept step printed: worth settling before a document is shared. */
export function Lost({ s }: { s: State }) {
  const lost = useMemo(() => {
    const kept = Object.fromEntries(Object.entries(s.steps).filter(([, x]) => x.kept));
    return [...new Set(s.items.flatMap((it, n) => it.kind === "say" || it.kind === "note" ? trace(proseOnly(it.text), evidence(it.kind === "say" ? s.items.slice(0, n) : facts(s.items), kept, s.looks)).filter((x) => !x.source).map((x) => x.text) : []))];
  }, [s.items, s.steps, s.looks]);
  return lost.length === 0 ? null : <p className="paper-lost" role="note"><b>Check before you share it.</b> The text gives {lost.slice(0, 5).join(", ")}{lost.length > 5 ? ` and ${lost.length - 5} more` : ""}, which no kept step printed.</p>;
}

export function ScriptView({ s, forms }: { s: State; forms: React.ReactNode }) {
  const keptCount = Object.values(s.steps).filter(x => x.kept && x.status === "done").length;
  return keptCount ? <QuartoView s={s} keptCount={keptCount} forms={forms} /> :
    <><div className="paper-intro">{forms}</div><Empty icon={<Icon.file />} title="No script yet" text="The steps you keep become a Quarto script you can rerun." /></>;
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
      const file = await lathe.saveLatex(printTheme(s));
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
  if (!keptCount && !p.pdf) return <><div className="paper-intro">{forms}</div><Empty icon={<Icon.doc />} title="Your paper will appear here"
    text="Ask Lathe to analyse your data. Once a step runs, you can build a paper from the results, figures and code." /></>;
  return (
    <div className="paper">
      <div className="paper-intro">
        {forms}
        <span className="grow"/>
        <button className="btn sm" title="Save main.tex and figures in a new folder under paper/" disabled={saving || building || !keptCount} onClick={save}>{saving ? "Saving…" : "Save LaTeX"}</button>
        {p.pdf && <button className="icon-btn" title={IS_MAC ? "Show PDF in Finder" : "Show PDF in folder"} onClick={() => lathe.reveal(p.pdf!)}><Icon.folder /></button>}
      </div>
      <Lost s={s} />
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

const FOOT = { n: "n", r2: "R²", adj_r2: "Adj. R²", aic: "AIC", bic: "BIC", errors: "Errors" };
/** Models across, terms down, as a paper prints them. Picking a column opens that model below. */
function EstimatesTable({ e, below, sel, pick }: { e: NonNullable<ReturnType<typeof estimates>>; below: Below; sel: Model; pick: (m: Model) => void }) {
  const se = below === "se" && e.hasSe, on = (m: Model) => (m === sel ? "on" : "");
  return <div className="et-w">
    <table className="et">
      <thead><tr><th />{e.models.map((m, i) => <th key={i} className={on(m)}><button onClick={() => pick(m)} aria-pressed={m === sel} title={`${m.name}\n${m.params.formula ?? ""}`}>{m.name}{e.outcomes && <small>{m.target}</small>}</button></th>)}</tr></thead>
      <tbody>
        {e.rows.map((r) => <tr key={r.term}><td title={r.term}>{termName(r.term)}</td>{r.cells.map((c, i) => <td key={i} className={on(e.models[i])}>{c && <><span>{c.est}<sup>{c.stars}</sup></span><small>{se ? `(${c.se})` : `[${c.ci}]`}</small></>}</td>)}</tr>)}
      </tbody>
      <tfoot>{e.foot.map((f) => <tr key={f.key}><td>{FOOT[f.key]}</td>{f.cells.map((c, i) => <td key={i} className={on(e.models[i])}>{c}</td>)}</tr>)}</tfoot>
    </table>
    <small className="md-note">{se ? "Standard errors in parentheses" : "95% intervals in brackets"}. {STARS}.</small>
  </div>;
}

/** Every model the thread's steps logged with log_model(), side by side, best value per metric marked. */
export function ModelsView({ s, onAsk, start }: { start: number | null; s: State; onAsk: (text: string) => void }) {
  const [pick, setPick] = useState<number | null>(start);
  const [show, setShow] = useLocal<"fit" | Below>("lathe.models", "fit");
  const models = modelsOf(s);
  if (!models.length) return <Empty icon={<Icon.models />} title="No models yet" text="Ask to fit a few models and compare them. Each one the AI logs with log_model() shows up here, side by side, measured on the same test set." />;
  const keys = [...new Set(models.flatMap((m) => Object.keys(m.metrics)))].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
  const { best, why } = ranking(models);
  const est = estimates(models), tab = show !== "fit" && est ? show : "fit";
  // Open the newest model that has something to check; a click on a row opens another.
  const sel = pick != null && pick < models.length ? pick : Math.max(0, models.map((m) => !!(m.resid || m.coefs?.length)).lastIndexOf(true));
  return (
    <div className="model-board">
      <div className="m-bar">
        {est && <div className="seg mini">{([["fit", "Fit"], ["se", "Estimates"]] as const).map(([k, name]) => <button key={k} aria-pressed={(tab === "fit") === (k === "fit")} className={(tab === "fit") === (k === "fit") ? "on" : ""} onClick={() => setShow(k)}>{name}</button>)}</div>}
        {tab !== "fit" && est!.hasSe && <div className="seg mini">{([["se", "Std. errors"], ["ci", "95% intervals"]] as const).map(([k, name]) => <button key={k} aria-pressed={tab === k} className={tab === k ? "on" : ""} onClick={() => setShow(k)}>{name}</button>)}</div>}
        <span className="grow" />
        <button className="btn sm" onClick={async () => { await navigator.clipboard.writeText(await lathe.modelsTex(tab)); toast("Copied as a LaTeX table"); }}><Icon.copy />Copy as LaTeX</button>
      </div>
      {tab !== "fit" ? <EstimatesTable e={est!} below={tab} sel={models[sel]} pick={(m) => setPick(models.indexOf(m as typeof models[number]))} /> : <>
      <p className="models-lead">{models.length} {models.length === 1 ? "model" : "models"}{models[0].target && models.every((m) => m.target === models[0].target) && <> predicting <code>{models[0].target}</code></>}{models.every((m) => m.resid?.test) ? ", measured on held-out data" : models.every((m) => m.resid && !m.resid.test) ? ", measured on the data they were fit to" : ""}. Pick one to check it.{why && <> The best values aren’t marked because {why}.</>}</p>
      <div className="mt-w"><table className="mt">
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
      </table></div>
      </>}
      <ModelDetail key={sel} s={s} m={models[sel]} onAsk={onAsk} onStep={() => revealInThread(`step-${models[sel].step}`)} />
    </div>
  );
}

/** Figures in a paper are drawn on white, whatever the app's theme. */
export const printTheme = (s: State) => plotTheme({ ...s.settings, plotStyle: "white" }, false);
