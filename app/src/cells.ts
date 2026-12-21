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
    const t = n.toFixed(decimals[j]);
    return n !== 0 && Number(t) === 0 ? String(Number(n.toPrecision(3))) : t; // 0.00002 must not read 0.0000
  };
  return { numeric, text };
}

/** A step whose whole output is one small table, for documents to print as a table and not as text. */
export function whole(step: Step) {
  const v = step.view;
  return v && !v.before.trim() && v.rows.length > 0 && v.rows.length === v.total && v.header.length === v.cols ? { header: v.header, rows: v.rows } : null;
}
