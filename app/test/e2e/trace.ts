// Numbers in an answer lead back to the step that printed them; the ones no step printed are marked.
// First the matching rules on their own, then the real app with a saved answer (no AI call).
import { APP, ELECTRON, MOD, S, SHOTS, _electron, list } from "../lib.ts";
import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const P = S + "/lathe-trace", U = S + "/ud-trace";
for (const d of [P, U]) rmSync(d, { recursive: true, force: true });
mkdirSync(P); cpSync(APP + "/demo/gdp.csv", P + "/gdp.csv");

const js = path.join(S, "trace.mjs");
await build({ entryPoints: [APP + "/src/trace.ts"], outfile: js, bundle: true, format: "esm" });
const { trace, evidence, proseOnly } = await import(pathToFileURL(js).href);
const step = (n: number, stdout: string, more = {}) => ({ id: "s" + n, n, status: "done", stdout, made: [], models: [], ...more });
const from = (stdout: string) => evidence([{ kind: "step", id: "s1" }], { s1: step(1, stdout) });
const verdict = (text: string, stdout: string) => trace(text, from(stdout)).map((x: any) => (x.source ? "yes" : "no")).join();
const cases: [string, string, string, string][] = [
  ["rounds at the written precision", "It is 0.27.", "r2 0.2741", "yes"],
  ["a near miss is not a match", "It is 0.29.", "r2 0.2741", "no"],
  ["a share written as a percentage", "It rose 27.4%.", "0.2741", "yes"],
  ["a fraction isn't scaled without a % sign", "It rose 27.4 points.", "0.2741", "no"],
  ["thousands separators and signs", "It lost 5,168 rows, a change of 3.25.", "5168 rows, -3.2519", "yes,yes"],
  ["Spanish percentages and thousands", "El 22,1% de 1.679 diarios y 8,9 puntos", "22.1 1679 8.92", "yes,yes,yes"],
  ["Spanish near miss", "El 26,6%", "26.5", "no"],
  ["millions", "About 1.4 million people.", "1384221", "yes"],
  ["scientific notation", "The slope is 0.0012.", "1.2e-03", "yes"],
  ["years, small counts and 95% are left alone", "In 1970, 5 countries had a 95% interval at p < 0.05.", "", ""],
  ["the years between two years are a sum anyone can do", "From 1970 to 2003 it grew. Over 33 years that adds up.", "", ""],
  ["other counts of years still need a source", "From 1970 to 2003 it grew. Over 21 years that adds up.", "", "no"],
  ["both ends of a range", "Between 0.21 and 0.33 (0.21–0.33).", "0.2100 0.3300", "yes,yes,yes,yes"],
  ["rounded to tens and hundreds", "Madrid earns €28,100, which is €7,370 more, by €6,600 to €8,700.", "28094.878 7372 6555 8681", "yes,yes,yes,yes"],
  ["not to a figure further off", "It is 28,100, or 7,370.", "28161 7376", "no,no"],
  ["one digit and zeros could stand for too much", "It is about 7,000.", "7372", "no"],
  ["names and versions aren't numbers", "Use HC3, x12 and R 4.6.1.", "", ""],
];
for (const [name, text, out, want] of cases) ok(name, verdict(text, out) === want);
const filtered = evidence([{ kind: "step", id: "s1" }], { s1: step(1, "", { lang: "sql", code: "SELECT * FROM people WHERE age BETWEEN 18 AND 29" }) });
ok("both SQL bounds are sourced only together", trace("18 a 29 años", filtered).filter((n: any) => n.source?.range).length === 2 && !trace("29 people", filtered)[0].source);
ok("an earlier answer can't draw on a later step", evidence([], { s1: step(1, "42.5") }).length === 0);
ok("a failed step is not evidence", evidence([{ kind: "step", id: "s1" }], { s1: step(1, "42.5", { status: "error" }) }).length === 0);
ok("of several that round to it, the nearest is the source", trace("Up to 8,700.", from("8650 8681"))[0].source.raw === "8681");
ok("a newer step comes before a nearer number", trace("It is 20,700.", evidence([{ kind: "step", id: "s1" }, { kind: "step", id: "s2" }], { s1: step(1, "20682"), s2: step(2, "20722.425") }))[0].source.step === "s2");
ok("code and formulas are skipped in the paper's check", trace(proseOnly("`x = 44.4` and $a = 55.5$ but 66.6"), []).length === 1);

