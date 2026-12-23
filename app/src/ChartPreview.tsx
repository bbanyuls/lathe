import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ChartStyle, Chart, ChartColumn, ChartData, ChartSpec } from "./types";
import { ticks } from "./ticks";
import { chartCode, measure, titleOf } from "./chartCode";
import { lathe, num, toast } from "./ui";

const fmt = (n: number) => Number(n.toPrecision(4)).toLocaleString("en-US", { maximumSignificantDigits: 4 }).replace(/^-/, "−");
const short = (n: number) => { const a = Math.abs(n); return (a >= 1e9 ? `${+(n / 1e9).toPrecision(3)}B` : a >= 1e6 ? `${+(n / 1e6).toPrecision(3)}M` : a >= 1e4 ? `${+(n / 1e3).toPrecision(3)}k` : a && a < 1e-4 ? n.toExponential(1) : String(+n.toPrecision(4))).replace(/^-/, "−"); };
const NAMES = { trend: "Trend", groups: "Groups", scatter: "Scatter", hist: "Histogram" };
const KINDS = ["trend", "groups", "scatter", "hist"] as const;
const rowsOf = (n: number) => `${num(n)} ${n === 1 ? "row" : "rows"}`;

/** What the chart says, in a sentence or two. Only what the numbers support. */
export function reading(s: ChartSpec, d: ChartData, year: boolean): string[] {
  const out: string[] = [];
  if (s.kind === "hist") {
    out.push(`Half of the values lie between ${fmt(d.q1!)} and ${fmt(d.q3!)}, around a median of ${fmt(d.median!)}.`);
    const spread = d.q3! - d.q1!;
    if (spread > 0 && Math.abs(d.mean! - d.median!) > .3 * spread) out.push(`The mean, ${fmt(d.mean!)}, is ${d.mean! > d.median! ? "pulled up by a few large" : "pulled down by a few small"} values.`);
  } else if (s.kind === "scatter") {
    if (d.n < 3) return ["Too few complete pairs to say anything."];
    if (d.r == null) return ["One of the two never changes, so they can’t be correlated."];
    const logs = s.logX && s.logY ? " of the logs" : s.logX || s.logY ? ` with ${s.logX ? s.x : s.y} in logs` : "";
    out.push(`Correlation${logs} r = ${d.r.toFixed(2).replace("-", "−")}${d.lo != null ? ` (95% interval ${d.lo.toFixed(2)} to ${d.hi!.toFixed(2)})`.replace(/-/g, "−") : ""}.`);
    if (d.repeats) out.push(`There are several rows per ${d.name}, so they aren’t separate evidence and no interval is given.`);
    if (d.rank != null && Math.abs(d.rank - d.r) > .15) out.push(`By rank it is ${d.rank.toFixed(2).replace("-", "−")}: a few extreme points or a curve shape the line.`);
  } else if (s.kind === "groups") {
    const g = d.groups!, a = g[0], b = g.at(-1)!;
    if (g.length > 1) out.push(`${a.name} is highest at ${fmt(a.value)}, ${b.name} lowest at ${fmt(b.value)}.`);
    if (d.share != null) out.push(`The groups account for ${d.share < .01 ? "less than 1" : Math.round(d.share * 100)}% of the variation in ${s.y}.`);
    if (d.count! > g.length) out.push(`Shown: the ${g.length} largest of ${num(d.count!)} groups.`);
  } else {
    const a = d.line![0], b = d.line!.at(-1)!, when = (x: typeof a) => (year || d.unit !== "year" ? x.name : x.name.slice(0, 4));
    if (a === b) return [`${fmt(a.value)} in ${when(a)}.`, "There is only one point in time."];
    out.push(`From ${fmt(a.value)} in ${when(a)} to ${fmt(b.value)} in ${when(b)}${a.value > 0 && b.value > 0 ? ` (${b.value >= a.value ? "+" : "−"}${Math.abs((b.value / a.value - 1) * 100).toFixed(0)}%)` : ""}.`);
    if (a.lo != null && b.lo != null && a.lo <= b.hi! && b.lo <= a.hi!) out.push("The 95% intervals of those two overlap.");
    const ns = d.line!.map((p) => p.n), lo = Math.min(...ns), hi = Math.max(...ns);
    if (hi > 1.5 * lo) out.push(`Each point rests on ${num(lo)} to ${num(hi)} rows, so part of a change can come from who is counted.`);
  }
  return out;
}

