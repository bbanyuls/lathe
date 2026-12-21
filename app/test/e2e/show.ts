import { APP, DBS, ELECTRON, FIX, PACKAGED, S, SHOTS, _electron, MOD } from "../lib.ts";
// Showcase: plots that follow the theme, in dark and light.
import { readFileSync, writeFileSync, cpSync, rmSync, mkdirSync } from "node:fs";
const P = S + "/growth-panel", U = S + "/lathe-userdata-show";
rmSync(P, { recursive: true, force: true }); rmSync(U, { recursive: true, force: true });
mkdirSync(P); cpSync(APP + "/demo/gdp.csv", P + "/gdp.csv");
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const run = async (lang: string, code: string, n: number) => {
  await w.locator(".seg.mini button", { hasText: lang }).click();
  await w.locator(".composer textarea").fill(code);
  await w.keyboard.press(`${MOD}+Enter`);
  await w.waitForFunction((k: number) => document.querySelectorAll(".card.done, .card.error").length >= k, n, { timeout: 60000 });
};
try {
  await w.waitForSelector(".welcome");
  await w.evaluate(() => (window as any).lathe.settings({ appearance: "dark", darkTheme: "graphite", accent: "theme" }));
  await w.waitForTimeout(300);
  await w.screenshot({ path: SHOTS + "/show-0-welcome-dark.png" });
  await w.locator(".ideas button", { hasText: "LaTeX" }).click();
  ok("paper idea drafts without sending", (await w.locator(".composer textarea").inputValue()).includes("gdp.csv") && await w.locator(".welcome").isVisible());
  await w.locator(".composer textarea").fill("");
  await w.evaluate((p: string) => (window as any).lathe.addFiles([p]), DBS + "/growth.duckdb");
  await w.waitForSelector(".item.db.ok", { timeout: 30000 });
  await w.selectOption(".sources select", { index: 1 });
  await w.locator(".ideas button").first().click();
  ok("database selection updates the draft", (await w.locator(".composer textarea").inputValue()).includes("growth database"));
  await run("SQL", "select country, avg_growth_pct\nfrom growth.countries\norder by avg_growth_pct desc\nlimit 5", 1);
  await run("R", "g <- read.csv('gdp.csv')\nmid <- aggregate(gdp ~ year, g, median)\nplot(mid$year, mid$gdp, type = 'l', lwd = 2.5, col = palette()[1],\n     main = 'Median GDP per capita, 152 countries', xlab = '', ylab = 'US$ (2000)')\ngrid(col = NA, ny = NULL, lty = 1)", 2);
  await run("Python", "import matplotlib.pyplot as plt\ng = pd.read_csv('gdp.csv')\nfig, ax = plt.subplots()\nfor c in ['China', 'Korea, Republic of', 'Spain', 'Brazil', 'India']:\n    d = g[g.country == c]\n    ax.plot(d.year, d.gdp, label=c, lw=2)\nax.set_yscale('log')\nax.legend(frameon=False)\nax.set_title('GDP per capita, 1970 to 2003 (log scale)')", 3);
  ok("three steps done", await w.locator(".card.done").count() === 3);
  await w.waitForTimeout(500);
  await w.screenshot({ path: SHOTS + "/show-1-dark.png" });
  await w.locator(".thumbs button").nth(1).click();
  await w.waitForTimeout(300);
  await w.screenshot({ path: SHOTS + "/show-2-dark-r.png" });
  // Light: new plots are drawn in the light theme.
  await w.evaluate(() => (window as any).lathe.settings({ appearance: "light", lightTheme: "paper" }));
  await w.waitForTimeout(400);
  const ids = await w.evaluate(() => (window as any).lathe.state().then((s: any) => Object.keys(s.steps)));
  for (const id of ids.slice(1)) await w.evaluate((x: string) => (window as any).lathe.rerun(x), id);
  await w.waitForTimeout(800);
  await w.screenshot({ path: SHOTS + "/show-3-light.png" });
} finally { console.log(bad, "failures"); await app.close(); }

// Reopen real charts with a fixed example conversation, without calling an AI service.
const dir = P + "/.lathe";
const active = JSON.parse(readFileSync(dir + "/project.json", "utf8")).active;
const file = dir + "/threads/" + active + "/thread.json";
const saved = JSON.parse(readFileSync(file, "utf8"));
saved.items.unshift({ kind: "you", text: "How did GDP per capita change between 1970 and 2003?" });
saved.items.push({ kind: "say", text: "China and South Korea grew faster than Spain over this period. The log scale makes percentage changes easier to compare." },
  { kind: "you", text: "How do I calculate the annual growth rate?" },
  { kind: "say", text: String.raw`Use the **compound annual growth rate**. It gives the constant yearly rate that connects the first and last observations.

$$g = \left(\frac{Y_T}{Y_0}\right)^{1/T} - 1$$

Here $T = 33$ years. This smooths out fluctuations between the endpoints.` });
writeFileSync(file, JSON.stringify(saved));
const replay = await _electron.launch({ executablePath: ELECTRON, args: [APP], env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U } });
try {
  const page = await replay.firstWindow();
  await page.setViewportSize({ width: 1440, height: 1060 });
  await page.waitForSelector(".formula-link.wide", { timeout: 8000 });
  ok("display and inline formulas", await page.locator(".formula-link .katex").count() === 2);
  await page.locator(".figure-image").last().click();
  ok("inline plot opens in side panel", await page.locator(".plot-frame img").isVisible());
  await page.locator(".formula-link.wide").click();
  await page.waitForSelector(".math-sheet .katex");
  await page.locator(".card-t").last().click();
  await page.locator(".answer").last().scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({path: SHOTS + "/conversation.png"});
  await page.locator(".inline-plot span button").nth(2).click();
  ok("chart question identifies its step", (await page.locator(".composer textarea").inputValue()).includes("step 3"));
  await page.click('text="Add to message"');
  ok("inserts formula without sending", (await page.locator(".composer textarea").inputValue()).includes("frac"));
  await page.fill(".math-view textarea", "\\frac{");
  ok("invalid LaTeX stays editable", await page.locator(".math-actions .pri").isDisabled());
} finally { await replay.close(); }
if (bad) process.exit(1);
