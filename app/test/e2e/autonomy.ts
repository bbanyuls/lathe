// Working on its own: the AI installs what the work needs, shows figures inside its answer, and picks up after reopening.
// An install is a step you approve like any other, and full access lets it through.
// After reopening with full access, kept steps run again on their own unless one writes files. Installs stay inside test/.out.
import { APP, ELECTRON, FIX, S, SHOTS, _electron, until } from "../lib.ts";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
await build({ entryPoints: [APP + "/src/risk.ts"], outfile: S + "/risk-install.mjs", bundle: true, format: "esm", logLevel: "error" });
const { risks } = await import(pathToFileURL(S + "/risk-install.mjs").href) as typeof import("../../src/risk");
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
for (const [lang, code] of [["python", "# why\n%pip install xlrd"], ["python", "!pip install xlrd"], ["r", 'install.packages(c("praise"))'], ["r", "pak::pkg_install('x')"]] as const)
  ok(`an install is asked about as a package from the internet: ${code.split("\n").at(-1)} → [${risks(code, lang)}]`, ["packages", "web"].every((r) => risks(code, lang).includes(r as any)));

const P = S + "/autonomy-project", U = S + "/autonomy-userdata", LOG = S + "/autonomy.log";
for (const d of [P, U, LOG]) rmSync(d, { recursive: true, force: true });
mkdirSync(P);
const open = async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_CLAUDE_LOG: LOG } });
  const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
  w.on("pageerror", (e: Error) => { bad++; console.log("FAIL page error", e.message); });
  return { app, w };
};
let { app, w } = await open();
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
const ask = async (...lines: object[]) => { const box = w.locator(".composer textarea"); await box.fill(lines.map((l) => JSON.stringify(l)).join("\n")); await box.press("Enter"); };
const idle = () => until(w, (s) => s.agent.status === "idle");
const steps = async () => Object.values((await L("state")).steps) as any[];
const log = () => existsSync(LOG) ? readFileSync(LOG, "utf8") : "";
const pyproject = () => existsSync(P + "/pyproject.toml") ? readFileSync(P + "/pyproject.toml", "utf8") : "";
const install = (packages: string[], why = "To read the 2003 layout, an old .xls file") => ({ install_packages: { language: "python", packages, why } });
try {
  await w.waitForSelector(".item.kernel", { timeout: 15000 });
  await w.waitForFunction(() => /system|uv/.test(document.querySelector(".item.kernel")?.textContent ?? ""), null, { timeout: 60000 });
  // The Python on this computer is shared with everything else: even full access asks, and here it is skipped.
  await w.waitForFunction(() => !!document.querySelector('.app[data-python="idle"]'), null, { timeout: 60000 });
  await L("settings", { ask: "never" });
  await ask(install(["xlrd"]), { say: "Without it, then." });
  await w.waitForSelector(".next");
  const shared = await w.locator(".next").innerText();
  ok("full access still asks before installing into the computer's shared Python", shared.includes("Install xlrd") && shared.includes("shared with other projects"));
  await w.waitForTimeout(450); await w.screenshot({ path: SHOTS + "/autonomy-0-shared.png" }); await w.keyboard.press("s"); await idle();
  ok("skipped, so that Python is untouched", (await steps())[0]?.status === "skipped");
  await L("settings", { ask: "always" });
  // Its own uv environment, so nothing lands in the Python on this computer.
  await w.locator(".item.kernel").first().click(); await w.waitForSelector(".env .opt");
  await w.locator(".opt", { hasText: "own environment" }).locator(".btn").click();
  await w.waitForFunction(() => document.querySelector(".item.kernel")?.textContent?.includes("uv"), null, { timeout: 240000 });
  await w.keyboard.press("Escape");
  await w.waitForFunction(() => !!document.querySelector('.app[data-python="idle"]'), null, { timeout: 60000 });
  ok("a new user is asked every time", (await L("state")).settings.ask === "always");

  await ask(install(["xlrd"]), { run_python: { title: "Read with it", code: "import xlrd\nprint('xlrd', xlrd.__version__)" } }, { say: "Read." });
  await w.waitForSelector(".next");
  const card = await w.locator(".next").innerText();
  ok("the install waits as a step, says where and why: " + card.split("\n").slice(0, 3).join(" | "), card.includes("Install xlrd") && card.includes("Install") && (await w.locator(".next .risk").innerText()).includes("installs a package from the internet"));
  await w.waitForTimeout(450); await w.screenshot({ path: SHOTS + "/autonomy-1-card.png" });
  ok("nothing installed before you say so", !pyproject().includes("xlrd"));
  await w.keyboard.press("Enter");
  await w.waitForFunction(() => document.querySelector(".next .next-t")?.textContent?.includes("Read with it"), null, { timeout: 240000 });
  await w.waitForTimeout(450); await w.keyboard.press("Enter"); await idle();
  const all = await steps(), inst = all.find((s) => s.title === "Install xlrd" && s.status !== "skipped"), use = all.find((s) => s.title === "Read with it");
  ok("installed into the project's environment with uv", inst.status === "done" && inst.install === "python" && pyproject().includes("xlrd"));
  ok("the next step imports it in the same session: " + use.stdout.trim(), use.status === "done" && /xlrd \d/.test(use.stdout));
  ok("an install isn't kept for reruns, and isn't badged as left out", inst.kept === false && (await w.locator(".badge", { hasText: "left out" }).count()) === 0);
  ok("the install folds in with the other working steps, not as a greyed card", !(await w.locator(`#step-${inst.id}`).isVisible()) && (await w.locator(".card.left-out").count()) === 0);
  ok("the AI is told it can import it now", log().includes("Installed xlrd") && log().includes("next step"));
  await w.screenshot({ path: SHOTS + "/autonomy-2-done.png" });

  // A figure inside the answer, as [[figure N]]: the picture the step drew, next to the words, and it opens the step.
  await ask({ run_python: { title: "Draw it", show: false, code: "import matplotlib.pyplot as plt\nplt.bar(['a', 'b'], [1, 3]); plt.title('B is three times A')" } }, { say: "B is three times A.\n\n[[figure 4]]\n\nAnd [[figure 99]] is not there." });
  await w.waitForSelector(".next"); await w.waitForTimeout(450); await w.keyboard.press("Enter"); await idle();
  const fig = w.locator(".answer .fig-in img").last();
  ok("the figure shows inside the answer", await fig.count() === 1 && await fig.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 100));
  ok("a figure that doesn't exist leaves no stray brackets", !(await w.locator(".answer").last().innerText()).includes("[[figure 99]]"));
  await w.locator(".answer").last().scrollIntoViewIfNeeded(); await w.waitForTimeout(300); await w.screenshot({ path: SHOTS + "/autonomy-figure.png" });
  await w.locator(".answer .fig-in").last().click(); await w.waitForTimeout(400);
  ok("clicking it opens the step that drew it", await w.locator("#step-" + (await steps()).find((x) => x.title === "Draw it").id).isVisible());

  await ask(install(["tabulate"]), { say: "Fine, without it." });
  await w.waitForSelector(".next"); await w.waitForTimeout(450); await w.keyboard.press("s"); await idle();
  ok("declined: skipped, not installed, and the AI is told to find another way", (await steps()).find((s) => s.title === "Install tabulate")?.status === "skipped" && !pyproject().includes("tabulate") && log().includes("chose not to install"));

  const n = (await steps()).length;
  await ask(install(["pandas"]), { say: "Already there." }); await idle();
  ok("asking for an installed package makes no step", (await steps()).length === n && log().includes("Already installed: pandas"));
  await ask(install(["xlrd"]), { say: "Already there too." }); await idle();
  ok("one installed earlier, outside the usual packages, is found too", (await steps()).length === n && log().includes("Already installed: xlrd"));

  await L("settings", { ask: "talk" });
  await ask(install(["tabulate"]), { say: "I would install tabulate." }); await idle();
  ok("talk only installs nothing", (await steps()).length === n && !pyproject().includes("tabulate"));

  await L("settings", { ask: "never" });
  await ask(install(["tabulate"]), { run_python: { title: "Make d", code: "import os\nd = pd.DataFrame({'x': [1, 2], 'cpus': os.cpu_count()})\nd" } }, { say: "Done." }); await idle();
  ok("full access installs without asking", pyproject().includes("tabulate") && (await steps()).filter((s) => s.title === "Install tabulate").sort((a, b) => a.n - b.n).at(-1)?.status === "done");
  ok("and runs a step that calls other programs without asking", (await steps()).find((x) => x.title === "Make d")?.status === "done");
} finally { await app.close(); }

