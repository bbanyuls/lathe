// [[links]] in notes and answers, as in Obsidian: to a step, a table or another thread.
// Only names that exist become links, so R code such as x[["a"]] is left as it is.
import type { Step } from "./types";

export const LINK = /\[\[([^[\]|\n]+)(?:\|([^[\]\n]+))?\]\]/g;
export type Names = { steps: (Pick<Step, "id" | "n" | "title"> & { plots?: string[] })[]; tables: string[]; threads: { id: string; title: string }[] };
export type Target = { kind: "step"; id: string; n: number; title: string } | { kind: "table"; name: string } | { kind: "thread"; id: string; title: string };

export function target(raw: string, names: Names): Target | null {
  const text = raw.trim(), n = /^(?:step\s+)?(\d+)$/i.exec(text)?.[1];
  const step = n && names.steps.find((s) => s.n === Number(n));
  if (step) return { kind: "step", ...step };
  if (names.tables.includes(text)) return { kind: "table", name: text };
  const thread = names.threads.find((t) => t.title.toLowerCase() === text.toLowerCase());
  return thread ? { kind: "thread", ...thread } : null;
}

export const nameOf = (t: Target) => (t.kind === "step" ? `Step ${t.n}` : t.kind === "table" ? t.name : t.title);

/** Rewrite each link that points at something; the rest stay as typed. Code is never touched. */
export function relink(md: string, names: Names, write: (t: Target, label: string) => string): string {
  return md.split(/(```[\s\S]*?```|`[^`\n]*`)/).map((part, i) => i % 2 ? part : part.replace(LINK, (all, raw, label) => {
    const t = target(raw, names);
    return t ? write(t, label?.trim() || nameOf(t)) : all;
  })).join("");
}
