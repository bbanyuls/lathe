// "Does it hold?": refitting a logged model under other choices, checked against R's own lm() and glm(). Also the
// estimates table in the app, LaTeX and the report, vector figures, and an exported script that runs without Lathe.
import { APP, ELECTRON, S, SHOTS, _electron, list, until } from "../lib.ts";
import { build } from "esbuild";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1e-9, Math.abs(b));

// Planning, without the app.
await build({ entryPoints: [APP + "/src/holds.ts"], bundle: true, format: "esm", outfile: S + "/holds.mjs", logLevel: "error" });
const { plan, variables } = await import(pathToFileURL(S + "/holds.mjs").href) as typeof import("../../src/holds");
const vars = (t: string, want: string) => ok(`variables of ${t}: ${want}`, variables(t, true).join() === want);
vars("log(x):z", "x,z"); vars("poly(x, 2, raw = TRUE)", "x"); vars("I(x^2)", "x"); vars("np.log(gdp)", "gdp"); vars('C(g, Treatment(reference="a"))', "g"); vars("`my var`", "my var");
const p = plan({ columns: ["(Intercept)", "x", "I(x^2)", "z", "w", "gb", "gc", "z:w"], terms: ["(Intercept)", "x", "I(x^2)", "z", "w", "g", "g", "z:w"], formula: true, n: 100, influential: 3, own: "usual", errors: ["usual", "HC3"] }, "x");
ok("terms sharing a variable stay together", !("error" in p) && p.tied.join() === "I(x^2)" && p.controls.map((c) => c.label + c.columns).join("|") === "g5,6|z, w3,4,7");
ok("every combination, with and without the influential rows", !("error" in p) && p.specs.length === 8 && p.every && p.specs.every((s) => s.columns.includes(0) && s.columns.includes(1) && s.columns.includes(2)));
const many = plan({ columns: "abcdefghij".split(""), terms: "abcdefghij".split(""), formula: false, n: 100, influential: 0, own: "usual", errors: ["usual"] }, "a");
ok("many controls: each out, each alone, all, none", !("error" in many) && !many.every && many.specs.length === 20);

const M = S + "/lathe-holds", U = S + "/ud-holds";
for (const d of [M, U]) rmSync(d, { recursive: true, force: true });
mkdirSync(M);
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LANG: "", LC_ALL: "", LC_CTYPE: "", LATHE_PROJECT: M, LATHE_USER_DATA: U } });
const w = await app.firstWindow();
await w.setViewportSize({ width: 1440, height: 960 });
w.on("pageerror", (e: Error) => { bad++; console.log("FAIL page error", e.message); });
const shot = async (n: string) => { await w.waitForTimeout(400); await w.screenshot({ path: `${SHOTS}/holds-${n}.png` }); };
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
const steps = async () => Object.values((await L("state")).steps) as any[];
await w.waitForFunction(() => !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });

// Schooling looks as if it raises wages, but part of that is ability; region barely matters.
await L("runCode", "r", `# Wages, schooling and ability
set.seed(4); n <- 240
ability <- rnorm(n); schooling <- 12 + 1.6 * ability + rnorm(n, sd = 1.4)
wages <- data.frame(ability, schooling, experience = runif(n, 0, 30), region = sample(c("north", "south", "west"), n, TRUE))
wages$wage <- with(wages, 9 + 0.12 * schooling + 1.5 * ability + 0.08 * experience + rnorm(n, sd = 1.6))
wages$tiny <- wages$wage * 1e-6
wages$high <- as.integer(wages$wage > median(wages$wage))`);
await L("runCode", "r", `# Three wage models
short <- lm(wage ~ schooling, wages); log_model("Schooling only", short)
full <- lm(wage ~ schooling + ability + experience + region, wages); log_model("With controls", full)
log_model("Robust", full, robust = TRUE)`);
await L("runCode", "r", "# Odds of a high wage\nlog_model('High wage', glm(high ~ schooling + ability, wages, family = binomial))\nlog_model('Tiny', lm(tiny ~ schooling, wages))");
await L("runCode", "python", "# The same model in Python\nimport statsmodels.formula.api as smf\nlog_model('With controls, Python', smf.ols('wage ~ schooling + ability + experience + C(region)', wages).fit())\nlog_model('Weighted', smf.wls('wage ~ schooling', wages, weights=wages.experience + 1).fit())");
const all = await steps();
ok("steps ran: " + all.map((x) => x.error ?? "ok").join(", "), all.every((x) => x.status === "done"));
ok("a very small R estimate keeps its digits", Math.abs(all[2].models[1].coefs[1].est) > 1e-8 && Math.abs(all[2].models[1].coefs[1].est) < 1e-5);

