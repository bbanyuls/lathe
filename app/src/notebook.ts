// Opens other people's documents: R Markdown, Quarto, Jupyter and plain Markdown become notes and steps.
// Nothing here runs code. Files Lathe exported come back as they were.
import type { StepLang } from "./types";
import { stepTitle } from "./stepTitle";

export type Part = { kind: "note"; text: string } | { kind: "step"; lang: StepLang; title: string; code: string; saveAs?: string; anchor?: number };
export type Notebook = { title: string; parts: Part[]; left: string[] }; // left: what couldn't become a step, in plain words

/** First line of the chunk an exported script starts with. Lathe has the real log_model(), so it skips that chunk. */
export const STAND_IN = "# log_model() compares models inside Lathe; here it prints them.";
export const NOTEBOOK = /\.(rmd|qmd|ipynb|md|markdown)$/i;
const LANGS: Record<string, StepLang> = { r: "r", python: "python", py: "python", python3: "python", ir: "r", sql: "sql", duckdb: "sql" };

export function readNotebook(file: string, text: string): Notebook {
  const name = file.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, "");
  const nb = /\.ipynb$/i.test(file) ? jupyter(text) : markdown(text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"));
  const count = (what: string) => nb.left.filter((x) => x === what).length;
  return { title: nb.title || name, parts: renumber(nb.parts), left: [...new Set(nb.left)].map((what) => `${count(what)} ${what}`) };
}

