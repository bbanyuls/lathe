// The table a paper prints: models side by side as columns, terms as rows, each estimate with its standard
// error or 95% interval under it. The app, the report and the LaTeX paper all draw this one shape.
import type { Model } from "./types";
import { isIntercept } from "./holds";

export type Below = "se" | "ci";
export type Cell = { est: string; se: string | null; ci: string; stars: string } | null;
export type Estimates = { models: Model[]; outcomes: boolean; rows: { term: string; cells: Cell[] }[]; foot: { key: "n" | "r2" | "adj_r2" | "aic" | "bic" | "errors"; cells: string[] }[]; hasSe: boolean };
export const STARS = "* p < 0.05, ** p < 0.01, *** p < 0.001";

const stars = (p: number | null | undefined) => (p == null ? "" : p < 0.001 ? "***" : p < 0.01 ? "**" : p < 0.05 ? "*" : "");

/** A term as a person says it: C(region)[T.Madrid] is "region: Madrid". */
export const termName = (t: string) => isIntercept(t) ? "Intercept" : t.replace(/C\(\s*([^,()]+?)\s*(?:,(?:[^()]|\([^()]*\))*)?\)/g, "$1").replace(/\[(?:T\.)?([^\]]*)\]/g, ": $1");

export function estimates(all: Model[]): Estimates | null {
  const models = all.filter((m) => m.coefs?.some((c) => c.est != null));
  if (!models.length) return null;
  const name = (t: string) => (isIntercept(t) ? "Intercept" : t);
  const seen = [...new Set(models.flatMap((m) => m.coefs!.map((c) => name(c.term))))];
  const terms = [...seen.filter((t) => t !== "Intercept"), ...seen.filter((t) => t === "Intercept")];
  const rows = terms.map((term) => {
    const cs = models.map((m) => m.coefs!.find((c) => name(c.term) === term && c.est != null));
    // One number of decimals per row, enough for two significant digits of the smallest standard error. Models on very
    // different scales (wages, and wages in millions) each get their own.
    const need = cs.flatMap((c) => { const s = c && (c.se ?? (c.lo != null && c.hi != null ? (c.hi - c.lo) / 4 : null)); return [s ? 1 - Math.floor(Math.log10(s)) : null]; });
    const known = need.filter((d) => d != null), apart = Math.max(...known) - Math.min(...known) > 3;
    const f = (v: number, i: number) => {
      const dec = Math.max(0, (apart ? need[i] : known.length ? Math.max(...known) : null) ?? 3);
      if (dec > 6 || Math.abs(v) >= 1e7) return v.toExponential(2);
      const t = v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
      return /[1-9]/.test(t) ? t : t.replace("-", ""); // no "-0.00"
    };
    return { term, cells: cs.map((c, i): Cell => c ? { est: f(c.est!, i), se: c.se != null ? f(c.se, i) : null, ci: c.lo != null && c.hi != null ? `${f(c.lo, i)}, ${f(c.hi, i)}` : "", stars: stars(c.p) } : null) };
  });
  const some = (k: string) => models.some((m) => m.metrics[k] != null);
  const metric = (k: "r2" | "adj_r2" | "aic" | "bic", d: number) => some(k) ? [{ key: k, cells: models.map((m) => m.metrics[k] == null ? "" : m.metrics[k].toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })) }] : [];
  return {
    models, rows, outcomes: new Set(models.map((m) => m.target)).size > 1, hasSe: models.every((m) => m.coefs!.every((c) => c.est == null || c.se != null)),
    foot: [
      { key: "n", cells: models.map((m) => m.n?.toLocaleString("en-US") ?? "") },
      ...metric("r2", 3), ...metric("adj_r2", 3), ...metric("aic", 1), ...metric("bic", 1),
      ...(models.some((m) => m.robust) ? [{ key: "errors" as const, cells: models.map((m) => m.robust ?? "usual") }] : []),
    ],
  };
}
