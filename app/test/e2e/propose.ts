// A question to the AI, and every way to answer a step it wants to run: run, edit, change, skip, stop.
import { APP, ELECTRON, FIX, MOD, S, SHOTS, _electron, until } from "../lib.ts";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const P = S + "/propose", U = S + "/ud-propose", LOG = S + "/propose.log";
for (const d of [P, U, LOG]) rmSync(d, { recursive: true, force: true });
mkdirSync(P);
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_CLAUDE_LOG: LOG } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
w.on("pageerror", (e: Error) => { bad++; console.log("FAIL page error", e.message); });
await w.waitForFunction(() => !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
const box = w.locator(".composer textarea"), L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
const ask = async (...lines: object[]) => { await box.fill(lines.map((l) => JSON.stringify(l)).join("\n")); await box.press("Enter"); };
const py = (title: string, code: string) => ({ run_python: { title, code } });
const step = async (n: number) => (Object.values((await L("state")).steps) as any[]).find((x) => x.n === n);
const proposed = async () => { await w.waitForSelector(".next"); await w.waitForTimeout(500); };
const idle = () => until(w, (s) => s.agent.status === "idle");
const replies = () => readFileSync(LOG, "utf8").trim().split("\n");
// Nothing here may reach a real AI, which would use someone's plan.
const using = await app.evaluate(() => process.env.LATHE_CLAUDE);
if (using !== FIX + "/claude.mjs") { console.log("FAIL the stand-in for Claude Code isn't used: " + using); await app.close(); process.exit(1); }
await L("settings", { appearance: "light", ask: "always" });

await ask(py("Make a table", "d = pd.DataFrame({'x': [1, 2, 3]})\nd"), { say: "It has 3 rows." });
await proposed(); await w.screenshot({ path: SHOTS + "/propose-1.png" });
await w.keyboard.press("Enter"); await idle();
ok("↵ runs the step, right after asking", (await step(1)).status === "done");
ok("the answer follows", (await L("state")).items.at(-1).text === "It has 3 rows.");

await ask(py("Draw it", "d.plot()"));
await proposed(); await w.keyboard.press("c"); await w.keyboard.type("Use a bar chart instead"); await w.screenshot({ path: SHOTS + "/propose-2.png" }); await w.keyboard.press("Enter"); await idle();
ok("C says what to do instead, and the step doesn't run", (await step(2)).status === "skipped" && (await w.locator(".thread").innerText()).includes("Use a bar chart instead"));
ok("the AI is told, in your words", replies().at(-1)!.includes("something else instead: Use a bar chart instead"));

await ask(py("Print one", "print(1)"));
await proposed(); await w.keyboard.press("e"); await w.waitForSelector(".next .ed textarea");
await w.keyboard.press("Escape"); ok("Esc leaves the editor without stopping the AI", await w.locator(".next .ed").count() === 0 && (await L("state")).agent.status === "working");
await w.keyboard.press("e"); await w.locator(".next .ed textarea").fill("print(40 + 2)"); await w.screenshot({ path: SHOTS + "/propose-3.png" }); await w.keyboard.press(`${MOD}+Enter`); await idle();
ok("E edits it, and the edited code runs", (await step(3)).stdout.trim() === "42");

await ask(py("Skip me", "print(2)"));
await proposed(); await w.keyboard.press("s"); await idle(); ok("S skips it", (await step(4)).status === "skipped" && replies().at(-1)!.includes("skipped this step"));

await ask(py("Wait for me", "print(3)")); await box.pressSequentially("my next question", { delay: 5 });
await proposed(); ok("a message being written keeps the focus", await box.evaluate((e: Element) => e === document.activeElement) && (await box.inputValue()) === "my next question");
await box.fill(""); await w.keyboard.press("Escape"); await idle(); ok("Esc stops the AI", (await step(5)).status === "skipped" || (await step(5)).status === "proposed");

await L("settings", { ask: "never" }); await ask(py("Fails", "undefined_name"), { say: "That failed." }); await idle();
await w.click(".fix-l"); ok("a failed step can be handed to the AI", (await box.inputValue()).startsWith("Step 6 (Fails) failed"));
await w.screenshot({ path: SHOTS + "/propose-4.png" });
await app.close(); console.log(bad ? `${bad} FAILED` : "all good"); process.exit(bad ? 1 : 0);
