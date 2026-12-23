// Everyday moves (point at things with @, find in the thread, look at a file, bring back a question), on a project
// with the awkward names, wide tables and long output that real ones have.
import { APP, ELECTRON, MOD, S, SHOTS, _electron, list, until } from "../lib.ts";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const P = S + "/Encuesta de hogares 2026 – Comunidad de Madrid (versión final)", U = S + "/ud-flow";
for (const d of [P, U]) rmSync(d, { recursive: true, force: true });
mkdirSync(P + "/data", { recursive: true });
const long = "Área metropolitana de Donostia / San Sebastián, incluidos los municipios limítrofes";
const cols = Array.from({ length: 60 }, (_, i) => `p${i + 1}_satisfaccion_con_el_servicio_publico`);
const FILE = "l'enquête sur les ménages, résidences secondaires (définitif) v12.csv";
writeFileSync(`${P}/data/${FILE}`, ["région,revenu,part", `"${long}",1234567.891,0.0000213`, `Jo,,0.5`, ...Array.from({ length: 300 }, (_, i) => `Région ${i},${i * 1000},0.1`)].join("\n"));
writeFileSync(`${P}/data/wide.csv`, [cols.join(","), ...Array.from({ length: 4 }, (_, i) => cols.map((_, j) => i * j).join(","))].join("\n"));
const start = async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, PYTHONIOENCODING: "cp1252" } }); // as Python reads on Windows
  const w = await app.firstWindow();
  await w.setViewportSize({ width: 1440, height: 960 });
  w.on("pageerror", (e: Error) => { bad++; console.log("FAIL page error", e.message); });
  await w.waitForFunction(() => !!document.querySelector('.app[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
  return { app, w };
};
let { app, w } = await start();
const shot = async (n: string) => { await w.waitForTimeout(450); await w.screenshot({ path: `${SHOTS}/flow-${n}.png` }); };
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
/** Elements whose content runs out of a box that neither scrolls nor cuts it with an ellipsis, and buttons pushed out of the window. */
const spills = () => w.evaluate(() => [...document.querySelectorAll<HTMLElement>(".app button, .app .card-h, .app .tab, .app .t-head, .app .part, .app .find-bar, .app .composer")].flatMap((e) => {
  const r = e.getBoundingClientRect(), st = getComputedStyle(e);
  if (!r.width || st.visibility === "hidden" || e.closest(".rt-s, .dt-wrap, .tabs, .out, .et-w")) return [];
  return r.right > innerWidth + 1 || (e.scrollWidth > e.clientWidth + 2 && st.overflowX === "visible" && st.display !== "inline") ? [`${e.className || e.tagName}: ${e.innerText.slice(0, 40)}`] : [];
}));
const fits = async (n: string) => { const x = await spills(); ok(`nothing spills, ${n}${x.length ? ": " + [...new Set(x)].slice(0, 6).join(" | ") : ""}`, !x.length); };

await L("settings", { appearance: "light" });
await shot("1-start"); await fits("on a new thread");
await w.click('[title="Look at data/wide.csv"]');
await w.waitForSelector(".dt tbody tr");
ok("wide tables scroll inside the panel", await w.locator(".dt-wrap").evaluate(e => e.scrollWidth > e.clientWidth));
await w.keyboard.press(`${MOD}+k`);
await w.fill(".palette input", "menages enquete");
ok("find a file without typing accents", (await w.innerText(".prow.on")).includes(FILE));
await w.keyboard.press("Enter"); await w.waitForSelector(".dt th:has-text('revenu')");
ok("the last column reaches the panel edge", await w.locator(".dt-wrap").evaluate(e => e.querySelector("th:nth-child(4)")!.getBoundingClientRect().right >= e.getBoundingClientRect().left + e.clientWidth - 2));
ok("a file opens with its rows and their count", /first 200 of 302 rows/.test(await w.locator(".g-tools").innerText()));
ok("a very small share keeps its digits, a missing value reads NA", (await w.locator(".dt tbody tr").nth(0).innerText()).includes("0.0000213") && (await w.locator(".dt tbody tr").nth(1).innerText()).includes("NA"));
const income = w.locator(".dt th button", { hasText: "revenu" });
for (const direction of ["ascending", "descending"]) {
  await income.click();
  ok("missing income stays last when " + direction, (await w.locator(".dt tbody tr").last().innerText()).includes("Jo"));
}
await income.click();
await w.click('.t-head >> text="Chart"');
await w.waitForSelector(".chart-summary");
const kinds = w.locator(".chart-kinds button"), fields = w.locator(".chart-fields select");
await kinds.getByText("Scatter").click();
await w.waitForSelector(".chart-preview:not(.busy) h3:has-text('against')");
ok("the chart uses all 302 rows and says one is left out: " + await w.innerText(".chart-foot"), /301 rows · 1 left out/.test(await w.innerText(".chart-foot")));
const [across, up] = [await fields.nth(0).inputValue(), await fields.nth(1).inputValue()];
await fields.nth(0).selectOption(up);
ok("choosing the other axis swaps the pair", await fields.nth(0).inputValue() === up && await fields.nth(1).inputValue() === across);
await kinds.getByText("Histogram").click();
await w.waitForSelector(".chart-preview:not(.busy) h3:has-text('Distribution')");
ok("a distribution says where its middle is", /Half of the values lie between .+ around a median of/.test(await w.innerText(".chart-summary")));
await w.click('.t-head >> text="Rows"');
ok("previewing a file creates no steps", Object.keys((await L("state")).steps).length === 0);
await shot("2-file"); await fits("with the file open");
await w.click('text="Load into thread"');
await until(w, (s) => Object.keys(s.tables).length === 1);
const made = Object.keys((await L("state")).tables)[0]; ok("loads under a name every language can use: " + made, made === "l_enquete_sur_les_menages_residences_secondaires_definitif_v12");
await L("runCode", "sql", `-- ${long}, comparaison de la part des résidences secondaires\nselect * from 'data/wide.csv'`, "wide_answers_to_every_question_of_the_survey");
await L("runCode", "python", "# Print everything\nfor i in range(3000): print('line', i)\nprint('x' * 400)");
await L("runCode", "python", "# Many tables\nfor i in range(1, 25): globals()[f'draw_{i}'] = pd.DataFrame({'x': range(i)})");
await L("runCode", "r", "# One row\ndata.frame(estimate = 0.00002, note = 'only one')");
await L("runCode", "python", "# It fails\ndef f(x): return x['a column that is not there']\nf(" + made + ")");
await L("addNote"); await w.fill(".note.editing textarea", "The share is tiny. See [[step 1]]."); await w.keyboard.press(`${MOD}+Enter`);
await w.waitForSelector(".note .wl"); await shot("3-thread"); await fits("in a long thread");

// @ in the message box.
await w.click(".composer textarea"); await w.keyboard.type("Plot @draw_2"); await w.waitForSelector(".link-menu.above");
ok("@ offers tables", (await w.locator(".link-menu b").first().innerText()) === "draw_2"); await shot("4-mention");
await w.keyboard.press("Escape"); ok("Esc closes only the list", await w.locator(".link-menu").count() === 0 && (await w.locator(".composer textarea").inputValue()) === "Plot @draw_2");
await w.fill(".composer textarea", ""); await w.keyboard.type("Explain @one r"); await w.keyboard.press("Enter"); await w.keyboard.type("please");
ok("a step goes in by number and title: " + await w.locator(".composer textarea").inputValue(), (await w.locator(".composer textarea").inputValue()) === "Explain step 5 (One row) please");
await w.fill(".composer textarea", ""); await w.keyboard.type("me@example.com"); ok("an address isn't a mention", await w.locator(".link-menu").count() === 0);
await w.fill(".composer textarea", "");

// Find.
await w.keyboard.press(`${MOD}+f`); await w.keyboard.type("share"); 
ok("finds what's in the thread: " + await w.locator(".find-bar .dim").innerText(), (await w.locator(".find-bar .dim").innerText()) === "1 of 1");
await w.fill(".find-bar input", "line"); await w.keyboard.press("Enter"); ok("steps through matches", (await w.locator(".find-bar .dim").innerText()).startsWith("2 of")); await shot("5-find");
await w.keyboard.press("Escape"); ok("Esc closes it and goes back to the message", await w.locator(".find-bar").count() === 0 && await w.locator(".composer textarea").evaluate((e: Element) => e === document.activeElement));

for (const [n, tool] of [["map", "Step map"], ["scratch", "Scratchpad"], ["report", "Report"]]) { await list(w); await w.locator(".tools button", { hasText: tool }).click(); await w.waitForTimeout(500); await fits(`in the ${n}`);
  if (n === "map") ok("the map knows a file with an apostrophe in its name", (await w.locator(".pane").innerText()).includes(FILE));
  if (n === "report") { const text = await w.frameLocator("iframe.report").locator("main").innerText(); ok("the report has its whole title, and leaves out working data: a 60-column table, a loop's 24 tables", text.includes("v12") && !text.includes("Many tables") && !text.includes("p1_satisfaccion") && text.includes("only one")); } await shot("6-" + n); }
await L("settings", { appearance: "dark", fontSize: 15 }); await w.setViewportSize({ width: 980, height: 640 });
await fits("in a small window with large text"); await shot("7-small-large-text");
await w.keyboard.press(`${MOD}+j`); await fits("without the panel"); await shot("8-small-thread");
await w.keyboard.press(`${MOD}+k`); await shot("9-palette"); await w.keyboard.press("Escape");

// ↑ brings back the last question.
await w.waitForTimeout(500); await app.close();
const dir = P + "/.lathe", file = `${dir}/threads/${JSON.parse(readFileSync(dir + "/project.json", "utf8")).active}/thread.json`, saved = JSON.parse(readFileSync(file, "utf8"));
saved.items.push({ kind: "you", text: "Which region has the largest share?" }, { kind: "say", text: "Jo, at 0.5." }); writeFileSync(file, JSON.stringify(saved));
({ app, w } = await start()); await w.click(".composer textarea"); await w.keyboard.press("ArrowUp");
ok("↑ brings back the last question", (await w.locator(".composer textarea").inputValue()) === "Which region has the largest share?");
await w.setViewportSize({ width: 1440, height: 960 }); await L("settings", { appearance: "light", fontSize: 13 }); await shot("10-answer");
const box = w.locator(".composer textarea"), spare = () => box.evaluate((e: HTMLElement) => e.scrollHeight - e.clientHeight);
await L("settings", { fontSize: 16 }); await w.waitForTimeout(300); ok("the message box keeps its text in view when the text size changes", (await spare()) <= 0);
await box.fill(Array(5).fill("A line of the question").join("\n")); ok("and grows with a long message", (await spare()) <= 0 && (await box.boundingBox())!.height > 100);
await box.fill(Array(60).fill("A line of the question").join("\n")); ok("up to a limit", (await box.boundingBox())!.height <= 260);
await box.fill(""); await L("settings", { fontSize: 13 });
await app.close();
console.log(bad ? `${bad} FAILED` : "all good");
process.exit(bad ? 1 : 0);
