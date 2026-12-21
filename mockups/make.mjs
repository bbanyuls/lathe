// Builds the mockup screens as self-contained HTML files. Run: node make.mjs
// The plot uses real results: convergence_clubs.find_clubs on the package's bundled GDP panel (paths.json).
import { readFileSync, writeFileSync } from "node:fs";

const here = new URL(".", import.meta.url).pathname;
const paths = JSON.parse(readFileSync(here + "paths.json", "utf8"));
// One-hue ramp, club 1 (richest) brightest. Checked with the dataviz validator --ordinal on #141518.
const RAMP = ["#dddff9", "#c7c9ec", "#b1b4e0", "#9c9fd4", "#878ac7", "#7475ba", "#6160ad"];

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/* ---------- tiny syntax colouring for the code shown in cards ---------- */
const KW = {
  sql: /\b(SELECT|FROM|WHERE|BETWEEN|AND|ORDER BY|AS|GROUP BY)\b/g,
  r: /\b(library|function|TRUE|FALSE)\b|\|&gt;|&lt;-/g,
  python: /\b(import|from|as|def|return|for|in)\b/g,
};
function paint(code, lang) {
  return code
    .split("\n")
    .map((line) => {
      let s = esc(line);
      const c = lang === "sql" ? s.indexOf("--") : lang === "yaml" ? -1 : s.search(/(^|\s)#/);
      let comment = "";
      if (c >= 0) { comment = `<i class="cm">${s.slice(c)}</i>`; s = s.slice(0, c); }
      s = s.replace(/("[^"]*"|'[^']*'|`[^`]*`)/g, '<i class="st">$1</i>');
      s = s.replace(/(?<![\w#">])(-?\d+(\.\d+)?|1\/3)(?![\w"])/g, '<i class="nu">$1</i>');
      if (KW[lang]) s = s.replace(KW[lang], '<i class="kw">$&</i>');
      s = s.replace(/\b([a-z_][\w.]*)(?=\()/g, '<i class="fn">$1</i>');
      return s + comment;
    })
    .join("\n");
}

/* ---------- the plot: average path of each club ---------- */
function plot(w, h, ramp = RAMP) {
  const m = { l: 40, r: 108, t: 10, b: 26 };
  const ys = paths.years, x0 = ys[0], x1 = ys.at(-1);
  const lo = 0.62, hi = 1.2;
  const X = (y) => m.l + ((y - x0) / (x1 - x0)) * (w - m.l - m.r);
  const Y = (v) => m.t + ((hi - v) / (hi - lo)) * (h - m.t - m.b);
  let s = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="plot">`;
  for (const v of [0.7, 0.8, 0.9, 1.0, 1.1]) {
    s += `<line x1="${m.l}" x2="${w - m.r}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 1 ? "avg" : "grid"}"/>`;
    s += `<text x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end" class="tick">${v.toFixed(1)}</text>`;
  }
  for (const y of [1970, 1980, 1990, 2000]) s += `<text x="${X(y)}" y="${h - 6}" text-anchor="middle" class="tick">${y}</text>`;
  s += `<text x="${w - m.r - 4}" y="${Y(1) - 6}" text-anchor="end" class="tick">average of all 152</text>`;
  const names = Object.keys(paths.clubs);
  names.forEach((k, i) => {
    const pts = paths.clubs[k].map((v, j) => `${X(ys[j]).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
    s += `<polyline points="${pts}" fill="none" stroke="${ramp[i]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  });
  names.forEach((k, i) => {
    const v = paths.clubs[k].at(-1);
    s += `<text x="${w - m.r + 8}" y="${Y(v) + 4}" class="end"><tspan class="endname">Club ${i + 1}</tspan><tspan class="endn"> · ${paths.sizes[k]}</tspan></text>`;
  });
  return s + "</svg>";
}

/* ---------- pieces ---------- */
const LANG = { sql: "SQL", r: "R", python: "Python" };
const tag = (lang) => `<span class="tag ${lang}">${LANG[lang]}</span>`;
const dot = (cls = "") => `<span class="dot ${cls}"></span>`;
const icon = {
  check: `<svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.6l4.6-5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  plus: `<svg width="12" height="12" viewBox="0 0 12 12"><path d="M6 2.5v7M2.5 6h7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`,
  chev: `<svg width="10" height="10" viewBox="0 0 10 10"><path d="m2.5 3.8 2.5 2.5 2.5-2.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  send: `<svg width="14" height="14" viewBox="0 0 14 14"><path d="M7 11.5v-9M3.2 6.2 7 2.5l3.8 3.7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  side: `<svg width="15" height="13" viewBox="0 0 15 13"><rect x=".75" y=".75" width="13.5" height="11.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M5.5 1v11" stroke="currentColor" stroke-width="1.2"/></svg>`,
  sideR: `<svg width="15" height="13" viewBox="0 0 15 13"><rect x=".75" y=".75" width="13.5" height="11.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M9.5 1v11" stroke="currentColor" stroke-width="1.2"/></svg>`,
  table: `<svg width="12" height="12" viewBox="0 0 12 12"><rect x="1" y="1.5" width="10" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M1 4.5h10M4.5 4.5v6" stroke="currentColor" stroke-width="1.1"/></svg>`,
  db: `<svg width="12" height="12" viewBox="0 0 12 12"><ellipse cx="6" cy="2.8" rx="4" ry="1.6" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M2 2.8v6.4c0 .9 1.8 1.6 4 1.6s4-.7 4-1.6V2.8M2 6c0 .9 1.8 1.6 4 1.6S10 6.9 10 6" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>`,
  gear: `<svg width="13" height="13" viewBox="0 0 13 13"><circle cx="6.5" cy="6.5" r="1.9" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M6.5 1.2v1.6M6.5 10.2v1.6M1.2 6.5h1.6M10.2 6.5h1.6M2.8 2.8l1.1 1.1M9.1 9.1l1.1 1.1M2.8 10.2l1.1-1.1M9.1 3.9l1.1-1.1" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>`,
  file: `<svg width="12" height="12" viewBox="0 0 12 12"><path d="M3 1.2h4l2.5 2.5v7.1H3z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><path d="M7 1.2v2.5h2.5" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>`,
};

function card({ lang, title, time, code, result, open = true, uses }) {
  return `<div class="card">
    <div class="card-h">${tag(lang)}<span class="card-t">${title}</span>${uses ? `<span class="uses">uses ${uses}</span>` : ""}<span class="grow"></span><span class="time">${time}</span><span class="ok">${icon.check}</span></div>
    ${open ? `<pre class="code">${paint(code, lang)}</pre>` : ""}
    <div class="result">${result}</div>
  </div>`;
}

const titlebar = (title) => `<div class="titlebar">
  <div class="lights"><span></span><span></span><span></span></div>
  <span class="tb-side">${icon.side}</span>
  <div class="tb-title"><b>growth-panel</b><span class="sep">/</span>${title}</div>
  <span class="tb-side r">${icon.sideR}</span>
</div>`;

const THREADS = [["Do poorer countries catch up?", ""], ["Clean the 2023 survey", "2d"], ["Monthly sales by region", "5d"]];
const sidebar = (active = 0) => `<aside class="side">
  <div class="sec"><span>Threads</span>${icon.plus}</div>
  ${THREADS.map(([t, d], i) => `<div class="item ${i === active ? "on" : ""}">${t}${i === active || !d ? "" : `<span class="meta">${d}</span>`}</div>`).join("")}
  <div class="sec"><span>Data</span>${icon.plus}</div>
  <div class="item">${icon.file}gdp.parquet<span class="meta">152 × 34</span></div>
  <div class="item">${icon.db}warehouse.duckdb</div>
  <div class="item sub">${icon.table}orders<span class="meta">1.2M</span></div>
  <div class="item sub">${icon.table}customers<span class="meta">48k</span></div>
  <div class="item">${icon.db}analytics<span class="meta">Postgres</span></div>
  <div class="sec"><span>Sessions</span></div>
  <div class="item">${dot("green")}R 4.5<span class="meta">idle</span></div>
  <div class="item">${dot("amber")}Python 3.13<span class="meta">running</span></div>
  <div class="item">${dot("green")}DuckDB 1.4<span class="meta">idle</span></div>
  <div class="grow"></div>
  <div class="who"><div><b>Claude Sonnet 5.5</b><small>your Claude plan</small></div>${icon.gear}</div>
</aside>`;

const thread = `<main class="thread">
  <div class="scroll">
    <div class="you">Do poorer countries catch up with richer ones? Use the GDP panel, and check whether they form clubs.</div>
    <p class="say">I'll load the panel with SQL, test for catching-up in R, then look for clubs with <code>convergence-clubs</code> in Python.</p>
    ${card({ lang: "sql", title: "Load the GDP panel", time: "0.2 s", open: false,
      code: `SELECT country, year, gdp\nFROM 'gdp.parquet'\nWHERE year BETWEEN 1970 AND 2003`,
      result: `<span class="out">152 countries × 34 years</span> <span class="arrow">→</span> table <code>panel</code>` })}
    ${card({ lang: "r", title: "Test for catching-up", time: "0.9 s", uses: "<code>panel</code>",
      code: `growth <- panel |> summarise(.by = country,\n  start = log(first(gdp)),\n  g = (log(last(gdp)) - log(first(gdp))) / 33)\nfeols(g ~ start, growth, vcov = "hetero")`,
      result: `<table class="mini"><tr><td>start</td><td class="n">−0.0004</td><td class="n dim">(0.0016)</td><td class="n dim">t = −0.24</td></tr></table>` })}
    <p class="say">No catching-up overall: poorer countries didn't grow faster. That's what clubs could explain.</p>
    ${card({ lang: "python", title: "Look for convergence clubs", time: "3.8 s", uses: "<code>panel</code>",
      code: `import numpy as np, convergence_clubs as cc\ndata = cc.hp_filter(np.log(wide(panel)), lamb=400)\nclubs = cc.find_clubs(data)`,
      result: `<span><span class="out">7 clubs</span>, none left out</span><span class="sep2">·</span><span>whole panel log-t = −159.6</span><span class="link">Plot ↗</span>` })}
    <div class="next">
      <div class="next-t"><span class="dim">Next step</span> ${tag("python")} Check if neighbouring clubs can merge</div>
      <pre class="code small">${paint("merged = cc.merge_clubs(clubs)", "python")}</pre>
      <div class="btns"><button class="pri">Run <kbd>↵</kbd></button><button>Edit</button><button class="ghost">Skip</button></div>
    </div>
  </div>
  <div class="composer">
    <div class="ph">Ask a follow-up, or type <code>@</code> to point at a table</div>
    <div class="cbar"><span class="chip">@clubs</span><span class="grow"></span><span class="pick">Any language ${icon.chev}</span><span class="pick">Sonnet 5.5 ${icon.chev}</span><button class="send">${icon.send}</button></div>
  </div>
</main>`;

const results = `<section class="results">
  <div class="tabs"><span class="on">Plot</span><span>Table</span><span>Data <i>3</i></span><span>Script</span></div>
  <div class="pane">
    <h3>Clubs over time</h3>
    <p class="sub">Each club's average GDP per person, relative to all 152 countries. Clubs drift apart instead of meeting.</p>
    ${plot(512, 300)}
    <p class="src">find_clubs · HP filter λ = 400 · 1970–2003</p>
    <h4>Data in this session</h4>
    <div class="vars">
      <div class="var"><code>panel</code>${tag("sql")}<span class="dim">5,168 × 3</span><span class="grow"></span><span class="shared">read by R and Python</span></div>
      <div class="var"><code>growth</code>${tag("r")}<span class="dim">152 × 3</span><span class="grow"></span></div>
      <div class="var"><code>clubs</code>${tag("python")}<span class="dim">152 × 2</span><span class="grow"></span></div>
    </div>
    <p class="note">Tables live in one DuckDB file. R, Python and SQL read the same copy through Arrow, so you never export and reload by hand.</p>
  </div>
</section>`;

const statusbar = `<footer class="status"><span>${dot("green")}R</span><span>${dot("amber")}Python</span><span>${dot("green")}DuckDB</span><span class="dim">~/projects/growth-panel</span><span class="grow"></span><span class="dim">Asks before running code</span><span class="dim">Shares column names + 20 rows</span></footer>`;

const workspace = (title, t = thread, r = results, active = 0) => `${titlebar(title)}<div class="body">${sidebar(active)}${t}${r}</div>${statusbar}`;

/* ---------- screen 2: connect your AI ---------- */
const toggle = (on) => `<span class="tog ${on ? "on" : ""}"><span></span></span>`;
const connect = `<div class="shade"></div>
<div class="modal connect">
  <h2>Connect your AI</h2>
  <p class="lead">Lathe doesn't sell AI. Use a plan you already pay for, an API key, or a model that runs on this Mac.</p>
  <div class="group">Your plans</div>
  <div class="row"><span class="mono-b">C</span><div class="rt"><b>Claude</b><small>Pro or Max, through Claude Code on this Mac</small></div><span class="state good">${icon.check} Connected</span><span class="pick boxed">Sonnet 5.5 ${icon.chev}</span></div>
  <div class="row"><span class="mono-b">G</span><div class="rt"><b>ChatGPT</b><small>Plus or Pro, through Codex</small></div><button>Connect</button></div>
  <div class="group">API key</div>
  <div class="row"><span class="pick boxed">Anthropic ${icon.chev}</span><span class="input">sk-ant-•••••••••••••••••</span><button>Add</button></div>
  <p class="hint">Also OpenAI, Google, OpenRouter, or any OpenAI-compatible address. Keys stay in the macOS Keychain and go only to that provider.</p>
  <div class="group">On this Mac</div>
  <div class="row"><span class="mono-b">O</span><div class="rt"><b>Ollama</b><small>qwen3-coder 30B found · free and offline, slower on big analyses</small></div><button>Use</button></div>
  <div class="group">What the AI can see</div>
  <div class="row flat"><div class="rt"><b>Column names and types</b></div>${toggle(true)}</div>
  <div class="row flat"><div class="rt"><b>A sample of 20 rows</b><small>So it can see what the values look like</small></div>${toggle(true)}</div>
  <div class="row flat"><div class="rt"><b>Whole tables</b><small>Off: your code runs here, and only its printed output is sent</small></div>${toggle(false)}</div>
  <div class="row flat"><div class="rt"><b>Before running code</b></div><span class="seg"><span class="on">Ask</span><span>Only for changes</span><span>Don't ask</span></span></div>
  <div class="foot"><span class="grow"></span><button class="pri">Done</button></div>
</div>`;

/* ---------- screen 3: make a script ---------- */
const qmd = `---
title: "Do poorer countries catch up?"
format: html
---

\`\`\`{sql connection=con, output.var="panel"}
SELECT country, year, gdp
FROM 'gdp.parquet'
WHERE year BETWEEN 1970 AND 2003
\`\`\`

\`\`\`{r}
growth <- panel |> summarise(.by = country,
  start = log(first(gdp)),
  g = (log(last(gdp)) - log(first(gdp))) / 33)
feols(g ~ start, growth, vcov = "hetero")
\`\`\`

No catching-up overall: poorer countries didn't grow faster.

\`\`\`{python}
import numpy as np, convergence_clubs as cc
data = cc.hp_filter(np.log(wide(r.panel)), lamb=400)
clubs = cc.find_clubs(data)
merged = cc.merge_clubs(clubs)
merged.plot()
\`\`\``;
function paintQmd(src) {
  let lang = null;
  return src.split("\n").map((line) => {
    const fence = line.match(/^```(\{(\w+)[^}]*\})?/);
    if (fence) { lang = fence[2] ? fence[2] : null; return `<i class="fence">${esc(line)}</i>`; }
    if (lang) return paint(line, lang);
    if (/^(---|title:|format:)/.test(line)) return `<i class="cm">${esc(line)}</i>`;
    return `<i class="prose">${esc(line)}</i>`;
  }).join("\n");
}
const stepRow = (on, lang, text, note) => `<div class="step ${on ? "" : "off"}"><span class="box ${on ? "on" : ""}">${on ? icon.check : ""}</span>${tag(lang)}<span class="st-t">${text}</span>${note ? `<small>${note}</small>` : ""}</div>`;
const script = `<div class="shade"></div>
<div class="modal script">
  <div class="sh">
    <div><h2>Make a script from this thread</h2><p class="lead">Only the steps you kept, in order, as one file anyone can rerun.</p></div>
  </div>
  <div class="cols">
    <div class="left">
      <div class="group">Steps</div>
      ${stepRow(true, "sql", "Load the GDP panel")}
      ${stepRow(true, "r", "Test for catching-up")}
      ${stepRow(true, "python", "Look for convergence clubs")}
      ${stepRow(true, "python", "Merge neighbouring clubs")}
      ${stepRow(false, "r", "Count missing years", "exploring")}
      ${stepRow(false, "python", "First try, λ = 100", "replaced")}
      <div class="group">Save as</div>
      <div class="seg wide"><span class="on">Quarto</span><span>Separate files</span><span>Notebook</span></div>
      <div class="row flat tight"><div class="rt"><b>Keep the AI's notes as text</b></div>${toggle(true)}</div>
      <div class="row flat tight"><div class="rt"><b>Pin package versions</b><small>renv.lock and requirements.txt</small></div>${toggle(true)}</div>
    </div>
    <div class="right">
      <div class="file-h">${icon.file}<span>growth-panel.qmd</span><span class="grow"></span><span class="dim">26 lines</span></div>
      <pre class="code big">${paintQmd(qmd)}</pre>
    </div>
  </div>
  <div class="foot"><span class="verified">${icon.check} Ran top to bottom in a fresh session: same 7 clubs, same plot · 14 s</span><span class="grow"></span><button>Copy</button><button class="pri">Save</button></div>
</div>`;

/* ---------- page shell ---------- */
const css = readFileSync(here + "style.css", "utf8");
const page = (name, inner, cls = "") => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Lathe · ${name}</title><style>${css}</style></head>
<body><div class="fit"><div class="win ${cls}">${inner}</div></div>
<script>
const fit = document.querySelector(".fit"), win = fit.firstElementChild;
const size = () => { const s = Math.min(1, fit.clientWidth / 1440); win.style.transform = "scale(" + s + ")"; fit.style.height = 900 * s + "px"; };
size(); addEventListener("resize", size);
</script></body></html>`;

writeFileSync(here + "1-workspace.html", page("Workspace", workspace("Do poorer countries catch up?")));
writeFileSync(here + "2-connect.html", page("Connect your AI", workspace("Do poorer countries catch up?") + connect));
writeFileSync(here + "3-script.html", page("Make a script", workspace("Do poorer countries catch up?") + script));
await import("./more.mjs").then((more) => more.default({ page, workspace, card, tag, icon, paint, dot, plot, RAMP, here, writeFileSync, readFileSync, thread, results, toggle }));
console.log("wrote all screens");
