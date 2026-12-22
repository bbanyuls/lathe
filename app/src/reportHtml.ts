// The thread as something to hand to someone: your notes, the answers, figures and result tables, with the
// code only if you ask for it. One self-contained HTML page: the preview, the web page and the PDF are the same.
import { response } from "./MathView";
import { target, type Names } from "./links";
import { paint } from "./paint";
import { nonZero, printed, results } from "./cells";
import { coefRows, factTexts } from "./stats";
import { STARS, estimates } from "./estimates";
import { checks, ranking } from "./modelChecks";
import { pieces } from "./article";
import type { ArticlePart, Block, Grid, Model, PlotTheme, State, Stats, Step } from "./types";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const COLS = 10; // more than this doesn't fit a page
const LANG = { r: "R", python: "Python", sql: "SQL" };
const LABEL: Record<string, string> = { r2: "R²", adj_r2: "Adj. R²", accuracy: "Accuracy", f1: "F1", auc: "AUC", rmse: "RMSE", mae: "MAE", aic: "AIC", bic: "BIC" };
const ORDER = Object.keys(LABEL);

export const keptSteps = (s: State): Step[] => s.items.flatMap((i) => (i.kind === "step" && s.steps[i.id].kept && s.steps[i.id].status === "done" ? [s.steps[i.id]] : []));
/** The result tables a report prints. */
export const reportTables = (s: State) => [...new Set(keptSteps(s).flatMap((x) => results(x).map((t) => t.name)))];