const h = await L("holds", all[1].id, 1, "schooling"), hp = await L("holds", all[3].id, 0, "schooling");
ok(`3 controls, rows and errors: ${h.versions?.length} versions`, h.versions?.length === 32 && h.controls.join() === "ability,experience,region" && !h.failed);
const own = h.versions[0], c = all[1].models[1].coefs[1];
ok("the first version is the model itself", own.without.length === 0 && !own.calm && near(own.est, c.est) && near(own.lo, c.lo) && near(own.hi, c.hi) && near(own.p, c.p));
const rob = h.versions.find((v: any) => !v.without.length && !v.calm && v.errors === "HC3"), rc = all[1].models[2].coefs[1];
ok("HC3 agrees with log_model(robust = TRUE)", near(rob.lo, rc.lo) && near(rob.hi, rc.hi));
ok(`R and Python agree on all ${hp.versions?.length} versions`, hp.versions?.length === 32 && h.versions.every((v: any) => hp.versions.some((q: any) => q.calm === v.calm && q.errors === v.errors && q.without.map((x: string) => x.replace("C(region)", "region")).sort().join() === [...v.without].sort().join() && near(q.est, v.est) && (v.errors === "HC3" || near(q.lo, v.lo)))));
await L("runCode", "r", "# Checked by hand\nd <- cooks.distance(full); keep <- d <= 4 / length(d)\nby_hand <- data.frame(est = c(coef(lm(wage ~ schooling + experience, wages))[[2]], coef(lm(wage ~ schooling + ability + region, wages[keep, ]))[[2]]), n = c(nrow(wages), sum(keep)))");
const hand = (await L("sample", "by_hand")).rows.map((r: string[]) => r.map(Number)), at = (without: string, calm: boolean) => h.versions.find((v: any) => v.without.join() === without && v.calm === calm);
ok("versions match lm() fitted by hand", near(at("ability,region", false).est, hand[0][0]) && near(at("experience", true).est, hand[1][0]) && at("experience", true).n === hand[1][1]);
// The table changes after the fit: the check must still use the rows the model saw.
await L("runCode", "r", "# Change the table afterwards\nwages <- wages[1:50, ]");
ok("a later change to the table doesn't leak in", near((await L("holds", all[1].id, 1, "schooling")).versions[5].est, h.versions[5].est));
const g = await L("holds", all[2].id, 0, "schooling");
ok("logistic models work, with their own errors", g.versions?.length === 4 && near(g.versions[0].est, all[2].models[0].coefs[1].est) && near(g.versions[0].hi, all[2].models[0].coefs[1].hi));
const wls = await L("holds", all[3].id, 1, "schooling");
ok("a model it can't refit fairly says so: " + wls.error, wls.error?.includes("OLS") && !wls.gone);

// In the app.
await L("settings", { appearance: "light" });
await list(w); await w.locator(".r-list .var:has(.r-metric)", { hasText: "With controls" }).first().click();
await w.waitForSelector(".holds");
await w.locator('.holds >> text="Check"').click();
await w.waitForSelector(".curve .ver.own", { timeout: 30000 });
const say = await w.locator(".holds-say").innerText();
ok("says what the answer hangs on: " + say, say.startsWith("The direction holds, the size doesn’t") && say.includes("with ability"));
ok("all versions are drawn", await w.locator(".curve .ver").count() === 32);
await w.locator(".holds").evaluate((e: Element) => e.scrollIntoView({ block: "end" })); await shot("1-curve");
await w.locator(".curve-l label", { hasText: "ability" }).locator("input").click();
ok("holding a control halves the versions", await w.locator(".curve .ver").count() === 16 && !(await w.locator(".holds-say").innerText()).includes("32"));
await w.locator(".curve svg").focus(); await w.keyboard.press("ArrowRight");
ok("arrow keys read out a version: " + (await w.locator(".curve-now").innerText()).replace(/\n/g, " "), !(await w.locator(".curve-now").innerText()).includes("This model"));
await w.locator(".curve-l label", { hasText: "ability" }).locator("input").click();
await w.click('text="Add to notes"');
await until(w, (s) => s.items.some((i: any) => i.kind === "note" && i.text.includes("Fitted 32 ways")));
const items = (await L("state")).items, n = items.findIndex((i: any) => i.kind === "note");
ok("the note goes under its step and links to it", items[n - 1].id === all[1].id && items[n].text.includes("[[Step 2]]") && await w.locator(".note .nref.lost").count() === 0 && await w.locator(".note .nref").count() > 4);
await shot("2-note");

