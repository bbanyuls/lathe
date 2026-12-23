// Notes and notebooks: the reader's rules on their own, then the real app opening an R Markdown file,
// writing notes with links, and exporting a script that opens again the same.
import { APP, ELECTRON, FIX, MOD, S, SHOTS, _electron, list, until } from "../lib.ts";
import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };

const js = path.join(S, "notebook.mjs");
await build({ stdin: { contents: `export * from "./src/notebook.ts"; export { prose } from "./src/paint.ts"; export { relink } from "./src/links.ts"; export { written } from "./src/article.ts"; export { toLatex } from "./electron/paper.ts";`, resolveDir: APP }, outfile: js, bundle: true, format: "esm", platform: "node" });
const { readNotebook, prose, relink, written, toLatex } = await import(pathToFileURL(js).href);
// The order a report and an article's first draft are read in. A step is written as its id: "a1" ran by the AI, "u1" by you.
const order = (...list: string[]) => written(list.map((x) => (/^[au]\d$/.test(x) ? { kind: "step", id: x } : { kind: x.split(":")[0], text: x })), Object.fromEntries(list.map((x) => [x, { by: x[0] === "a" ? "ai" : "you" }]))).map((i: any) => i.id ?? i.text).join(" ");
ok("the answer comes before what it rests on, the plan is left out", order("you:q", "say:plan", "a1", "say:found", "a2", "say:answer", "note:n") === "you:q say:answer a1 say:found a2 note:n");
// In a paper, what is said leads into the step after it, but an answer stays with the step it is about.
const sections = (...list: string[]) => {
  const items = list.map((x) => (/^[au]\d$/.test(x) ? { kind: "step", id: x } : { kind: x.split(":")[0], text: x.split(":")[1] })), steps = Object.fromEntries(list.filter((x) => /^[au]\d$/.test(x)).map((x, i) => [x, { id: x, n: i + 1, title: x, by: x[0] === "a" ? "ai" : "you", lang: "r", code: "1", stdout: "", plots: [], made: [], blocks: [] }]));
  const tex: string = toLatex({ state: { items, steps, project: { files: [] }, kernels: { r: {}, python: {} }, check: {} }, kept: Object.values(steps), samples: {}, figures: {}, names: {}, title: "", date: "" });
  return (tex.slice(tex.indexOf("section{Analysis}"), tex.indexOf("section*{Reprod")).match(/subsection\{\w+\}|\bsaid \w+|\bmine\b/g) ?? []).join(" ").replace(/subsection\{(\w+)\}/g, "$1");
};
ok("a paper keeps the answer out of the section you add next", sections("you:q", "say:said plan", "a1", "say:said answer", "note:mine", "u1") === "a1 said plan said answer u1 mine");
ok("and out of the next question's", sections("you:q", "a1", "say:said one", "you:r", "say:said two", "a2") === "a1 said one a2 said two");
ok("each question keeps its own answer", order("you:q", "a1", "say:one", "you:r", "a2", "say:two") === "you:q say:one a1 you:r say:two a2");
ok("an answer that needed no step is kept, also before your own step", order("you:q", "say:answer", "u1") === "you:q say:answer u1");
ok("so is work without a question, and one cut short", order("note:n", "u1", "u2") === "note:n u1 u2" && order("you:q", "say:plan", "a1") === "you:q a1");
const read = (text: string, name = "a.Rmd") => readNotebook(name, text);
const rmd = read(readFileSync(FIX + "/catch-up.Rmd", "utf8"), "catch-up.Rmd");
ok("title from the front matter", rmd.title === "Do poorer countries catch up?");
ok("setup chunk is dropped, text and code keep their order", rmd.parts.map((p: any) => p.lang ?? "note").join() === "note,sql,note,r,r,note");
ok("titles from heading, caption and label", rmd.parts.filter((p: any) => p.kind === "step").map((p: any) => p.title).join("|") === "One row per country|Growth against starting income|Slope");
ok("SQL output.var names the table", rmd.parts[1].saveAs === "growth");
ok("chunks that can't or shouldn't run stay as text", rmd.left.join("|") === "1 chunk marked not to run|1 bash chunk" && rmd.parts.at(-1).text.includes("```bash\nls -la\n```"));
ok("a setup chunk keeps its other lines", read("```{r}\nknitr::opts_chunk$set(fig.cap = paste(\"a\", (1)))\nlibrary(dplyr)\nx <- 1\n```").parts[0].code === "library(dplyr)\nx <- 1");
ok("Quarto options", ((p) => p.title === "Life expectancy" && p.code === "1 + 1")(read("```{python}\n#| label: fig-x\n#| fig-cap: \"Life expectancy\"\n1 + 1\n```").parts[0]));
ok("a fence inside a longer fence is text", read("````\n```{r}\n1\n```\n````").parts.length === 1);
ok("Windows line endings", read("# A\r\n\r\n```{r}\r\n1\r\n```\r\n").parts[0].title === "A");
const nb = read(JSON.stringify({ metadata: { language_info: { name: "python" } }, cells: [
  { cell_type: "markdown", source: ["# Rents\n", "\n", "Some text"] }, { cell_type: "code", source: "%matplotlib inline\n!pip install x\nimport pandas as pd" },
  { cell_type: "markdown", source: "## Load" }, { cell_type: "code", source: ["df = 1\n", "df"] }, { cell_type: "code", source: "%%R\nsummary(x)" }, { cell_type: "code", source: "%%html\n<b>hi</b>" }, { cell_type: "code", source: "" }] }), "r.ipynb");
