// One model, looked at the way a statistician would: are its residuals well behaved, and how sure are
// we of each coefficient? The checks come first because they decide whether the numbers below can be trusted.
import type { Model } from "./types";
import { checks, points, qq } from "./modelChecks";
import { fixAsk } from "./nextAsks";

const fmt = (v: number | null | undefined) => {
  if (v == null || !Number.isFinite(v)) return "–";
  const a = Math.abs(v);
  if (a !== 0 && (a < 0.001 || a >= 1e5)) return v.toExponential(2);
  return Number(v.toPrecision(3)).toString();
};
const pval = (p: number | null | undefined) => (p == null ? "" : p < 0.001 ? "p < 0.001" : `p = ${p.toFixed(3)}`);

/** Round axis ticks covering [lo, hi]. */
function ticks(lo: number, hi: number, n = 4) {
  const span = hi - lo || 1, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= step0) ?? step0;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}
const pad = (lo: number, hi: number) => { const d = (hi - lo || Math.abs(hi) || 1) * 0.06; return [lo - d, hi + d] as const; };

/** Estimates with 95% intervals. The intercept is left out when it would squash the other terms. */
function CoefPlot({ m }: { m: Model }) {
  let cs = (m.coefs ?? []).filter((c) => c.est != null && c.lo != null && c.hi != null);
  const isIntercept = (t: string) => /^\(?intercept\)?$|^const$/i.test(t);
  const others = cs.filter((c) => !isIntercept(c.term));
  const hidden = others.length && cs.length > others.length && Math.max(...cs.filter((c) => isIntercept(c.term)).map((c) => Math.abs(c.hi!) + Math.abs(c.lo!))) > 5 * Math.max(...others.map((c) => Math.abs(c.hi!) + Math.abs(c.lo!)));
  if (hidden) cs = others;
  if (!cs.length) return null;
  const W = 560, label = 150, right = 96, row = 24, top = 6, H = top + cs.length * row + 22;
  const [lo, hi] = pad(Math.min(0, ...cs.map((c) => c.lo!)), Math.max(0, ...cs.map((c) => c.hi!)));
  const x = (v: number) => label + ((v - lo) / (hi - lo)) * (W - label - right);
  return (
    <figure className="md-fig">
      <figcaption>Estimates with 95% intervals{hidden ? " (intercept not shown)" : ""}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Coefficient plot">
        {ticks(lo, hi).map((t) => <g key={t}><line className="grid" x1={x(t)} x2={x(t)} y1={top} y2={H - 20} /><text className="ax" x={x(t)} y={H - 6} textAnchor="middle">{fmt(t)}</text></g>)}
        <line className="zero" x1={x(0)} x2={x(0)} y1={top} y2={H - 20} />
        {cs.map((c, i) => {
          const y = top + i * row + row / 2, crosses = c.lo! <= 0 && c.hi! >= 0;
          return (
            <g key={c.term} className={`coef ${crosses ? "weak" : ""}`}>
              <title>{`${c.term}: ${fmt(c.est)} (95% ${fmt(c.lo)} to ${fmt(c.hi)})${c.p != null ? `, ${pval(c.p)}` : ""}`}</title>
              <rect x={0} y={y - row / 2} width={W} height={row} fill="transparent" />
              <text className="term" x={label - 10} y={y + 4} textAnchor="end">{c.term.length > 22 ? c.term.slice(0, 21) + "…" : c.term}</text>
              <line className="ci" x1={x(c.lo!)} x2={x(c.hi!)} y1={y} y2={y} />
              <circle className="est" cx={x(c.est!)} cy={y} r={4} />
              <text className="val" x={W - right + 12} y={y + 4}>{fmt(c.est)}<tspan className="dim">{c.p != null ? (c.p < 0.001 ? "  ***" : c.p < 0.01 ? "  **" : c.p < 0.05 ? "  *" : "") : ""}</tspan></text>
            </g>
          );
        })}
      </svg>
      <small className="md-note">Hollow dots: the interval includes zero, so the data don't pin down the sign. *** p &lt; 0.001, ** p &lt; 0.01, * p &lt; 0.05.</small>
    </figure>
  );
}

