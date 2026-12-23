// Turns a thread into a LaTeX paper draft: the questions and the AI's notes become the text,
// small result tables become booktabs tables, plots become figures, logged models become one
// comparison table, and the code of every kept step goes to an appendix so the paper can be checked.
import { spawn, execFileSync } from "node:child_process";
import { pieces } from "../src/article.js";
import type { Block, Grid, Item, Model, State, Stats, Step, View } from "../src/types.js";
import { checks, ranking } from "../src/modelChecks.js";
import { nonZero, printed, results, SMALL } from "../src/cells.js";
import { coefRows, factTexts } from "../src/stats.js";
import { estimates, type Below } from "../src/estimates.js";
import { relink, type Names } from "../src/links.js";

export type PaperInput = {
  title: string;
  state: Omit<State, "workspace">;
  kept: Step[];
  samples: Record<string, Grid>; // first rows of the small tables the kept steps made
  figures: Record<string, string>; // plot file -> path relative to the .tex file
  date: string;
  names: Names; // what [[links]] can point at
};

const ROWS = 12, COLS = 7;

const esc = (s: string) => s
  .replace(/\\/g, "\u0000").replace(/([&%$#_{}])/g, "\\$1")
  .replace(/~/g, "\\textasciitilde{}").replace(/\^/g, "\\textasciicircum{}").replace(/\u0000/g, "\\textbackslash{}");

// Treat chat as text. Only a small vocabulary of math tokens can become TeX commands.
const symbols = new Set(("frac sqrt sum prod int lim left right cdot times div pm partial log ln exp sin cos tan hat bar overline tilde " +
  "alpha beta gamma delta epsilon varepsilon theta lambda mu pi rho sigma tau phi varphi omega Delta Sigma Omega " +
  "le leq ge geq approx neq in infty to sim propto equiv mid mathrm mathbf mathit text max min ldots cdots").split(" "));

function safeMath(value: string) {
  if (value.length > 1200 || value.includes("^^") || /[^a-zA-Z0-9\\{}()[\] _^+*/=.,:;|<>'!-]/.test(value)) return false;
  if (value.replace(/\\([a-zA-Z]+)/g, (match, name) => symbols.has(name) ? "" : match).includes("\\")) return false;
  let depth = 0;
  for (const c of value) {
    if (c === "{" && ++depth > 32) return false;
    if (c === "}" && --depth < 0) return false;
  }
  return depth === 0;
}

/** The little markdown the AI writes: paragraphs, bullet lists, **bold**, *italic*, `code`, # headings. */
export function mdToTex(md: string, article = false): string {
  const out: string[] = [];
  let list = false;
  const plain = (s: string) => esc(s)
    .replace(/`([^`]+)`/g, "\\texttt{$1}")
    .replace(/\*\*([^*]+)\*\*/g, "\\textbf{$1}")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1\\emph{$2}");
  const inline = (s: string) => {
    const math: string[] = [];
    const marked = s.replaceAll("\uE000", "").replace(/`[^`]+`|\$\$(.+?)\$\$|(?<!\\)\$(?!\s)([^$]+?)(?<!\s)\$(?!\d)/g,
      (match, display, single) => {
        if (match.startsWith("`")) return match;
        const body = display ?? single;
        if (!article && !safeMath(body)) return match; // in the article the math is yours
        const index = math.push(display ? `\\[${body}\\]` : `\\(${body}\\)`) - 1;
        return "\uE000" + index + "\uE000";
      });
    return plain(marked).replace(/\uE000(\d+)\uE000/g, (_, n) => math[Number(n)]);
  };
  const lines = md.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    if (/^\s*(```|~~~)/.test(line) || /^\s*\|.*\|$/.test(line) || line.startsWith(">")) {
      if (list) { out.push("\\end{itemize}"); list = false; }
      const block: string[] = [];
      if (line.startsWith(">")) {
        for (; i < lines.length && lines[i].startsWith(">"); i++) block.push(inline(lines[i].replace(/^>\s?/, "")));
        out.push("\\begin{quote}", ...block, "\\end{quote}"); i--; continue;
      }
      if (/^\s*\|/.test(line)) {
        for (; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) if (!/^\s*\|?\s*:?-{2,}/.test(lines[i])) block.push(lines[i]);
        i--;
        const rows = block.map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim())));
        const width = Math.max(...rows.map((r) => r.length));
        const [head, ...body] = rows.map((r) => [...r, ...Array(width - r.length).fill("")].join(" & ") + " \\\\");
        out.push("\\begin{center}", `\\begin{tabular}{${"l".repeat(width)}}`, "\\toprule", head, "\\midrule", ...body, "\\bottomrule", "\\end{tabular}", "\\end{center}"); continue;
      }
      for (i++; i < lines.length && !/^\s*(```|~~~)/.test(lines[i]); i++) block.push(lines[i].replace(/\\end\{Verbatim\}/g, "\\end {Verbatim}"));
      out.push("\\begin{Verbatim}", ...block, "\\end{Verbatim}"); continue;
    }
    const item = /^\s*(?:[-*]|\d+\.)\s+(.*)$/.exec(line);
    if (item) { if (!list) { out.push("\\begin{itemize}"); list = true; } out.push(`  \\item ${inline(item[1])}`); continue; }
    if (list) { out.push("\\end{itemize}"); list = false; }
    const head = /^#{1,6}\s+(.*)$/.exec(line);
    if (head) { out.push(`\\${article ? ["section", "section", "subsection", "subsubsection"][/^#+/.exec(line)![0].length - 1] ?? "paragraph" : "paragraph"}{${inline(head[1])}}`); continue; }
    out.push(inline(line));
  }
  if (list) out.push("\\end{itemize}");
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const isNum = (v: string) => v !== "" && v !== "NA" && !Number.isNaN(Number(v));
const fmtNum = (v: string) => {
  const n = Number(v);
  if (Number.isInteger(n)) return Math.abs(n) >= 10000 ? n.toLocaleString("en-US") : String(n);
  return Math.abs(n) >= 1000 ? n.toFixed(1) : Number(n.toPrecision(4)).toString();
};

/** A fitted model or a test a step printed: a table of its estimates, or one line for a test. */
function statsTex(s: Stats, name: string, caption?: string): string {
  const t = coefRows(s), less = (x: string) => esc(x).replace(/^<\s*/, "$<$ "), minus = (x: string) => less(x).replace(/(^| )-(?=[\d.])/g, "$1$-$");
  const facts = factTexts(s).map(([k, v]) => `${esc(k).replace(/²/g, "$^2$")} ${v.startsWith("<") ? "" : "= "}${minus(v)}`).join(", ") + "." + (s.note ? ` ${esc(s.note)}.` : "");
  const what = `${esc(s.title)}${s.about ? `, \\texttt{${esc(s.about)}}` : ""}`;
  if (!t) return `${what}: ${facts}`;
  return ["\\begin{table}[htbp]", "\\centering\\small", `\\caption{${caption || what}}`, `\\label{tab:${name.replace(/[^A-Za-z0-9]/g, "")}}`, "\\begin{tabular}{lrrrrr}", "\\toprule",
    t.header.map((h) => esc(h)).join(" & ") + " \\\\", "\\midrule",
    ...t.rows.map((r) => r.map((c, j) => (j ? minus(c) : `\\texttt{${esc(c)}}`)).join(" & ") + " \\\\"),
    "\\bottomrule", "\\end{tabular}", `\\par\\smallskip\\footnotesize ${facts}`, "\\end{table}"].join("\n");
}

/** caption is LaTeX already. */
export function table(name: string, g: Grid | View, rows: number, caption: string): string {
  if ("error" in g) return "";
  const cols = g.header.slice(0, COLS);
  const body = g.rows.slice(0, ROWS);
  const numeric = cols.map((_, j) => body.length > 0 && body.every((r) => r[j] === undefined || r[j] === "" || isNum(r[j])));
  // One number of decimals per column, so the digits line up: what 4 significant digits need, at most 3.
  const need = (v: string | undefined) => {
    if (!isNum(v ?? "")) return 0;
    const n = Math.abs(Number(v));
    const has = /e/i.test(v!) ? 9 : v!.split(".")[1]?.length ?? 0; // never more digits than the data has
    return Number.isInteger(n) || n >= 1000 ? 0 : Math.min(has, Math.max(0, 3 - Math.floor(Math.log10(n || 1))));
  };
  const dec = cols.map((_, j) => (numeric[j] ? Math.min(3, Math.max(0, ...body.map((r) => need(r[j])))) : 0));
  const cell = (v: string | undefined, j: number) => (v === undefined || v === "" || v === "NA" ? "--" : numeric[j] ? (dec[j] ? nonZero(Number(v), Number(v).toFixed(dec[j])) : fmtNum(v)) : esc(v));
  const more = [rows > body.length ? `${rows - body.length} more rows` : "", g.header.length > COLS ? `${g.header.length - COLS} more columns` : ""].filter(Boolean).join(", ");
  return [
    "\\begin{table}[htbp]", "\\centering\\small",
    `\\caption{${caption}}`, `\\label{tab:${name.replace(/[^A-Za-z0-9]/g, "")}}`,
    `\\begin{tabular}{${numeric.map((n) => (n ? "r" : "l")).join("")}}`, "\\toprule",
    cols.map((c) => `\\texttt{${esc(c)}}`).join(" & ") + " \\\\", "\\midrule",
    ...body.map((r) => cols.map((_, j) => cell(r[j], j)).join(" & ") + " \\\\"),
    "\\bottomrule", "\\end{tabular}",
    more ? `\\par\\smallskip\\footnotesize\\textit{Showing the first rows; ${more}.}` : "",
    "\\end{table}", "",
  ].filter((l) => l !== "").join("\n");
}

const ORDER = ["r2", "adj_r2", "accuracy", "f1", "auc", "rmse", "mae", "aic", "bic"];
const LABEL: Record<string, string> = { r2: "$R^2$", adj_r2: "Adj. $R^2$", accuracy: "Accuracy", f1: "F1", auc: "AUC", rmse: "RMSE", mae: "MAE", aic: "AIC", bic: "BIC" };

export function modelsTable(models: Model[]): string {
  const keys = [...new Set(models.flatMap((m) => Object.keys(m.metrics)))].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99)).slice(0, 5);
  const { best, why } = ranking(models);
  const f = (k: string, v: number | undefined) => {
    if (v == null) return "--";
    const s = ["r2", "adj_r2", "accuracy", "f1", "auc"].includes(k) ? v.toFixed(3) : Number(v.toPrecision(3)).toString();
    return v === best[k] ? `\\textbf{${s}}` : s;
  };
  const target = models[0].target && models.every((m) => m.target === models[0].target) ? ` predicting \\texttt{${esc(models[0].target)}}` : "";
  return [
    "\\begin{table}[htbp]", "\\centering\\small",
    `\\caption{Models compared${target}.${Object.keys(best).length ? " The best value in each column is in bold." : why ? ` Best values are not marked because ${why}.` : ""}}`, "\\label{tab:models}",
    `\\begin{tabular}{ll${"r".repeat(keys.length)}r}`, "\\toprule",
    ["Model", "Method", ...keys.map((k) => LABEL[k] ?? esc(k)), "$n$"].join(" & ") + " \\\\", "\\midrule",
    ...models.map((m) => [esc(m.name), esc(String(m.params.model ?? m.task ?? "")), ...keys.map((k) => f(k, m.metrics[k])), m.n != null ? m.n.toLocaleString("en-US") : "--"].join(" & ") + " \\\\"),
    "\\bottomrule", "\\end{tabular}", "\\end{table}", "",
  ].join("\n");
}