ok("Jupyter cells", nb.title === "Rents" && nb.parts.map((p: any) => p.lang ?? "note").join() === "note,python,python,r,note" && nb.parts[1].code.startsWith("# !pip install x") && nb.parts[2].title === "Load" && nb.left[0] === "1 html cell");
const names = { steps: [{ id: "a", n: 2, title: "Load" }], tables: ["growth"], threads: [] };
ok("links to what exists, and nothing else", (prose("[[step 2]] [[growth|the table]] [[nope]] `[[growth]]` x[[1]]", names).match(/class="wl"/g) ?? []).length === 2);
ok("nothing in a note becomes HTML", ((h: string) => !/<(img|script)/.test(h) && h.includes('title="x&quot;onerror=&quot;x"'))(prose('<img src=x onerror="a"> [a](x"onerror="x) [[growth|<script>]]\n\n```\n<script>\n```', names)));
ok("code is never relinked", relink("`[[2]]` [[2]]", names, () => "X") === "`[[2]]` X");

const P = S + "/lathe-notes", U = S + "/ud-notes";
for (const d of [P, U]) rmSync(d, { recursive: true, force: true });
mkdirSync(P); cpSync(APP + "/demo/gdp.csv", P + "/gdp.csv"); cpSync(FIX + "/catch-up.Rmd", P + "/catch-up.Rmd");
const env = { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U };
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env });
const w = await app.firstWindow();
await w.setViewportSize({ width: 1440, height: 960 });
w.on("pageerror", (e: Error) => { bad++; console.log("FAIL page error", e.message); });
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/${n}.png` });
const state = () => w.evaluate(() => (window as any).lathe.state());
await w.waitForFunction(() => !!document.querySelector('.app[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
await w.waitForTimeout(400); await shot("notes-0-welcome");
await w.evaluate(() => { const g = window as any; g.blank = 0; g.lathe.onState((s: any) => { if (s.items.some((i: any) => i.kind === "note" && !i.text)) g.blank++; }); });
const opened = await w.evaluate((f: string) => (window as any).lathe.openNotebook(f), P + "/catch-up.Rmd");
ok("its notes arrive written: an empty one opens for writing, and the next click would take it out", await w.evaluate(() => (window as any).blank) === 0);
ok("opens as a new thread with its own title", opened.steps === 3 && (await w.locator(".tb-thread").innerText()) === "Do poorer countries catch up?");
await w.waitForSelector(".ready-bar");
let s = await state();
ok("nothing runs on its own", Object.values(s.steps).every((x: any) => x.status === "ready") && Object.keys(s.tables).length === 0);
ok("code is there to read before running", await w.locator(".card .code").count() === 3);
await w.locator(".thread .scroll").evaluate((el) => (el.scrollTop = 0)); await w.waitForTimeout(400); await shot("notes-1-opened");
await w.click(".ready-bar >> text=Run all");
await w.waitForFunction(() => document.querySelectorAll(".card .stat.done").length === 3, null, { timeout: 60000 });
ok("run all runs every step in order", !(await w.locator(".ready-bar").count()) && await w.locator(".inline-plot").count() === 1);
s = await state();
ok("results land on the right", s.tables.growth?.rows > 50);
await list(w);
await w.waitForSelector(".r-figs img");
ok("the list shows figures, models and tables", await w.locator(".r-figs button").count() === 1 && (await w.locator(".r-list h4").allInnerTexts()).slice(0, 3).join() === "Figures,Models,Tables");

// Write a note at the end, with a link picked from the menu.
await w.click(".compose-tools"); await w.click('.compose-menu >> text="Write a note"');
await w.waitForSelector(".note.editing textarea");
const slope = /-0\.\d+/.exec((Object.values(s.steps) as any[]).at(-1).stdout)![0];
await w.keyboard.type(`## What it says\n\nThe slope in [[slo`);
await w.waitForSelector(".link-menu .on");
await w.keyboard.press("Enter");
await w.keyboard.type(` is **${slope}**, from [[gro`);
await w.keyboard.press("Enter");
await w.keyboard.type(".");
await shot("notes-2-writing");
await w.keyboard.press(`${MOD}+Enter`);
await w.waitForSelector(".note .wl");
const mine = w.locator(".note").last();
ok("heading, links and a traced number", await mine.locator("h3").count() === 1 && (await mine.locator(".wl").allInnerTexts()).join() === "Step 3,growth" && await mine.locator(".nref").count() === 1);
await mine.locator(".wl").nth(1).click();
await w.waitForSelector(".pane .dt");
ok("a table link opens the table in its own tab", (await w.locator(".tab.on").innerText()).trim() === "growth");
await mine.locator(".nref").click(); await w.waitForSelector(".card mark");
ok("a number in a note leads to its step", (await w.locator(".card mark").first().innerText()) === slope);
await w.waitForTimeout(700); await shot("notes-3-done");