await w.locator(".results").evaluate(() => document.querySelector(".m-bar")!.scrollIntoView()); await w.click('.m-bar >> text="Estimates"');
await w.waitForSelector(".et");
ok("models side by side with standard errors", await w.locator(".et thead button").count() === 7 && /\(0\.\d+\)/.test(await w.locator(".et tbody").innerText()));
await shot("3-estimates");
await w.click('.m-bar >> text="95% intervals"');
ok("or with intervals", /\[-?0\.\d+, -?\d/.test(await w.locator(".et tbody").innerText()));
const tex = await L("modelsTex", "se");
ok("LaTeX: at most five models a table", (tex.match(/begin\{table\}/g) ?? []).length === 2 && tex.includes("standard errors in parentheses") && tex.includes("\\begin{tabular}{lccccc}"));
await L("settings", { appearance: "dark" }); await w.setViewportSize({ width: 1180, height: 760 }); await shot("4-dark-small");
await w.locator(".holds").scrollIntoViewIfNeeded(); await shot("5-dark-curve");
ok("nothing in the panel is wider than it", await w.locator(".model-board").evaluate((e: HTMLElement) => e.scrollWidth <= e.clientWidth + 1));

// Vector figures and a script that runs on its own.
await L("runCode", "r", "# Wages by schooling\nplot(full$model$schooling, full$model$wage, xlab = 'Schooling \u2013 years', ylab = 'Wage')");
await L("runCode", "python", "# Residuals\nimport matplotlib.pyplot as plt\nplt.hist([1, 2, 2, 3])\nplt.title('Caf\u00e9')\nplt.show()");
const figs = (await steps()).filter((x) => x.plots.length), white = { bg: "#ffffff", fg: "#111111", fg2: "#444444", line: "#888888", grid: "#dddddd", cycle: ["#336699", "#cc6633"], format: "pdf" };
for (const f of figs) {
  const file = await L("exportFigure", f.plots[0], f.title, white);
  ok(`${f.lang} figure as a vector PDF`, file.endsWith(".pdf") && readFileSync(file).subarray(0, 5).toString() === "%PDF-" && !readFileSync(file).includes("/Subtype /Image"));
}
await L("runCode", "r", "# Accents\ncat(l10n_info()[[2]], nchar('año'))");
ok("R reads accents even when the app has no locale", (await steps()).at(-1).stdout.trim() === "TRUE 3");
await w.locator(".figure-image").last().click(); await w.locator(".step-pane figcaption").getByLabel("Save figure").click(); await shot("7-save");
await w.click('.step-pane .m-i:has-text("Vector, for a journal")'); await w.waitForSelector("text=/Saved exports.*pdf/", { timeout: 60000 });
ok("the vector export is one click from the figure", true);
const main = await L("saveLatex", white), dir = main.replace(/main\.tex$/, "");
ok("LaTeX export uses the vector figures", readdirSync(dir).filter((f) => f.endsWith(".pdf")).length === 2 && readFileSync(main, "utf8").includes("{figure-7-1.pdf}"));
const doc = readFileSync(main, "utf8");
ok("the check sits in its own step's section", doc.indexOf("Fitted 32 ways") > doc.indexOf("\\label{step:2}") && doc.indexOf("Fitted 32 ways") < doc.indexOf("\\label{step:3}"));
ok("powers of ten are typeset", /\$\\times10\^\{-7\}\$/.test(doc) && !/\de\$?-/.test(doc.split("appendix")[0]));
ok("and has the estimates and the note", readFileSync(main, "utf8").includes("tab:estimates") && readFileSync(main, "utf8").includes("Fitted 32 ways"));

await w.setViewportSize({ width: 1440, height: 960 }); await L("settings", { appearance: "light" });
await w.click(".paper-link"); await w.waitForSelector("iframe.report");
const est = w.frameLocator("iframe.report").locator("table.est");
await est.scrollIntoViewIfNeeded(); await shot("6-report");
ok("the report prints the estimates side by side", (await est.innerText()).includes("With controls"));

const qmd = readFileSync(await L("saveScript"), "utf8");
const chunks = [...qmd.matchAll(/```\{r\}\n([\s\S]*?)```/g)].map((m) => m[1]).filter((x) => !x.includes("by_hand"));
writeFileSync(M + "/alone.R", chunks.join("\n"));
let printed = ""; try { printed = execFileSync("Rscript", ["alone.R"], { cwd: M, encoding: "utf8" }); } catch (e: any) { printed = String(e.stderr); }
ok("the exported script defines log_model, so it runs without Lathe", printed.includes("With controls") && printed.includes("Coefficients"));
writeFileSync(M + "/again.qmd", qmd); await L("openNotebook", M + "/again.qmd");
ok("opened again in Lathe, the stand-in is left out", (await steps()).length > 0 && !(await steps()).some((x) => /log_model <- function|def log_model/.test(x.code)));

console.log(bad, "failures"); await app.close();
process.exit(bad ? 1 : 0);