const WIDE = 5; // models side by side on a portrait page

/** Models as columns, terms as rows, the standard error or 95% interval under each estimate. More than five models take several tables. */
export function estimatesTable(models: Model[], below: Below = "se"): string {
  const e = estimates(models);
  if (!e) return "";
  const FOOT = { n: "$n$", r2: "$R^2$", adj_r2: "Adj. $R^2$", aic: "AIC", bic: "BIC", errors: "Errors" };
  const figure = (t: string) => t.replace(/e([+-]?\d+)/g, (_, p) => `$\\times10^{${Number(p)}}$`).replace(/-(?!\d*\}\$)/g, "$-$"), show = below === "se" && e.hasSe ? "se" : "ci", out: string[] = [];
  for (let from = 0; from < e.models.length; from += WIDE) {
    const at = e.models.map((_, i) => i).slice(from, from + WIDE), row = (head: string, cells: string[]) => [head, ...cells].join(" & ") + " \\\\";
    const rows = e.rows.filter((r) => at.some((i) => r.cells[i]));
    const target = !e.outcomes && e.models[0].target ? ` Outcome: \\texttt{${esc(e.models[0].target)}}.` : "";
    out.push(
      "\\begin{table}[htbp]", "\\centering\\small",
      `\\caption{Estimates${e.models.length > 1 ? " side by side" : ` for ${esc(e.models[0].name)}`}, with ${show === "se" ? "standard errors" : "95\\% confidence intervals"} in ${show === "se" ? "parentheses" : "brackets"}.${target}}`, `\\label{tab:estimates${from ? `-${from / WIDE + 1}` : ""}}`,
      `\\begin{tabular}{l${"c".repeat(at.length)}}`, "\\toprule",
      row("", at.map((i) => esc(e.models[i].name))), ...(e.outcomes ? [row("Outcome", at.map((i) => `\\texttt{${esc(e.models[i].target)}}`))] : []), "\\midrule",
      ...rows.flatMap((r) => [
        row(r.term === "Intercept" ? r.term : `\\texttt{${esc(r.term)}}`, at.map((i) => { const c = r.cells[i]; return c ? figure(c.est) + (c.stars ? `$^{${c.stars}}$` : "") : ""; })),
        row("", at.map((i) => { const c = r.cells[i]; return !c ? "" : show === "se" ? `(${figure(c.se!)})` : `[${figure(c.ci)}]`; })) + "[2pt]"]),
      "\\midrule", ...e.foot.map((f) => row(FOOT[f.key], at.map((i) => figure(f.cells[i])))),
      "\\bottomrule", "\\end{tabular}",
      "\\par\\smallskip\\footnotesize $^{*}\\,p<0.05$, $^{**}\\,p<0.01$, $^{***}\\,p<0.001$.", "\\end{table}", "");
  }
  return out.join("\n");
}

