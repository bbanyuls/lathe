// The scratchpad and the step map. Trying code must leave the thread exactly as it was, in all three languages,
// and the map must know what each step builds on.
import { APP, ELECTRON, MOD, S, SHOTS, _electron, list, until } from "../lib.ts";
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const is = (n: string, got: unknown, want: unknown) => { const a = JSON.stringify(got), b = JSON.stringify(want); ok(a === b ? n : `${n}: ${a}, not ${b}`, a === b); };

// Working out the map, without the app.
await build({ entryPoints: [APP + "/src/stepMap.ts"], bundle: true, format: "esm", outfile: S + "/stepMap.mjs", logLevel: "error" });
const { sets, reads, stepMap, reach, lanes } = await import(pathToFileURL(S + "/stepMap.mjs").href) as typeof import("../../src/stepMap");
const r = (code: string) => ({ lang: "r" as const, code }), py = (code: string) => ({ lang: "python" as const, code });
is("R sets", sets(r("fit <- lm(y ~ x,\n  data = d)\nf <- function(a) {\n  inner <- 1\n}; z = 2 # w <- 1")), ["fit", "f", "z"]);
is("Python sets", sets(py("a = 1\nb, c = 1, 2\ndef f(x):\n    y = 2\nplot(\n  k=1)\nif a == 1:\n    pass")).sort(), ["a", "b", "c", "f"]);
ok("reads a model", reads(r("summary(fit)"), "fit"));
ok("not in a string, a comment or a column", !reads(r("d$fit; cat('fit') # fit"), "fit") && !reads(py("d.fit\nprint('fit')  # fit"), "fit"));
ok("not as an argument's name", !reads(r("plot(1, main = 'a')"), "main") && !reads(r("f(fit = 1)"), "fit"));
ok("setting it first isn't reading it", !reads(r("fit <- lm(y ~ x)\nsummary(fit)"), "fit") && reads(r("d <- subset(d, a > 1)"), "d") && reads(py("d = d.dropna()"), "d"));
const step = (id: string, n: number, lang: string, code: string, made: string[] = []) => ({ id, n, lang, code, made: made.map((name) => ({ name })), status: "done" }) as any;
const m = stepMap([step("a", 1, "sql", "select * from 'gdp.csv'", ["panel"]), step("b", 2, "r", "fit <- lm(gdp ~ year, panel)"), step("c", 3, "r", "plot(fit)"), step("d", 4, "python", "panel = panel.dropna()", ["panel"]), step("e", 5, "sql", "select * from PANEL join shop.orders using (id)"), step("f", 6, "python", "print(fit)")], ["gdp.csv", "other.csv"], ["shop"]);
is("links", m.links.map((l) => `${l.from}>${l.to}:${l.names}`), ["gdp.csv>a:gdp.csv", "a>b:panel", "b>c:fit", "a>d:panel", "shop>e:shop", "d>e:panel"]);
is("sources that are read", m.sources.map((x) => x.name), ["gdp.csv", "shop"]);
is("upstream of the join", [...reach(m, "e", "up")].sort(), ["a", "d", "gdp.csv", "shop"]);
is("downstream of the first step", [...reach(m, "a", "down")].sort(), ["b", "c", "d", "e"]);
const drawn = lanes(m, ["gdp.csv", "shop", "a", "b", "c", "d", "e", "f"]);
ok("lines in the same lane never overlap", drawn.lanes.every((x, i) => drawn.lanes.every((y, j) => i === j || x.lane !== y.lane || x.bottom <= y.top || y.bottom <= x.top)));

