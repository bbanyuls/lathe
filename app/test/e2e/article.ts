// The project's article: a Markdown page you write on, with results in it that follow their steps, and changes by the AI you can undo.
import { APP, ELECTRON, FIX, MOD, S, SHOTS, _electron } from "../lib.ts";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const P = S + "/lathe-article", P2 = S + "/lathe-article-2", U = S + "/ud-article", SCRIPT = S + "/article-script.json", LOG = S + "/article.log", TOLD = S + "/article-told.txt", FILE = P + "/article.md";
for (const d of [P, P2, U, LOG, TOLD]) rmSync(d, { recursive: true, force: true });
mkdirSync(P); mkdirSync(P2); cpSync(APP + "/demo/gdp.csv", P + "/gdp.csv");
const PLOT = "import matplotlib.pyplot as plt\npanel = pd.read_csv('gdp.csv')\nm = panel.groupby('year').gdp.mean()\nplt.plot(m.index, m.values)\nplt.show()";
const WRONG = "Average income doubled over the period.", RIGHT = "Average income rose by 72% over the period.";
writeFileSync(SCRIPT, JSON.stringify({
  "How did income change?": [
    { run_python: { title: "Average GDP over time", code: PLOT, show: true } },
    { run_python: { title: "Average by decade", code: "panel['decade'] = panel.year // 10 * 10\npanel.groupby('decade', as_index=False).gdp.mean()", show: true } },
    { say: "Average GDP per person rose from 6,827 in the 1970s to 10,292 in 2003. Few countries drive most of it." }],
  "Correct it": [{ read_article: {} }, { edit_article: { old_text: WRONG, new_text: RIGHT } }, { edit_article: { old_text: "by 72%", new_text: "by 71.7%" } }, { edit_article: { old_text: "", new_text: "## Limits\n\nThe panel holds only countries with data in every year.\n\n![The mean by decade](step-2)" } }, { say: "I corrected the size of the rise and added its limits." }],
  "Break it": [{ edit_article: { old_text: "not in there", new_text: "x" } }, { edit_article: { old_text: "", new_text: "![Nothing](step-9)" } }, { say: "I couldn't." }],
  "Shorter": [{ edit_article: { old_text: "Few countries drive most of it.", new_text: "" } }, { say: "Done." }],
}));
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_CLAUDE_SCRIPT: SCRIPT, LATHE_CLAUDE_LOG: LOG, LATHE_CLAUDE_PROMPT: TOLD } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
w.on("pageerror", (e: Error) => ok("page error: " + e.message, false));
w.on("console", (m: any) => { if (m.type() === "error") console.log("     console:", m.text().slice(0, 200)); });
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/article-${n}.png` });
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
const disk = () => (existsSync(FILE) ? readFileSync(FILE, "utf8") : "");
const wait = async (n: string, f: () => unknown, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await w.waitForTimeout(50)) if (await f()) return ok(n, true); ok(n, false); };
const idle = () => w.waitForFunction(() => !!document.querySelector('.app[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
const page = w.locator(".art-page .cm-content"), end = async () => { await page.focus(); await w.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End"); };
await idle(); await L("settings", { appearance: "light", ask: "never" });
if (await app.evaluate(() => process.env.LATHE_CLAUDE) !== FIX + "/claude.mjs") { console.log("FAIL the stand-in for Claude Code isn't used"); await app.close(); process.exit(1); }

await L("ask", "How did income change?"); await w.waitForSelector(".inline-plot img");
await w.keyboard.press(`${MOD}+j`); await w.click('.r-list >> text="Article"'); await w.waitForSelector(".art-start");
ok("nothing is written until you write", !existsSync(FILE)); await shot("0-empty");
await w.click(".art-start >> text=Start from this thread");
await w.waitForSelector(".art-fig img");
await wait("it saves by itself, as Markdown", () => /^# .+/.test(disk()) && disk().includes("Average GDP per person rose") && (disk().match(/^!\[.*\]\(lathe:/gm) ?? []).length === 2);
ok("the figure and the table are drawn, numbered", (await w.locator(".art-fig figcaption b").allInnerTexts()).join() === "Figure 1,Table 1" && await w.locator(".art-t td").count() === 8);
ok("the title reads as a title, without its mark", !(await page.innerText()).includes("# "));
await shot("1-started");
await w.waitForSelector(".art-page .nref"); const cited = w.locator(".art-page .nref", { hasText: "6,827" }).first(); await cited.hover(); await w.waitForSelector(".num-tip");
ok("a number says where it comes from: " + await w.locator(".num-tip span").innerText(), /step \d/.test(await w.locator(".num-tip").innerText())); await shot("7-number");
ok("and one that no step made is counted", (await w.innerText(".paper-intro")).includes("1 number isn’t from a step"));
await w.locator(".num-tip >> text=Show its step").click(); await w.waitForSelector(".step-pane"); await w.locator(".page-i", { hasText: "Article" }).click(); await w.waitForSelector(".whole .art-fig img");
ok("the sidebar opens it as a page of its own", await w.locator(".results").count() === 0 && await w.locator(".composer").count() === 0 && await w.locator(".crumb-now").innerText() === "Article");
await w.click('[title^="Beside the thread"]'); await w.waitForSelector(".results .art-fig img"); ok("and it moves beside the thread", await w.locator(".composer").count() === 1);

// Writing
await end(); await w.keyboard.type(`\n## Résultats\n\n${WRONG} It **matters**, since $g = \\log(y_1/y_0)$.\n\n/equa`);
await w.waitForSelector(".cm-tooltip-autocomplete li"); await shot("2-slash");
await w.waitForTimeout(120); await w.keyboard.press("Enter"); await w.keyboard.type("\\hat{\\beta} = (X'X)^{-1}X'y"); await w.keyboard.press("ArrowDown"); await w.keyboard.press("ArrowDown"); await w.keyboard.type("\n\n- one\nanother\n\n");
await wait("what you type is what is saved", () => disk().includes("## Résultats") && disk().includes("$$\n\\hat{\\beta} = (X'X)^{-1}X'y\n$$") && disk().includes("- one\n- another"));
await wait("equations are set, away from the cursor", async () => await w.locator(".cm-content .katex").count() === 2);
ok("bold shows without its marks", await w.locator(".art-b", { hasText: "matters" }).count() === 1 && !(await page.innerText()).includes("**"));
await w.locator(".art-b").click(); await wait("and with them where you are", async () => (await page.innerText()).includes("**matters**"));

