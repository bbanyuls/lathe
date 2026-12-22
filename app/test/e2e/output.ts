// How output shows: models and tests as results, tables as tables, in the order they were printed, on screen and in documents.
import { APP, ELECTRON, S, SHOTS, _electron } from "../lib.ts";
import { mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const P = S + "/output", U = S + "/ud-output";
for (const d of [P, U]) rmSync(d, { recursive: true, force: true });
mkdirSync(P);
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 1500 });
w.on("pageerror", (e: Error) => { bad++; console.log("FAIL page error", e.message); });
await w.waitForFunction(() => !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
await L("settings", { appearance: "light" });
const run = async (l: string, c: string) => { await L("runCode", l, c); const s = await L("state"); const x = (Object.values(s.steps) as any[]).at(-1); if (x.error) console.log("     ", x.title, x.error); return x; };
const kinds = (x: any) => x.blocks.map((b: any) => b.kind).join();
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));

const lm = await run("r", "# Linear model\ncars <- mtcars\nfit <- lm(mpg ~ wt + hp + factor(cyl), cars)\ncat('Fitted.\\n')\nsummary(fit)\nci <- confint(fit)");
ok("summary(lm) is a result, though a line follows it: " + kinds(lm), kinds(lm) === "text,stats" && lm.blocks[1].stats.coefs.length === 5);
const ci = await run("r", "# Its intervals\ncat(ci['wt', ], pf(summary(fit)$fstatistic[1], 4, 27, lower.tail = FALSE), sep = '\\n')");
const [lo, hi, pf] = ci.stdout.trim().split("\n").map(Number), wt = lm.blocks[1].stats.coefs[1];
ok("its intervals are the ones confint() gives", Math.abs(wt.lo - lo) < 1e-5 && Math.abs(wt.hi - hi) < 1e-5);
ok("and its F test is right", Math.abs(lm.blocks[1].stats.facts.find((f: any) => f.label === "p of F").value / pf - 1) < 1e-4);
const glm = await run("r", "# Logistic model\nprint(summary(glm(am ~ wt, binomial, cars)))");
ok("print(summary(glm)) too: " + glm.blocks[0].stats?.title, glm.blocks[0].stats?.title === "Logistic regression" && glm.blocks[0].stats.stat === "z");
const tt = await run("r", "# t test\nt.test(mpg ~ am, data = cars)");
ok("a test shows its interval and what it compares", tt.blocks[0].stats.facts.some((f: any) => f.label === "95% interval") && /not equal to 0/.test(tt.blocks[0].stats.note));
ok("counts are a table, with row labels", kinds(await run("r", "# Counts\ntable(cyl = cars$cyl, gear = cars$gear)")) === "table");
ok("a correlation matrix is a table", kinds(await run("r", "# Correlations\ncor(cars[, 1:4])")) === "table");
const mixed = await run("r", "# In order\nhead(cars, 2)\ncat('between\\n')\nas.numeric(c('1', 'x'))");
ok("output keeps its order", kinds(mixed) === "table,text" && /between[\s\S]*Warning: NAs/.test(mixed.blocks[1].text));
const cols = await run("r", "# Summary of columns\naq <- airquality; aq$site <- 'a'; aq$hot <- factor(aq$Temp > 80)\nsummary(aq)"), line = (n: string) => cols.blocks[0].table.rows.find((r: string[]) => r[0] === n).join();
ok("summary() of a data frame has a row per column: " + line("Ozone") + " | " + line("hot"), kinds(cols) === "table" && line("Ozone") === "Ozone,1,18,31.5,42.13,63.25,168,37," && /FALSE \d+, TRUE \d+$/.test(line("hot")) && cols.blocks[0].table.total === 8);
ok("summary() of numbers stays as R prints it", kinds(await run("r", "# One column\nsummary(aq$Temp)")) === "text");
const fails = await run("r", "# Stops half way\nprint('before')\nstop('here')\nprint('after')");
ok("what was printed before an error stays", /before/.test(fails.stdout) && !/after/.test(fails.stdout) && fails.error === "here");

