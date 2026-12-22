// Model checks: residuals, a Q-Q plot, coefficients with intervals, and plain warnings.
// A statsmodels fit whose noise grows with x must be flagged; a clean R lm must pass, with its useless term's
// interval crossing zero.
import { APP, ELECTRON, MOD, S, SHOTS, _electron } from "../lib.ts";
import { rmSync, mkdirSync } from "node:fs";
const M = S + "/lathe-checks";
rmSync(M, { recursive: true, force: true }); rmSync(S + "/ud-checks", { recursive: true, force: true }); mkdirSync(M);
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: M, LATHE_USER_DATA: S + "/ud-checks" } });
const w = await app.firstWindow();
await w.setViewportSize({ width: 1440, height: 900 });
w.on("pageerror", (e: Error) => console.log("ERR", e.message));
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/checks-${n}.png` });
await w.waitForFunction(() => !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
const run = async (mode: string, code: string) => {
  const n = (await w.locator(".card").count()) + 1;
  await w.click(".compose-tools");
  await w.click(`.compose-menu >> text="${mode}"`);
  await w.fill(".composer textarea", code);
  await w.keyboard.press(`${MOD}+Enter`);
  await w.waitForFunction((n) => document.querySelectorAll(".card .stat.done, .card .stat.error").length >= n, n, { timeout: 60000 });
  return w.locator(".card").last().innerText();
};

const py = await run("Python", [
  "# Noise that grows with x",
  "import numpy as np, statsmodels.api as sm",
  "rng = np.random.default_rng(1)",
  "x = rng.uniform(1, 10, 400)",
  "y = 2 + 0.5 * x + rng.normal(0, 0.3 * x)",
  "fit = sm.OLS(y, sm.add_constant(pd.DataFrame({'x': x}))).fit()",
  "log_model('OLS, uneven spread', fit)",
].join("\n"));
ok("statsmodels step ran", !py.includes("Error"));
const r = await run("R", [
  "# A clean linear model",
  "set.seed(2)",
  "d <- data.frame(x = runif(300), z = rnorm(300), w = rnorm(300))",
  "d$y <- 1 + 2 * d$x + 0.6 * d$z + rnorm(300)",
  "log_model('lm, clean', lm(y ~ x + z + w, d))",
].join("\n"));
ok("R step ran", !r.includes("Error"));

await w.click('.tabs >> text="Models"');
await w.waitForSelector(".md");
ok("two models listed", (await w.locator(".mt tbody tr").count()) === 2);
ok("the newest model is open", (await w.locator(".md-h b").innerText()) === "lm, clean");
ok("clean lm passes its checks", (await w.locator(".md-checks li.ok").count()) === 1 && (await w.locator(".md-checks li.warn").count()) === 0);
ok("residual and Q-Q plots drawn: " + (await w.locator(".md-pair figure").count()), (await w.locator(".md-pair .pt").count()) >= 600);
ok("four coefficients with intervals", (await w.locator(".coef").count()) === 4);
ok("w's interval crosses zero (hollow dot)", (await w.locator(".coef.weak .term", { hasText: "w" }).count()) === 1);
ok("x is clearly positive", (await w.locator(".coef:not(.weak) .term", { hasText: /^x$/ }).count()) === 1);
await w.locator(".md").scrollIntoViewIfNeeded();
await shot("1-clean");

const flag = await w.locator(".mt tbody tr").first().locator(".m-flag").innerText();
ok("the uneven model is flagged in the table: " + flag, flag.includes("to check"));
await w.locator(".mt tbody tr").first().click();
const warn = await w.locator(".md-checks li.warn").allInnerTexts();
ok("uneven spread found: " + warn.map((t) => t.split("\n")[1]).join(" / "), warn.some((t) => t.includes("Spread grows with the fitted values")));
ok("statsmodels coefficients shown: " + (await w.locator(".coef .term").allTextContents()).join(", "), (await w.locator(".coef").count()) >= 1);
await shot("2-uneven");

console.log(bad, "failures"); await app.close();
process.exit(bad ? 1 : 0);
