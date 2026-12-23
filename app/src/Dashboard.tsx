// The project's charts on one page, with one set of filters over all of them. You pin them, or the AI does when you ask.
import { useEffect, useMemo, useState } from "react";
import type { ChartColumn, Pin, State } from "./types";
import type { View } from "./Results";
import { ChartPreview } from "./ChartPreview";
import { Icon } from "./icons";
import { Menu, lathe } from "./ui";

const quote = (s: string) => `"${s.replace(/"/g, '""')}"`, literal = (s: string) => `'${s.replace(/'/g, "''")}'`;
const placeKey = (v: View) => JSON.stringify(v), placeName = (v: View) => v.kind === "db" ? v.table : v.name.replace(/^data\//, "");

/** How SQL names it, or null when it isn't here now. */
function sourceOf(s: State, v: View) {
  if (v.kind === "file") return s.project.files.some((f) => f.name === v.name) ? literal(v.name) : null;
  if (v.kind === "table") return s.tables[v.name] ? quote(v.name) : null;
  const c = s.workspace.connections.find((x) => x.id === v.conn);
  return c?.tables.some((t) => t.schema === v.schema && t.name === v.table) ? [c.name, v.schema, v.table].map(quote).join(".") : null;
}

export function Dashboard({ s, open, ask }: { s: State; open: (v: View) => void; ask: (text: string) => void }) {
  const pins = s.workspace.board;
  const [picked, pick] = useState<Record<string, string>>({}), [fresh, setFresh] = useState(0);
  const [found, setFound] = useState<Record<string, { cols: ChartColumn[]; values: Record<string, string[]> }>>({}); // what each source can be filtered by
  const places = [...new Map(pins.map((p) => [placeKey(p.source), p.source])).values()];
  const sources = places.flatMap((v) => { const sql = sourceOf(s, v); return sql ? [{ key: placeKey(v), sql, version: v.kind === "table" ? s.tables[v.name].version : "" }] : []; });
  useEffect(() => {
    let on = true;
    for (const { key, sql } of sources) void (async () => {
      const c = await lathe.chart(sql); if (!on || "error" in c) return;
      const by = c.columns.filter((x) => x.groups).slice(0, 6), values: Record<string, string[]> = {};
      for (const x of by) {
        const r = await lathe.tryCode("sql", `select ${quote(x.name)}::varchar as v from ${sql} where ${quote(x.name)} is not null and trim(${quote(x.name)}::varchar) not in ('', 'NA') group by 1 order by 1 limit 100`);
        if (!on) return;
        values[x.name] = r.grid && "rows" in r.grid ? r.grid.rows.map((row) => row[0]) : [];
      }
      setFound((f) => ({ ...f, [key]: { cols: c.columns, values } }));
    })();
    return () => { on = false; };
  }, [JSON.stringify(sources), fresh]);

  // The columns most charts share come first: a filter is worth its place when it moves the page.
  const filters = useMemo(() => {
    const m = new Map<string, { n: number; values: Set<string> }>();
    for (const [key, { values }] of Object.entries(found)) { const n = pins.filter((p) => placeKey(p.source) === key).length; if (n) for (const [name, vs] of Object.entries(values)) { const x = m.get(name) ?? { n: 0, values: new Set() }; x.n += n; vs.forEach((v) => x.values.add(v)); m.set(name, x); } }
    return [...m].filter(([, x]) => x.values.size > 1).sort((a, b) => b[1].n - a[1].n).slice(0, 4);
  }, [found, pins]);
  const active = Object.entries(picked).filter(([name, v]) => v && filters.some(([f]) => f === name));

  // With an odd number of charts one takes the whole row, so none is left alone at the end. A list of groups gains nothing from the width.
  const wide = pins.length % 2 ? Math.max(0, pins.findIndex((p, n) => n % 2 === 0 && p.spec.kind !== "groups")) : -1;

  if (!pins.length) return <div className="board"><h2>Dashboard</h2>
    <p>Charts you want to keep in view, on one page, with filters that change all of them.</p>
    <p>Open a file or a table, choose <b>Chart</b>, then <b>Pin to dashboard</b>. Or let the AI choose:</p>
    <button className="btn sm pri" onClick={() => ask("Make a dashboard of the most useful charts in this project's data.")}>Ask for a dashboard</button></div>;
  return <div className="board">
    {filters.length > 0 && <div className="board-by" role="group" aria-label="Filters">
      {filters.map(([name, x]) => <label key={name} className={picked[name] ? "on" : ""}><span>{name.replace(/_/g, " ")}</span><select aria-label={name} value={picked[name] ?? ""} onChange={(e) => pick({ ...picked, [name]: e.target.value })}><option value="">All</option>{[...x.values].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((v) => <option key={v}>{v}</option>)}</select></label>)}
      {active.length > 0 && <button className="btn sm ghost" onClick={() => pick({})}>Clear</button>}
    </div>}
    <div className="board-grid">{pins.map((p, n) => {
      const key = placeKey(p.source), src = sources.find((x) => x.key === key), has = new Set(p.fields);
      const mine = active.filter(([f]) => has.has(f)), not = active.filter(([f]) => !has.has(f)).map(([f]) => f);
      const sql = src && (mine.length ? `(select * from ${src.sql} where ${mine.map(([f, v]) => `${quote(f)}::varchar = ${literal(v)}`).join(" and ")})` : src.sql);
      return <article key={p.id} className={n === wide ? "wide" : ""} aria-label={p.title || undefined}>
        <Menu align="right" button={(show, shown) => <button className="icon-btn" title="More" aria-label="More for this chart" aria-expanded={shown} onClick={show}><Icon.more /></button>}>{(close) => <>
          <button className="m-i" disabled={!src} onClick={() => { close(); open(p.source); }}><Icon.table />Open {placeName(p.source)}</button>
          <button className="m-i" onClick={() => { close(); setFresh((n) => n + 1); }}><Icon.refresh />Read the data again</button>
          <button className="m-i" onClick={() => { close(); void lathe.unpin(p.id); }}><Icon.x />Remove from dashboard</button></>}</Menu>
        {sql ? <ChartPreview key={sql + src!.version + fresh} source={sql} what={placeName(p.source)} pinned={p} /> : <div className="board-gone"><h3>{p.title || p.spec.y || p.spec.x}</h3>
          <p>{p.source.kind === "table" ? <>The table <b>{p.source.name}</b> belongs to another thread, or isn’t loaded yet.</> : <><b>{placeName(p.source)}</b> isn’t in the project now.</>}</p>
          {p.thread && p.thread !== s.workspace.active && s.workspace.threads.some((t) => t.id === p.thread) && <button className="btn sm" onClick={() => lathe.openThread(p.thread!)}>Open its thread</button>}</div>}
        {src && not.length > 0 && <p className="board-not">Not filtered by {not.join(" or ")}, which this data doesn’t have.</p>}
      </article>; })}</div>
  </div>;
}
