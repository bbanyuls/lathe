// Out-of-date steps and column profiles.
// The data file changes on disk and step 1 is rerun: the two steps that read its table must say they're
// out of date, and "Rerun in order" must bring them back. Then the Columns view summarises a table.
import { APP, ELECTRON, MOD, S, SHOTS, _electron } from "../lib.ts";
import { rmSync, mkdirSync, cpSync, readFileSync, writeFileSync } from "node:fs";
const M = S + "/lathe-insight";
rmSync(M, { recursive: true, force: true }); rmSync(S + "/ud-insight", { recursive: true, force: true }); mkdirSync(M);
cpSync(APP + "/demo/gdp.csv", M + "/gdp.csv");
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: M, LATHE_USER_DATA: S + "/ud-insight" } });
const w = await app.firstWindow();
await w.setViewportSize({ width: 1440, height: 900 });
w.on("pageerror", (e: Error) => console.log("ERR", e.message));
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/insight-${n}.png` });
await w.waitForFunction(() => !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
const settle = (n: number) => w.waitForFunction((n) => document.querySelectorAll(".card .stat.done, .card .stat.error").length >= n && !document.querySelector(".card.running"), n, { timeout: 60000 });
const run = async (mode: string, code: string) => {
  const n = (await w.locator(".card").count()) + 1; // before sending: a fast machine has the new card by the time the key press returns
  await w.click(".compose-tools");
  await w.click(`.compose-menu >> text="${mode}"`);
  await w.fill(".composer textarea", code);
  await w.keyboard.press(`${MOD}+Enter`);
  await settle(n);
};

await run("Python", "# Load the panel\npanel = __import__('pandas').read_csv('gdp.csv')");
await run("Python", "# Growth by country\ngrowth = panel.sort_values('year').groupby('country').gdp.agg(['first', 'last']).reset_index()\ngrowth['g'] = (growth['last'] / growth['first']) ** (1 / 33) - 1");
await run("R", "# Summarise growth in R\nsummary(growth$g)");
ok("three steps ran, none out of date", (await w.locator(".card .stat.done").count()) === 3 && (await w.locator(".card.stale").count()) === 0);

// The data changes under the thread: every country's last year is dropped, then step 1 is rerun.
const csv = readFileSync(M + "/gdp.csv", "utf8").trim().split("\n");
writeFileSync(M + "/gdp.csv", [csv[0], ...csv.slice(1).filter((l) => !l.includes(",2003,"))].join("\n") + "\n");
await w.locator(".card").first().hover();
await w.locator(".card").first().locator('button[title="Run again"]').click();
await w.waitForSelector(".stale-bar", { timeout: 30000 });
ok("steps 2 and 3 marked out of date", (await w.locator(".card.stale").count()) === 2);
ok("step 2 says why: " + (await w.locator(".card.stale .stale-l").first().innerText()).replace(/\n/g, " "), (await w.locator(".card.stale .stale-l").first().innerText()).includes("panel changed in step 1"));
await shot("1-stale");
await w.click('.stale-bar >> text="Rerun in order"');
await w.waitForFunction(() => !document.querySelector(".stale-bar") && !document.querySelector(".card.stale") && !document.querySelector(".card.running"), null, { timeout: 60000 });
ok("rerunning in order clears it", (await w.locator(".card.stale").count()) === 0);

// Column profiles
await w.click('.side >> text=growth');
await w.click('.seg >> text="Columns"');
await w.waitForSelector(".col-p", { timeout: 20000 });
const cols = await w.locator(".col-p").count();
ok(`one profile per column (${cols})`, cols === 4);
ok("numbers get a histogram", (await w.locator(".col-p .hist svg").count()) === 3);
ok("a column of unique names says so", (await w.locator(".col-p .uniq").count()) === 1);
const g = await w.locator(".col-p", { hasText: /^g/ }).last().innerText();
ok("growth column shows mean and median: " + g.replace(/\n/g, " ").slice(0, 120), g.includes("mean") && g.includes("median"));
await shot("2-columns");
await w.locator(".col-p").last().hover();
await w.locator(".col-p").last().locator(".ask-c").click();
ok("Ask fills the composer, not sends", (await w.locator(".composer textarea").inputValue()).startsWith("Look at g in growth"));
await shot("3-ask");
await w.click('.t-head >> text="Chart"');
await w.waitForSelector(".chart-preview svg", { timeout: 15000 });
const drawn = (title: string) => w.waitForSelector(`.chart-preview:not(.busy) h3:text-is("${title}")`, { timeout: 15000 });
await w.click('.chart-kinds >> text="Scatter"'); await w.waitForSelector(".chart-preview:not(.busy) circle");
await w.locator(".chart-fields select").nth(1).selectOption("g"); await w.waitForSelector(".chart-preview:not(.busy) h3:has-text('g against')");
ok("scatter previews all countries", await w.locator(".chart-preview circle").count() === 152);
ok("correlation agrees with the growth data", (await w.innerText(".chart-summary")).includes("r = −0.17 (95% interval"));
const plot = w.locator(".chart-preview svg");
await plot.focus(); await plot.press("ArrowRight");
const country = (await w.locator(".chart-detail").innerText()).split(" · ")[0];
ok("inspect a country by keyboard", country === (await w.evaluate(() => (window as any).lathe.sample("growth"))).rows[1][0]);
await plot.press("End"); ok("last point is reachable", (await plot.getAttribute("aria-valuetext"))!.includes("row 152"));
await shot("chart");
await w.click('.chart-kinds >> text="Histogram"'); await w.waitForSelector(".chart-preview:not(.busy) h3:has-text('Distribution')");
ok("histogram counts all rows", (await w.locator(".chart-preview rect").evaluateAll((l) => l.reduce((a, e) => a + Number((e as SVGElement).dataset.n), 0))) === 152);
await w.click('.chart-acts >> text="Ask about this"');
ok("asks about the full table without running", (await w.locator(".composer textarea").inputValue()).includes("in the table growth, using every row"));
await w.selectOption(".t-pick select", "t:panel");
await drawn("Average gdp by year");
const real = await w.evaluate(async () => (await (window as any).lathe.chart('"panel"')).data.line);
ok("a panel opens on its change over time, from every row", real.length === 33 && real.every((p: any) => p.n === 152));
ok("the sentence gives both ends: " + await w.innerText(".chart-summary"), /From [\d,.]+ in 1970 to [\d,.]+ in 2002 \([+−]\d+%\)/.test(await w.innerText(".chart-summary")));
await shot("chart-trend");
await w.click('.chart-kinds >> text="Scatter"'); await w.waitForSelector(".chart-preview:not(.busy) h3:has-text('against')");
ok("repeated countries get no interval", /several rows per country/.test(await w.innerText(".chart-summary")) && !(await w.innerText(".chart-summary")).includes("interval ("));
await shot("chart-scatter");
await w.click('.chart-kinds >> text="Trend"'); await drawn("Average gdp by year");
const before = await w.locator(".card").count();
await w.click('.chart-acts >> text="Add to thread"');
await w.waitForFunction((n) => document.querySelectorAll(".card").length > n && !document.querySelector(".card.running"), before, { timeout: 60000 });
ok("the chart becomes a step with a plot", await w.locator(".card").last().locator("img").count() === 1 && await w.locator(".card.failed, .card.error").count() === 0);
ok("its working names stay out of the table list", (await w.evaluate(async () => Object.keys((await (window as any).lathe.state()).tables).sort().join())) === "growth,panel");
await shot("chart-step");
await w.click('.t-head >> text="Columns"');
await w.waitForFunction(() => document.querySelector(".col-p")?.textContent?.includes("balanced panel"), null, { timeout: 20000 }).catch(() => {});
ok("a balanced panel is named as one: " + (await w.locator(".col-p .uniq").first().innerText()), (await w.locator(".col-p .uniq").first().innerText()).includes("152 values, each 33 times"));
ok("whole-number years get one bar per year", (await w.locator(".col-p", { hasText: "year" }).locator("rect.hbar").count()) === 33);
await shot("4-panel-columns");

await run("Python", "# Keep a small sample\npanel = panel.head(5).rename(columns={'gdp':'income'})");
const comparison = w.locator(".card").last().locator(".comparison");
await comparison.locator("summary").click({ timeout: 5000 });
ok("compares row totals", (await comparison.locator("tbody tr").first().locator("td").nth(1).innerText()) === "5");
ok("shows both sides of a rename", /Added\s+income\s+Removed\s+gdp/.test(await comparison.innerText()));
await comparison.scrollIntoViewIfNeeded();
await shot("5-compare");
await app.close();
if (bad) { console.log(`${bad} failed`); process.exit(1); }
