// The first run: what is missing is said on the first screen and goes away once it's there. And what was used, counted.
import { APP, ELECTRON, FIX, S, SHOTS, _electron } from "../lib.ts";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
const P = S + "/First look", U = S + "/ud-setup", AUTH = S + "/setup-auth.json", SCRIPT = S + "/setup-script.json";
for (const d of [P, U]) rmSync(d, { recursive: true, force: true });
mkdirSync(P); cpSync(APP + "/demo/gdp.csv", P + "/gdp.csv");
const Q = "How many countries are in the data?";
writeFileSync(AUTH, '{"loggedIn":false}');
writeFileSync(SCRIPT, JSON.stringify({ [Q]: [{ run_python: { title: "Countries in the data", code: "pd.read_csv('gdp.csv').country.nunique()", show: true } }, { say: "The data covers a panel of countries, one row for each year." }] }));
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_CLAUDE_STATE: AUTH, LATHE_CLAUDE_SCRIPT: SCRIPT, LATHE_CLAUDE_PROMPT: S + "/setup-told.txt" } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1280, height: 900 });
w.on("pageerror", (e: Error) => ok("page error: " + e.message, false));
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/setup-${n}.png` });
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
const back = () => w.evaluate(() => window.dispatchEvent(new Event("focus")));
await w.waitForFunction(() => !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
await L("settings", { appearance: "light", ask: "never" });

await w.waitForSelector(".setup"); await shot("1-signin");
ok("signed out: the first screen offers to sign in", /Sign in to Claude/.test(await w.locator(".setup").innerText()));
ok("nothing else is asked for when Python works", await w.locator(".setup-row").count() === 1);
await w.click('[aria-label="Search or run a command"]');
await w.fill(".palette input", "privacy rows"); await w.keyboard.press("Enter");
await w.waitForSelector(".s-body:has-text('A sample of 20 rows')");
const search = w.getByLabel("Search settings");
await search.fill("tokens");
ok("tokens finds usage", await w.locator(".s-nav button.on").innerText() === "Usage");
await search.fill("unmatchedzz");
ok("no stale settings for an unknown term", await w.locator(".s-body [role=status]").count() === 1);
await search.press("Escape");
ok("Escape restores the original section", await w.locator(".s-nav button.on").innerText() === "Privacy");
await search.fill("permissions"); await search.press("Enter");
ok("Enter opens AI settings and restores navigation", await w.locator(".s-nav button").count() === 7); await w.waitForSelector(".prov.on small:has-text('Not signed in')");
ok("settings say so too, with the same way in", await w.locator(".s-body .setup button", { hasText: "Sign in" }).count() === 1);
writeFileSync(AUTH, '{"loggedIn":true,"subscriptionType":"max","email":"someone@example.com"}'); await back();
await w.waitForSelector(".prov.on .state.good");
ok("coming back after signing in is enough", /your Max plan/.test(await w.locator(".prov.on").innerText()) && !(await w.locator(".setup").count()));
ok("the address of the account stays out of the window", !JSON.stringify(await L("claude")).includes("example.com"));

await w.locator(".s-nav button", { hasText: "Usage" }).click(); await w.waitForSelector(".plan");
ok("what the plan has left", /34% used[\s\S]*91% used/.test(await w.locator(".plan").innerText()) && await w.locator(".meter.high").count() === 1);
ok("nothing counted yet", /Nothing yet/.test(await w.locator(".s-body").innerText()));
await w.keyboard.press("Escape"); if (await w.locator(".modal").count()) await w.click(".modal-x");

await w.fill(".composer textarea", Q); await w.press(".composer textarea", "Enter");
await w.waitForSelector(".answer .used", { timeout: 60000 }); await shot("2-answer");
ok("an answer says what it took", await w.locator(".answer .used").innerText() === "18.2k tokens" && /Read 2.1k new, 15.4k again/.test(await w.locator(".answer .used").getAttribute("title")));
const log = readFileSync(U + "/usage.jsonl", "utf8").trim().split("\n");
ok("the AI gets Lathe's tools and nothing from your Claude account", readFileSync(S + "/setup-told.txt", "utf8").includes("--strict-mcp-config"));
ok("one line is kept for it, without the question", log.length === 1 && !log[0].includes("countries") && JSON.parse(log[0]).wrote === 700);

// A month of use, to see the page as it will look.
const old = [[1, 9, "Survey 2026"], [2, 14, P], [3, 4, P], [6, 21, "Survey 2026"], [8, 7, P], [12, 11, "Thesis"], [13, 16, "Thesis"], [40, 99, "Too old"]] as [number, number, string][];
writeFileSync(U + "/usage.jsonl", old.map(([d, n, project], i) => JSON.stringify({ at: Date.now() - d * 864e5, project, thread: "x", model: i % 3 ? "claude-opus-5-5" : "claude-haiku-5-5", read: n * 3000, again: n * 15000, wrote: n * 900 })).join("\n") + "\nnot a line\n" + log[0] + "\n");
await w.click('[title^="Settings"]'); await w.locator(".s-nav button", { hasText: "Usage" }).click(); await w.waitForSelector(".use-lists"); await w.waitForTimeout(250); await shot("3-usage");
const page = await w.locator(".s-body").innerText();
ok("thirty days, by project and by model", /Survey 2026/.test(page) && /Haiku 5.5/.test(page) && !/Too old/.test(page) && await w.locator(".use-days i").evaluateAll((x: Element[]) => x.filter((e) => e.getBoundingClientRect().height > 0).length) === 8);
ok("what this thread sends with each question", /Its last answer read 17.5k/.test(page));
ok("the page fits its width", await w.locator(".s-body").evaluate((e: Element) => e.scrollWidth <= e.clientWidth));
await w.click(".modal-x"); await app.close();

// A computer with neither Claude Code nor Python.
const bare = S + "/setup-empty"; mkdirSync(bare, { recursive: true });
if (process.platform !== "win32") {
  const P2 = S + "/Bare"; rmSync(P2, { recursive: true, force: true }); mkdirSync(P2);
  const { LATHE_CLAUDE: _, ...env } = process.env;
  const app2 = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...env, PATH: bare, HOME: bare, LATHE_PROJECT: P2, LATHE_USER_DATA: S + "/ud-setup" } });
  const v = await app2.firstWindow(); await v.setViewportSize({ width: 1280, height: 900 });
  await v.waitForSelector(".setup", { timeout: 60000 }).catch(() => {}); await v.waitForTimeout(3000); await v.screenshot({ path: `${SHOTS}/setup-4-bare.png` });
  const said = await v.locator(".setup").innerText().catch(() => "");
  console.log("     " + said.replace(/\n+/g, " | "));
  const k = (await v.evaluate(() => (window as any).lathe.state())).kernels;
  ok("a Python that isn't there is said, not waited for", k.python.status === "stopped" && /Install Python/.test(said) && /not found/.test(await v.locator(".sidebar, aside").first().innerText()));
  const real = ["/opt/homebrew/bin/claude", "/usr/local/bin/claude"].some((f) => existsSync(f));
  if (!real) ok("without Claude Code: how to install it", /Install Claude Code/.test(said) && /install\.sh/.test(said));
  await app2.close();
}
console.log(bad ? `\n${bad} FAILED` : "\nall passed"); process.exit(bad ? 1 : 0);