const env = { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U };
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env });
const w = await app.firstWindow();
await w.waitForFunction(() => !!document.querySelector('.app[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
const run = async (page: typeof w, mode: string, code: string) => {
  const n = (await page.locator(".card").count()) + 1;
  await page.click(".compose-tools"); await page.click(`.compose-menu >> text="${mode}"`);
  await page.fill(".composer textarea", code); await page.keyboard.press(`${MOD}+Enter`);
  await page.waitForFunction((n) => document.querySelectorAll(".card .stat.done, .card .stat.error").length >= n, n, { timeout: 60000 });
};
await run(w, "SQL", "-- Median GDP per capita by year\nselect year, round(median(gdp), 1) as median_gdp\nfrom 'gdp.csv' group by year order by year");
await run(w, "R", "# Growth and starting income\ng <- read.csv('gdp.csv')\na <- g[g$year == 1970, c('country', 'gdp')]; b <- g[g$year == 2003, c('country', 'gdp')]\nm <- merge(a, b, by = 'country')\nm$growth <- 100 * ((m$gdp.y / m$gdp.x)^(1/33) - 1)\nm$start <- log(m$gdp.x)\nfit <- lm(growth ~ start, m)\nlog_model('Growth on starting income', fit)\nsummary(m$growth)");
for (let k = 0; k < 3; k++) await run(w, "Python", `# Later step ${k + 1}\n${k + 1}`);
const st = await w.evaluate(() => (window as any).lathe.state());
const model = Object.values(st.steps as Record<string, any>).find((x) => x.models?.length)!;
const [, slope] = model.models[0].coefs;
const [, , median, mean] = model.stdout.trim().split("\n").at(-1).trim().split(/\s+/).map(Number);
await app.close();

const dir = P + "/.lathe", file = `${dir}/threads/${JSON.parse(readFileSync(dir + "/project.json", "utf8")).active}/thread.json`;
const saved = JSON.parse(readFileSync(file, "utf8"));
saved.items.unshift({ kind: "you", text: "Do poorer countries catch up with richer ones?" });
saved.items.push({ kind: "say", text: `Not clearly. Income per person grew **${mean.toFixed(1)}%** a year on average across ${model.models[0].n} countries. Starting out richer goes with ${slope.est < 0 ? "slower" : "faster"} growth: the slope is ${slope.est.toFixed(2)} (95% interval ${slope.lo.toFixed(2)} to ${slope.hi.toFixed(2)}).\n\nAt that rate the gap would halve in about 87.3 years.` });
writeFileSync(file, JSON.stringify(saved));

const again = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env });
const p = await again.firstWindow();
p.on("pageerror", (e: Error) => { bad++; console.log("ERR", e.message); });
await p.setViewportSize({ width: 1440, height: 900 });
await p.waitForSelector(".answer .nref");
ok("five numbers traced, one not", (await p.locator(".nref:not(.lost)").count()) === 5 && (await p.locator(".nref.lost").allInnerTexts()).join() === "87.3");
ok("the answer says which", (await p.locator(".traced").innerText()).includes("No step above printed 87.3"));
await p.screenshot({ path: `${SHOTS}/trace-1-answer.png` });
const value = p.locator(".nref:not(.lost)").first(), preview = p.getByRole("tooltip");
await value.hover();
await preview.waitFor();
const hint = await preview.innerText();
ok("the preview shows both possible raw matches without opening a step", hint.includes("step 2") && hint.includes(`${median}, ${mean}`) && await p.locator(".card mark").count() === 0);
await preview.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
await p.screenshot({ path: `${SHOTS}/trace-preview.png` });
await p.fill(".composer textarea", "@gdp");
await p.waitForSelector(".link-menu.above");
await preview.waitFor();
await p.keyboard.press("Escape");
await preview.waitFor({ state: "hidden" });
ok("hover leaves Escape available to the composer", await p.locator(".link-menu").count() === 0);
await p.fill(".composer textarea", "");
await p.mouse.move(10, 10);
await p.evaluate(() => (window as any).lathe.settings({ appearance: "dark" }));
await p.waitForSelector('html[data-mode="dark"]');
const missing = p.locator(".nref.lost");
await p.locator(".nref:not(.lost)").last().focus();
await missing.evaluate(el => { el.closest(".thread .scroll")!.scrollTop = 0; });
await p.keyboard.press("Tab");
await missing.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
ok("tabbing to an offscreen number keeps the preview after scrolling", await missing.evaluate(el => el === document.activeElement) && (await preview.allInnerTexts()).join().includes("No step"));
await p.screenshot({ path: `${SHOTS}/trace-missing.png` });
await value.click();
await p.waitForSelector(".card mark");
const marks = await p.locator("mark").allInnerTexts();
ok("a click opens the step and marks every value that fits, mean and median: " + marks.join(", "), marks.length === 2 && marks.map(Number).includes(mean));
await p.waitForTimeout(700);
ok("the value is on screen", await p.locator("mark").first().evaluate((el) => { const r = el.getBoundingClientRect(); return r.top > 40 && r.bottom < innerHeight; }));
await p.screenshot({ path: `${SHOTS}/trace-2-source.png` });
await p.locator(".nref", { hasText: slope.est.toFixed(2) }).click();
ok("a model's number opens the Models tab", await p.waitForSelector(".md").then(() => true, () => false));
await p.locator(".traced button").click();
ok("asking for the working drafts a question", (await p.inputValue(".composer textarea")).includes("87.3"));
await p.fill(".composer textarea", "");
await p.click(".paper-link");
ok("the paper warns about it too", (await p.locator(".paper-lost").innerText()).includes("87.3"));
await p.waitForTimeout(400);
await p.screenshot({ path: `${SHOTS}/trace-3-paper.png` });
await again.close();
console.log(bad, "failures"); process.exit(bad ? 1 : 0);