const P = S + "/lathe-try", U = S + "/ud-try";
for (const d of [P, U]) rmSync(d, { recursive: true, force: true });
mkdirSync(P); cpSync(APP + "/demo/gdp.csv", P + "/gdp.csv");
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U } });
const w = await app.firstWindow();
await w.setViewportSize({ width: 1440, height: 960 });
w.on("pageerror", (e: Error) => { bad++; console.log("FAIL page error", e.message); });
const shot = async (n: string) => { await w.waitForTimeout(450); await w.screenshot({ path: `${SHOTS}/try-${n}.png` }); };
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
const state = async () => await L("state") as any;
const attempt = async (lang: string, code: string) => await L("tryCode", lang, code) as any;
await w.waitForFunction(() => !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
await L("settings", { appearance: "light" });
await L("runCode", "sql", "-- Growth by country\nselect country, arg_min(gdp, year) as start, 100 * (pow(arg_max(gdp, year) / arg_min(gdp, year), 1.0 / 33) - 1) as growth_pct\nfrom 'gdp.csv' group by country order by country", "growth");
await L("runCode", "sql", "-- Median income by year\nselect year, median(gdp) as gdp from 'gdp.csv' group by year order by year", "medians");
await L("runCode", "python", "# Richer half\nrich = growth[growth.start > growth.start.median()]\nlimits = [1, 2]\nlen(rich)");
await L("runCode", "r", "# Do poorer countries catch up?\nfit <- lm(growth_pct ~ log(start), growth)\nlog_model('Catch-up', fit)\nset.seed(7)");
await L("runCode", "r", "# Residuals of the fit\nplot(fitted(fit), resid(fit), pch = 19, col = palette()[2], xlab = 'Fitted', ylab = 'Residual')");
await L("runCode", "r", "# Income over time\nplot(medians$year, medians$gdp, type = 'l', lwd = 2, xlab = '', ylab = 'Median GDP per capita')");
ok("six steps ran: " + Object.values((await state()).steps).map((x: any) => x.error ?? "ok"), Object.values((await state()).steps).every((x: any) => x.status === "done"));

// Nothing a try does may last.
const before = await state(), same = async () => { const now = await state(); return JSON.stringify([now.items, now.steps, now.tables]) === JSON.stringify([before.items, before.steps, before.tables]); };
const g = await attempt("r", "growth$start <- 0; growth <<- growth[1:3, ]; extra <<- 1; rm(fit); options(digits = 3); library(splines); head(growth, 2)");
ok("R shows its table", g.ok && g.grid.rows.length === 2 && g.grid.header.join() === "country,start,growth_pct");
const after = await attempt("r", "c(nrow(growth), exists('extra'), exists('fit'), getOption('digits'), 'package:splines' %in% search(), sum(growth$start == 0))");
ok("R is as it was: " + after.stdout.trim(), /152\s+0\s+1\s+7\s+0\s+0/.test(after.stdout));
const q = await attempt("python", "growth['start'] = 0\nrich.drop(rich.index, inplace=True)\nlimits.append(3)\nnew = 1\nimport os; os.chdir('/')\ngrowth.head(3)");
ok("Python shows its table", q.ok && q.grid.rows.length === 3 && q.grid.rows[0][1] === "0");
const back = await attempt("python", "import os\nprint(int((growth.start == 0).sum()), len(rich), limits, 'new' in globals(), os.getcwd().endswith('lathe-try'))");
ok("Python is as it was: " + back.stdout.trim(), back.stdout.trim() === "0 76 [1, 2] False True");
const t = await attempt("sql", "create table kept_by_mistake as select 1 as a; select count(*) as n from kept_by_mistake");
const gone = await attempt("sql", "select * from kept_by_mistake");
ok("SQL shows its table and drops what it made", t.ok && t.grid.rows[0][0] === "1" && !gone.ok && /kept_by_mistake/.test(gone.error));
ok("SQL works again after an error, on tables from any language", (await attempt("sql", "select count(*) from rich")).grid.rows[0][0] === "76");
const bang = await attempt("r", "growth <<- NULL; stop('no')");
ok("an error is reported, and undone too", !bang.ok && bang.error === "no" && (await attempt("r", "nrow(growth)")).stdout.includes("152"));
const luck = (await attempt("r", "runif(1)")).stdout, luckPy = (await attempt("python", "import numpy as np\nnp.random.rand()")).stdout;
ok("the thread itself hasn't changed", await same());
await L("runCode", "r", "runif(1)"); await L("runCode", "python", "import numpy as np\nnp.random.rand()");
const last = (Object.values((await state()).steps) as any[]).slice(-2);
ok("kept code gives the number that was tried", last[0].stdout === luck && last[1].stdout === luckPy);

// In the window.
await w.keyboard.press(`${MOD}+j`); await shot("1-open");
await w.fill(".find input", "catch"); ok("finding a model by name", await w.locator(".r-all button").count() === 1);
await w.fill(".find input", "zzz"); ok("says when nothing matches", await w.locator(".r-all .none").isVisible());
await w.fill(".find input", "scratch"); await w.keyboard.press("Enter"); await w.waitForSelector(".scratch");
ok("starts from a query on the newest table: " + await w.locator(".scratch textarea").inputValue(), /^select \*\nfrom rich/.test(await w.locator(".scratch textarea").inputValue()));
await w.fill(".scratch textarea", "select country, round(growth_pct, 2) as growth\nfrom growth\nwhere start < 1000\norder by growth desc"); await w.keyboard.press(`${MOD}+Enter`);
await w.waitForSelector(".tried .dt tbody tr"); await shot("2-sql");
await w.click('.scratch .seg >> text="R"'); await w.fill(".scratch textarea", "hist(growth$growth_pct, breaks = 20, col = palette()[2], border = NA, main = '', xlab = 'Growth, % a year')"); await w.keyboard.press(`${MOD}+Enter`);
await w.waitForSelector(".tried .plot-frame img"); await shot("3-r");
await w.click('.scratch .seg >> text="SQL"'); ok("each language keeps its code", (await w.locator(".scratch textarea").inputValue()).includes("start < 1000"));
await w.fill(".as-name", "poor"); await w.click('.scratch >> text="Keep as a step"');
await until(w, (s) => s.tables.poor); ok("keeping makes a step and its table", await w.locator('.scratch >> text="Kept"').isDisabled());
await w.keyboard.press(`${MOD}+j`); await w.keyboard.press(`${MOD}+Shift+j`);
ok("the shortcut opens it, with the result still there", await w.locator(".tried .dt").isVisible());

await list(w); await w.click('.tools >> text="Step map"'); await w.waitForSelector(".map-rows"); await shot("4-map");
await w.locator(".map-rows button", { hasText: "Do poorer countries" }).click();
const said = await w.locator(".map-say p").innerText();
ok(said, said === "Step 4 reads growth from step 1. If you change it, step 5 may change too.");
await shot("5-map-step");
await w.locator(".map-rows button", { hasText: "gdp.csv" }).click(); ok("a file feeds everything built on it", (await w.locator(".map-say p").innerText()).startsWith("gdp.csv feeds steps 1, 2, 3, 4, 5, 6 and 9"));
await L("rerun", (Object.values((await state()).steps) as any[])[0].id, "-- Growth by country\nselect country, arg_min(gdp, year) as start, 100 * (pow(arg_max(gdp, year) / arg_min(gdp, year), 1.0 / 33) - 1) as growth_pct\nfrom 'gdp.csv' where country <> 'Spain' group by country order by country");
await w.waitForSelector(".map-rows .flag"); await L("settings", { appearance: "dark" }); await shot("6-map-stale-dark");
await w.setViewportSize({ width: 980, height: 680 }); await w.keyboard.press(`${MOD}+Shift+j`); await shot("7-small-dark");
ok("fits a small window", await w.locator(".pane").evaluate((el: HTMLElement) => el.scrollWidth <= el.clientWidth));
await app.close();
console.log(bad ? `${bad} FAILED` : "all good");
process.exit(bad ? 1 : 0);