await run("python", "# Data\nimport numpy as np\nrng = np.random.default_rng(1)\nd = pd.DataFrame({'x': rng.normal(size=200), 'g': rng.choice(list('abc'), 200)})\nd['y'] = d.x * 2 + rng.normal(size=200)");
const desc = await run("python", "# Describe\nd.describe()");
ok("describe() keeps the names of its rows", desc.blocks[0].table.rows.map((r: string[]) => r[0]).join() === "count,mean,std,min,25%,50%,75%,max");
const hasSm = (await run("python", "# Has statsmodels\nimport importlib.util as u\nprint(all(u.find_spec(m) for m in ('statsmodels', 'scipy')))")).stdout.trim() === "True";
if (hasSm) {
  const sm = await run("python", "# Regression\nimport statsmodels.formula.api as smf\nm = smf.ols('y ~ x + C(g)', d).fit()\nprint(m.summary())\nprint('R2 is', m.rsquared)");
  ok("print(m.summary()) is a result, and the line after it stays: " + kinds(sm), kinds(sm) === "stats,text" && /OLS Regression Results/.test(sm.stdout));
  const own = await run("python", "# Its slope\nprint(m.params['x']); print(m.conf_int().loc['x', 0])");
  ok("with the model's own numbers", near(sm.blocks[0].stats.coefs.find((c: any) => c.term === "x").est, Number(own.stdout.split("\n")[0])) && near(sm.blocks[0].stats.coefs.find((c: any) => c.term === "x").lo, Number(own.stdout.split("\n")[1])));
  const t2 = await run("python", "# Compare two groups\nfrom scipy import stats\nstats.ttest_ind(d.y[d.g == 'a'], d.y[d.g == 'b'])");
  ok("a scipy test is a result", t2.blocks[0].stats?.title === "t-test" && t2.blocks[0].stats.facts.length === 4);
} else console.log("     statsmodels or scipy isn't installed: skipped");
ok("a number reads as a number", /^0\.\d+$/.test((await run("python", "# A number\nd.y.corr(d.x)")).stdout.trim()));
const long = await run("python", "# Long print\nprint(pd.DataFrame({'i': range(30)}))");
ok("print() of a table still gives the AI all of it", /\n29 +29/.test(long.stdout));
const warns = await run("python", "# Warning\nimport warnings\nwarnings.warn('something looks odd')\nprint('done')");
ok("a warning says where it came from", warns.stdout.startsWith("Warning: something looks odd (UserWarning, line 3)"));
await L("rerun", warns.id); ok("and is given again when the step runs again", /looks odd/.test((await L("state")).steps[warns.id].stdout));
const two = await run("python", "# Two plots\nimport matplotlib.pyplot as plt\nplt.scatter(d.x, d.y); plt.title('Y against X'); plt.show()\nplt.hist(d.y); plt.title('Y'); plt.show()");
ok("two plt.show() make two figures", two.plots.length === 2);
await run("sql", "-- By group\nselect g, count(*) as n, avg(y) as mean_y from d group by g order by g");

ok("a result reads as a table on the page", (await w.locator(".res").first().innerText()).includes("Linear regression") && await w.locator(".res .rt-t").first().locator("tbody tr").count() === 5);
const grid = (title: string) => w.locator(".card", { hasText: title }).last();
ok("a count above means has no decimals", /count\s+200\s+200\s/.test(await grid("d.describe()").locator(".rt-t").innerText()));
const slope = w.locator(".rt-w").first(), was = await app.evaluate(({ clipboard }) => clipboard.readText()); // yours, put back after
await slope.getByLabel("Copy table").click(); await slope.locator(".m-i >> text=Copy table").click(); await w.waitForSelector(".toast:has-text('Copied')");
const clip = await w.evaluate(async () => { const [x] = await navigator.clipboard.read(); return { text: await (await x.getType("text/plain")).text(), html: await (await x.getType("text/html")).text() }; });
await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), was);
ok("a table copies as cells and as a table", clip.text.includes("\t") && /<td>/.test(clip.html));
ok("the warning is set apart", await w.locator(".warned", { hasText: "looks odd" }).count() === 1);
await w.locator(".res header >> text=Show as").first().click(); ok("and can be seen as R printed it", (await w.locator(".res .out").first().innerText()).includes("Residual standard error")); await w.locator(".res header >> text=Show as").first().click();
const area = w.locator(".thread .scroll"), h = await area.evaluate((e: any) => e.scrollHeight);
for (let i = 0, y = 0; y < h && i < 5; i++, y += 1250) { await area.evaluate((e: any, y: number) => (e.scrollTop = y), y); await w.waitForTimeout(300); await w.screenshot({ path: `${SHOTS}/output-${i}.png`, clip: { x: 248, y: 44, width: 1192, height: 1300 } }); }

await area.evaluate((e: any) => (e.scrollTop = 0)); await L("settings", { appearance: "dark" }); await w.setViewportSize({ width: 980, height: 640 }); await w.waitForTimeout(400); await w.screenshot({ path: SHOTS + "/output-small.png" });
ok("a result fits a small window", await w.locator(".res").first().evaluate((e: Element) => e.scrollWidth <= e.clientWidth + 1));
await w.setViewportSize({ width: 1440, height: 1500 }); await L("settings", { appearance: "light" });
await L("saveLatex"); const dir = readdirSync(P + "/paper").map((x) => `${P}/paper/${x}/main.tex`).at(-1)!, tex = readFileSync(dir, "utf8");
ok("the LaTeX has the estimates as a table", /Linear regression/.test(tex) && /\\texttt\{wt\} & \$-\$/.test(tex) && /\$<\$ 0\.001/.test(tex));
await L("buildPaper"); const paper = (await L("state")).paper; ok("and it compiles: " + paper.status + " " + (paper.detail ?? ""), paper.status === "done" || /LaTeX/.test(paper.detail));
await w.click('.composer .paper-link'); const doc = w.frameLocator("iframe.report").locator("main"); await doc.locator("p.res").first().waitFor();
ok("so does the report", (await doc.innerText()).includes("Welch Two Sample t-test")); await w.waitForTimeout(400); await w.screenshot({ path: SHOTS + "/output-report.png" });
await app.close(); console.log(bad ? `${bad} FAILED` : "all good"); process.exit(bad ? 1 : 0);