// Captions and results
await w.locator(".art-fig textarea").first().fill("Mean GDP per person, 152 countries [1970–2003]"); await w.keyboard.press("Enter");
await wait("a caption is written in place", () => disk().includes("![Mean GDP per person, 152 countries (1970–2003)](lathe:"));
const src = await w.locator(".art-fig img").first().getAttribute("src"), step = Object.keys((await L("state")).steps)[0];
await L("rerun", step, PLOT.replace("m.values)", "m.values, lw=4)")); await wait("a step run again changes the figure in the article", async () => { const now = await w.locator(".art-fig img").first().getAttribute("src"); return now && now !== src; });
await end(); await w.click("text=Insert a result"); await w.waitForSelector(".art-list .m-i"); await shot("3-insert"); await w.locator(".art-list .m-i", { hasText: "Average GDP" }).first().click();
await wait("a result can be put in", () => (disk().match(/plot-1\)/g) ?? []).length === 2);
await w.locator(".art-fig").last().hover(); await w.locator(".art-fig").last().locator("text=Take out").click();
await wait("and taken out", () => (disk().match(/plot-1\)/g) ?? []).length === 1);
await w.locator(".inline-plot").first().hover(); await w.locator(".inline-plot >> text=Add to article").first().click();
await wait("or added from the conversation", () => (disk().match(/plot-1\)/g) ?? []).length === 2);
await w.locator(".art-fig").last().hover(); await w.locator(".art-fig").last().locator("text=Take out").click(); await w.waitForTimeout(600);

await w.locator(".rt-w").first().hover(); await w.screenshot({ path: SHOTS + "/article-table.png" }); await w.locator(".rt-w").first().locator("text=Add to article").click();
await wait("so can a table", () => (disk().match(/result-1\)/g) ?? []).length === 2);
ok("a table reads the same in the chat and the article", (await w.locator(".rt-w").first().innerText()).includes("6,827") && (await w.locator(".art-t").first().innerText()).includes("6,827"));
await w.locator(".art-fig").last().hover(); await w.locator(".art-fig").last().locator("text=Take out").click(); await w.waitForTimeout(600);

// The AI
const before = disk();
await L("ask", "Correct it"); await w.waitForSelector(".ai-new");
ok("the AI is told how to write in it", readFileSync(TOLD, "utf8").includes("no step numbers"));
ok("it changes the passage and adds a section", disk().includes("rose by 71.7% over the period.") && disk().includes("## Limits") && /!\[The mean by decade\]\(lathe:\S+\/result-1\)/.test(disk()));
ok("a change to its own change is one change: " + await w.innerText(".art-ai span"), (await w.innerText(".art-ai")).includes("2 passages"));
ok("what was there is shown beside it: " + (await w.locator(".ai-old").allInnerTexts()).join("|"), (await w.locator(".ai-old").first().innerText()).includes("doubled"));
ok("the conversation says so", (await w.innerText(".learned")).includes("Changed the article"));
await w.locator(".ai-new").first().scrollIntoViewIfNeeded(); await shot("4-ai");
await w.click('.art-ai >> text="Undo"'); await wait("undo gives back your words", () => disk().trimEnd() === before.trimEnd());
await wait("and the marks go", async () => await w.locator(".ai-new, .art-ai").count() === 0);
await L("ask", "Break it"); const replies = readFileSync(LOG, "utf8").trim().split("\n").slice(-2).join();
ok("it hears why a change can't be made, and nothing is written", replies.includes("isn't in the article") && replies.includes("Nothing was written") && disk().trimEnd() === before.trimEnd());
// Typing while it writes
await end(); await w.keyboard.type("Mine, still being typed"); await L("ask", "Shorter"); await w.keyboard.type(" and finished.");
await wait("your typing and its change both survive", () => disk().includes("Mine, still being typed and finished.") && !disk().includes("Few countries drive"));
ok("a removal can be seen too", (await w.locator(".ai-old").allInnerTexts()).join().includes("Few countries drive"));
await w.click('.art-ai >> text="Keep"'); await wait("kept", async () => await w.locator(".art-ai").count() === 0 && !disk().includes("Few countries drive"));

