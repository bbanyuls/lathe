import { APP, DBS, ELECTRON, FIX, PACKAGED, S, SHOTS, _electron, MOD } from "../lib.ts";
// Showcase: plots that follow the theme, in dark and light.
import { cpSync, rmSync, mkdirSync } from "node:fs";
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
