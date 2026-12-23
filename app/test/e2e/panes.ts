// Everything the side panel can show, on one realistic project: a picture of each, and nothing cut off or spilling, wide, narrow and dark.
import { APP, ELECTRON, FIX, S, SHOTS, _electron, until } from "../lib.ts";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; if (!v || process.env.LOUD) console.log(v ? "ok  " : "FAIL", n); };
const P = S + "/Income survey", U = S + "/ud-panes", SCRIPT = S + "/panes.json";
for (const d of [P, U]) rmSync(d, { recursive: true, force: true }); mkdirSync(P + "/data", { recursive: true });
let seed = 11; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647, REGIONS = ["Andalusia", "Catalonia", "Galicia", "Madrid"], WORK = ["Employed", "Retired", "Self-employed", "Student"];
writeFileSync(P + "/data/households.csv", "year,region,work,age,household_size,income\n" + Array.from({ length: 4000 }, (_, i) => { const r = Math.floor(rand() * 4), k = Math.floor(rand() * 4), age = 20 + Math.floor(rand() * 60); return [2015 + i % 10, REGIONS[r], WORK[k], age, 1 + Math.floor(rand() * 5), i % 37 === 0 ? "" : Math.round(17000 + r * 2600 + (i % 10) * 420 + (k === 3 ? -6000 : 0) + age * 60 + (rand() - .5) * 14000)].join(","); }).join("\n"));
const Q = "How do incomes differ between regions, once age and work are taken into account?", pin = (o: object) => ({ pin_chart: { source: "data/households.csv", ...o } });
writeFileSync(SCRIPT, JSON.stringify({ [Q]: [{ say: "I'll load the survey, compare the regions, then check whether age and work explain the gap." },
  { run_python: { title: "Load the survey", code: "households = pd.read_csv('data/households.csv')\nprint(len(households), 'rows,', int(households.income.isna().sum()), 'without an income')", show: false } },
  { run_python: { title: "Typical income by region", code: "by_region = households.groupby('region').income.agg(['median', 'mean', 'count']).round(0).reset_index()\nby_region", show: true } },
  { run_python: { title: "Income by region", code: "import matplotlib.pyplot as plt\nfig, ax = plt.subplots(figsize=(7, 4))\nfor name, g in households.dropna().groupby('region'):\n    m = g.groupby('year').income.mean()\n    ax.plot(m.index, m.values, label=name)\nax.set_ylabel('Mean income (€)')\nax.legend(frameon=False)\nplt.show()", show: true } },
  { run_python: { title: "Region alone", code: "import statsmodels.formula.api as smf\nd = households.dropna()\nm1 = smf.ols('income ~ C(region)', d).fit(cov_type='HC3')\nlog_model('Region only', m1)", show: false } },
  { run_python: { title: "Region, age and work", code: "m2 = smf.ols('income ~ C(region) + age + C(work)', d).fit(cov_type='HC3')\nlog_model('With age and work', m2)\nprint(m2.params.round(0))", show: true } },
  pin({ kind: "trend", x: "year", y: "income", title: "Income by year" }), pin({ kind: "groups", x: "region", y: "income", agg: "median", title: "Typical income by region" }), pin({ kind: "groups", x: "work", y: "income", title: "Income by kind of work" }), pin({ kind: "hist", x: "income", title: "How incomes are spread" }),
  { remember: { fact: "income is yearly, in euros, before tax" } },
  { say: "The gap between regions stays almost the same once age and work are taken into account. Madrid is highest and Andalusia lowest." }] }));
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_CLAUDE_SCRIPT: SCRIPT } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 1000 }); w.setDefaultTimeout(20000);
w.on("pageerror", (e: Error) => ok("page error: " + e.message, false));
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
/** What is cut off without saying so, or sticks out of the panel. */
const spills = () => w.evaluate(() => {
  const p = document.querySelector<HTMLElement>(".results, aside.panel, .panel") ?? document.body, r = p.getBoundingClientRect(), out: string[] = [];
  for (const e of p.querySelectorAll<HTMLElement>("*")) {
    const b = e.getBoundingClientRect(); if (!b.width || !b.height || e.closest("svg")) continue;
    let inScroll = false; for (let x = e.parentElement; x && x !== p.parentElement; x = x.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(x).overflowX) && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== "visible") { inScroll = true; break; }
    if (b.right > r.right + 1 && !inScroll) out.push(`${e.tagName}.${e.className} sticks out ${Math.round(b.right - r.right)}px`);
  } return out.slice(0, 4);
});
const NEW = '[title="Open something"]', tool = (name: string) => async () => { await w.click(NEW); await w.locator(".r-list .tools button", { hasText: name }).first().click(); };
const row = (text: string | RegExp) => async () => { await w.click(NEW); await w.locator(".r-list button", { hasText: text }).first().click(); };
const page = (name: string) => async () => w.locator(".page-i", { hasText: name }).click();
const PANES: [string, () => Promise<unknown>][] = [
  ["list", async () => w.click(NEW)], ["figure", row("Income by region")], ["step", async () => { await tool("Step map")(); await w.locator(".map-rows button", { hasText: "Region, age and work" }).click(); await w.click('text="Open step"'); }], ["table", row("households.csv")],
  ["columns", async () => { await row(/^households/)(); await w.click('.t-head >> text="Columns"'); }], ["chart", async () => w.click('.t-head >> text="Chart"')],
  ["models", row(/With age and work/)], ["dashboard", tool("Dashboard")], ["article", tool("Article")], ["report", tool("Report")], ["scratch", tool("Scratchpad")], ["github", tool("GitHub")], ["notes", tool("Project notes")], ["map", tool("Step map")],
  // The project's own pages, whole. Last, as they take the panel's place.
  ["dashboard-page", page("Dashboard")], ["article-page", page("Article")], ["overview-page", page("Overview")]];
