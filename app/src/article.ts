// The article is one Markdown file per project, article.md. A result in it is a line of its own that points at
// the step that made it, so it follows when the step runs again: ![Caption](lathe:thread/step/plot-1)
import type { ArticleEdit, Block, Item, Step } from "./types";
import { printed } from "./cells";

export const EMBED = /^!\[([^\]\n]*)\]\(lathe:([^)\s]+)\)[ \t]*$/;
export const embed = (ref: string, caption: string) => `![${plainCaption(caption)}](lathe:${ref})`;
export const plainCaption = (t: string) => t.replace(/\s+/g, " ").replace(/\[/g, "(").replace(/\]/g, ")").trim();

/** The results of a step an article can show: its figures, then the tables, models and tests it printed. */
export const partsOf = (s: Step): { part: string; file?: string; block?: Exclude<Block, { kind: "text" }> }[] => [
  ...s.plots.map((file, i) => ({ part: `plot-${i + 1}`, file })),
  ...(s.blocks ?? []).flatMap((b) => (b.kind === "text" ? [] : [b])).map((block, i) => ({ part: `result-${i + 1}`, block })),
];

/** The text and the results in it, in order. */
export function pieces(text: string): ({ md: string } | { ref: string; caption: string })[] {
  const out: ({ md: string } | { ref: string; caption: string })[] = [];
  let md: string[] = [], code = false;
  const flush = () => { if (md.join("").trim()) out.push({ md: md.join("\n").trim() }); md = []; };
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) code = !code;
    const m = !code && EMBED.exec(line);
    if (m) { flush(); out.push({ ref: m[2], caption: m[1] }); } else md.push(line);
  }
  flush();
  return out;
}

export const titleIn = (text: string) => /^#\s+(.+)$/m.exec(text)?.[1].trim() ?? "";
export const wordsIn = (text: string) => (text.replace(/^!\[.*$/gm, "").match(/[\p{L}\p{N}][\p{L}\p{N}'’.,-]*/gu) ?? []).length;

/** The thread in the order a reader wants it: under each question its answer, then what it rests on. What the AI said it would do before
 *  anything had run is left out, as it holds no result. */
export function written(items: Item[], steps: Record<string, Step>): Item[] {
  const out: Item[] = [];
  for (let from = 0; from < items.length;) {
    let to = items.findIndex((i, n) => n > from && i.kind === "you"); if (to < 0) to = items.length;
    const ai = (i: Item) => i.kind === "step" && steps[i.id].by === "ai", part = items.slice(from, to), first = part.findIndex(ai), last = part.findLastIndex(ai);
    const body = part.filter((i, n) => !(i.kind === "say" && n < first));
    const answer: Item[] = last < 0 ? [] : part.slice(last).filter((i) => i.kind === "say");
    out.push(...body.filter((i) => i.kind === "you"), ...answer, ...body.filter((i) => i.kind !== "you" && !answer.includes(i)));
    from = to;
  }
  return out;
}

/** A first draft made of what the thread already says: its answers, your notes, and the results that belong to them. */
export function draftFrom(items: Item[], steps: Record<string, Step>, thread: string, title: string): string {
  const out = [`# ${title}`];
  for (const i of written(items, steps)) {
    if (i.kind === "say" || i.kind === "note") { if (i.text.trim()) out.push(i.text.trim().replace(/^# /gm, "## ").replace(/\[\[([^[\]|\n]+)(?:\|([^[\]\n]+))?\]\]/g, (_, a, b) => b ?? a)); continue; }
    const s = i.kind === "step" ? steps[i.id] : undefined;
    if (!s?.kept || s.status !== "done" || s.show === false) continue;
    const worth = new Set<Block>(printed(s)); // the same results a report prints
    for (const p of partsOf(s)) if (p.file || worth.has(p.block!)) out.push(embed(`${thread}/${s.id}/${p.part}`, s.title));
  }
  return out.join("\n\n") + "\n";
}

const NEAR = 24;
type Sides = Pick<ArticleEdit, "old" | "text">;
/** Change a passage, or add to the end when `old` is empty. The change comes back as the text it replaced and the text now there, with
 *  a little of what is around a very short one, to be found again. It takes in the `earlier` changes it runs into, so undoing it gives back what was there before them all. */
export function change<E extends Sides>(text: string, old: string, next: string, earlier: E[] = []): { text: string; edit: Sides; into: E[] } | { error: string } {
  if (!old) {
    const add = (text.trim() ? "\n\n" : "") + next.trim() + "\n";
    return { text: text.trimEnd() + add, edit: { old: "", text: add }, into: [] };
  }
  const at = text.indexOf(old), end = at + old.length;
  if (at < 0) return { error: "That text isn't in the article. Read it again and copy the passage exactly." };
  if (text.indexOf(old, at + 1) >= 0) return { error: "That text is in the article more than once. Include more of what is around it." };
  const pad = next.length < NEAR ? NEAR : 0;
  let from = Math.max(0, at - pad), to = Math.min(text.length, end + pad);
  const met: { e: E; a: number; b: number }[] = [];
  for (let again = true; again;) {
    again = false;
    for (const e of earlier) {
      const a = text.indexOf(e.text), b = a + e.text.length;
      if (a < 0 || met.some((m) => m.e === e) || a >= to || b <= from) continue;
      met.push({ e, a, b }); from = Math.min(from, a); to = Math.max(to, b); again = true;
    }
  }
  let was = "", p = from;
  for (const m of met.sort((x, y) => x.a - y.a)) { if (m.a < p) continue; was += text.slice(p, m.a) + m.e.old; p = m.b; }
  return { text: text.slice(0, at) + next + text.slice(end), edit: { old: was + text.slice(p, to), text: text.slice(from, at) + next + text.slice(end, to) }, into: met.map((m) => m.e) };
}

/** What really differs between the two sides of a change, in whole words: where it starts, and each side's own part. */
export function differs(e: Pick<ArticleEdit, "old" | "text">) {
  const a = e.old, b = e.text, most = Math.min(a.length, b.length), word = /[\p{L}\p{N}]/u;
  let i = 0; while (i < most && a[i] === b[i]) i++;
  while (i > 0 && word.test(a[i - 1]) && (word.test(a[i] ?? "") || word.test(b[i] ?? ""))) i--;
  let j = 0; while (j < most - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  while (j > 0 && word.test(a[a.length - j]) && (word.test(a[a.length - j - 1] ?? "") || word.test(b[b.length - j - 1] ?? ""))) j--;
  return { from: i, to: b.length - j, gone: a.slice(i, a.length - j) };
}