/** Every model's estimates (side by side when there are several), and what each one's residual checks found. */
function modelDetails(models: Model[]): string {
  const g3 = (v: number | null | undefined) => (v == null ? "--" : Math.abs(v) !== 0 && (Math.abs(v) < 0.001 || Math.abs(v) >= 1e5) ? v.toExponential(2) : Number(v.toPrecision(3)).toString());
  const pv = (p: number | null | undefined) => (p == null ? "--" : p < 0.001 ? "$<0.001$" : p.toFixed(3));
  const several = models.filter((m) => m.coefs?.length).length > 1, out: string[] = several ? [estimatesTable(models)] : [];
  models.forEach((m, i) => {
    const cs = (m.coefs ?? []).filter((c) => c.est != null);
    if (cs.length && !several) out.push(
      "\\begin{table}[htbp]", "\\centering\\small",
      `\\caption{Estimates for ${esc(m.name)}, with 95\\% confidence intervals.}`, `\\label{tab:coef-${i + 1}}`,
      "\\begin{tabular}{lrrr}", "\\toprule", "Term & Estimate & 95\\% interval & $p$ \\\\", "\\midrule",
      ...cs.map((c) => `\\texttt{${esc(c.term)}} & ${g3(c.est)} & [${g3(c.lo)}, ${g3(c.hi)}] & ${pv(c.p)} \\\\`),
      "\\bottomrule", "\\end{tabular}", "\\end{table}", "");
    const ck = checks(m);
    if (ck.length) {
      const bad = ck.filter((c) => !c.ok);
      out.push(bad.length
        ? `\\paragraph{Checks of ${esc(m.name)}.} ${bad.map((c) => `${esc(c.title)}: ${esc(c.detail)}`).join(" ")}`
        : `\\paragraph{Checks of ${esc(m.name)}.} ${esc(ck[0].detail)}`, "");
    }
  });
  return out.join("\n");
}

