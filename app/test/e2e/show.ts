import { APP, DBS, ELECTRON, FIX, PACKAGED, S, SHOTS, _electron, MOD, list } from "../lib.ts";
// Showcase: plots that follow the theme, in dark and light.
import { readFileSync, writeFileSync, cpSync, rmSync, mkdirSync } from "node:fs";
const P = S + "/growth-panel", U = S + "/lathe-userdata-show";
rmSync(P, { recursive: true, force: true }); rmSync(U, { recursive: true, force: true });
mkdirSync(P); cpSync(APP + "/demo/gdp.csv", P + "/gdp.csv");
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const run = async (lang: string, code: string, n: number) => {
  await w.click(".compose-tools");
  await w.click(`.compose-menu >> text="${lang}"`);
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
  await list(w); await w.waitForTimeout(300);
  await w.screenshot({ path: SHOTS + "/show-2-results.png" });
  await w.locator(".r-figs button").nth(1).click();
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
  ok("chat is the default", await page.locator(".composer .model").isVisible() && !await page.locator(".compose-menu").count());
  await page.click(".paper-link"); await page.click('.pane .seg >> text="Paper"');
  await page.click('.paper >> text="Build PDF"');
  // The first build on a fresh machine also downloads LaTeX packages, which can take minutes.
  await page.waitForSelector(".pdf-pages canvas, .paper .verified.failed", { timeout: 300000 });
  if (await page.locator(".paper .verified.failed").count()) throw new Error("The paper didn't build: " + await page.locator(".paper .verified").getAttribute("title"));
  await page.waitForTimeout(800);
  const paper = await page.evaluate(() => (window as any).lathe.state().then((s: any) => s.paper));
  const tex = readFileSync(paper.tex, "utf8");
  ok("chat math is typeset in the paper", tex.includes(String.raw`\[g = \left(\frac{Y_T}{Y_0}`) && tex.includes(String.raw`\(T = 33\)`));
  await page.click('[title="Next page"]');
  await page.locator(".card-h").last().click();
  await page.locator(".answer").last().scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.mouse.move(0, 0);
  await page.screenshot({path: SHOTS + "/conversation.png"});
  await page.evaluate(() => (window as any).lathe.settings({ appearance: "dark", darkTheme: "classic", accent: "theme" }));
  await page.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--action").trim() === "#346bf1");
  await page.waitForTimeout(300);
  await page.screenshot({path: SHOTS + "/classic-chat.png"});
  await page.setViewportSize({ width: 980, height: 680 });
  ok("viewer fits narrow panel", await page.locator(".pane").evaluate(el => el.scrollWidth <= el.clientWidth));
  await page.waitForTimeout(400);
  await page.screenshot({path: SHOTS + "/classic-narrow.png"});
  await page.locator(".thread .scroll").evaluate(el => el.scrollTop = 0);
  await page.click(".latest-wrap button", { timeout: 4000 });
  ok("latest returns to final answer", await page.locator(".thread .scroll").evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight < 10));
  await page.locator(".inline-plot", { hasText: "of step 3" }).locator("text=Ask about this").first().click();
  ok("chart question identifies its step", (await page.locator(".composer textarea").inputValue()).includes("step 3"));
  await page.locator(".answer").last().locator("b").first().evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  });
  await page.locator(".answer.last .answer-acts button").first().click({ timeout: 5000 });
  const draft = await page.locator(".composer textarea").inputValue();
  ok("quote appends just the selection and keeps the draft", draft.includes("step 3") && draft.endsWith("> compound annual growth rate\n\n"));
} finally { await replay.close(); }
if (bad) process.exit(1);
