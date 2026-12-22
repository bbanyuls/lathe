// The Columns view of a table: what a statistician checks before modelling. Missing values, distinct
// values, the distribution of each number or date, and the most common values of each category.
import { useEffect, useState } from "react";
import type { ColumnProfile, Profile } from "./types";
import { kindOf } from "./kinds";
import { lathe, num } from "./ui";

/** thousands: the column goes past 10,000, so its 6,113 is written like its 39,403. A year never is. */
const fmt = (v: number | string | undefined | null, thousands = false) => {
  if (v == null) return "–";
  if (typeof v === "string") return v.replace(/ 00:00:00$/, "");
  const a = Math.abs(v);
  if (a !== 0 && (a < 0.001 || a >= 1e6)) return v.toExponential(2);
  if (a >= 10000 || (thousands && a >= 1000)) return num(Math.round(v));
  return Number.isInteger(v) ? String(v) : Number(v.toPrecision(4)).toString();
};

const large = (c: ColumnProfile) => typeof c.max === "number" && c.max >= 10000;
const isYear = (c: ColumnProfile) => /(^|[^a-z])year$/i.test(c.name);

/** Equal-width bins from min to max. Each bar has a hover label with its range and count. */
function Histogram({ c }: { c: ColumnProfile }) {
  const h = c.hist ?? [];
  if (!h.length) return null;
  const top = Math.max(...h, 1), w = 168, ht = 34, gap = 1, bw = (w - gap * (h.length - 1)) / h.length;
  const lo = typeof c.min === "number" ? c.min : null, hi = typeof c.max === "number" ? c.max : null;
  const step = lo != null && hi != null ? (hi - lo) / h.length : null;
  return (
    <div className="hist">
      <svg width={w} height={ht} viewBox={`0 0 ${w} ${ht}`} role="img" aria-label={`Distribution of ${c.name}`}>
        {h.map((n, i) => {
          const bh = n ? Math.max(2, (n / top) * (ht - 2)) : 0;
          const range = step != null ? `${fmt(lo! + i * step)} to ${fmt(lo! + (i + 1) * step)}` : `bin ${i + 1}`;
          return (
            <g key={i}>
              <rect x={i * (bw + gap)} y={0} width={bw} height={ht} fill="transparent"><title>{`${range}: ${num(n)}`}</title></rect>
              {bh > 0 && <rect className="hbar" x={i * (bw + gap)} y={ht - bh} width={bw} height={bh} rx={Math.min(1.5, bw / 3)} pointerEvents="none" />}
            </g>
          );
        })}
        <line x1={0} x2={w} y1={ht - 0.5} y2={ht - 0.5} className="base" />
      </svg>
      <div className="hist-ax"><span>{fmt(c.min, large(c))}</span><span>{fmt(c.max, large(c))}</span></div>
    </div>
  );
}

/** Every value appears equally often, as countries do in a balanced panel. */
const balanced = (c: ColumnProfile, rows: number) =>
  !!c.top?.length && c.distinct != null && c.distinct > 5 && c.top.every(([, k]) => k === c.top![0][1]) && c.top[0][1] * c.distinct === rows - c.missing;

function Top({ c, rows }: { c: ColumnProfile; rows: number }) {
  const top = c.top ?? [];
  const n = rows - c.missing || 1;
  return (
    <div className="topv">
      {top.map(([v, k]) => (
        <div key={v} className="topv-r" title={`${v}: ${num(k)} (${((100 * k) / n).toFixed(1)}%)`}>
          <span className="ell">{v === "" ? "(empty)" : v}</span>
          <span className="topv-b"><i style={{ width: `${(100 * k) / n}%` }} /></span>
          <span className="topv-n">{((100 * k) / n).toFixed(0)}%</span>
        </div>
      ))}
      {c.distinct != null && c.distinct > top.length && <small>{num(c.distinct - top.length)} more values</small>}
    </div>
  );
}

export function ColumnsView({ name, version, onAsk }: { name: string; version?: number; onAsk: (text: string) => void }) {
  const [p, setP] = useState<Profile | null>(null);
  useEffect(() => { setP(null); void lathe.profile(name).then(setP); }, [name, version]);
  if (!p) return <div className="loading"><span className="spin" />Summarising columns</div>;
  if ("error" in p) return <p className="say err">{p.error}</p>;
  return (
    <div className="cols">
      {p.columns.map((c) => {
        const miss = p.rows ? c.missing / p.rows : 0;
        return (
          <div className="col-p" key={c.name}>
            <div className="col-h">
              <code>{c.name}</code><span className="dim" title={c.type}>{kindOf(c.type)}</span>
              <span className="grow" />
              <button className="link-b ask-c" onClick={() => onAsk(`Look at ${c.name} in ${name}: its distribution, outliers and missing values. What should I do with it before modelling?`)}>Ask</button>
            </div>
            <div className="col-b">
              {c.kind === "cat" && c.distinct === p.rows - c.missing && p.rows > 5
                ? <p className="uniq">Every value is different, like an ID or a name.</p>
                : c.kind === "cat" && balanced(c, p.rows)
                ? <p className="uniq">{num(c.distinct!)} values, each {num(c.top![0][1])} times: a balanced panel.</p>
                : c.kind === "cat" ? <Top c={c} rows={p.rows} /> : <Histogram c={c} />}
              <dl className="col-s">
                {c.kind === "num" && isYear(c) && <><dt>from</dt><dd>{fmt(c.min)} to {fmt(c.max)}</dd></>}
                {c.kind === "num" && !isYear(c) && <>
                  <dt>mean</dt><dd>{fmt(c.mean, large(c))}{c.sd != null && <span className="dim"> ± {fmt(c.sd, large(c))}</span>}</dd>
                  <dt>median</dt><dd>{fmt(c.median, large(c))} <span className="dim">[{fmt(c.q1, large(c))}, {fmt(c.q3, large(c))}]</span></dd>
                </>}
                <dt>distinct</dt><dd>{c.distinct != null ? num(c.distinct) : "–"}</dd>
                <dt>missing</dt><dd className={miss > 0 ? "warn" : ""}>{c.missing ? `${num(c.missing)} (${(100 * miss).toFixed(miss < 0.01 ? 1 : 0)}%)` : "none"}</dd>
              </dl>
            </div>
          </div>
        );
      })}
      {p.columns.length >= 200 && <p className="dim">Showing the first 200 columns.</p>}
    </div>
  );
}
