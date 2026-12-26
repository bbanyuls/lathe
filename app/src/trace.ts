// Where each number in an answer came from. Lathe ran the code, so it can check: a number counts as traced
// when a step above the answer produced a value that rounds to it, at the precision it is written with.
// Matching text to output can't prove the sentence around a number is right, so nothing here says "correct".
import { checkText } from "./modelChecks";
import type { Item, Look, Step } from "./types";

export type Source = { value: number; raw: string; where: string; step?: string; model?: boolean; range?: string };
/** also: other values in the same step that fit just as well, as when a mean and a median both round to 1.5. */
export type Num = { start: number; end: number; text: string; source: Source | null; also: Source[] };

const UNIT: Record<string, number> = { k: 1e3, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const TOKEN = /(?<![\w.,/\-−])([-−]?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?:(\s?%|\s(?:percent|per cent)\b)|(k\b|\s(?:thousand|million|billion|trillion)\b))?(?![\w%]|[.,]\d)/gi;
const OUTPUT = /(?<![\w.])-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:e[+-]?\d+)?(?![\w]|\.\d)/gi;

/** Every number in some output, with the text it was printed as. */
function numbers(text: string, where: string, step?: string): Source[] {
  return [...text.matchAll(OUTPUT)].map((m) => ({ value: Number(m[0].replace(/,/g, "")), raw: m[0], where, step }));
}

/** The thread without your notes, which can't back up their own numbers. What Lathe wrote in one stays. */
export const facts = (items: Item[]): Item[] => items.flatMap<Item>((i) => (i.kind !== "note" ? [i] : i.made ? [{ ...i, text: i.made }] : []));

/** What an answer could draw on: the output of the steps above it, tables the AI looked at, and what you wrote. Newest first. */
export function evidence(items: Item[], steps: Record<string, Step>, looks: Look[] = []): Source[] {
  const groups: Source[][] = looks.filter((l) => l.at <= items.length).map((l) => numbers(l.text, `the summary of ${l.name}`));
  for (const i of items) {
    if (i.kind === "you") groups.push(numbers(i.text, "your question"));
    if (i.kind === "note") groups.push(numbers(i.text, i.made ? "a check Lathe ran" : "your note"));
    const s = i.kind === "step" ? steps[i.id] : undefined;
    if (s?.status !== "done") continue;
    const at = `step ${s.n}`, g = numbers(s.stdout, `${at}'s output`, s.id);
    const add = (value: number | null | undefined, where: string, model = false) => { if (value != null && Number.isFinite(value)) g.push({ value, raw: String(value), where, step: s.id, model }); };
    for (const t of s.made) {
      add(t.rows, `the rows of ${t.name}, ${at}`); add(t.cols, `the columns of ${t.name}, ${at}`);
      add(t.diff?.rows_before, `the rows of ${t.name} before ${at}`);
    }
    for (const m of s.models ?? []) {
      const from = `${m.name}, ${at}`;
      for (const [k, v] of Object.entries(m.metrics)) add(v, `${k} of ${from}`, true);
      add(m.n, `the rows used by ${from}`, true);
      for (const c of m.coefs ?? []) { add(c.est, `the estimate of ${c.term} in ${from}`, true); add(c.lo, `the interval of ${c.term} in ${from}`, true); add(c.hi, `the interval of ${c.term} in ${from}`, true); add(c.p, `the p-value of ${c.term} in ${from}`, true); }
      g.push(...numbers(checkText(m), `the checks of ${from}`, s.id));
    }
    // A SQL bound supports the stated range only. It cannot substantiate a measured value.
    if (s.lang === "sql") {
      const sql = s.code.replace(/'[^']*'|--[^\n]*|\/\*[\s\S]*?\*\//g, " ");
      for (const [, lo, hi] of sql.matchAll(/\bBETWEEN\s+(\d+)\s+AND\s+(\d+)\b(?!\.\d)/gi)) {
        for (const raw of [lo, hi]) g.push({ value: Number(raw), raw, where: `the SQL filter in ${at}`, step: s.id, range: `${lo}-${hi}` });
      }
    }
    groups.push(g);
  }
  return groups.reverse().flat();
}