export function ChartPreview({ source, what, table, onAsk, pinned, pin }: {
  source: string; what: string; table?: string; onAsk?: (text: string) => void;
  pinned?: ChartStyle & { spec: ChartSpec };
  pin?: (spec: ChartSpec, style: ChartStyle, fields: string[]) => void;
}) {
  const [style, change] = useState<ChartStyle>(pinned ?? { title: "", color: "", grid: true });
  const [c, setC] = useState<Exclude<Chart, { error: string }> | null>(null); // the last one that worked, so its controls stay
  const [err, setErr] = useState("");
  const [cols, setCols] = useState<ChartColumn[] | undefined>();
  const [total, setTotal] = useState<number | null>(null);
  const [spec, setSpec] = useState<ChartSpec | undefined>(pinned?.spec);
  useEffect(() => {
    let live = true;
    lathe.chart(source, spec, cols).then((r) => {
      if (!live) return;
      if ("error" in r) return setErr(r.error);
      setErr(""); setC(r); setCols(r.columns);
      if (r.total != null) setTotal(r.total);
    }).catch((e) => live && setErr(String((e as Error).message ?? e)));
    return () => { live = false; };
  }, [source, spec]);

  if (!c) return err ? <p className="say err">{err}</p> : <div className="loading"><span className="spin" />Reading every row</div>;
  const now = spec ?? c.spec, d = c.data, drawn = c.spec;
  if (!now || !drawn || !d || !cols) return <p className="dim">There are no numbers here to chart.</p>;

  if (pinned && !d.n) return <p>No matching values for {style.title || titleOf(drawn)}.</p>;
  const of = (f: (x: ChartColumn) => boolean) => cols.filter(f);
  const numbers = of((x) => x.kind === "number"), measures = numbers.filter((x) => !x.id).length ? numbers.filter((x) => !x.id) : numbers;
  const choices = { trend: of((x) => x.kind === "date" || x.kind === "year"), groups: of((x) => x.groups || (x.kind === "text" && x.distinct > 1)), scatter: of((x) => x.kind === "number" || x.kind === "year"), hist: numbers };
  const can = (k: ChartSpec["kind"]) => choices[k].length > 0 && (k === "hist" || (k === "scatter" ? choices.scatter.length > 1 : measures.length > 0));
  const pick = (kind: ChartSpec["kind"]) => {
    const y = now.y ?? (measures.some((m) => m.name === now.x) ? now.x : measures[0]?.name);
    if (kind === "hist") return setSpec({ kind, x: y ?? numbers[0].name });
    const xs = choices[kind], x = xs.find((v) => v.name === now.x && v.name !== y) ?? xs.find((v) => v.name !== y && !v.id) ?? xs[0];
    setSpec({ kind, x: x.name, y: y === x.name ? measures.find((m) => m.name !== x.name)?.name ?? choices.scatter.find((m) => m.name !== x.name)!.name : y });
  };
  const wide = (n?: string) => cols.some((x) => x.name === n && x.wide);
  const select = (label: string, value: string, list: [string, string][], set: (v: string) => void) =>
    <label>{label}<select value={value} onChange={(e) => set(e.target.value)}>{list.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;
  const names = (l: ChartColumn[]) => l.map((x) => [x.name, x.name] as [string, string]);
  const swap = (axis: "x" | "y") => (v: string) => setSpec(now.kind === "scatter" && v === now[axis === "x" ? "y" : "x"]
    ? { ...now, x: now.y!, y: now.x, logX: now.logY, logY: now.logX } : { ...now, [axis]: v, ...(axis === "x" ? { logX: false } : { logY: false }) });
  const busy = JSON.stringify(now) !== JSON.stringify(drawn), left = total == null ? 0 : total - d.n, title = titleOf(drawn);
  const says = d.n ? reading(drawn, d, cols.find((x) => x.name === drawn.x)?.kind === "year") : [], interval = (drawn.agg ?? "avg") === "avg" && !!(d.groups?.some((g) => g.lo != null) || d.line?.some((g) => g.lo != null));
  return <div className={`chart-preview ${busy ? "busy" : ""}`}>
    {!pinned && <>
    <div className="seg mini chart-kinds" role="group" aria-label="Chart">{KINDS.filter(can).map((k) => <button key={k} aria-pressed={now.kind === k} className={now.kind === k ? "on" : ""} onClick={() => k !== now.kind && pick(k)}>{NAMES[k]}</button>)}</div>
    <div className="chart-fields">
      {now.kind === "hist" ? select("Column", now.x, names(numbers), (x) => setSpec({ kind: "hist", x }))
        : now.kind === "scatter" ? <>{select("Across", now.x, names(choices.scatter), swap("x"))}{select("Up", now.y!, names(choices.scatter), swap("y"))}</>
        : <>{select("Show", now.agg ?? "avg", [["avg", "Average"], ["median", "Median"], ["sum", "Total"]], (agg) => setSpec({ ...now, agg: agg as ChartSpec["agg"] }))}
          {select("Of", now.y!, names(measures.filter((m) => m.name !== now.x)), (y) => setSpec({ ...now, y }))}{select("By", now.x, names(choices[now.kind].filter((m) => m.name !== now.y)), (x) => setSpec({ ...now, x }))}</>}
    </div>
    <details className="chart-style"><summary>Chart appearance</summary>
      <label>Title<input placeholder={title} value={style.title} onChange={e => change({...style, title: e.target.value})} /></label>
      <label>Colour<select value={style.color} onChange={e => change({...style, color: e.target.value})}>
        <option value="">Theme</option><option value="#168979">Teal</option><option value="#cc6a37">Copper</option><option value="#8571da">Violet</option><option value="#4086ce">Blue</option>
      </select></label>
      <label><input type="checkbox" checked={style.grid} onChange={e => change({...style, grid: e.target.checked})} /> Grid lines</label>
    </details></>}
    {busy && err && <p className="say err">{err}</p>}
    <h3>{style.title.trim() || title}</h3>
    {!pinned && style.title.trim() && <div className="dim">{title}</div>}
    {!d.n ? <p className="dim">No row has {drawn.y ? "both values" : "a value"}.</p> : <>
      <p className="chart-summary" aria-live="polite">{pinned ? <><b>{says[0]}</b> {says.slice(1).join(" ")}</> : says.join(" ")}</p>
      <div className={style.grid ? "" : "grid-off"} style={style.color ? { "--accent": style.color } as React.CSSProperties : undefined}><Drawing note={pinned ? "" : interval ? `${drawn.kind === "trend" ? "The band is" : "Lines are"} the 95% interval of each average` : "Point at it, or use the arrow keys, to read values"} pinned={!!pinned} key={JSON.stringify(drawn)} s={drawn} d={d} title={title} years={cols.filter((x) => x.kind === "year").map((x) => x.name)} /></div>
    </>}
    <div className="chart-foot">
      <span className="dim">{pinned && `${style.title.trim() ? title : ""}${interval ? `${style.title.trim() ? ", with" : "With"} 95% intervals` : ""}${style.title.trim() || interval ? " · " : ""}`}{d.points && d.points.length < d.n ? `${num(d.points.length)} of ${rowsOf(d.n)} drawn, all counted` : `${left > 0 ? "" : "All "}${rowsOf(d.n)}`}{left > 0 && ` · ${num(left)} left out, ${drawn.logX || drawn.logY ? "empty or not above zero" : "empty"}`}</span>
      {!pinned && now.kind === "scatter" && (["x", "y"] as const).filter((a) => wide(now[a])).map((a) => { const k = a === "x" ? "logX" : "logY"; return <label key={a} className="check"><input type="checkbox" checked={!!now[k]} onChange={(e) => setSpec({ ...now, [k]: e.target.checked })} />Log scale for {now[a]}</label>; })}
    </div>
    {!pinned && <div className="chart-acts">
      {pin && <button className="btn sm" disabled={busy || !d.n} onClick={() => pin(drawn, style, cols.map(c => c.name))}>Pin to dashboard</button>}
      {table && <button className="btn sm" disabled={busy || !d.n} onClick={() => { void lathe.runCode("python", chartCode(table, drawn, cols, d.unit, style), undefined, style.title.trim() || title); toast("Added to the thread as a step"); }}>Add to thread</button>}
      <button className="btn sm" onClick={() => onAsk?.(`Look into the ${title.replace(/^(Average|Median|Total|Distribution)/, (w) => w.toLowerCase()).replace(/^(?=.* against )/, "relationship between ").replace(" against ", " and ")} in the ${what}, using every row. What explains the pattern, and what could make it misleading?`)}>Ask about this</button>
    </div>}
  </div>;
}

/** The chart itself. One focus stop: the arrow keys walk through its points. */
function Drawing({ note, pinned, s, d, title, years }: { note: string; pinned: boolean; s: ChartSpec; d: ChartData; title: string; years: string[] }) {
  const [at, setAt] = useState<number | null>(null);
  // Drawn at the width it has, so its text stays the size of the rest in a narrow panel.
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const fit = () => setWidth(Math.max(240, Math.min(pinned ? 1200 : 760, Math.floor(box.current!.clientWidth))));
    fit();
    const o = new ResizeObserver(fit); o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  const v = useMemo(() => layout(s, d, years, width || 520, pinned), [s, d, width]);
  const { marks, W, H, L, R, T, B, xs, ys, px, py } = v;
  const go = (e: React.KeyboardEvent) => {
    const i = at ?? 0, to = ({ ArrowLeft: i - 1, ArrowUp: s.kind === "groups" ? i - 1 : i + 1, ArrowRight: i + 1, ArrowDown: s.kind === "groups" ? i + 1 : i - 1, Home: 0, End: marks.length - 1 } as Record<string, number>)[e.key];
    if (to != null) { e.preventDefault(); setAt(Math.max(0, Math.min(marks.length - 1, to))); }
  };
  /** The mark nearest the pointer, so small dots are easy to reach. */
  const near = (e: React.PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect(), x = (e.clientX - b.left) * W / b.width, y = (e.clientY - b.top) * H / b.height;
    let best = -1, dist = s.kind === "scatter" ? 14 ** 2 : Infinity;
    marks.forEach((m, i) => { const q = s.kind === "groups" ? (m.y - y) ** 2 : s.kind === "scatter" ? (m.x - x) ** 2 + (m.y - y) ** 2 : (m.x - x) ** 2; if (q < dist) { best = i; dist = q; } });
    setAt(best < 0 ? null : best);
  };
  const m = at == null ? null : marks[at];
  return <div ref={box} className="chart-box">
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="slider" tabIndex={0} aria-label={title} aria-valuemin={1} aria-valuemax={marks.length} aria-valuenow={(at ?? 0) + 1} aria-valuetext={marks[at ?? 0]?.say}
      onPointerMove={near} onPointerLeave={(e) => { if (document.activeElement !== e.currentTarget) setAt(null); }} onFocus={(e) => e.target.matches(":focus-visible") && setAt((i) => i ?? 0)} onBlur={() => setAt(null)} onKeyDown={go}>
      {xs.map((t) => <g key={`x${t.at}`}>{s.kind !== "trend" && s.kind !== "hist" && <path className="grid" d={`M${px(t.at)} ${T}V${H - B}`} />}<text x={px(t.at)} y={H - B + 18} textAnchor="middle">{t.text}</text></g>)}
      {s.kind !== "groups" && ys.map((t) => <g key={`y${t.at}`}><path className="grid" d={`M${L} ${py(t.at)}H${W - R}`} /><text x={L - 8} y={py(t.at) + 4} textAnchor="end">{t.text}</text></g>)}
      {s.kind === "trend" && <>
        {(s.agg ?? "avg") === "avg" && bands(d.line!).map((run, i) => <path key={i} className="band" d={`M${run.map((p) => `${px(p.at)} ${py(p.hi!)}`).join("L")}L${[...run].reverse().map((p) => `${px(p.at)} ${py(p.lo!)}`).join("L")}Z`} />)}
        {marks.length === 1 && <>{d.line![0].lo != null && <path className="line" d={`M${marks[0].x} ${py(d.line![0].lo)}V${py(d.line![0].hi!)}`} />}<circle className="active" cx={marks[0].x} cy={marks[0].y} r="4.5" /></>}
        <path className="line" d={`M${d.line!.map((p) => `${px(p.at)} ${py(p.value)}`).join("L")}`} />
        {m && <><path className="cross" d={`M${m.x} ${T}V${H - B}`} /><circle className="active" cx={m.x} cy={m.y} r="4" /></>}
      </>}
      {s.kind === "hist" && d.bins!.map((n, i) => <rect key={i} data-n={n} className={at === i ? "active" : ""} x={px(d.start! + i * d.width!) + .75} width={Math.max(1, px(d.start! + d.width!) - px(d.start!) - 1.5)} y={py(n)} height={H - B - py(n)} rx="1.5" />)}
      {s.kind === "scatter" && <>{marks.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={marks.length > 400 ? 2.4 : 3.4} />)}{m && <circle className="active" cx={m.x} cy={m.y} r="5" />}</>}
      {s.kind === "groups" && d.groups!.map((g, i) => <g key={g.name} className={`row ${at === i ? "active" : ""}`}>
        <text x={L - 10} y={marks[i].y + 4} textAnchor="end">{g.name.length > (L - 26) / 6.4 + 1 ? g.name.slice(0, Math.floor((L - 26) / 6.4)) + "…" : g.name}</text>
        {s.agg === "sum" ? <rect x={Math.min(px(0), marks[i].x)} y={marks[i].y - 8} width={Math.max(1, Math.abs(marks[i].x - px(0)))} height="16" rx="2" />
          : <>{g.lo != null && <path className="line" d={`M${px(g.lo)} ${marks[i].y}H${px(g.hi!)}`} />}<circle cx={marks[i].x} cy={marks[i].y} r="4.5" /></>}
      </g>)}
      {s.kind === "groups" || <path className="axis" d={`M${L} ${H - B}H${W - R}`} />}
    </svg>
    {m && <div className="chart-card" aria-hidden style={{ top: 14 + Math.max(0, Math.min(m.y - 30, H - 100)), ...(m.x > W / 2 ? { right: `calc(100% - ${m.x - 14}px)` } : { left: m.x + 14 }) }}>
      <b>{m.big}</b><span>{m.of}</span>{m.more.map(([k, v]) => <div key={k}><small>{k}</small><i>{v}</i></div>)}
    </div>}
    {note && <div className="chart-detail">{note}</div>}
  </div>;
}