const LANG = { r: "R", python: "Python", sql: "SQL" } as const;

export function toLatex(p: PaperInput): string {
  const { state, kept, samples, figures, names } = p;
  const keep = new Set(kept.map((s) => s.id));
  const langs = [...new Set(kept.map((s) => LANG[s.lang]))];
  const questions = state.items.filter((i): i is Extract<Item, { kind: "you" }> => i.kind === "you").map((i) => i.text.trim());
  const used = new Set(kept.flatMap((s) => s.code.match(/[\w.-]+\.(csv|parquet|xlsx?|json|tsv)/gi) ?? []));
  const files = state.project.files.filter((f) => used.has(f.name.split("/").pop() ?? f.name));
  const models = kept.flatMap((s) => s.models ?? []);
  const out: string[] = [];

  out.push(
    "\\documentclass[11pt]{article}",
    "\\usepackage[margin=1in]{geometry}",
    "\\usepackage{booktabs}",
    "\\usepackage{amsmath}",
    "\\usepackage{graphicx}",
    "\\usepackage{float}",
    "\\usepackage{fvextra}",
    "\\usepackage[hidelinks]{hyperref}",
    "\\fvset{breaklines=true, fontsize=\\footnotesize, frame=leftline, framesep=8pt, rulecolor=\\color{black!25}}",
    "\\usepackage{xcolor}",
    "\\setlength{\\parskip}{0.5em}\\setlength{\\parindent}{0pt}",
    "",
    `\\title{${esc(p.title)}}`,
    "\\author{}",
    `\\date{${esc(p.date)}}`,
    "",
    "\\begin{document}",
    "\\maketitle",
    "",
    "\\begin{abstract}",
    `${questions[0] ? `This report asks: \\emph{${esc(questions[0])}} ` : ""}The analysis was done in ${kept.length} step${kept.length === 1 ? "" : "s"} in ${langs.join(", ").replace(/, ([^,]*)$/, " and $1")}${files.length ? `, using ${files.map((f) => `\\texttt{${esc(f.name)}}`).join(", ")}` : ""}.${models.length ? ` ${models.length} model${models.length === 1 ? " was" : "s were"} fitted and compared.` : ""} Every step's code is in Appendix~\\ref{app:code}, so each number here can be traced and rerun.`,
    "\\end{abstract}",
    "",
  );

  if (files.length) {
    out.push("\\section{Data}", "", "\\begin{itemize}");
    for (const f of files) out.push(`  \\item \\texttt{${esc(f.name)}} (${f.size >= 1e6 ? (f.size / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(f.size / 1e3)) + " kB"})`);
    out.push("\\end{itemize}", "");
  }

  out.push("\\section{Analysis}", "");
  let notes: string[] = [], said = 0; // `said`: how many of them, from the first, end with the AI speaking
  // An answer closes the section it is about, before your next question or step opens another.
  const close = () => { if (out.some((l) => l.startsWith("\\subsection"))) out.push(...notes.splice(0, said).flatMap((n) => [n, ""])); said = 0; };
  // Private-use marks carry a link through the escaping, then become a cross-reference.
  const words = (md: string) => mdToTex(relink(md, names, (t, label) => t.kind === "step" && keep.has(t.id) ? `\uE001${t.n}\uE002` : t.kind === "table" ? `\`${label}\`` : label))
    .replace(/\uE001(\d+)\uE002/g, "Section~\\ref{step:$1}");
  let figN = 0;
  for (const item of state.items) {
    // What Lathe wrote about a step goes with that step; anything else leads into the next one.
    if (item.kind === "note" && item.made && !notes.length) { out.push(words(item.text), ""); continue; }
    if (item.kind === "say" || item.kind === "note") { if (item.text.trim()) notes.push(words(item.text)); if (item.kind === "say") said = notes.length; continue; }
    if (item.kind === "you") close();
    if (item.kind === "you" && item.text.trim() !== questions[0]) { notes.push(`\\emph{Question:} ${esc(item.text.trim())}`); continue; }
    if (item.kind !== "step" || !keep.has(item.id)) continue;
    const s = state.steps[item.id];
    if (s.by === "you") close();
    out.push(`\\subsection{${esc(s.title)}}`, `\\label{step:${s.n}}`, "");
    if (notes.length) { out.push(notes.join("\n\n"), ""); notes = []; said = 0; }
    const big = s.made.filter((t) => t.rows > SMALL || t.cols > 12);
    const small = results(s).filter((t) => samples[t.name]);
    const say = [
      `Step ${s.n} (${LANG[s.lang]}, code in Appendix~\\ref{app:code})`,
      big.length ? ` made ${big.map((t) => `\\texttt{${esc(t.name)}} (${t.rows.toLocaleString("en-US")} rows $\\times$ ${t.cols} columns)`).join(", ")}` : "",
      ".",
    ].join("");
    out.push(say, "");
    for (const t of small) out.push(table(t.name, samples[t.name], t.rows, `${esc(s.title)} (\\texttt{${esc(t.name)}})`), "");
    printed(s).forEach((b, i) => out.push(...(b.kind === "stats" ? [statsTex(b.stats, `step-${s.n}-${i}`)] : b.kind === "table" ? [table(`step-${s.n}-${i}`, b.table, b.table.total, esc(s.title))]
      : ["\\begin{Verbatim}", b.text.replace(/\\end\{Verbatim\}/g, "\\end {Verbatim}"), "\\end{Verbatim}"]), ""));
    for (const plot of s.plots) {
      const f = figures[plot];
      if (!f) continue;
      figN++;
      out.push("\\begin{figure}[htbp]", "\\centering", `\\includegraphics[width=0.85\\linewidth]{${f}}`, `\\caption{${esc(s.title)}${s.plots.length > 1 ? ` (${s.plots.indexOf(plot) + 1} of ${s.plots.length})` : ""}}`, `\\label{fig:${figN}}`, "\\end{figure}", "");
    }
  }
  if (notes.length) out.push("\\section{Discussion}", "", notes.join("\n\n"), "");

  if (models.length) out.push("\\section{Models}", "", "Table~\\ref{tab:models} compares every model logged in this analysis. Metrics come from each model's test set where one was given, and from the fit otherwise. Each model's residuals were checked for trends, curvature, unequal spread, skew and outliers.", "", modelsTable(models), modelDetails(models));

  const r = state.kernels.r.version, py = state.kernels.python.version;
  const check = state.check.status === "same" ? ` The kept steps were rerun from scratch in fresh R and Python sessions and gave the same tables.` : "";
  out.push(
    "\\section*{Reproducibility}", "",
    `Made with Lathe${kept.some((s) => s.lang === "r") && r ? `, R ${esc(r)}` : ""}${kept.some((s) => s.lang !== "r") && py ? `, Python ${esc(py)}` : ""}.${check}`, "",
    "\\appendix", "\\section{Code}", "\\label{app:code}", "",
  );
  for (const s of kept) out.push(`\\paragraph{Step ${s.n}: ${esc(s.title)}} ${LANG[s.lang]}`, "\\begin{Verbatim}", s.code.trim().replace(/\\end\{Verbatim\}/g, "\\end {Verbatim}"), "\\end{Verbatim}", "");
  out.push("\\end{document}", "");
  return out.join("\n");
}

