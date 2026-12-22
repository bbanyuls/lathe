// What a careful analyst checks before trusting a regression, worked out from the residuals the kernels send.
// One implementation for R and Python models, used by the Models tab, the AI and the paper.
import type { Model } from "./types";

export type Check = { ok: boolean; title: string; detail: string };

const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
function corr(x: number[], y: number[]) {
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}
const f2 = (v: number) => v.toFixed(2);

/** Pairs of finite (fitted, residual). */
export function points(m: Model): [number, number][] {
  const r = m.resid;
  if (!r) return [];
  const out: [number, number][] = [];
  for (let i = 0; i < Math.min(r.fitted.length, r.resid.length); i++) {
    const f = r.fitted[i], e = r.resid[i];
    if (f != null && e != null && Number.isFinite(f) && Number.isFinite(e)) out.push([f, e]);
  }
  return out;
}

/** Inverse of the standard normal CDF (Acklam's approximation; error below 1e-9). */
export function qnorm(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - lo) return -qnorm(1 - p);
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** Residual quantiles against normal quantiles, both in standard deviations. */
export function qq(m: Model): [number, number][] {
  const e = points(m).map(([, r]) => r);
  if (e.length < 3) return [];
  const mu = mean(e), sd = Math.sqrt(mean(e.map((v) => (v - mu) ** 2))) || 1;
  const z = e.map((v) => (v - mu) / sd).sort((x, y) => x - y);
  return z.map((v, i) => [qnorm((i + 0.5) / z.length), v]);
}

/** Plain checks of a regression's residuals. Empty when there is nothing to check (classification, no residuals). */
export function checks(m: Model): Check[] {
  const out: Check[] = [];
  const n = m.n ?? points(m).length, k = m.k ?? m.coefs?.length;
  if (k && n && n / k < 10) out.push({ ok: false, title: "Few observations per parameter", detail: `${n} observations for ${k} ${k === 1 ? "parameter" : "parameters"}. Estimates will move a lot with new data; use fewer terms or more data.` });
  const pts = points(m);
  if (pts.length < 10) return out;
  const f = pts.map(([x]) => x), e = pts.map(([, y]) => y);
  const mu = mean(e), sd = Math.sqrt(mean(e.map((v) => (v - mu) ** 2)));
  if (!sd) return out;
  const z = e.map((v) => (v - mu) / sd);
  const skew = mean(z.map((v) => v ** 3)), kurt = mean(z.map((v) => v ** 4)) - 3;
  const where = m.resid?.test ? "on the test set" : "in the fit";

  const spread = corr(f, e.map((v) => Math.abs(v - mu)));
  if (spread > 0.3) out.push({ ok: false, title: "Spread grows with the fitted values", detail: `The size of the residuals rises with the prediction (r = ${f2(spread)}). Standard errors that assume equal spread are too small: use robust (HC3) errors, or model the log of ${m.target || "the outcome"}.` });
  else if (spread < -0.3) out.push({ ok: false, title: "Spread shrinks with the fitted values", detail: `The size of the residuals falls as the prediction rises (r = ${f2(spread)}). Use robust (HC3) standard errors.` });

  const fm = mean(f);
  const bend = corr(f.map((v) => (v - fm) ** 2), e);
  if (Math.abs(bend) > 0.3) out.push({ ok: false, title: "Residuals curve", detail: `The residuals ${bend > 0 ? "rise at both ends" : "dip at both ends"} of the fitted values (r = ${f2(bend)}): a straight line misses a pattern. Try a squared term, a log, or a spline.` });

  if (Math.abs(skew) > 1) out.push({ ok: false, title: `Residuals are skewed ${skew > 0 ? "right" : "left"}`, detail: `Skewness ${f2(skew)} ${where}. Intervals and p-values assume roughly symmetric errors; ${skew > 0 ? `a log of ${m.target || "the outcome"} often helps` : "check for a ceiling in the outcome"}.` });
  else if (kurt > 3) out.push({ ok: false, title: "A few residuals are very large", detail: `Heavy tails ${where} (excess kurtosis ${f2(kurt)}). Look at the largest residuals before trusting the estimates.` });

  const far = z.filter((v) => Math.abs(v) > 3).length;
  if (far > Math.max(1, 0.01 * z.length)) out.push({ ok: false, title: `${far} residuals beyond 3 SD`, detail: `About ${Math.max(1, Math.round(0.0027 * z.length))} would be expected by chance. Check those rows for errors or a group the model treats badly.` });

  if (!out.length) out.push({ ok: true, title: "The residuals look fine", detail: `No trend, curve, unequal spread or skew ${where} (${pts.length} points).` });
  return out;
}

/** The checks as text, for the AI and the paper. */
export const checkText = (m: Model) => checks(m).map((c) => `${c.ok ? "OK" : "Problem"}: ${c.title}. ${c.detail}`).join("\n");
