// How the steps of a thread depend on each other: which files and databases they read, and which earlier step made
// the tables, fitted models and variables they use. Worked out from the code and from what each step made when it ran.
import type { Step } from "./types";

/** `from` is a step's id, or a source's name. `names`: what passes along the link. */
export type Link = { from: string; to: string; names: string[] };
export type StepMap = { sources: { name: string; kind: "file" | "database" }[]; links: Link[] };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The code without its comments, and with its strings emptied: a word there isn't a variable. */
export const bare = (code: string, lang: Step["lang"]) => code.replace(
  lang === "sql" ? /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'/g : lang === "python" ? /"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g : /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|#[^\n]*/g,
  (m) => (/^['"]/.test(m) ? '""' : ""));

/** Variables and functions a step sets at its top level. SQL has none. */
export function sets(step: Pick<Step, "lang" | "code">): string[] {
  if (step.lang === "sql") return [];
  const code = bare(step.code, step.lang), out = new Set<string>();
  const patterns = step.lang === "r" ? [/(?:^|;)[ \t]*([A-Za-z.][\w.]*)[ \t]*(?:<-|=(?!=))/gm] : [/^([A-Za-z_]\w*)[ \t]*(?::[^=\n]+)?=(?!=)/gm, /^(?:def|class)[ \t]+(\w+)/gm, /(?:^|;)[ \t]*([A-Za-z_]\w*)[ \t]*,[ \t]*[A-Za-z_]\w*[ \t]*=(?!=)/gm, /^[A-Za-z_]\w*[ \t]*,[ \t]*([A-Za-z_]\w*)[ \t]*=(?!=)/gm];
  let depth = 0;
  // Only what is outside brackets: `x = 1` inside a call is an argument, and inside braces it is local.
  const top = [...code].filter((c) => { if (")]}".includes(c)) depth--; const out = depth <= 0; if ("([{".includes(c)) depth++; return out; }).join("");
  for (const p of patterns) for (const m of top.matchAll(p)) out.add(m[1]);
  return [...out];
}

/** Does the code use this name before giving it a value of its own? Columns (d$x, d.x) and argument names (x =) don't count. */
export function reads(step: Pick<Step, "lang" | "code">, name: string): boolean {
  const code = bare(step.code, step.lang);
  for (const m of code.matchAll(new RegExp(`(?<![\\w.$@])${escape(name)}(?![\\w])`, "g"))) {
    const before = code.slice(code.lastIndexOf("\n", m.index - 1) + 1, m.index), after = code.slice(m.index + name.length);
    if (step.lang === "r" && /^\./.test(after)) continue; // fit.robust is another name in R
    if (!/^[ \t]*(?:<-|=(?!=))/.test(after)) return true;
    if (before.trim() && !before.trimEnd().endsWith(";")) continue; // an argument
    // It is set here. It was read first only if its own right-hand side mentions it: d <- subset(d, …)
    const line = after.split("\n")[0].replace(/^[ \t]*(?:<-|=)/, "");
    return new RegExp(`(?<![\\w.$@])${escape(name)}(?![\\w.])(?![ \\t]*=(?!=))`).test(line) || (step.lang === "python" && new RegExp(`(?<![\\w.])${escape(name)}\\.`).test(line));
  }
  return false;
}

export function stepMap(order: Step[], files: string[], databases: string[]): StepMap {
  const links: Link[] = [], used = new Map<string, "file" | "database">();
  const link = (from: string, to: string, name: string) => {
    const l = links.find((x) => x.from === from && x.to === to);
    if (l) { if (!l.names.includes(name)) l.names.push(name); } else links.push({ from, to, names: [name] });
  };
  const tableBy = new Map<string, string>(), variableBy = new Map<string, string>(); // name -> the last step above that made it
  for (const s of order) {
    if (s.status === "skipped" || s.status === "proposed") continue;
    const code = s.code.replace(/''|\\'/g, "'"); // a quote inside a file's name, as SQL or R and Python write it
    for (const f of files) if (new RegExp(`(?<![\\w-])${escape(f)}(?![\\w])`).test(code)) { used.set(f, "file"); link(f, s.id, f); }
    if (s.lang === "sql") for (const d of databases) if (new RegExp(`(?<![\\w.])"?${escape(d)}"?\\.`).test(s.code)) { used.set(d, "database"); link(d, s.id, d); }
    const tables = new Set([...tableBy.keys()].filter((t) => s.lang === "sql" ? new RegExp(`(?<![\\w.])"?${escape(t)}"?(?![\\w])`, "i").test(bare(s.code, "sql")) : reads(s, t)));
    for (const t of tables) link(tableBy.get(t)!, s.id, t);
    const own = s.lang === "sql" ? "" : `${s.lang}:`;
    if (own) for (const [key, by] of variableBy) { const v = key.slice(own.length); if (key.startsWith(own) && !tables.has(v) && reads(s, v)) link(by, s.id, v); }
    const made = new Set(s.made.map((t) => t.name));
    for (const t of made) { tableBy.set(t, s.id); variableBy.delete(`r:${t}`); variableBy.delete(`python:${t}`); }
    if (own) for (const v of sets(s)) if (!made.has(v) && !tableBy.has(v)) variableBy.set(own + v, s.id);
  }
  return { sources: [...used].map(([name, kind]) => ({ name, kind })), links };
}

/** Everything a step or source rests on (`up`), or everything that rests on it (`down`). */
export function reach(map: StepMap, id: string, way: "up" | "down"): Set<string> {
  const out = new Set<string>(), todo = [id];
  while (todo.length) {
    const at = todo.pop()!;
    for (const l of map.links) {
      const next = way === "up" ? (l.to === at ? l.from : null) : l.from === at ? l.to : null;
      if (next && !out.has(next) && next !== id) { out.add(next); todo.push(next); }
    }
  }
  return out;
}

/** One vertical line per step or source that something below reads, from its row to its last reader's, in as few lanes as fit. */
export type Lane = { from: string; lane: number; top: number; bottom: number; stops: number[] };
export function lanes(map: StepMap, rows: string[]): { lanes: Lane[]; width: number } {
  const at = new Map(rows.map((r, i) => [r, i])), out: Lane[] = [];
  for (const from of rows) {
    const stops = map.links.filter((l) => l.from === from).map((l) => at.get(l.to)!).filter((x) => x > at.get(from)!).sort((a, b) => a - b);
    if (!stops.length) continue;
    const top = at.get(from)!, bottom = stops.at(-1)!;
    let lane = 0;
    while (out.some((o) => o.lane === lane && top < o.bottom && o.top < bottom)) lane++;
    out.push({ from, lane, top, bottom, stops });
  }
  return { lanes: out, width: 1 + Math.max(-1, ...out.map((o) => o.lane)) };
}
