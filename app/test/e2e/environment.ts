// Environments: a uv project environment, installing a missing package from a failed step, an R project library,
// and a Python that lacks what the kernel needs. Everything installs inside test/.out, never into your own Python or R.
import { APP, ELECTRON, S, SHOTS, _electron } from "../lib.ts";
import { rmSync, mkdirSync, copyFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
// uv puts the venv's Python in Scripts\python.exe on Windows and bin/python elsewhere.
const VENV_PY = join(".venv", ...(process.platform === "win32" ? ["Scripts", "python.exe"] : ["bin", "python"]));
const P = S + "/env-project", U = S + "/env-userdata", STORE = S + "/env-r-store";
rmSync(STORE, { recursive: true, force: true });
rmSync(P, { recursive: true, force: true }); rmSync(U, { recursive: true, force: true });
mkdirSync(P, { recursive: true }); copyFileSync(APP + "/demo/gdp.csv", P + "/gdp.csv");
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_R_STORE: STORE } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/env-${n}.png` });
const state = () => w.evaluate(() => (window as any).lathe.state());
const run = async (lang: string, code: string) => {
  const n = await w.locator(".card.done, .card.error").count();
  await w.evaluate(([l, c]: any) => (window as any).lathe.runCode(l, c), [lang, code]);
  await w.waitForFunction((n: number) => document.querySelectorAll(".card.done, .card.error").length > n, n, { timeout: 120000 });
};
const idle = (lang: string) => w.waitForFunction((l: string) => { const k = document.querySelectorAll(".item.kernel")[l === "python" ? 0 : 1]; return k && /uv|system|project|shared/.test(k.textContent ?? ""); }, lang, { timeout: 60000 });
try {
  await w.waitForSelector(".item.kernel", { timeout: 15000 });
  await idle("python");
  await run("python", "# Fit a model\nfrom sklearn.linear_model import LinearRegression");
  ok("missing package offered: " + (await w.locator(".fix").innerText()).replace(/\n/g, " "), (await w.locator(".fix").innerText()).includes("scikit-learn"));

  // This project gets its own uv environment.
  await w.locator(".item.kernel").first().click();
  await w.waitForSelector(".env .opt");
  await shot("0-system");
  await w.locator(".opt", { hasText: "own environment" }).locator(".btn").click();
  await w.waitForFunction(() => document.querySelector(".item.kernel")?.textContent?.includes("uv"), null, { timeout: 180000 });
  ok("pyproject.toml, uv.lock and .venv made", ["pyproject.toml", "uv.lock", VENV_PY].every((f) => existsSync(join(P, f))));
  ok("kernel deps recorded in pyproject", ["pandas", "duckdb", "matplotlib", "pyarrow"].every((d) => readFileSync(P + "/pyproject.toml", "utf8").includes(d)));
  const st = await state();
  ok("Python now runs from .venv: " + st.workspace.env.python.path.replace(join(P), "<project>"), st.workspace.env.python.path === join(P, VENV_PY));
  await w.waitForSelector(".pk-row", { timeout: 30000 });
  ok("package list shows the project's packages: " + (await w.locator(".pk-row .pk-n").allInnerTexts()).join(", "), (await w.locator(".pk-row").count()) >= 4);
  await shot("1-uv");
  await w.keyboard.press("Escape");

  // The failed step: install from the card, and it runs again.
  await w.locator(".fix .btn").click();
  await w.waitForFunction(() => document.querySelector(".card")?.classList.contains("done"), null, { timeout: 240000 });
  ok("scikit-learn installed with uv add, step ran again", readFileSync(P + "/pyproject.toml", "utf8").includes("scikit-learn"));

  // Models are logged for comparison.
  await run("python", `# Two models for GDP