/** Stretches of a line whose points have an interval: a band can't cross the ones that don't. */
function bands(line: NonNullable<ChartData["line"]>) {
  const out: (typeof line)[] = [[]];
  for (const p of line) if (p.lo != null) out.at(-1)!.push(p); else if (out.at(-1)!.length) out.push([]);
  return out.filter((r) => r.length > 1);
}

type Tick = { at: number; text: string };
function layout(s: ChartSpec, d: ChartData, years: string[], W: number, pinned: boolean) {
  const val = (c: string, v: number, of = c) => `${c} ${years.includes(of) ? v : fmt(v)}`.trim();
  const groups = d.groups, T = 10, R = 18, B = 28, level = pinned ? Math.round(Math.min(W > 800 ? 300 : 250, W * .5)) : 0; // on the dashboard, charts side by side are the same height
  const H = groups ? Math.max(level, 48 + 30 * groups.length) : level || Math.round(Math.min(320, W * .62));
  const L = groups ? Math.min(150, W * .42, 26 + 6.6 * Math.max(...groups.map((g) => Math.min(20, g.name.length)))) : 58;
  const around = (v: number[]) => { let lo = Math.min(...v), hi = Math.max(...v); if (lo === hi) { const p = Math.abs(lo) * .1 || 1; lo -= p; hi += p; } return [lo, hi]; };
  const scale = (v: number[], log?: boolean, zero?: boolean, pad = .04): { lo: number; hi: number; log: boolean; ticks: Tick[] } => {
    let [lo, hi] = around(v);
    if (log) {
      const a = Math.log10(lo), b = Math.log10(hi), p = (b - a) * pad, out: Tick[] = [];
      for (let e = Math.floor(a); e <= Math.ceil(b); e++) for (const k of b - a > 2.5 ? [1] : [1, 2, 5]) { const t = k * 10 ** e; if (Math.log10(t) >= a - p && Math.log10(t) <= b + p) out.push({ at: t, text: short(t) }); }
      return { lo: 10 ** (a - p), hi: 10 ** (b + p), log: true, ticks: out };
    }
    if (zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    const p = (hi - lo) * pad;
    if (!(zero && lo === 0)) lo -= p;
    hi += p;
    return { lo, hi, log: false, ticks: ticks(lo, hi, W < 400 ? 3 : 4).filter((t) => t >= lo && t <= hi).map((at) => ({ at, text: short(at) })) };
  };
  const place = (k: { lo: number; hi: number; log: boolean }, a: number, b: number) => (v: number) => k.log ? a + (b - a) * Math.log(v / k.lo) / Math.log(k.hi / k.lo) : a + (b - a) * (v - k.lo) / (k.hi - k.lo);
  const ends = (l: { value: number; lo: number | null; hi: number | null }[]) => l.flatMap((p) => [p.value, p.lo ?? p.value, p.hi ?? p.value]);
  const more = (p: { n: number; lo: number | null; hi: number | null }): [string, string][] => [["Rows", num(p.n)], ...(p.lo != null ? [["95% interval", `${fmt(p.lo)} to ${fmt(p.hi!)}`] as [string, string]] : [])];
  const interval = (p: { lo: number | null; hi: number | null }) => (p.lo != null ? ` · 95% interval ${fmt(p.lo)} to ${fmt(p.hi!)}` : "");
  if (groups) {
    const x = scale(ends(groups), false, s.agg === "sum"), px = place(x, L, W - R), row = (H - 48) / groups.length, py = (i: number) => T + row / 2 + i * row;
    return { W, H, L, R, T, B, xs: x.ticks, ys: [] as Tick[], px, py, marks: groups.map((g, i) => ({ x: px(g.value), y: py(i), big: fmt(g.value), of: g.name, more: more(g), say: `${g.name} · ${fmt(g.value)} from ${rowsOf(g.n)}${interval(g)}` })) };
  }
  if (s.kind === "hist") {
    const end = d.start! + d.bins!.length * d.width!, x = { lo: d.start!, hi: end, log: false }, y = scale([0, ...d.bins!], false, true), px = place(x, L, W - R), py = place(y, H - B, T);
    return { W, H, L, R, T, B, xs: ticks(d.start!, end, 5).filter((t) => t >= d.start! && t <= end).map((at) => ({ at, text: short(at) })), ys: y.ticks, px, py,
      marks: d.bins!.map((n, i) => { const a = d.start! + i * d.width!, of = d.width === 1 && a % 1 ? fmt(a + .5) : `${fmt(a)} to ${fmt(a + d.width!)}`; return { x: px(a + d.width! / 2), y: py(n), big: rowsOf(n), of, more: [["Share", `${(100 * n / d.n).toFixed(1)}%`]] as [string, string][], say: `${of} · ${rowsOf(n)}` }; }) };
  }
  if (s.kind === "trend") {
    const l = d.line!, [lo, hi] = around(l.map((p) => p.at)), x = { lo, hi, log: false }, y = scale(ends(l), false, s.agg === "sum"), px = place(x, L, W - R - 6), py = place(y, H - B, T);
    const yearly = d.unit === "year", every = Math.max(1, Math.ceil(l.length / Math.max(2, Math.floor(W / 95)))), long = hi - lo > 200 * 86400;
    const day = (name: string) => new Date(name.slice(0, 10) + "T00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", month: "short", ...(long ? { year: "numeric" } : { day: "numeric" }) });
    const xs = l.length > 1 && l[0].at === +l[0].name ? ticks(lo, hi, 5).filter((t) => t % 1 === 0).map((at) => ({ at, text: String(at) })) : l.filter((_, i) => i % every === 0).map((p) => ({ at: p.at, text: yearly ? p.name.slice(0, 4) : day(p.name) }));
    return { W, H, L, R, T, B, xs, ys: y.ticks, px, py, marks: l.map((p) => ({ x: px(p.at), y: py(p.value), big: fmt(p.value), of: yearly ? p.name.slice(0, 4) : p.name, more: more(p), say: `${yearly ? p.name.slice(0, 4) : p.name} · ${fmt(p.value)} from ${rowsOf(p.n)}${interval(p)}` })) };
  }
  const pts = d.points!, x = scale(pts.map((p) => p[0]), s.logX), y = scale(pts.map((p) => p[1]), s.logY), px = place(x, L, W - R), py = place(y, H - B, T);
  return { W, H, L, R, T, B, xs: x.ticks, ys: y.ticks, px, py, marks: pts.map((p) => ({ x: px(p[0]), y: py(p[1]), big: p[2] ? String(p[2]) : `Row ${num(p[3])}`, of: p[2] ? `Row ${num(p[3])}` : "", more: [[s.y!, val("", p[1], s.y!)], [s.x, val("", p[0], s.x)]] as [string, string][], say: `${p[2] ? `${p[2]} · ` : ""}${val(s.x, p[0])} · ${val(s.y!, p[1])} · row ${num(p[3])}` })) };
}
