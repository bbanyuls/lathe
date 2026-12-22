import { APP, ELECTRON, FIX, S, SHOTS, _electron } from "../lib.ts";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const P = S + "/Household income survey", P2 = S + "/Other study", U = S + "/ud-projectNotes", TOLD = S + "/projectNotes-told.txt", LOG = S + "/projectNotes.log", SCRIPT = S + "/projectNotes-script.json";
for (const d of [P, P2, U, TOLD, LOG]) rmSync(d, { recursive: true, force: true });
mkdirSync(P); mkdirSync(P2); writeFileSync(P + "/households.csv", "id,reg,inc\n1,N,28\n2,S,31\n3,N,-9\n");
const Q = "What was the average income?";
writeFileSync(SCRIPT, JSON.stringify({ [Q]: [
  { run_python: { title: "Load the survey", code: "d = pd.read_csv('households.csv')", show: false } },
  { remember: { fact: "In inc, -9 means the household didn't answer." } },
  { remember: { fact: "In  inc, -9 means the household DIDN'T answer." } },
  { run_python: { title: "Leave out non-answers", code: "d = d[d.inc != -9]; print(d.inc.mean())", show: false } },
  { say: "The average is 29.5 thousand euros, from the two households that answered." }],
  "Again": [{ remember: { fact: "Nothing" } }, { say: "Done." }] }));
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_CLAUDE_PROMPT: TOLD, LATHE_CLAUDE_LOG: LOG, LATHE_CLAUDE_SCRIPT: SCRIPT } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 1000 });
w.on("pageerror", (e: Error) => { bad++; console.log("FAIL page error", e.message); });
const idle = () => w.waitForFunction(() => !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 }); await idle();
if (await app.evaluate(() => process.env.LATHE_CLAUDE) !== FIX + "/claude.mjs") { console.log("FAIL the stand-in for Claude Code isn't used"); await app.close(); process.exit(1); }
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
const facts = async () => (await L("state")).workspace.facts.map((f: any) => `${f.by}:${f.text}`);
await L("settings", { appearance: "light", ask: "never" });
ok("empty notes stay hidden", await w.locator(".notes-i").count() === 0);
await L("addFact", "Survey year is 2025"); await w.click(".notes-i"); await w.click(".fact button"); await w.waitForSelector(".fact", { state: "detached" });
await w.fill(".fact-new input", "Income is net, yearly, in thousands of euros"); await w.keyboard.press("Enter"); await w.waitForSelector(".fact");
ok("you can tell it something", (await facts())[0] === "you:Income is net, yearly, in thousands of euros" && await w.inputValue(".fact-new input") === "");
await w.waitForTimeout(200);
await L("ask", Q);
const told = readFileSync(TOLD, "utf8");
ok("and what you wrote", told.includes("- Income is net, yearly, in thousands of euros") && told.includes("test a plausible alternative"));
ok("the AI keeps a note once: " + (await facts()).join(" | "), (await facts()).length === 2 && (await facts())[1].startsWith("ai:In inc, -9"));
ok("the thread says so, without breaking up the work", await w.locator(".learned").count() === 1 && await w.locator(".work-h").count() === 1);
await w.mouse.move(700, 960); await w.waitForTimeout(500); await w.screenshot({ path: SHOTS + "/projectNotes.png" });
await w.click('[title="Save as a project template"]');
await w.waitForSelector('[title="Remove from project templates"]');
const searchFor = async (term: string) => {
  await w.click('[aria-label="Search or run a command"]');
  await w.fill(".palette input", term);
};
await L("newThread"); await w.waitForTimeout(400); await idle();
await searchFor("templates");
await w.locator(".palette").screenshot({ path: SHOTS + "/templates.png", animations: "disabled" });
await w.keyboard.press("Enter");
ok("saved question is editable and unsent", await w.inputValue(".composer textarea") === Q && (await L("state")).items.length === 0);
await w.fill(".composer textarea", "");
await searchFor("check data quality");
await w.keyboard.press("Enter");
ok("starter drafts a data check", (await w.inputValue(".composer textarea")).includes("duplicate keys"));
await w.fill(".composer textarea", "");
await L("ask", "Again");
ok("another thread knows it too", readFileSync(TOLD, "utf8").includes("- In inc, -9 means the household didn't answer."));
await w.locator(".learned .link", { hasText: "Forget" }).click(); await w.waitForTimeout(200);
ok("a note can be undone where it was made", (await facts()).length === 2 && await w.locator(".learned").count() === 0);
await w.click(".notes-i"); await w.waitForSelector(".fact"); await w.locator(".fact input").first().fill("-9 in inc is a refusal"); await w.locator(".fact input").first().blur(); await w.waitForTimeout(200);
ok("a note you change becomes yours", (await facts())[1] === "you:-9 in inc is a refusal");
const second = (await L("state")).workspace.active;
await w.fill(".composer textarea", "Unsent draft");
await searchFor("29.5 households");
await w.locator(".prow", { hasText: "29.5" }).waitFor();
await w.fill(".palette input", "messages: households 29.5");
await w.waitForSelector(".prow.on");
await w.locator(".palette").screenshot({ path: SHOTS + "/search-answers.png", animations: "disabled" });
await w.locator(".prow", { hasText: "29.5" }).click();
await w.locator(".you", { hasText: Q }).waitFor();
ok("opens the thread with the matching answer", (await w.innerText(".thread")).includes("29.5"));
const first = (await L("state")).workspace.active;
await L("openThread", second);
await w.waitForFunction(() => document.querySelector<HTMLTextAreaElement>(".composer textarea")?.value === "Unsent draft");
await L("openThread", first);
await w.waitForTimeout(400); await L("openProject", P2); await w.waitForTimeout(500); await idle();
ok("another project knows none of it", (await facts()).length === 0 && !(await L("state")).workspace.templates.length);
await L("openProject", P); await w.waitForTimeout(500); await idle(); ok("and this one still does", (await facts()).length === 2);
await searchFor("templates");
await w.click(".remove-template");
await w.waitForSelector(".remove-template", { state: "detached" });
await w.keyboard.press("Escape");
ok("removing a template keeps the original question", (await w.innerText(".thread")).includes(Q));
await L("settings", { appearance: "dark" }); await w.setViewportSize({ width: 980, height: 640 }); await w.click(".notes-i"); await w.waitForSelector(".projectNotes"); await w.waitForTimeout(400); await w.screenshot({ path: SHOTS + "/projectNotes-small-dark.png" });
ok("it fits a small window", await w.locator(".results .pane").evaluate((e: Element) => e.scrollWidth <= e.clientWidth));
await app.close(); console.log(bad, "failures"); process.exit(bad ? 1 : 0);
