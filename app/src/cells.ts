import type { Step } from "./types";

// How a table's cells are written: numbers in a column share their decimals, so the digits line up.
export function cells(header: string[], rows: string[][]) {
  const numeric = header.map((_, j) => rows.length > 0 && rows.every((r) => r[j] === "" || r[j] === "NA" || /^-?[\d.]+(e[+-]?\d+)?$/i.test(r[j] ?? "")));
  // As many decimals as any value in the column needs, at most 4.
  const decimals = header.map((_, j) => numeric[j] ? Math.min(4, Math.max(0, ...rows.map((r) => /e-/i.test(r[j]) ? 4 : /\.(\d+)$/.exec(r[j] ?? "")?.[1].length ?? 0))) : 0);
  /** null when the value is missing. */
  const text = (c: string, j: number): string | null => {
    if (c === "" || c === "NA" || c == null) return null;
    const n = Number(c);
    if (!numeric[j] || !decimals[j] || Number.isNaN(n)) return c;
    return nonZero(n, n.toFixed(decimals[j])); // 0.00002 must not read 0.0000
  };
  return { numeric, text };
}

/** Tables up to this many rows are results worth printing; bigger ones are working data. */
export const SMALL = 40;
/** The tables of a step that a document prints. A loop that leaves dozens behind is working data too, so then none of them. */
export const results = (step: Step) => { const small = step.made.filter((t) => t.rows <= SMALL); return small.length > 6 ? [] : small; };
/** Rounding must not turn a small number into zero. */
export const nonZero = (n: number, text: string) => (n !== 0 && Number(text.replace(/,/g, "")) === 0 ? String(Number(n.toPrecision(3))) : text);

/** A step whose whole output is one small table, for documents to print as a table and not as text. */
export function whole(step: Step) {
  const v = step.view;
  return v && !v.before.trim() && v.rows.length > 0 && v.rows.length === v.total && v.header.length === v.cols ? { header: v.header, rows: v.rows } : null;
}