const numeric = (v: string) => v !== "" && !Number.isNaN(Number(v));
function cells(all: { header: string[]; rows: string[][] }) {
  const g = { header: all.header.slice(0, COLS), rows: all.rows }, more = all.header.length - g.header.length;
  const num = g.header.map((_, j) => g.rows.some((r) => numeric(r[j] ?? "")) && g.rows.every((r) => !r[j] || r[j] === "NA" || numeric(r[j])));
  const need = (v: string) => { const n = Math.abs(Number(v)); return !numeric(v) || Number.isInteger(n) || n >= 1000 ? 0 : Math.min(/e/i.test(v) ? 9 : v.split(".")[1]?.length ?? 0, Math.max(0, 3 - Math.floor(Math.log10(n || 1)))); }; // never more digits than the data has
  const dec = g.header.map((_, j) => (num[j] ? Math.min(4, Math.max(0, ...g.rows.map((r) => need(r[j] ?? "")))) : 0));
  const years = g.header.map((_, j) => num[j] && g.rows.every((r) => /^(1[5-9]|20)\d\d$/.test(r[j] ?? "")));
  const show = (v: string | undefined, j: number) => !v || v === "NA" ? "–" : !num[j] ? esc(v) : years[j] ? v : nonZero(Number(v), Number(v).toLocaleString("en-US", { minimumFractionDigits: dec[j], maximumFractionDigits: dec[j] }));
  return `<table><thead><tr>${g.header.map((h, j) => `<th${num[j] ? ' class="n"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${g.rows.map((r) => `<tr>${g.header.map((_, j) => `<td${num[j] ? ' class="n"' : ""}>${show(r[j], j)}</td>`).join("")}</tr>`).join("")}</tbody></table>${more > 0 ? `<p class="fine">The first ${COLS} of ${all.header.length} columns.</p>` : ""}`;
}

/** A fitted model or a test: what it is, its estimates, and the facts on one line. */
function statsHtml(s: Stats) {
  const t = coefRows(s), facts = factTexts(s).map(([k, v]) => `${esc(k)}${/^[<]/.test(v) ? " " : " = "}${esc(v)}`).join(", ");
  return `<p class="res"><b>${esc(s.title)}</b>${s.about ? ` <code>${esc(s.about)}</code>` : ""}</p>`
    + (t ? `<div class="t"><table><thead><tr>${t.header.map((h, j) => `<th${j ? ' class="n"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c, j) => `<td${j ? ' class="n"' : ""}>${j ? esc(c) : `<code>${esc(c)}</code>`}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : "")
    + `<p class="fine">${facts}.${s.note ? ` ${esc(s.note)}.` : ""}</p>`;
}

function modelTable(models: Model[]) {
  const keys = [...new Set(models.flatMap((m) => Object.keys(m.metrics)))].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99)).slice(0, 6);
  const { best } = ranking(models);
  const show = (v: number | undefined) => v == null ? "–" : Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en-US") : Number(v.toPrecision(3)).toString();
  const bad = models.flatMap((m) => checks(m).filter((c) => !c.ok).map((c) => `${esc(m.name)}: ${esc(c.title)}`));
  return `<table><thead><tr><th>Model</th>${keys.map((k) => `<th class="n">${LABEL[k] ?? esc(k)}</th>`).join("")}<th class="n">n</th></tr></thead><tbody>${models.map((m) => `<tr><td>${esc(m.name)}</td>${keys.map((k) => `<td class="n">${m.metrics[k] != null && m.metrics[k] === best[k] ? `<b>${show(m.metrics[k])}</b>` : show(m.metrics[k])}</td>`).join("")}<td class="n">${m.n?.toLocaleString("en-US") ?? "–"}</td></tr>`).join("")}</tbody></table>`
    + (bad.length ? `<p class="fine">To check: ${bad.join("; ")}.</p>` : "");
}

/** Two or more models read best side by side: terms down, models across, the standard error under each estimate. */
function estimatesHtml(models: Model[]) {
  const e = estimates(models);
  if (!e) return "";
  const row = (head: string, cells: string[], cls = "") => `<tr${cls ? ` class="${cls}"` : ""}><td>${head}</td>${cells.map((c) => `<td class="n">${c}</td>`).join("")}</tr>`;
  const FOOT = { n: "n", r2: LABEL.r2, adj_r2: LABEL.adj_r2, aic: LABEL.aic, bic: LABEL.bic, errors: "Errors" };
  return `<h3>Estimates</h3><div class="t"><table class="est"><thead><tr><th></th>${e.models.map((m) => `<th class="n">${esc(m.name)}${e.outcomes ? `<br><small>${esc(m.target)}</small>` : ""}</th>`).join("")}</tr></thead><tbody>`
    + e.rows.map((r) => row(`<code>${esc(r.term)}</code>`, r.cells.map((c) => (c ? `${c.est}<sup>${c.stars}</sup><br><small>${e.hasSe ? `(${c.se})` : `[${c.ci}]`}</small>` : "")))).join("")
    + e.foot.map((f, i) => row(FOOT[f.key], f.cells, i ? "" : "foot")).join("")
    + `</tbody></table></div><p class="fine">${e.hasSe ? "Standard errors in parentheses" : "95% intervals in brackets"}. ${esc(STARS)}.</p>`;
}

export type ReportOptions = { title: string; names: Names; samples: Record<string, Grid>; code: boolean; colors: PlotTheme; dark: boolean; image: (plot: string) => string };

export function reportHtml(s: State, o: ReportOptions): string {
  const kept = keptSteps(s), keep = new Set(kept.map((x) => x.id));
  const text = (md: string) => response(md, null, o.names).html.replace(/<button type="button" class="wl" data-link="([^"]*)">([\s\S]*?)<\/button>/g, (_, raw, label) => {
    const t = target(raw.replace(/&quot;/g, '"').replace(/&amp;/g, "&"), o.names);
    return t?.kind === "step" && keep.has(t.id) ? `<a href="#step-${t.n}">${label}</a>` : label;
  });
  let fig = 0, tab = 0;
  const body = s.items.map((i, at) => {
    if (i.kind === "you") return i.text.trim() === "/paper" ? "" : `<p class="q">${esc(i.text)}</p>`;
    if (i.kind === "say" || i.kind === "note") return `<div class="text" data-item="${at}">${text(i.text)}</div>`;
    if (i.kind !== "step" || !keep.has(i.id)) return "";
    const x = s.steps[i.id], out: string[] = [];
    if (o.code) out.push(`<h4>${esc(x.title)}</h4><pre class="code">${paint(x.code.trim(), x.lang)}</pre>`);
    for (const p of x.plots) out.push(`<figure><img src="${esc(o.image(p))}" alt="${esc(x.title)}"><figcaption><b>Figure ${++fig}.</b> ${esc(x.title)}${x.plots.length > 1 ? ` (${x.plots.indexOf(p) + 1} of ${x.plots.length})` : ""}</figcaption></figure>`);
    const tables = results(x);
    for (const t of tables) { const g = o.samples[t.name]; if (g && "rows" in g) out.push(`<figure class="t"><figcaption><b>Table ${++tab}.</b> ${esc(x.title)}${tables.length > 1 ? ` (<code>${esc(t.name)}</code>)` : ""}</figcaption>${cells(g)}</figure>`); }
    const shown = printed(x, o.code);
    if (shown.length && !o.code) out.push(`<h4>${esc(x.title)}</h4>`);
    for (const b of shown) out.push(b.kind === "stats" ? statsHtml(b.stats) : b.kind === "table" ? cells(b.table) : `<pre class="out">${esc(b.text)}</pre>`);
    return `<section id="step-${x.n}" data-step="${x.id}">${out.join("")}</section>`;
  }).join("\n");
  const models = kept.flatMap((x) => x.models ?? []);
  const c = o.colors, v = (l: "r" | "python") => s.kernels[l].version;
  const langs = [...new Set(kept.map((x) => LANG[x.lang]))].join(", ");
  const used = [kept.some((x) => x.lang === "r") && v("r") && `R ${v("r")}`, kept.some((x) => x.lang !== "r") && v("python") && `Python ${v("python")}`].filter(Boolean).join(" and ");
  const checked = s.check.status === "same" ? " Rerun from scratch with the same tables." : "";
  return page(o.title, c, o.dark, `<h1>${esc(o.title)}</h1><p class="meta">${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>
${body}
${models.length ? `<section data-models><h2>Models</h2>${modelTable(models)}${estimatesHtml(models)}</section>` : ""}
${kept.length ? `<footer class="fine">${kept.length} ${kept.length === 1 ? "step" : "steps"} in ${langs}${used ? `, run with ${used}` : ""}.${checked}</footer>` : ""}`);
}