// Insert one between two items, and empty it again.
const before = (await state()).items.length;
await w.locator(".ins").nth(2).hover(); await w.locator(".ins button").nth(2).click();
await w.waitForSelector(".note.editing textarea"); await w.keyboard.type("Between"); await w.keyboard.press("Escape");
await until(w, (s) => s.items.length === before + 1 && s.items[2].text === "Between");
ok("a note goes where you put it", true);
await w.locator(".note", { hasText: "Between" }).hover(); await w.locator(".note", { hasText: "Between" }).locator('[title="Delete note"]').click();
ok("and can be deleted", await until(w, (s) => s.items.length === before));

const qmd: string = await w.evaluate(() => (window as any).lathe.script());
ok("the script links to the step", qmd.includes("## Slope {#step-3}") && qmd.includes("[Step 3](#step-3)"));
const again = readNotebook("b.qmd", qmd), stepsOf = (parts: any[]) => parts.filter((p) => p.kind === "step").map((p) => [p.lang, p.title, p.code, p.saveAs ?? null]);
ok("an exported script opens again the same", JSON.stringify(stepsOf(again.parts)) === JSON.stringify(stepsOf(rmd.parts)) && again.parts.at(-1).text.includes("[[step 3]]"));
const tex: string = await w.evaluate(() => (window as any).lathe.paper());
const inPaper = (what: string) => tex.includes(what) ? "" : ": " + JSON.stringify({ items: (after.items as any[]).map((i) => i.text ?? i.id), steps: (Object.values(after.steps) as any[]).map((x) => [x.n, x.status, x.kept]) }), after = await state();
ok("the paper cross-references it" + inPaper("Section~\\ref{step:3}"), tex.includes("Section~\\ref{step:3}"));
ok("and keeps the quote" + inPaper("\\begin{quote}"), tex.includes("\\begin{quote}"));
await w.click(".paper-link"); await w.click('.pane .seg >> text="Quarto"'); await w.waitForTimeout(400); await shot("notes-4-quarto");
const first: string = await w.evaluate(() => (window as any).lathe.saveScript());
writeFileSync(first, "mine now");
const second: string = await w.evaluate(() => (window as any).lathe.saveScript()), third: string = await w.evaluate(() => (window as any).lathe.saveScript());
ok("saving never replaces a file you changed", path.basename(first) === "do-poorer-countries-catch-up.qmd" && readFileSync(first, "utf8") === "mine now" && second !== first && third === second);
ok("the title survives the export", readNotebook("x.qmd", readFileSync(second, "utf8")).title === "Do poorer countries catch up?");
await w.evaluate(async () => { const l = (window as any).lathe; await l.editNote(await l.addNote(), "| Group | Share_1 |\n|---|---|\n| Rich & old | 12% |\n\n> Quoted 50%\n\n```\nx_1 <- 100%\n```"); await l.buildPaper(); });
const built = (await state()).paper;
ok("a paper with notes, a table, a quote and code compiles: " + built.status + " " + built.detail, built.status === "done");
ok("a damaged notebook says so", (writeFileSync(P + "/bad.ipynb", "{"), (await w.evaluate((f: string) => (window as any).lathe.openNotebook(f), P + "/bad.ipynb")).error?.includes("valid notebook")));
await w.waitForTimeout(500); await app.close();

const two = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env });
const w2 = await two.firstWindow();
await w2.waitForSelector(".note .wl", { timeout: 30000 });
ok("notes come back after a restart", await w2.locator(".note", { hasText: "What it says" }).count() === 1);
await two.close();
console.log(bad ? `${bad} FAILED` : "all good");
process.exit(bad ? 1 : 0);