// Reopen: with full access, the kept steps run again first, including one that calls other programs, so the table is back.
({ app, w } = await open());
try {
  await w.waitForSelector(".restored", { timeout: 20000 });
  await w.waitForFunction(() => !!document.querySelector('.app[data-python="idle"]'), null, { timeout: 120000 });
  ok("reopened without the table", !(await L("state")).tables.d);
  await ask({ say: "It's back." }); await idle();
  const st = await L("state");
  ok("full access: kept steps ran again, so d is in memory again", !!st.tables.d && st.tables.d.rows === 2);
  ok("installs were not run again", (Object.values(st.steps) as any[]).filter((s) => s.install).every((s) => s.status !== "running"));
  // A step that writes a file, once kept, stops the replay: it could overwrite a file changed since.
  await ask({ run_python: { title: "Save d", code: "d.to_csv('d.csv', index=False)" } }, { say: "Saved." }); await idle();
  ok("full access writes the file when asked", existsSync(P + "/d.csv")); rmSync(P + "/d.csv");
} finally { await app.close(); }

// Reopen again: now a kept step writes a file, so nothing runs again on its own.
({ app, w } = await open());
try {
  await w.waitForSelector(".restored", { timeout: 20000 });
  await ask({ say: "Not loaded." }); await idle();
  ok("a kept step that writes files stops the replay, even with full access", !existsSync(P + "/d.csv") && !(await L("state")).tables.d && await w.locator(".restored").count() === 1);
} finally { await app.close(); }
console.log(bad ? `${bad} FAILED` : "all good"); process.exit(bad ? 1 : 0);