/** A small scatter with a reference line: residuals against fitted values, or a normal Q-Q plot. */
function Scatter({ pts, title, xl, yl, ref }: { pts: [number, number][]; title: string; xl: string; yl: string; ref: "zero" | "diagonal" }) {
  const W = 270, H = 200, L = 40, B = 30, T = 8, R = 8;
  const [x0, x1] = pad(Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0])));
  const [y0, y1] = pad(Math.min(...pts.map((p) => p[1]), ref === "zero" ? 0 : Infinity), Math.max(...pts.map((p) => p[1]), ref === "zero" ? 0 : -Infinity));
  const x = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R), y = (v: number) => H - B - ((v - y0) / (y1 - y0)) * (H - B - T);
  const r = pts.length > 600 ? 1.6 : pts.length > 150 ? 2.2 : 3;
  const d0 = Math.max(x0, y0), d1 = Math.min(x1, y1);
  return (
    <figure className="md-fig sc">
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={title}>
        {ticks(y0, y1, 3).map((t) => <g key={"y" + t}><line className="grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text className="ax" x={L - 6} y={y(t) + 3.5} textAnchor="end">{fmt(t)}</text></g>)}
        {ticks(x0, x1, 3).map((t) => <text key={"x" + t} className="ax" x={x(t)} y={H - B + 14} textAnchor="middle">{fmt(t)}</text>)}
        {ref === "zero" ? <line className="zero" x1={L} x2={W - R} y1={y(0)} y2={y(0)} /> : d1 > d0 && <line className="zero" x1={x(d0)} y1={y(d0)} x2={x(d1)} y2={y(d1)} />}
        {pts.map(([a, b], i) => <circle key={i} className="pt" cx={x(a)} cy={y(b)} r={r} />)}
        <text className="axl" x={(L + W - R) / 2} y={H - 2} textAnchor="middle">{xl}</text>
        <text className="axl" transform={`translate(10 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle">{yl}</text>
      </svg>
    </figure>
  );
}

export function ModelDetail({ m, onStep, onAsk }: { m: Model & { n0?: number; stepTitle?: string }; onStep: () => void; onAsk: (text: string) => void }) {
  const cs = checks(m), pts = points(m), q = qq(m);
  const nothing = !cs.length && !m.coefs?.length && !pts.length;
  return (
    <section className="md" aria-label={`Checks for ${m.name}`}>
      <header className="md-h">
        <b>{m.name}</b>
        <span className="dim">{m.params.model ?? m.task}{m.params.formula ? <> · <code>{String(m.params.formula)}</code></> : null}</span>
        {m.robust && <span className="md-robust" title="Standard errors, intervals and p-values that allow for uneven spread">{m.robust} errors</span>}
        {m.n0 != null && <button className="link" onClick={onStep}>Step {m.n0}</button>}
      </header>
      {nothing && <p className="dim md-none">Nothing to check for this kind of model yet. Linear models from statsmodels or R (lm, glm), and scikit-learn regressors with a test set, show their residuals and coefficients here.</p>}
      {cs.length > 0 && (
        <ul className="md-checks">
          {cs.map((c) => (
            <li key={c.title} className={c.ok ? "ok" : "warn"}>
              <span className="md-mark" aria-label={c.ok ? "fine" : "problem"}>{c.ok ? "✓" : "!"}</span>
              <div><b>{c.title}</b><p>{c.detail}</p></div>
              {!c.ok && <button className="btn sm" title="Put this in the composer, ready to send" onClick={() => onAsk(fixAsk(m, c, m.n0))}>Ask to fix</button>}
            </li>
          ))}
        </ul>
      )}
      {pts.length >= 3 && (
        <div className="md-pair">
          <Scatter pts={pts} title={`Residuals${m.resid?.test ? " on the test set" : ""}`} xl="Fitted value" yl="Residual" ref="zero" />
          <Scatter pts={q} title="Normal Q-Q" xl="Normal quantile" yl="Residual (SD)" ref="diagonal" />
        </div>
      )}
      <CoefPlot m={m} />
    </section>
  );
}
