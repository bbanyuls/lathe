import type { Block, Step } from "./types";

// How a table's cells are written: numbers in a column share their decimals, so the digits line up.
export function cells(header: string[], rows: string[][]) {
  const numeric = header.map((_, j) => rows.length > 0 && rows.every((r) => r[j] === "" || r[j] === "NA" || /^-?[\d.]+(e[+-]?\d+)?$/i.test(r[j] ?? "")));
  // As many decimals as any value in the column needs, at most 4. 29.700000000000003 needs one: the rest is how computers store it.
  const needs = (c: string) => { const n = Number(c), to4 = n.toFixed(4); return !c || !Number.isFinite(n) ? 0 : n !== 0 && Number(to4) === 0 ? 4 : to4.replace(/0+$/, "").split(".")[1].length; };
  const decimals = header.map((_, j) => numeric[j] ? Math.min(4, Math.max(0, ...rows.map((r) => needs(r[j])))) : 0);
  /** null when the value is missing. */
  const text = (c: string, j: number): string | null => {
    if (c === "" || c === "NA" || c == null) return null;
    const n = Number(c);
    if (!numeric[j] || !decimals[j] || Number.isNaN(n)) return c;
    return nonZero(n, n.toFixed(decimals[j])); // 0.00002 must not read 0.0000
  };
  return { numeric, text };
}

/** A result to read, the same in the chat, the report and the article: about four digits that mean something, thousands apart,
 *  and years, codes and counts left as they are. The exact value stays in the data. null when it is missing. */
export function readable(header: string[], rows: string[][]) {
  const has = (v: string | undefined): v is string => v != null && v !== "" && v !== "NA";
  const number = (v: string) => /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(v) && !/^-?0\d/.test(v); // 00123 is a code
  const column = (j: number) => rows.map((r) => r[j]).filter(has);
  const numeric = header.map((_, j) => column(j).length > 0 && column(j).every(number));
  const asIs = header.map((h, j) => /(^|[^a-z])(id|code|zip|year)$/i.test(h) && column(j).every((v) => /^\d+$/.test(v)) || column(j).every((v) => /^(1[5-9]|20)\d\d$/.test(v)));
  const need = (v: string) => { const n = Math.abs(Number(v)); return Number.isInteger(n) || n >= 1000 ? 0 : Math.min(/e/i.test(v) ? 9 : v.split(".")[1]?.length ?? 0, Math.max(0, 3 - Math.floor(Math.log10(n)))); }; // never more digits than the data has
  const decimals = header.map((_, j) => (numeric[j] ? Math.min(4, Math.max(0, ...column(j).map(need))) : 0));
  const text = (v: string | undefined, j: number, row?: string[]): string | null => {
    if (!has(v)) return null;
    if (!numeric[j] || asIs[j]) return v;
    const n = Number(v), d = Number.isInteger(n) && j > 0 && /^(count|n|nobs|obs)$/i.test(row?.[0] ?? "") ? 0 : decimals[j]; // describe() puts its count above the means
    return nonZero(n, n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
  };
  return { numeric, text };
}

/** Tables up to this many rows are results worth printing; bigger ones are working data. */
export const SMALL = 40;
/** The tables of a step that a document prints. A wide one, or a loop that leaves dozens behind, is working data too. */
export const results = (step: Step) => { const small = step.made.filter((t) => t.rows <= SMALL && t.cols <= 12); return small.length > 6 ? [] : small; };
/** Rounding must not turn a small number into zero. */
export const nonZero = (n: number, text: string) => (n !== 0 && Number(text.replace(/,/g, "")) === 0 ? String(Number(n.toPrecision(3))) : text);

/** What a document prints of a step's output: models and tests always, whole tables unless the step keeps them under a name
 *  (those are printed already), and short text when the step has nothing else to show, or when `all` is asked for. */
export function printed(step: Step, all = false): Block[] {
  const only = all || (!step.plots.length && !step.made.length && !step.models?.length);
  return (step.blocks ?? [{ kind: "text", text: step.stdout } as const]).flatMap((b): Block[] => {
    if (b.kind === "stats" && (all || !step.models?.length)) return [b]; // logged models get a section of their own
    if (b.kind === "table" && b.table.rows.length && b.table.rows.length === b.table.total && b.table.header.length === b.table.cols)
      return step.made.some((t) => t.rows === b.table.total && t.cols === b.table.cols) ? [] : [b];
    const text = b.text.replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd();
    return only && text && text.split("\n").length <= 25 ? [{ kind: "text", text }] : [];
  });
}