/** Numbers no one needs traced: small counts, years, confidence levels and the usual significance cut-offs. */
function ordinary(v: number, decimals: number, percent: boolean) {
  if (percent) return [90, 95, 99].includes(v);
  if (decimals === 0) return v <= 12 || (v >= 1800 && v <= 2100);
  return [0.05, 0.01, 0.001, 0.1].includes(v);
}

// Infer punctuation from the whole answer, even when Markdown splits it into separate runs.
export const decimalComma = (text: string) => /\d,\d{1,2}(?!\d)|\d\.\d{3},\d/.test(text);

export function trace(text: string, from: Source[], comma = decimalComma(text)): Num[] {
  const out: Num[] = [];
  // "33 years" beside 1970 and 2003 is a sum the reader can do.
  const years = [...text.matchAll(/(?<![\d.,])(?:1[89]|20)\d\d(?![\d%]|[.,]\d)/g)].map((m) => Number(m[0]));
  const span = (v: number, after: string) => /^[\s-]years?\b/i.test(after) && years.some((a) => years.some((b) => b > a && (b - a === v || b - a + 1 === v)));
  const normalized = comma ? text.replace(/(?<=\d)[.,](?=\d)/g, (c) => c === "," ? "." : ",") : text;
  const bounds = new Map<number, string>();
  for (const m of text.matchAll(/\b(\d+)\s*(?:–|-|a|to)\s*(\d+)\b/gi)) {
    const range = `${m[1]}-${m[2]}`;
    bounds.set(m.index, range);
    bounds.set(m.index + m[0].length - m[2].length, range);
  }
  for (const m of normalized.matchAll(TOKEN)) {
    const [whole, , int, frac = "", pct, unit] = m;
    const v = Number(int.replace(/,/g, "") + frac), decimals = Math.max(0, frac.length - 1);
    if (!unit && (ordinary(v, decimals, !!pct) || (!pct && span(v, text.slice(m.index + whole.length))))) continue;
    // "28,100" for 28,094.88 is rounded to the hundred, which its zeros show. "7,000" could stand for too much.
    const zeros = !unit && !pct && !frac && v >= 1000 ? /0*$/.exec(int)![0].length : 0, place = v >= 10 * 10 ** zeros ? 10 ** zeros : 1;
    const scale = unit ? UNIT[unit.trim().toLowerCase()] : 1;
    // Signs are ignored: "fell by 3.2%" reports a value of -3.2.
    const off = (x: number, by: number) => Math.abs(Math.abs(x) * by - v);
    let half = 0.5 * 10 ** -decimals * (1 + 1e-9) + 1e-12;
    const range = !pct && !unit && !frac ? bounds.get(m.index) : undefined;
    const fits = (s: Source, by: number) => s.range ? s.range === range && s.value === v : off(s.value, by) <= half;
    const by = !pct || from.some((s) => fits(s, 1 / scale)) ? 1 / scale : 100; // a percentage may have been printed as a share
    let source = (range && from.find((s) => s.range && fits(s, by))) || from.find((s) => fits(s, by)) || null;
    if (!source && place > 1) { // so wide a net can hold several of a step's values: the nearest is meant
      half = place / 2;
      const near = from.filter((x) => fits(x, by));
      source = near.filter((x) => x.where === near[0].where).sort((a, b) => off(a.value, by) - off(b.value, by))[0] ?? null;
    }
    const also = source ? from.filter((s, i) => s.step === source.step && s.raw !== source.raw && fits(s, by) && from.findIndex((o) => o.step === s.step && o.raw === s.raw) === i) : [];
    out.push({ start: m.index, end: m.index + whole.length, text: text.slice(m.index, m.index + whole.length), source, also });
  }
  return out;
}

/** The parts of a Markdown answer that are prose: code and formulas are left out, keeping positions. */
export const proseOnly = (md: string) => md.replace(/```[\s\S]*?```|`[^`\n]*`|\$\$[\s\S]+?\$\$|(?<!\\)\$(?!\s)[^$\n]+?(?<!\s)\$(?!\d)|^\s*\d+\.\s/gm, (x) => " ".repeat(x.length));
