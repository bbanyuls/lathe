import { APP, DBS, ELECTRON, FIX, PACKAGED, S, SHOTS, _electron, MOD } from "../lib.ts";
import { rmSync, mkdirSync, cpSync } from "node:fs";
const M = S + "/lathe-manual";
rmSync(M, { recursive: true, force: true }); rmSync(S + "/ud-manual", { recursive: true, force: true }); mkdirSync(M);
cpSync(APP + "/demo/gdp.csv", M + "/gdp.csv");
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: M, LATHE_USER_DATA: S + "/ud-manual" } });
const w = await app.firstWindow();
await w.setViewportSize({ width: 1440, height: 900 });
w.on("pageerror", (e: Error) => console.log("ERR", e.message));
w.on("console", (m: any) => m.type() === "error" && console.log("CON", m.text()));
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/${n}.png` });
try { await w.waitForFunction(() => !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 30000 }); }
catch (e) { await shot("fail0"); console.log("KERNELS", await w.locator(".side .kernel").allInnerTexts(), await w.locator(".side").innerText()); await app.close(); throw e; }
ok("both kernels idle", true); await shot("m0");
const run = async (mode: string, code: string) => {
  // Count before sending: on a fast machine the new card exists by the time the key press returns.
  const n = (await w.locator(".card").count()) + 1;
  await w.click(".compose-tools");
  await w.click(`.compose-menu >> text="${mode}"`);
  await w.fill(".composer textarea", code);
  await w.keyboard.press(`${MOD}+Enter`);
  try { await w.waitForFunction((n) => document.querySelectorAll(".card .stat.done, .card .stat.error").length >= n, n, { timeout: 30000 }); }
  catch (e) { await shot("fail"); console.log("STUCK", n, await w.locator(".thread").innerText()); throw e; }
};
await run("SQL", "SELECT country, year, gdp FROM 'gdp.csv' WHERE year BETWEEN 1970 AND 2003");
ok("sql printed", (await w.locator(".card").last().innerText()).includes("country"));
// SQL without save_as keeps nothing; make a table in Python instead
await run("Python", "panel = duckdb_df = __import__('duckdb').sql(\"SELECT * FROM 'gdp.csv'\").df()\npanel.shape");
ok("python made panel", await w.locator(".side >> text=panel").count() > 0);
await run("R", "library(dplyr)\ngrowth <- panel |> group_by(country) |> summarise(start = log(first(gdp)), g = (log(last(gdp)) - log(first(gdp))) / 33)\nfit <- lm(g ~ start, growth)\nsummary(fit)$coefficients\nplot(growth$start, growth$g, pch = 19, col = '#6160ad', xlab = 'log GDP 1970', ylab = 'growth')");
const r = await w.locator(".card").last().innerText();
const usesPanel = await w.locator(".card").last().locator(".uses code", { hasText: "panel" }).count() > 0;
ok("R used panel from python", usesPanel);
ok("R estimate shown", r.includes("start"));
ok("plot appeared, and the panel stayed put", await w.locator(".inline-plot img").count() === 1 && await w.locator(".plot-frame").count() === 0);
await shot("m1");
await run("Python", "growth['fast'] = growth.g > 0.02\ngrowth.fast.mean()");
ok("python read R table + changed it: " + (await w.locator(".card").last().innerText()).replace(/\n/g, " | ").slice(0, 160), (await w.locator(".card").last().innerText()).includes("+fast"));
await w.click('.tabs >> text="Data"'); await w.click('.pane .var >> text="growth"'); await w.waitForTimeout(600); await shot("m2");
await w.click('.tabs >> text="Write-up"'); await w.click('.pane .seg >> text="Quarto"'); await w.waitForTimeout(400);
await w.click('text="Rerun from scratch"');
await w.waitForFunction(() => !!document.querySelector(".verified.same, .verified.failed, .verified.different"), null, { timeout: 60000 });
ok("check: " + await w.locator(".verified").innerText(), (await w.locator(".verified").innerText()).includes("same"));
await shot("m3");
await w.keyboard.press(`${MOD}+k`); await w.waitForTimeout(200); await shot("m4"); await w.keyboard.press("Escape");

// Restarting Python mid-step fails that step with a clear reason, and quick restarts in a row leave a working Python:
// the old process exits after the new one starts, and must not mark the new one stopped.
const before = await w.locator(".card").count();
await w.click('.compose-tools');
await w.click('.compose-menu >> text="Python"');
await w.fill(".composer textarea", "import time\ntime.sleep(20)");
await w.keyboard.press(`${MOD}+Enter`);
await w.waitForFunction((n) => document.querySelectorAll(".card").length > n && !!document.querySelector(".card.running"), before, { timeout: 10000 });
for (let i = 0; i < 3; i++) await w.evaluate(() => (window as any).lathe.restart("python"));
await w.waitForFunction(() => !document.querySelector(".card.running"), null, { timeout: 10000 });
ok("restart fails the running step: " + (await w.locator(".card").last().locator(".err, pre").last().innerText()).slice(0, 80), (await w.locator(".card").last().innerText()).includes("restarted before it finished"));
await run("Python", "1 + 1");
ok("Python works after three quick restarts", (await w.locator(".card").last().getAttribute("class"))?.includes("done"));
console.log(bad, "failures"); await app.close();
