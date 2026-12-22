// Charts you put together by hand: numbers from every row, checked against the same sums done here, on awkward data.
import { APP, ELECTRON, S, SHOTS, _electron } from "../lib.ts";
import { rmSync, mkdirSync, writeFileSync } from "node:fs";
const M = S + "/lathe-charts";
rmSync(M, { recursive: true, force: true }); rmSync(S + "/ud-charts", { recursive: true, force: true }); mkdirSync(M);

// 6,000 people sorted by region, so the first 200 rows are all one place. Income is skewed and has gaps.
const REGIONS = ["Castilla-La Mancha y Comunidad Valenciana", "Île-de-France", "Łódź", "São Paulo", "A", "Baden-Württemberg"];
let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const people = Array.from({ length: 6000 }, (_, i) => {
  const g = Math.floor(i / 1000), age = 18 + Math.floor(rand() * 60), income = Math.round(Math.exp(9 + g * .15 + age * .01 + (rand() + rand() + rand() - 1.5) * 2));
  return { id: i + 1, region: REGIONS[g], day: new Date(Date.UTC(2022, 0, 1 + (i * 7) % 900)).toISOString().slice(0, 10), age, income: i % 50 === 0 ? null : income };
});
writeFileSync(M + "/people.csv", "id,region,interviewed,age,monthly income (€)\n" + people.map((p) => [p.id, p.region, p.day, p.age, p.income ?? "NA"].join(",")).join("\n"));
writeFileSync(M + "/one.csv", "a,b\n1,2\n"); writeFileSync(M + "/same.csv", "a,b\n1,5\n2,5\n3,5\n4,5\n"); writeFileSync(M + "/words.csv", "name,colour\nAna,red\nJo,blue\n");

