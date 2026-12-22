// How the estimates and facts of a model or test are written, in the thread and in documents.
import type { Stats } from "./types";

export const pText = (p: number) => (p < 0.001 ? "< 0.001" : p.toFixed(3));

/** Four significant digits, without turning a small number into zero or a large one into 1.2e+4. */
export function short(n: number): string {
  if (Number.isInteger(n) || Math.abs(n) >= 1e4) return Math.abs(n) >= 1e15 ? n.toExponential(2) : n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (Math.abs(n) < 1e-4) return n.toExponential(2);
  return Number(n.toPrecision(4)).toLocaleString("en-US", { maximumSignificantDigits: 4 });
}

/** Facts as label and text. A p-value is never written as 0. */
export const factTexts = (s: Stats): [string, string][] => s.facts.map((f) => [f.label, Array.isArray(f.value) ? f.value.map(short).join(" to ") : /^p\b/.test(f.label) ? pText(f.value) : /R²/.test(f.label) ? (f.value > 0 && f.value < 0.0005 ? "< 0.001" : f.value.toFixed(3)) : short(f.value)]);

/** The estimates as a table: each written to two significant digits of its standard error, so no digit claims more than the data can tell. */
export function coefRows(s: Stats): { header: string[]; rows: string[][] } | null {
  if (!s.coefs?.length) return null;
  return {
    header: ["Term", "Estimate", "Std. error", "95% interval", s.stat ?? "t", "p"],
    rows: s.coefs.map((c) => {
      const digits = c.se ? Math.max(0, 1 - Math.floor(Math.log10(c.se))) : 3;
      const f = (v: number | null | undefined) => {
        if (v == null) return "";
        if (digits > 6 || Math.abs(v) >= 1e7) return v.toExponential(2);
        const t = v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
        return /[1-9]/.test(t) ? t : t.replace("-", "");
      };
      return [c.term, f(c.est), f(c.se), c.lo != null && c.hi != null ? `${f(c.lo)} to ${f(c.hi)}` : "", c.stat != null ? c.stat.toFixed(2) : "", c.p != null ? pText(c.p) : ""];
    }),
  };
}