export type PaperPart = { file: string } | { block: Exclude<Block, { kind: "text" }> };

/** The article: what you wrote, with its figures, tables and models as LaTeX sets them. */
export function articleTex(text: string, title: string, parts: Record<string, PaperPart>): string {
  let n = 0;
  const body = pieces(text.replace(/^#\s+.+$/m, "")).map((p) => {
    if ("md" in p) return mdToTex(p.md.replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => `$$${m.replace(/\s*\n\s*/g, " ").trim()}$$`), true);
    const x = parts[p.ref], caption = mdToTex(p.caption, true);
    if ("file" in x) return ["\\begin{figure}[htbp]", "\\centering", `\\includegraphics[width=.86\\linewidth]{${x.file}}`, ...(caption ? [`\\caption{${caption}}`] : []), "\\end{figure}"].join("\n");
    return x.block.kind === "table" ? table(`t${++n}`, x.block.table, x.block.table.total, caption) : statsTex(x.block.stats, `t${++n}`, caption);
  }).join("\n\n");
  return ["\\documentclass[11pt]{article}", "\\usepackage[margin=1in]{geometry}", "\\usepackage{booktabs}", "\\usepackage{amsmath,amssymb}", "\\usepackage{graphicx}", "\\usepackage{fvextra}", "\\usepackage[hidelinks]{hyperref}",
    "\\setlength{\\parskip}{0.5em}\\setlength{\\parindent}{0pt}", "", `\\title{${mdToTex(title, true)}}`, "\\author{}", "\\date{\\today}", "", "\\begin{document}", "\\maketitle", "", body, "", "\\end{document}", ""].join("\n");
}