function markdown(text: string): Notebook {
  const parts: Part[] = [], left: string[] = [];
  let title = "", body = text;
  const yaml = /^---\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(text);
  if (yaml) {
    body = text.slice(yaml[0].length);
    title = (/^title:[ \t]*(.+)$/m.exec(yaml[1])?.[1] ?? "").trim().replace(/^(["'])(.*)\1$/, "$2");
  }
  let prose: string[] = [];
  const flush = () => { const t = prose.join("\n").trim(); if (t) parts.push({ kind: "note", text: t }); prose = []; };
  const lines = body.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const open = /^\s*(`{3,}|~{3,})\s*(.*?)\s*$/.exec(lines[i]);
    if (!open) { prose.push(lines[i]); continue; }
    const code: string[] = [], close = new RegExp(`^\\s*${open[1][0]}{${open[1].length},}\\s*$`);
    const from = i;
    for (i++; i < lines.length && !close.test(lines[i]); i++) code.push(lines[i]);
    const chunk = /^\{\s*([\w.+-]+)\s*,?([\s\S]*)\}$/.exec(open[2]);
    if (!chunk) { prose.push(...lines.slice(from, i + 1)); continue; } // an ordinary code block is part of the text
    const step = toStep(chunk[1], chunk[2], code);
    if (step === "setup") continue;
    if (typeof step === "string") { left.push(step); prose.push("```" + chunk[1], ...code, "```"); continue; }
    // A heading straight above a chunk is that step's title.
    while (prose.length && !prose.at(-1)!.trim()) prose.pop();
    const head = /^#{1,6}\s+(.+?)\s*(?:\{#(?:step-(\d+))?[^}]*\})?$/.exec(prose.at(-1) ?? "");
    if (head) { prose.pop(); step.title = head[1]; if (head[2]) step.anchor = Number(head[2]); }
    flush();
    parts.push(step);
  }
  flush();
  return { title, parts, left };
}

function toStep(engine: string, options: string, lines: string[]): Extract<Part, { kind: "step" }> | string {
  const lang = LANGS[engine.toLowerCase()];
  if (!lang) return `${engine} chunk`;
  const opt: Record<string, string> = {};
  const clean = (v: string) => v.trim().replace(/^(["'])(.*)\1$/, "$2");
  const [first, ...rest] = options.split(/,(?=(?:[^"']*["'][^"']*["'])*[^"']*$)/).map((x) => x.trim());
  for (const o of [first ?? "", ...rest]) { const m = /^([\w.-]+)\s*=\s*([\s\S]+)$/.exec(o); if (m) opt[m[1]] = clean(m[2]); else if (o && !opt.label) opt.label = o; }
  let at = 0;
  for (; at < lines.length; at++) {
    const m = /^\s*(?:#|--)\|\s*([\w.-]+)\s*:\s*(.*)$/.exec(lines[at]);
    if (!m) break;
    opt[m[1]] = clean(m[2]);
  }
  let code = lines.slice(at).join("\n").trim();
  if (/^(false|f)$/i.test(opt.eval ?? "")) return "chunk marked not to run";
  if (code.startsWith(STAND_IN)) return "setup";
  let saveAs = opt["output.var"];
  if (lang === "r") {
    code = dropCall(code, /(?:knitr::)?opts_chunk\$set\(/).replace(/^(\w+) <- py\$\1\n/gm, "").replace(/\bpy\$(\w+)/g, "$1").trim();
    // library(knitr) on its own only served the settings just removed.
    if (!code || /^(library|require)\((knitr|reticulate)\)$/.test(code)) return "setup";
  }
  if (lang === "python") {
    code = code.replace(/^(\w+) = r\.\1\n/gm, "");
    const sql = /^(?:import duckdb\n)?(?:(\w+) = )?duckdb\.sql\("""\n([\s\S]*?)\n"""\)\.df\(\)(?:\.head\(20\))?$/.exec(code);
    if (sql) return { kind: "step", lang: "sql", title: stepTitle(sql[2]), code: sql[2], saveAs: sql[1] };
  }
  if (!code) return "setup";
  const label = opt.label && !/^unnamed-chunk/.test(opt.label) ? opt.label.replace(/^(fig|tbl)-/, "").replace(/[-_.]+/g, " ").trim() : "";
  const title = opt["fig-cap"] || opt["fig.cap"] || opt["tbl-cap"] || label;
  return { kind: "step", lang, title: title ? title[0].toUpperCase() + title.slice(1) : stepTitle(code), code, saveAs };
}

/** Remove one call, brackets matched, such as knitr::opts_chunk$set(...). */
function dropCall(code: string, call: RegExp): string {
  const m = call.exec(code);
  if (!m) return code;
  let depth = 1, i = m.index + m[0].length;
  for (; i < code.length && depth; i++) depth += code[i] === "(" ? 1 : code[i] === ")" ? -1 : 0;
  return code.slice(0, m.index) + code.slice(i).replace(/^[ \t]*\n/, "");
}

function jupyter(text: string): Notebook {
  const nb = JSON.parse(text);
  if (!Array.isArray(nb.cells)) throw new Error("This notebook is in an old format. Open and save it in Jupyter first.");
  const main = LANGS[String(nb.metadata?.language_info?.name ?? nb.metadata?.kernelspec?.language ?? "python").toLowerCase()];
  const parts: Part[] = [], left: string[] = [];
  let title = "";
  const note = (t: string) => { const last = parts.at(-1); if (last?.kind === "note") last.text += "\n\n" + t; else parts.push({ kind: "note", text: t }); };
  for (const cell of nb.cells) {
    let src = (Array.isArray(cell.source) ? cell.source.join("") : String(cell.source ?? "")).replace(/\r\n?/g, "\n").trim();
    if (!src) continue;
    if (cell.cell_type !== "code") {
      if (!title) { const h = /^#\s+(.+)$/m.exec(src); if (h) { title = h[1].trim(); src = src.replace(h[0], "").trim(); if (!src) continue; } }
      note(src); continue;
    }
    let lang: StepLang | undefined = main;
    const magic = /^%%(\w+).*\n?/.exec(src);
    if (magic) { lang = LANGS[magic[1].toLowerCase()] ?? (/^(time|timeit|capture)$/.test(magic[1]) ? main : undefined); src = lang ? src.slice(magic[0].length).trim() : src; }
    if (!lang) { left.push(`${magic?.[1] ?? "unsupported"} cell`); note("```\n" + src + "\n```"); continue; }
    // %matplotlib and !pip belong to Jupyter, not Python: kept as comments so the rest of the cell runs.
    if (lang === "python") src = src.replace(/^%matplotlib.*\n?/gm, "").replace(/^(\s*)([%!].*)$/gm, "$1# $2").trim();
    if (!src) continue;
    if (src.split("\n").every((l: string) => /^\s*(#|$)/.test(l))) { note("```" + lang + "\n" + src + "\n```"); continue; }
    const last = parts.at(-1);
    const head = last?.kind === "note" ? /(?:^|\n)#{1,6}\s+(.+)$/.exec(last.text) : null;
    if (head && last?.kind === "note") { last.text = last.text.slice(0, head.index).trim(); if (!last.text) parts.pop(); }
    parts.push({ kind: "step", lang, title: head?.[1].trim() ?? stepTitle(src), code: src });
  }
  return { title, parts, left };
}

/** Links in a Lathe export point at old step numbers; steps are numbered afresh when it's opened. */
function renumber(parts: Part[]): Part[] {
  const now = new Map<number, number>();
  let n = 0;
  for (const p of parts) if (p.kind === "step") { n++; if (p.anchor) now.set(p.anchor, n); }
  return parts.map((p) => p.kind === "step" ? p : { ...p, text: p.text.replace(/\[([^\]\n]+)\]\(#step-(\d+)\)/g, (all, label, was) => {
    const to = now.get(Number(was));
    return !to ? all : label === `Step ${was}` ? `[[step ${to}]]` : `[[step ${to}|${label}]]`;
  }) });
}
