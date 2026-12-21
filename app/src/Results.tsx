import { useEffect, useMemo, useState } from "react";
import type { Grid, State, Step, Table } from "./types";
import { paint } from "./paint";
import { Icon } from "./icons";
import { saveTable } from "./Sidebar";
import { Empty, LANG, Tag, fileUrl, home, lathe, num, toast } from "./ui";

export type Tab = "plot" | "table" | "data" | "script";
export type View = { kind: "table"; name: string } | { kind: "db"; conn: string; schema: string; table: string };
export type PlotItem = { p: string; step: Step };

export function Plots({ plots, current, pick, zoom }: { plots: PlotItem[]; current: string | null; pick: (p: string) => void; zoom: (p: string) => void }) {
  if (!plots.length) return <Empty icon={<Icon.plot />} title="No plots yet" text="Plots from R or Python steps show up here, newest first." />;
  const cur = plots.find((x) => x.p === current) ?? plots.at(-1)!;
  return (
    <>
      <div className="p-head">
        <div><h3>{cur.step.title}</h3><p className="sub">Step {cur.step.n} · {LANG[cur.step.lang]}</p></div>
        <span className="grow" />
        <button className="icon-btn" title="Copy image" onClick={async () => { await lathe.copyPlot(cur.p); toast("Copied the plot"); }}><Icon.copy /></button>
        <button className="icon-btn" title="Show in Finder" onClick={() => lathe.reveal(cur.p)}><Icon.folder /></button>
      </div>
      <button className="plot-frame" onClick={() => zoom(cur.p)} title="Click to enlarge"><img src={fileUrl(cur.p)} alt={`Plot from step ${cur.step.n}: ${cur.step.title}`} /></button>
      {plots.length > 1 && (
        <div className="thumbs">{[...plots].reverse().map((x) => (
          <button key={x.p} className={x.p === cur.p ? "on" : ""} onClick={() => pick(x.p)} title={x.step.title}><img src={fileUrl(x.p)} alt="" /></button>
        ))}</div>
      )}
    </>
  );
}

export function TableView({ s, view, pick, onSql, onLoad }: { s: State; view: View | null; pick: (v: View) => void; onSql: (sql: string) => void; onLoad: (sql: string, name: string, title: string) => void }) {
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
          {t && <>{num(t.rows)} rows × {t.cols} columns · {t.owner === "r" ? "R" : "Python"}</>}
          {dbt && <>{dbt.rows != null ? `${num(dbt.rows)} rows × ` : ""}{dbt.columns.length} columns · {conn?.kind}, read-only</>}
        </span>
        <span className="grow" />
        {v.kind === "table" && t && <button className="btn sm" title="Write it to data/derived/ as Parquet, so every thread in the project can use it" onClick={() => saveTable(t.name)}><Icon.keep />{s.workspace.saved.some((x) => x.name === t.name && x.thread === s.workspace.active) ? "Save again" : "Save to project"}</button>}
        {v.kind === "db" && conn && (
          <>
            <button className="btn sm" onClick={() => onSql(`select *\nfrom ${qname}\nlimit 100`)}>Query in SQL</button>
            <button className="btn sm pri" onClick={() => onLoad(`select * from ${qname}`, v.table.replace(/[^A-Za-z0-9_]/g, "_"), `Load ${v.table} from ${conn.name}`)}>Load into thread</button>
          </>
        )}
      </div>
      {!data && <div className="loading"><span className="spin" />Loading</div>}
      {data && "error" in data && <p className="say err">{data.error}</p>}
      {data && "rows" in data && <DataGrid grid={data} total={data.total ?? t?.rows ?? null} />}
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
  const fmt = (c: string, j: number) => {
    if (c === "" || c === "NA") return <span className="na">NA</span>;
    if (numeric[j] && /\.\d{5,}/.test(c)) return Number(c).toPrecision(6).replace(/\.?0+$/, "");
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
          </tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}><td className="ix">{i + 1}</td>{r.map((c, j) => <td key={j} className={numeric[j] ? "n" : ""}>{fmt(c, j)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </>
  );
}

export function DataView({ s, open, openDb }: { s: State; open: (n: string) => void; openDb: (conn: string, schema: string, table: string) => void }) {
  const tables = Object.values(s.tables);
  const conns = s.workspace.connections;
  if (!tables.length && !conns.length) return <Empty icon={<Icon.layers />} title="No data yet" text="Each table made in R, Python or SQL is listed here, and every language can use it by name. Connected databases show up too." />;
  const readers = (t: Table) => {
    const by = new Set(Object.values(s.steps).filter((st) => st.uses.includes(t.name)).map((st) => LANG[st.lang]));
    by.delete(t.owner === "r" ? "R" : "Python");
    return [...by];
  };
  return (
    <>
      {tables.length > 0 && (
        <>
          <h3>Tables in this thread</h3>
          <p className="sub">Tables move between R, Python and SQL by name. When one language changes a table, the next step in another gets the new version.</p>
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

export function ScriptView({ s }: { s: State }) {
  const [text, setText] = useState("");
  const keptCount = Object.values(s.steps).filter((x) => x.kept && x.status === "done").length;
  useEffect(() => { lathe.script().then(setText); }, [s.items.length, keptCount, JSON.stringify(Object.values(s.steps).map((x) => [x.kept, x.status, x.code.length]))]);
  if (!keptCount) return <Empty icon={<Icon.doc />} title="Nothing to export yet" text="The steps you keep become one Quarto file that anyone can rerun from scratch." />;
  return (
    <>
      <h3>A script from this thread</h3>
      <p className="sub">The {keptCount} steps you kept, in order, as one Quarto file. Steps marked “left out” are skipped.</p>
      <div className="file-h"><Icon.file /><span>{s.project.name}.qmd</span><span className="grow" /><span className="dim">{text.split("\n").length} lines</span>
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