import numpy as np
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestRegressor
d = pd.read_csv('gdp.csv'); d['lag'] = d.groupby('country').gdp.shift(1); d = d.dropna()
X, y = np.log(d[['lag', 'year']]), np.log(d.gdp)
Xtr, Xte, ytr, yte = train_test_split(X, y, random_state=1)
log_model("linear", LinearRegression().fit(Xtr, ytr), X_test=Xte, y_test=yte)
log_model("forest", RandomForestRegressor(n_estimators=50, random_state=1).fit(Xtr, ytr), X_test=Xte, y_test=yte)`);
  const models = Object.values((await state()).steps).flatMap((s: any) => s.models ?? []);
  ok("two models logged: " + models.map((m: any) => `${m.name} r2=${m.metrics.r2?.toFixed(3)} rmse=${m.metrics.rmse?.toFixed(3)}`).join(" | "), models.length === 2 && models.every((m: any) => m.metrics.r2 > 0.9));

  // R: a library just for this project.
  await w.locator(".item.kernel").nth(1).click();
  await w.waitForSelector(".env .opt");
  await w.locator(".opt", { hasText: "own library" }).locator(".btn").click();
  await w.waitForFunction(() => document.querySelectorAll(".item.kernel")[1]?.textContent?.includes("project library"), null, { timeout: 60000 });
  await w.locator(".pk-add input").fill("praise");
  await w.locator(".pk-add .btn").click();
  await w.waitForSelector(".job.done", { timeout: 240000 });
  ok("praise installed into the project library", existsSync(P + "/.lathe/r-library/praise"));
  ok("r-packages.json records it", JSON.parse(readFileSync(P + "/r-packages.json", "utf8")).packages.praise);
  await shot("2-r");
  // The same package again comes from the shared store, and the project's copy outlives the store.
  const kept = () => readdirSync(STORE).flatMap((r) => readdirSync(join(STORE, r)));
  ok("one copy is kept for other projects", kept().includes("praise"));
  rmSync(P + "/.lathe/r-library/praise", { recursive: true });
  await w.evaluate(() => (window as any).lathe.install("r", ["praise"]));
  const log = (await state()).workspace.env.job.log.join("\n");
  ok("a second project needs no download: " + log.split("\n")[0], /not downloaded: praise/.test(log) && !/trying URL/.test(log) && existsSync(P + "/.lathe/r-library/praise/DESCRIPTION"));
  await w.evaluate(() => (window as any).lathe.clearCache("r"));
  ok("clearing the store leaves the project its packages", !existsSync(STORE) && existsSync(P + "/.lathe/r-library/praise/DESCRIPTION"));
  await w.keyboard.press("Escape");
  await run("r", "library(praise); nchar(praise()) > 0");
  ok("R step uses it", (await w.locator(".card").last().innerText()).includes("TRUE"));

  // A Python without pandas: Lathe says what's missing instead of failing.
  const bare = (await w.evaluate(() => (window as any).lathe.interpreters("python"))).find((i: any) => i.installed && i.source === "uv");
  if (bare) {
    await w.evaluate((p: string) => (window as any).lathe.setEnv("python", { mode: "system", path: p }), bare.path);
    await w.waitForFunction(() => document.querySelector(".item.kernel")?.textContent?.includes("needs packages"), null, { timeout: 30000 });
    ok(`bare Python ${bare.version} reported as needing packages`, true);
    await w.locator(".item.kernel").first().click();
    await w.waitForSelector(".env-warn");
    ok("dialog explains: " + (await w.locator(".env-warn").innerText()).replace(/\n/g, " "), (await w.locator(".env-warn").innerText()).includes("pandas"));
    await shot("3-missing");
    await w.keyboard.press("Escape");
    const back = await w.evaluate(() => (window as any).lathe.setEnv("python", { mode: "uv", version: "3.13" }));
    try { await w.waitForFunction(() => document.querySelector(".item.kernel")?.textContent?.includes("uv"), null, { timeout: 60000 }); }
    catch (e) { const st = await state(); console.log("DEBUG", JSON.stringify(back), JSON.stringify(st.kernels.python), JSON.stringify(st.workspace.env.config), st.workspace.env.job?.log.slice(-5)); throw e; }
    ok("back on the project environment", true);
  } else console.log("skip bare-Python check: no uv-managed Python here");
} catch (e) { bad++; console.log("FAIL", e); await shot("fail"); }
await app.close();
console.log(bad ? `${bad} FAILED` : "all passed");