// Passage to the AI
await w.locator(".cm-line", { hasText: "Résultats" }).click({ clickCount: 3 }); await w.waitForSelector(".art-ask"); await shot("5-ask"); await w.click(".art-ask");
ok("a passage goes to the message box", (await w.inputValue(".composer textarea")).includes("> Résultats") || (await w.inputValue(".composer textarea")).includes("> ## Résultats"));
await w.fill(".composer textarea", "");

// Another app
await w.waitForTimeout(600); writeFileSync(FILE, disk() + "\nFrom another app.\n"); await w.evaluate(() => dispatchEvent(new Event("focus")));
await end(); await w.keyboard.type(" Typed after.");
await wait("words from another app are never lost", () => { const all = readdirSync(P).filter((f) => f.startsWith("article") && !f.endsWith(".tmp")).map((f) => readFileSync(path.join(P, f), "utf8")); return all.some((t) => t.includes("From another app.")) && disk().includes("Typed after."); });

// Out of Lathe
await w.waitForTimeout(600);
const out = async (kind: string) => { const have = new Set(existsSync(P + "/exports") ? readdirSync(P + "/exports", { recursive: true }).map(String) : []); await w.click('.article .btn.pri'); await w.click(`.article .menu >> text="${kind}"`); let f: string | undefined; for (const t = Date.now() + 90000; !f && Date.now() < t; await w.waitForTimeout(100)) f = existsSync(P + "/exports") ? readdirSync(P + "/exports", { recursive: true }).map(String).find((x) => !have.has(x) && /\.(pdf|html|tex)$/.test(x)) : undefined; await w.waitForSelector(".article .btn.pri:not([disabled])"); return f && path.join(P, "exports", f); };
const html = readFileSync((await out("Web page"))!, "utf8");
ok("a web page with everything in it", html.includes("data:image/png") && html.includes("<b>Figure 1.</b> Mean GDP per person") && html.includes("Résultats") && html.includes("<math") && !html.includes("lathe:"));
ok("a PDF", readFileSync((await out("PDF"))!).subarray(0, 4).toString() === "%PDF");
await L("settings", { appearance: "dark" }); await w.waitForTimeout(300); await L("rerun", step); await w.waitForTimeout(600); await shot("6-dark");
const tex = (await out("LaTeX and figures"))!, t = readFileSync(tex, "utf8");
ok("LaTeX with sections, a figure and a table", t.includes("\\section{Résultats}") && t.includes("\\includegraphics") && t.includes("\\caption{Mean GDP per person") && t.includes("\\toprule") && t.includes("\\(g = \\log(y_1/y_0)\\)") && existsSync(path.join(path.dirname(tex), "figures/figure-1.png")));
let engine = true; try { execFileSync("tectonic", ["--version"], { stdio: "ignore" }); } catch { engine = false; }
if (engine) { let r = ""; try { execFileSync("tectonic", [tex], { stdio: "pipe" }); } catch (e: any) { r = String(e.stderr).slice(-600); } ok("and it compiles " + r, !r); } else console.log("     (no LaTeX here: not compiled)");
await w.setViewportSize({ width: 980, height: 640 }); await w.waitForTimeout(300); await shot("7-small");
const spill = await w.locator(".pane").evaluate((e) => [...e.querySelectorAll("*")].filter((x) => x.getBoundingClientRect().right > e.getBoundingClientRect().right + 1 && !x.closest(".art-t, .art-drawn")).map((x) => x.className || x.tagName).slice(0, 5).join());
ok("nothing spills sideways in the smallest window " + spill, !spill && await w.locator(".pane").evaluate((e) => e.scrollWidth <= e.clientWidth + 1));

// Leaving with words still unsaved
await w.setViewportSize({ width: 1440, height: 900 }); await end(); await w.keyboard.type("Last words."); await L("openProject", P2); await idle();
await wait("the last words are saved in their own project", () => disk().includes("Last words.")); ok("and in no other", !existsSync(P2 + "/article.md"));
await app.close();
console.log(bad ? `${bad} failed` : "all good"); process.exit(bad ? 1 : 0);