const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: M, LATHE_USER_DATA: S + "/ud-charts" } });
const w = await app.firstWindow();
await w.setViewportSize({ width: 1440, height: 900 });
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
w.on("pageerror", (e: Error) => ok("page error: " + e.message, false));
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/charts-${n}.png` });
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
await w.waitForFunction(() => !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
const open = async (file: string) => { await w.locator(".side .item", { hasText: file }).first().click(); await w.waitForSelector(".dt tbody tr"); await w.click('.t-head >> text="Chart"'); };
const kind = async (name: string, title: string) => { await w.click(`.chart-kinds >> text="${name}"`); await w.waitForSelector(`.chart-preview:not(.busy) h3:has-text("${title}")`, { timeout: 15000 }); };
const field = (i: number) => w.locator(".chart-fields select").nth(i);
const says = () => w.innerText(".chart-summary");
const chart = (spec?: object) => w.evaluate(async ([s, spec]) => { const l = (window as any).lathe, first = await l.chart(s); return spec ? l.chart(s, spec, first.columns) : first; }, ["'people.csv'", spec] as const);

const INCOME = "monthly income (€)", known = people.filter((p) => p.income != null);
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const corr = (a: number[], b: number[]) => { const x = mean(a), y = mean(b); return a.reduce((s, v, i) => s + (v - x) * (b[i] - y), 0) / Math.sqrt(a.reduce((s, v) => s + (v - x) ** 2, 0) * b.reduce((s, v) => s + (v - y) ** 2, 0)); };

await w.locator(".side .item", { hasText: "people.csv" }).first().click();
await w.waitForSelector(".grid-insights");
ok("insights count gaps beyond the preview", (await w.innerText(".grid-insights summary")).includes("120 of 6,000"));
await w.click(".grid-insights summary");
await w.locator(".tv").screenshot({ path: SHOTS + "/quick-insights.png" });
await w.click('.t-head >> text="Chart"'); await w.waitForSelector(".chart-preview svg", { timeout: 15000 });
ok("a file opens on change over time: " + await w.innerText(".chart-preview h3"), (await w.innerText(".chart-preview h3")).endsWith("by interviewed"));
ok("the id is not offered as a measure", !(await field(1).innerText()).includes("id"));
await field(1).selectOption(INCOME); await w.waitForSelector(".chart-preview:not(.busy) h3:has-text('income')");
ok("rows without a value are counted out loud", (await w.innerText(".chart-foot")).includes("120 left out"));
await shot("trend");
await w.click(".chart-style summary");
await w.fill(".chart-style input:not([type=checkbox])", "Income over time");
await w.selectOption(".chart-style select", { label: "Teal" });
await w.uncheck(".chart-style input[type=checkbox]");
await w.locator(".chart-preview").screenshot({ path: SHOTS + "/style.png" });
await w.click('text="Pin to dashboard"');
await w.click('text="Open dashboard"'); await w.waitForSelector(".board svg");
ok("title and grid preference survive pinning", await w.innerText(".board h3") === "Income over time" && !(await w.locator(".board .grid").first().isVisible()));
const back = async () => { await w.click('.tab >> text="people.csv"'); await w.waitForSelector(".dt tbody tr"); await w.click('.t-head >> text="Chart"'); await w.waitForSelector(".chart-preview svg"); await field(1).selectOption(INCOME); await w.waitForSelector(".chart-preview:not(.busy) h3:has-text('income')"); };
await back();

await kind("Groups", "by region");
const g = (await chart({ kind: "groups", x: "region", y: INCOME })).data;
ok("every group's average is right", g.groups.length === 6 && g.groups.every((x: any) => near(x.value, mean(known.filter((p) => p.region === x.name).map((p) => p.income!)))));
const all = mean(known.map((p) => p.income!)), total = known.reduce((s, p) => s + (p.income! - all) ** 2, 0), between = g.groups.reduce((s: number, x: any) => s + x.n * (x.value - all) ** 2, 0);
ok("so is the share the groups explain", near(g.share, between / total));
ok("in words: " + await says(), /The groups account for \d+% of the variation/.test(await says()));
await w.locator(".chart-preview svg").focus(); await w.keyboard.press("End");
ok("the keys read out the last group", (await w.innerText(".chart-card")).includes("98") && (await w.innerText(".chart-card")).includes("Rows"));
await shot("groups");
await w.click('text="Pin to dashboard"'); await w.locator(".tab", { hasText: "Dashboard" }).click();
const cards = w.locator(".board-grid > article"), foot = (text: string) => cards.locator(".chart-foot", { hasText: text });
await cards.nth(1).locator("svg.chart, .chart-card svg, svg").first().waitFor();
await w.selectOption('.board-by select[aria-label="region"]', "São Paulo"); await foot("980 rows").nth(1).waitFor({ timeout: 8000 });
ok("one filter updates both charts", await foot("980 rows").count() === 2);
await w.locator(".board").screenshot({ path: SHOTS + "/charts-dashboard.png" });
await w.click('.board-by >> text="Clear"'); await foot("5,880").nth(1).waitFor();
await cards.first().getByLabel("More for this chart").click(); await w.click('text="Remove from dashboard"'); await w.waitForFunction(() => document.querySelectorAll(".board-grid > article").length === 1);
ok("removing one leaves the other", /region/.test(await cards.innerText()));
await back();
await kind("Groups", "by region");

await field(0).selectOption("sum"); await w.waitForSelector(".chart-preview:not(.busy) h3:has-text('Total')");
ok("totals are bars from zero", await w.locator(".chart-preview rect").count() === 6);

await kind("Scatter", "against");
if (await field(0).inputValue() !== "age") await field(0).selectOption("age");
await field(1).selectOption(INCOME); await w.waitForSelector(".chart-preview:not(.busy) h3:has-text('against age')");
const s = (await chart({ kind: "scatter", x: "age", y: INCOME })).data;
ok("the correlation is of all 5,880 pairs", s.n === 5880 && near(s.r, corr(known.map((p) => p.age), known.map((p) => p.income!))));
ok("only the dots are a sample: " + await w.innerText(".chart-foot"), s.points.length === 1500 && (await w.innerText(".chart-foot")).includes("1,500 of 5,880 rows drawn, all counted"));
await w.locator(".chart-foot input").check(); await w.waitForSelector(".chart-preview:not(.busy) .chart-summary:has-text('in logs')");
const l = (await chart({ kind: "scatter", x: "age", y: INCOME, logY: true })).data;
ok("on a log scale it is the correlation with the log", near(l.r, corr(known.map((p) => p.age), known.map((p) => Math.log(p.income!)))));
await shot("log");

await kind("Histogram", "Distribution of");
await field(0).selectOption(INCOME); await w.waitForSelector(".chart-preview:not(.busy) h3:has-text('income')");
ok("a skewed column says the mean is pulled up: " + await says(), (await says()).includes("pulled up by a few large values"));
await shot("hist");

// The same people as a pandas table: its dates are text there.
await w.evaluate(() => (window as any).lathe.runCode("python", "import pandas as pd\npeople = pd.read_csv('people.csv')"));
await w.waitForFunction(async () => !!(await (window as any).lathe.state()).tables.people, null, { timeout: 30000 });
const t = await w.evaluate(async () => (window as any).lathe.chart('"people"'));
ok("dates kept as text still make a line over time", t.spec.kind === "trend" && t.spec.x === "interviewed" && t.spec.y === INCOME && t.data.n === 5880 && t.data.unit !== "year");
const broken = await w.evaluate(async () => (window as any).lathe.chart('"people"', { kind: "hist", x: "gone" }, []));
ok("a column that is gone gives a reason: " + broken.error, !!broken.error);

await w.evaluate(() => (window as any).lathe.settings({ appearance: "dark" })); await w.setViewportSize({ width: 980, height: 640 });
await kind("Groups", "by region"); await w.waitForTimeout(400);
ok("nothing spills sideways in the smallest window", await w.locator(".chart-preview").evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
ok("chart text keeps its size there", await w.locator(".chart-preview svg").evaluate((e: any) => e.getBoundingClientRect().width / e.viewBox.baseVal.width) > .98);
await shot("small-dark");
await w.setViewportSize({ width: 1440, height: 900 }); await w.waitForTimeout(300); await shot("dark");

await open("one.csv"); await w.waitForSelector(".chart-preview h3");
ok("one row: " + await w.innerText(".chart-preview"), /Too few/.test(await says()));
await open("same.csv"); await w.waitForSelector(".chart-preview h3:has-text('b against a')");
ok("a column that never changes: " + await says(), /never changes/.test(await says()));
await open("words.csv"); await w.waitForSelector(".t-body >> text=There are no numbers here", { timeout: 10000 }).catch(() => {});
ok("no numbers says so", (await w.locator("body").innerText()).includes("There are no numbers here to chart"));
ok("looking made no steps of its own", Object.keys(await w.evaluate(async () => (await (window as any).lathe.state()).steps)).length === 1);
await app.close();
console.log(bad ? `${bad} failed` : "all good"); process.exit(bad ? 1 : 0);