try {
  await until(w, (s) => s.kernels.python.status === "idle" && s.kernels.r.status === "idle"); await L("settings", { appearance: "light", ask: "never" });
  await L("ask", Q); await until(w, (s) => s.agent.status !== "working");
  const only = process.argv[2]?.split(",");
  for (const [mode, width, height] of [["light", 1440, 1000], ["small", 980, 640], ["dark", 1440, 1000]] as const) {
    await L("settings", { appearance: mode === "dark" ? "dark" : "light" }); await w.setViewportSize({ width, height });
    await w.locator(".thread-i.on, .thread-i").first().click();
    await w.evaluate(() => document.querySelectorAll<HTMLElement>(".tab-x").forEach((b) => b.click())); await w.waitForTimeout(200);
    if (!(await w.locator(".tabs").count())) await w.click('[title^="Side panel"]');
    for (const [name, open] of PANES) {
      if (only && !only.includes(name) && !(name === "table" && (only.includes("columns") || only.includes("chart")))) continue;
      try { await open(); await w.waitForTimeout(name === "report" ? 1500 : 800); const s = await spills(); ok(`${mode} ${name}: ${s.join("; ") || "nothing spills"}`, !s.length); }
      catch (e) { ok(`${mode} ${name}: ${String(e).slice(0, 200)}`, false); }
      await w.screenshot({ path: `${SHOTS}/panes-${mode}-${name}.png` });
    }
  }
  await w.locator(".thread-i").first().click(); await w.click(".paper-link"); const doc = w.frameLocator("iframe.report"); await doc.locator("figure img").waitFor();
  const text = await doc.locator("main").innerText(), at = (s: string) => text.indexOf(s);
  ok("a report asks its question once, then answers it before the tables: " + text.slice(0, 200), text.split(Q).length === 2 && at("The gap between regions") > 0 && at("The gap between regions") < at("Table 1"));
  ok("what the AI said it would do isn't a result, so it is left out", !text.includes("I'll load the survey"));
} catch (e) { ok(String(e).slice(0, 500), false); await w.screenshot({ path: SHOTS + "/panes-failed.png" }); }
await app.close(); console.log(bad ? `\n${bad} FAILED` : "\nall passed"); process.exit(bad ? 1 : 0);
