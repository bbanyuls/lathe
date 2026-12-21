import { useState } from "react";
import type { Grid } from "./types";
import { num } from "./ui";

const value = (s?: string) => s?.trim() ? Number(s) : NaN;
const fmt = (n: number) => Number(n.toPrecision(4)).toLocaleString("en-US", { maximumSignificantDigits: 4 });
function extent(values: number[]) {
  const lo = Math.min(...values), hi = Math.max(...values);
  const pad = Math.abs(lo) * .05 || 1;
  return lo === hi ? [lo - pad, hi + pad] : [lo, hi];
}

export function ChartPreview({ grid, name, onAsk }: {
  grid: Extract<Grid, { header: string[] }>; name: string; onAsk: (text: string) => void;
}) {
  const { rows, header } = grid;
  const cols = header.map((_, i) => i).filter(i =>
    rows.some(r => Number.isFinite(value(r[i]))) &&
    rows.every(r => !r[i]?.trim() || /^(NA|NaN|null|None)$/i.test(r[i]) || Number.isFinite(value(r[i]))));
  const [x, setX] = useState(cols[0]);
  const [y, setY] = useState(cols[1]);
  const [hist, setHist] = useState(cols.length < 2);
  if (!cols.length) return <p className="dim">Choose a table with numeric values to preview a chart.</p>;

  const points = rows.map((r, i) => ({ a: value(r[x]), b: value(r[y]), row: i + 1 }))
    .filter(p => Number.isFinite(p.a) && (hist || Number.isFinite(p.b)));
  const [left, right] = points.length ? extent(points.map(p => p.a)) : [0, 1];
  const bins = Array.from({ length: 12 }, () => 0);
  const step = (right - left) / bins.length;
  for (const p of points) bins[Math.min(11, Math.floor((p.a - left) / step))]++;
  const [low, high] = hist ? [0, 4 * Math.ceil(Math.max(1, ...bins) / 4)] : points.length ? extent(points.map(p => p.b)) : [0, 1];
  const px = (a: number) => 78 + 336 * (a - left) / (right - left);
  const py = (b: number) => 232 - 208 * (b - low) / (high - low);
  const field = (axis: string, col: number, set: (i: number) => void) =>
    <label>{axis}<select value={col} onChange={e => set(Number(e.target.value))}>
      {cols.map(i => <option key={i} value={i}>{header[i]}</option>)}
    </select></label>;
  const title = hist ? `Row count by ${header[x]}` : `${header[y]} vs ${header[x]}`;
  return <div className="chart-preview">
    <div className="chart-fields">
      <label>Chart type<select value={hist ? "hist" : "scatter"} onChange={e => setHist(e.target.value === "hist")}>
        {cols.length > 1 && <option value="scatter">Scatter</option>}<option value="hist">Histogram</option>
      </select></label>
      {field("X axis", x, setX)}{!hist && field("Y axis", y, setY)}
    </div>
    <h3>{title}</h3>
    <div className="dim">Preview · {num(rows.length)} of {num(grid.total ?? rows.length)} rows{points.length < rows.length && ` · ${rows.length - points.length} missing omitted`}</div>
    {!points.length ? <p>No complete pairs in this preview.</p> :
    <svg viewBox="0 0 456 278" role="img" aria-label={title}>
      {[0, .25, .5, .75, 1].map(f => <g key={f}>
        <path stroke="var(--line2)" d={`M78 ${232 - f*208}h336`} />
        <text x="69" y={236 - f*208} textAnchor="end">{fmt(low + f*(high-low))}</text>
        <text x={78 + f*336} y="256" textAnchor="middle">{fmt(left + f*(right-left))}</text>
      </g>)}
      {hist ? bins.map((n,i) => <rect key={i} x={79+28*i} y={py(n)} width="26" height={232-py(n)} rx="2">
        <title>{fmt(left+i*step)} – {fmt(left+(i+1)*step)} · {n} rows</title></rect>) :
        points.map(p => <circle key={p.row} cx={px(p.a)} cy={py(p.b)} r="3.6"><title>Row {p.row} · {header[x]} {p.a}, {header[y]} {p.b}</title></circle>)}
    </svg>}
    <button className="btn sm" onClick={() => onAsk(`Using the full table ${name}, plot ${title} as a ${hist ? "histogram" : "scatter plot"}. Check missing values and explain any unusual patterns.`)}>Draft question about full table</button>
  </div>;
}
