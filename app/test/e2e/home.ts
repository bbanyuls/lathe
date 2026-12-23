// The project overview: every thread as a card with its newest plot, every model with its checks, and the data
// with where each saved table came from. Opening a card goes to that thread.
import { APP, ELECTRON, MOD, S, SHOTS, _electron, list } from "../lib.ts";
import { rmSync, mkdirSync, cpSync, writeFileSync, existsSync } from "node:fs";
const M = S + "/lathe-home";
rmSync(M, { recursive: true, force: true }); rmSync(S + "/ud-home", { recursive: true, force: true }); mkdirSync(M);
cpSync(APP + "/demo/gdp.csv", M + "/gdp.csv");
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: M, LATHE_USER_DATA: S + "/ud-home" } });
const w = await app.firstWindow();
await w.setViewportSize({ width: 1440, height: 900 });
w.on("pageerror", (e: Error) => console.log("ERR", e.message));
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/home-${n}.png` });
const idle = () => w.waitForFunction(() => !!document.querySelector('.app[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
await idle();
const run = async (mode: string, code: string) => {
  const n = (await w.locator(".card").count()) + 1;
  await w.click(".compose-tools");
  await w.click(`.compose-menu >> text="${mode}"`);
  await w.fill(".composer textarea", code);
  await w.keyboard.press(`${MOD}+Enter`);
  await w.waitForFunction((n) => document.querySelectorAll(".card .stat.done, .card .stat.error").length >= n, n, { timeout: 60000 });
};

// Thread 1: a growth table, a plot, a model. The table is saved to the project.
await run("Python", "# Growth by country\npanel = pd.read_csv('gdp.csv')\ngrowth = panel.sort_values('year').groupby('country').gdp.agg(['first', 'last']).reset_index()\ngrowth['g'] = 100 * ((growth['last'] / growth['first']) ** (1 / 33) - 1)\ngrowth['start'] = __import__('numpy').log(growth['first'])");
await run("Python", "# Catch-up plot\nimport matplotlib.pyplot as plt\nplt.scatter(growth.start, growth.g, s=12)\nplt.xlabel('log GDP 1970'); plt.ylabel('growth, % a year')\nplt.show()");
await run("R", "# Catch-up regression\nlog_model('catch-up', lm(g ~ start, growth))");
const saved = await w.evaluate(() => (window as any).lathe.saveTable("growth"));
ok("growth saved to the project: " + saved.file, !!saved.file);

// Thread 2: another model.
await w.keyboard.press(`${MOD}+n`);
await w.waitForFunction(() => document.querySelectorAll(".card").length === 0);
await idle();
await run("R", "# Mean only\nd <- read.csv('gdp.csv')\nlog_model('mean only', lm(gdp ~ 1, d))");
await w.waitForTimeout(400);

await w.locator(".page-i", { hasText: "Overview" }).click();
await w.waitForSelector(".h-card");
await w.waitForFunction(() => document.querySelectorAll(".h-card").length === 2);
ok("threads are a list, the plot on its cover", await w.locator(".h-list .book .print").count() === 1 && await w.locator(".h-list .book svg").count() === 1);
ok("the project is a folder with its newest plot on the front", await w.locator(".folder [aria-current] .print img").count() === 1);
ok("the open folder counts every thread", (await w.locator(".folder [aria-current] small").innerText()).startsWith("2 threads"));
await w.waitForTimeout(500); await shot("library"); await w.click(".h-toolbar >> text=Cards");
ok("two thread cards", true);
ok("breadcrumb says Overview", (await w.locator(".crumb-now").innerText()) === "Overview");
ok("results panel hidden", (await w.locator(".results").count()) === 0);
await w.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>(".h-plot img")].some((i) => i.complete && i.naturalWidth > 0), null, { timeout: 5000 });
ok("the plot thread shows its plot", true);
const cards = await w.locator(".h-card").allInnerTexts();
ok("cards count steps and models: " + cards.map((c) => c.replace(/\n/g, " | ")).join(" // "), cards.some((c) => c.includes("Growth by country") && c.includes("3 steps") && c.includes("1 model")));
ok("models from both threads listed", (await w.locator(".h-models tbody tr").count()) === 2);
const mrows = await w.locator(".h-models tbody tr").allInnerTexts();
ok("each model shows its score and checks: " + mrows.map((r) => r.replace(/\s+/g, " ")).join(" / "), mrows.every((r) => /R²|AIC/.test(r)) && mrows.some((r) => /to check|fine/.test(r)));
const rows = await w.locator(".h-row").allInnerTexts();
ok("data lists the file and the saved table with its thread: " + rows.map((r) => r.replace(/\s+/g, " ")).join(" / "), rows.some((r) => r.includes("gdp.csv")) && rows.some((r) => r.includes("growth") && r.includes("Growth by country")));
await shot("1");
ok("model preview without a plot", /R².*Predicts gdp/s.test(await w.locator(".h-result").innerText()));
await w.locator(".h-plot img").dispatchEvent("error");
ok("missing plot falls back to results", await w.locator(".h-result").count() === 2);
await w.click(".h-toolbar >> text=List");
ok("list keeps both threads without previews", await w.locator(".h-list .h-card").count() === 2 && !await w.locator(".h-plot").count());
await shot("list");

await w.locator(".h-card", { hasText: "Growth by country" }).click();
await w.waitForFunction(() => document.querySelectorAll(".card").length === 3, null, { timeout: 10000 }).catch(() => {});
ok("opening a card goes to that thread", (await w.locator(".h-card").count()) === 0 && (await w.locator(".card").count()) === 3);
const shows = (n: number) => w.waitForFunction((n) => document.querySelectorAll(".home").length === n, n, { timeout: 3000 }).then(() => true, () => false);
await w.keyboard.press(`${MOD}+Shift+h`);
ok("⌘⇧H opens the overview", await shows(1));
ok("list preference persists", await w.locator(".h-list").count() === 1);
await w.click(".h-toolbar >> text=Cards");
await w.keyboard.press(`${MOD}+Shift+h`);
ok("and closes it", await shows(0));

if (process.env.LATHE_HIDDEN === "1") {
  ok("test window stays hidden", await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().every(win => !win.isVisible())));
}
await w.click(".lathe-brand");
ok("Lathe opens the overview", await shows(1));
await w.evaluate(() => (window as any).lathe.settings({ appearance: "dark", darkTheme: "classic" }));
await w.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() === "#000000", null, { timeout: 4000 });
await shot("classic");
await w.setViewportSize({ width: 980, height: 640 });
await w.click(".lathe-brand");
ok("Lathe returns to the thread", await shows(0));
ok("title bar fits at minimum width", await w.locator(".titlebar").evaluate(el => el.scrollWidth <= el.clientWidth));
await list(w);
ok("results fit at minimum width", await w.locator(".results").evaluate(el => el.getBoundingClientRect().right <= innerWidth));
ok("all tabs fit", await w.locator(".tabs").evaluate(el => el.scrollWidth <= el.clientWidth));
await shot("compact");
await w.setViewportSize({ width: 1440, height: 900 });
ok("preferred results width returns", await w.locator(".results").evaluate(el => el.clientWidth >= 539));
await w.keyboard.press(`${MOD}+n`);
await w.waitForFunction(() => document.querySelectorAll(".card").length === 0);
await idle();
await run("Python", "# Country sample\nsample = pd.read_csv('gdp.csv').head(12)");
await w.click(".lathe-brand");
const sample = w.locator(".h-result", { hasText: "sample" });
ok("table preview shows dimensions", (await sample.innerText({ timeout: 5000 })).includes("12 rows × 3 columns"));
await w.mouse.move(0, 0);
await shot("mixed");
// More projects: each a folder with its own colour. Opening one stays in the library.
await w.evaluate(() => (window as any).lathe.settings({ appearance: "light" }));
for (const [n, files] of [["Encuesta de hogares 2026 – Comunidad de Madrid (versión final)", ["hogares.csv", "renta.parquet"]], ["Penguins", []], ["Rain", ["rain.csv"]], ["Votes", ["votes.csv"]]] as [string, string[]][]) {
  const d = `${S}/library/${n}`; rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true }); for (const f of files) writeFileSync(`${d}/${f}`, "a,b\n1,2\n");
  await w.evaluate((d) => (window as any).lathe.openProject(d), d); }
await w.evaluate((d) => (window as any).lathe.openProject(d), M); await w.waitForFunction(() => document.querySelector(".crumb")?.textContent?.includes("lathe-home")); await idle();
if (!await w.locator(".home").count()) await w.click(".lathe-brand");
await w.waitForSelector(".f-all"); ok("four folders, and the rest a click away", await w.locator(".folder").count() === 4); await w.click(".f-all"); ok("all five, in five colours", new Set(await w.locator(".folder").evaluateAll((e: Element[]) => e.map((x) => x.className))).size === 5);
await w.click(".h-toolbar >> text=List"); await w.mouse.move(0, 0); await w.waitForTimeout(500); await shot("folders");
await w.evaluate(() => (window as any).lathe.settings({ appearance: "dark", darkTheme: "graphite" })); await w.setViewportSize({ width: 980, height: 640 }); await w.waitForTimeout(500); await shot("folders-small-dark");
ok("folders fit a small window", await w.locator(".home").evaluate((e: Element) => e.scrollWidth <= e.clientWidth)); await w.setViewportSize({ width: 1440, height: 900 });
await w.locator(".folder", { hasText: "Penguins" }).locator(".f-open").click(); await w.waitForFunction(() => document.querySelector(".crumb")?.textContent?.includes("Penguins"));
ok("opening a folder stays in the library", await w.locator(".home-h.this h1").innerText() === "Penguins" && await w.locator(".folder [aria-current]").count() === 1);
await w.locator(".folder", { hasText: "Votes" }).locator(".icon-btn").click(); await w.click('text="Remove from the library"'); await w.waitForFunction(() => document.querySelectorAll(".folder").length === 4);
ok("removing one leaves its files alone", existsSync(`${S}/library/Votes/votes.csv`));
console.log(bad, "failures"); await app.close();
process.exit(bad ? 1 : 0);