/** The page every document that leaves Lathe is set on. */
function page(title: string, c: PlotTheme, dark: boolean, body: string) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: file:; style-src 'unsafe-inline'">
<title>${esc(title)}</title><style>
:root { color-scheme: ${dark ? "dark" : "light"}; }
html { background: ${c.bg}; scrollbar-width: thin; scrollbar-color: ${c.line} transparent; }
body { margin: 0; background: ${c.bg}; color: ${c.fg}; font: 16px/1.65 -apple-system, "Segoe UI", system-ui, sans-serif; }
main { max-width: 700px; margin: 0 auto; padding: 40px 28px 64px; }
h1 { font-size: 1.9em; line-height: 1.2; letter-spacing: -.02em; margin: 0 0 6px; text-wrap: balance; }
h2, h3, h4 { line-height: 1.3; margin: 1.7em 0 .5em; } h2 { font-size: 1.4em; } h3 { font-size: 1.15em; } h4 { font-size: 1em; }
p { margin: .7em 0; } .meta, .fine, figcaption { color: ${c.fg2}; font-size: .86em; } .meta { margin: 0 0 2em; }
.q { font-size: 1.12em; color: ${c.fg2}; margin: 1.6em 0 .6em; } a { color: inherit; text-underline-offset: 3px; }
section { scroll-margin: 20px; } figure { margin: 1.6em 0; break-inside: avoid; } img { display: block; max-width: 100%; margin: 0 auto .5em; }
.t { overflow-x: auto; } table { border-collapse: collapse; max-width: 100%; font-size: .9em; margin: .5em 0 1em; font-variant-numeric: tabular-nums; }
th { text-align: left; font-weight: 600; border-top: 1.5px solid ${c.fg}; border-bottom: 1px solid ${c.fg2}; padding: 6px 20px 6px 0; } td { padding: 5px 20px 5px 0; border-bottom: 1px solid ${c.grid}; } tbody tr:last-child td { border-bottom: 1.5px solid ${c.fg}; } .n { text-align: right; } tr > :last-child { padding-right: 0; }
.est th { vertical-align: bottom; } .est small { font-weight: 400; } .est td { border: 0; vertical-align: top; padding-top: 4px; line-height: 1.35; } .est small { color: ${c.fg2}; } .est sup { display: inline-block; width: 0; line-height: 0; } .est .foot td { border-top: 1px solid ${c.fg2}; padding-top: 7px; } .est .n { padding-right: 16px; }
pre { font: 13px/1.6 ui-monospace, Menlo, Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; margin: .6em 0 1.2em; } .code { border-left: 2px solid ${c.line}; padding-left: 14px; } .code i { font-style: normal; } .code .cm { color: ${c.fg2}; }
.out { color: ${c.fg2}; overflow-x: auto; white-space: pre; } code { font: .9em ui-monospace, Menlo, Consolas, monospace; } blockquote { margin: 1em 0; padding-left: 14px; border-left: 2px solid ${c.line}; color: ${c.fg2}; }
.formula-link.wide { display: block; text-align: center; margin: 1em 0; overflow-x: auto; } footer { margin-top: 3em; padding-top: 1em; border-top: 1px solid ${c.line}; }
@media print { body { font-size: 11pt; } main { max-width: none; padding: 0; } h2, h3, h4 { break-after: avoid; } }
</style></head><body><main>
${body}
</main></body></html>`;
}

/** A table, model or test a step printed. */
export const blockHtml = (b: Exclude<Block, { kind: "text" }>) => (b.kind === "stats" ? statsHtml(b.stats) : cells(b.table) + (b.table.rows.length < b.table.total ? `<p class="fine">The first ${b.table.rows.length} of ${b.table.total.toLocaleString("en-US")} rows.</p>` : ""));

/** The article as one page: the same look as a report. */
export function articleHtml(text: string, parts: Map<string, ArticlePart>, o: { title: string; colors: PlotTheme; image: (p: ArticlePart) => string }): string {
  let fig = 0, tab = 0;
  const body = pieces(text.replace(/^#\s+.+$/m, "")).map((p) => {
    if ("md" in p) return `<div class="text">${response(p.md, null).html}</div>`;
    const x = parts.get(p.ref)!, caption = `<figcaption><b>${x.file ? `Figure ${++fig}` : `Table ${++tab}`}.</b> ${esc(p.caption)}</figcaption>`;
    return x.file ? `<figure><img src="${esc(o.image(x))}" alt="${esc(p.caption)}">${caption}</figure>` : `<figure class="t">${caption}${blockHtml(x.block!)}</figure>`;
  }).join("\n");
  return page(o.title, o.colors, false, `<h1>${esc(o.title)}</h1><p class="meta">${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>\n${body}`);
}