/** The first LaTeX engine found on PATH. Tectonic fetches the packages it needs on first use; the others need a TeX distribution. */
export function latexEngine(): { cmd: string; args: (file: string) => string[]; runs: number } | null {
  const has = (c: string) => { try { execFileSync(process.platform === "win32" ? "where" : "which", [c], { stdio: "ignore" }); return true; } catch { return false; } };
  if (has("tectonic")) return { cmd: "tectonic", args: (f) => ["--keep-logs", f], runs: 1 };
  if (has("latexmk")) return { cmd: "latexmk", args: (f) => ["-pdf", "-interaction=nonstopmode", "-halt-on-error", f], runs: 1 };
  if (has("pdflatex")) return { cmd: "pdflatex", args: (f) => ["-interaction=nonstopmode", "-halt-on-error", f], runs: 2 };
  return null;
}

export async function compile(dir: string, file: string, log: (line: string) => void): Promise<{ ok: boolean; error?: string }> {
  const engine = latexEngine();
  if (!engine) return { ok: false, error: "No LaTeX engine found. Install Tectonic (brew install tectonic) or a TeX distribution, then build again." };
  for (let i = 0; i < engine.runs; i++) {
    const tail: string[] = [];
    const code = await new Promise<number>((resolve) => {
      const p = spawn(engine.cmd, engine.args(file), { cwd: dir });
      const take = (b: Buffer) => { for (const l of b.toString().split("\n")) if (l.trim()) { tail.push(l); if (tail.length > 40) tail.shift(); log(l); } };
      p.stdout.on("data", take); p.stderr.on("data", take);
      p.on("error", () => resolve(-1));
      p.on("close", (c) => resolve(c ?? -1));
    });
    if (code !== 0) {
      const err = tail.filter((l) => /^!|error/i.test(l)).slice(-3).join("\n") || tail.slice(-4).join("\n");
      return { ok: false, error: `${engine.cmd} stopped: ${err}` };
    }
  }
  return { ok: true };
}
