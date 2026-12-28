// A thread with a big table, a small result table, a plot and two models becomes a LaTeX paper and a PDF.
import { APP, ELECTRON, S, SHOTS, _electron, MOD, list } from "../lib.ts";
import { rmSync, mkdirSync, cpSync, readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const M = S + "/lathe-paper";
rmSync(M, { recursive: true, force: true }); rmSync(S + "/ud-paper", { recursive: true, force: true }); mkdirSync(M);
cpSync(APP + "/demo/gdp.csv", M + "/gdp.csv");
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: M, LATHE_USER_DATA: S + "/ud-paper" } });
const w = await app.firstWindow();
await w.setViewportSize({ width: 1440, height: 900 });
w.on("pageerror", (e: Error) => console.log("ERR", e.message));
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/${n}.png` });
await w.waitForFunction(() => !!document.querySelector('.app[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
const run = async (mode: string, code: string) => {
  // Count before sending: on a fast machine the new card exists by the time the key press returns.
  const n = (await w.locator(".card").count()) + 1;
  await w.click(".compose-tools");
  await w.click(`.compose-menu >> text="${mode}"`);
  await w.fill(".composer textarea", code);
  await w.keyboard.press(`${MOD}+Enter`);
  await w.waitForFunction((n) => document.querySelectorAll(".card .stat.done, .card .stat.error").length >= n, n, { timeout: 60000 });
};

await run("Python", "# GDP per capita growth, 1970 to 2003\npanel = __import__('pandas').read_csv('gdp.csv')\npanel.shape");
await run("Python", "# Eight fastest growing economies\ngrowth = panel.sort_values('year').groupby('country').gdp.agg(['first', 'last']).reset_index()\ngrowth['growth_pct'] = 100 * (growth['last'] / growth['first']) ** (1 / 33) - 100\ngrowth = growth.nlargest(8, 'growth_pct')");
await run("Python", "# Annual growth by country\nimport matplotlib.pyplot as plt\nplt.figure(figsize=(6, 3.5))\nplt.barh(growth.country, growth.growth_pct, color='#6160ad')\nplt.xlabel('Average growth, % a year')\nplt.tight_layout()\nplt.show()");
await run("R", "# Compare two models for the selected economies\nfit <- lm(growth_pct ~ log(first), data = growth)\nlog_model(\"catch-up\", fit)\nfit2 <- lm(growth_pct ~ 1, data = growth)\nlog_model(\"mean only\", fit2)");
ok("four steps ran", await w.locator(".card .stat.done").count() === 4);
ok("two models logged", (await list(w), await w.locator(".r-list .var:has(.r-metric)").count() === 2));

await w.click(".paper-link"); await w.click('.pane .seg >> text="Paper"');
ok("paper opens in PDF mode", await w.locator(".paper-start").isVisible());
await w.click('.paper-intro >> text="LaTeX"');
await w.waitForFunction(() => (document.querySelector(".code.tex")?.textContent ?? "").includes("\\end{document}"), null, { timeout: 20000 });
const preview = await w.locator(".code.tex").innerText();
ok("the two models' estimates sit side by side, with standard errors", preview.includes("Estimates side by side, with standard errors in parentheses") && /log\(first\)\}? & \$?-?\$?[\d.]+/.test(preview) && / & \([\d.]+\)/.test(preview));
ok("each model's residual checks are reported", preview.includes("paragraph{Checks of catch-up.}"));
ok("LaTeX preview shows the document", preview.includes("\\begin{document}") && preview.includes("\\section{Analysis}"));
await shot("paper-1-source");
await w.click('.paper >> text="Save LaTeX"');
await w.waitForSelector('text=Saved main.tex', { timeout: 60000 });
const folder = M + "/paper/" + readdirSync(M + "/paper").find(f => f.startsWith("latex-"));
const source = readFileSync(folder + "/main.tex", "utf8");
ok("standalone source and figure", source.includes("{figure-3-1.pdf}") && existsSync(folder + "/figure-3-1.pdf"));

const t0 = Date.now();
await w.click('.paper >> text="Build PDF"');
await w.waitForFunction(() => !!document.querySelector(".pdf-pages canvas, .paper .verified.failed"), null, { timeout: 240000 });
const foot = await w.locator(".paper .foot").innerText();
const dir = M + "/paper";
const pdf = existsSync(dir) ? readdirSync(dir).find((f) => f.endsWith(".pdf")) : undefined;
ok(`PDF built in ${Math.round((Date.now() - t0) / 1000)} s: ${foot.replace(/\n/g, " | ")}`, pdf && statSync(`${dir}/${pdf}`).size > 20000);
const texFile = readdirSync(dir).find((f) => f.endsWith(".tex"))!;
const tex = readFileSync(`${dir}/${texFile}`, "utf8");
ok("small table printed with booktabs", tex.includes("\\toprule") && tex.includes("growth\\_pct"));
ok("big table only mentioned", tex.includes("\\texttt{panel} (") && !tex.includes("\\caption{Load"));
ok("plot became a figure, copied next to the paper", /\\includegraphics\[[^\]]*\]\{([^}]+)\}/.test(tex) && existsSync(`${dir}/${/\\includegraphics\[[^\]]*\]\{([^}]+)\}/.exec(tex)![1]}`));
ok("models compared", tex.includes("\\label{tab:models}") && tex.includes("catch-up") && tex.includes("mean only"));
ok("code appendix", tex.includes("\\label{app:code}") && tex.includes("log\\_model") === false && tex.includes("log_model(\"catch-up\""));
ok("PDF pages drawn in the panel", await w.waitForFunction(() => document.querySelectorAll(".pdf-pages canvas").length >= 2, null, { timeout: 15000 }).then(() => true, () => false));
if (pdf) {
  try {
    const pages = execFileSync("mdls", ["-raw", "-name", "kMDItemNumberOfPages", `${dir}/${pdf}`]).toString();
    console.log("     pages:", pages);
  } catch { /* Spotlight may not have indexed it yet */ }
}
await w.waitForTimeout(1500);
await w.waitForSelector("text=Saved main.tex", { state: "hidden" });
await shot("paper-2-pdf");
await w.click('[title="Next page"]');
ok("turns the page", (await w.locator(".pdf-controls").innerText()).includes("2 /"));
await w.click('[title="Zoom in"]');
ok("zooms the document", (await w.locator(".pdf-controls").innerText()).includes("125%"));
await w.click('[title="Fit width"]');
await w.click('.paper-intro >> text="LaTeX"');
await w.waitForSelector(".code.tex");
await w.click('.paper-intro >> text="Paper"');
await w.waitForSelector(".pdf-pages canvas");
ok("returns from source to the typeset paper", true);
await list(w); await w.locator(".r-list .var:has(.r-metric)").last().click();
await w.waitForTimeout(350);
await shot("paper-3-models");
// The local shortcut builds a separate snapshot without asking a model or replaying code.
const before = await w.evaluate(() => (window as any).lathe.state());
await w.fill(".composer textarea", "/pa");
await w.getByRole("option", { name: /\/paper/ }).click({ timeout: 5000 });
await w.keyboard.press("Enter");
await w.waitForSelector(".pdf-pages canvas", { timeout: 30000 });
const after = await w.evaluate(() => (window as any).lathe.state());
ok("chat opens a new PDF and preserves the earlier build", after.paper.pdf !== before.paper.pdf &&
  existsSync(after.paper.pdf) && readFileSync(before.paper.tex, "utf8") === tex);
ok("shortcut skips AI and step execution", after.agent.turns === before.agent.turns &&
  JSON.stringify(after.steps) === JSON.stringify(before.steps) && after.items.length === before.items.length);
await list(w);
await w.click(".thread-paper");
await w.waitForSelector(".pdf-pages canvas", { timeout: 10000 });
ok("thread links back to the built paper", true);
await app.close();
if (bad) { console.log(`${bad} failed`); process.exit(1); }
