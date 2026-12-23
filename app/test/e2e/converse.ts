// The thread as a conversation: failed code is corrected in its place, working steps fold away, your own code reads as your message.
import { APP, ELECTRON, FIX, S, SHOTS, _electron, until } from "../lib.ts";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const P = S + "/converse", U = S + "/ud-converse", LOG = S + "/converse.log";
for (const d of [P, U, LOG]) rmSync(d, { recursive: true, force: true });
mkdirSync(P);
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_CLAUDE_LOG: LOG } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 1200 });
w.on("pageerror", (e: Error) => { bad++; console.log("FAIL page error", e.message); });
await w.waitForFunction(() => !!document.querySelector('.app[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
const using = await app.evaluate(() => process.env.LATHE_CLAUDE);
if (using !== FIX + "/claude.mjs") { console.log("FAIL the stand-in for Claude Code isn't used: " + using); await app.close(); process.exit(1); }
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
const ask = (...lines: object[]) => L("ask", lines.map((l) => JSON.stringify(l)).join("\n"));
const py = (title: string, code: string, more: object = {}) => ({ run_python: { title, code, ...more } });
const steps = async () => (await L("state")).items.filter((i: any) => i.kind === "step");
const step = async (n: number) => (Object.values((await L("state")).steps) as any[]).find((x) => x.n === n);
const page = async () => (await w.locator(".thread .col > :not(.you-w)").allInnerTexts()).join("\n"); // the question holds the stand-in's orders
await L("settings", { appearance: "light", ask: "never" });

await ask({ say: "I'll load the survey first and check it, then compare the regions." },
  py("Load the survey", "import numpy as np\nrng = np.random.default_rng(2)\nsurvey = pd.DataFrame({'region': rng.choice(['North', 'South', 'East'], 300), 'income': rng.normal(30, 6, 300)})\nprint(survey.head())", { show: false }),
  py("Check for gaps", "print(survey.isna().sum())", { show: false }),
  py("Mean income by region", "survey.groupby('regoin').income.mean()", { show: true }),
  py("Mean income by region", "survey.groupby('region').income.mean().round(1)", { show: true, fixes: 3 }),
  py("Income by region", "import matplotlib.pyplot as plt\nsurvey.boxplot('income', by='region'); plt.suptitle(''); plt.title('Income by region'); plt.show()", { show: true }),
  { say: "The regions are close: the averages differ by less than the spread inside any one of them." });
const third = await step(3);
ok("a correction takes the failed step's place", (await steps()).length === 4 && third.status === "done" && third.code.includes("'region'") && third.tries.length === 1);
ok("the AI is told how to correct it", readFileSync(LOG, "utf8").includes("with fixes: 3"));
ok("the failure isn't in the conversation", !/regoin|KeyError/.test(await page()));
ok("working steps fold into one line", (await w.locator(".work-h").allInnerTexts()).join("|") === "Load the survey, check for gaps" && !(await page()).includes("isna"));
ok("the results stay in view", await w.locator(".card.talk .rt-t:visible").count() === 1 && await w.locator(".inline-plot:visible").count() === 1);
ok("a figure with nothing printed offers no numbers", await w.locator(".fig-f .add", { hasText: "Numbers" }).count() === 0);
ok("only the answer has buttons under it", await w.locator(".answer-foot").count() === 1);
await w.evaluate(() => { document.querySelector(".you")!.textContent = "Do incomes differ between regions?"; });
await w.waitForTimeout(400); await w.mouse.move(0, 0); await w.screenshot({ path: SHOTS + "/converse-1.png" });
ok("what it said on the way folds with them once the answer is there", !(await page()).includes("I'll load the survey first") && (await page()).includes("The regions are close"));
await w.locator(".work-h").click(); ok("and unfold", await w.locator(".work .card:visible").count() === 2);
ok("with the words in their place", (await page()).includes("I'll load the survey first"));
await w.locator(".card-t", { hasText: "Mean income" }).click(); await w.locator(".tried summary").click();
ok("the attempt is kept for who wants it", await w.locator(".diff .del", { hasText: "regoin" }).count() === 1 && await w.locator(".diff .add", { hasText: "region" }).count() === 1);
await w.screenshot({ path: SHOTS + "/converse-2.png" });

// Two failures in a row without `fixes`: the AI's own next step is still the correction.
await ask(py("Count rows", "len(surveys)"), py("Count rows", "len(survy)"), py("Count rows", "print(len(survey))"), { say: "There are 300." });
ok("two tries, one step", (await steps()).length === 5 && (await step(5)).tries.length === 2 && (await step(5)).stdout.trim() === "300");

// Your own code: a message, and its result as the reply. The stand-in reads what to do from the code itself.
const mine = `${JSON.stringify(py("Median income", "round(survey.income.median(), 1)", { fixes: 6 }))}\nsurvey.incme.median()`;
await L("runCode", "python", mine);
ok("your code reads as your message", await w.locator(".card.typed .code").count() === 1 && await w.locator(".card.typed.error .fix-l").count() === 1);
await L("settings", { ask: "always" });
await w.click(".fix-l"); await w.waitForSelector(".next"); await w.waitForTimeout(500);
ok("Fix it shows what changes, and waits for you", await w.locator(".next .diff .del").count() === 2 && await w.locator(".next .diff .add").count() === 1);
ok("nothing is written in the message box", (await w.locator(".composer textarea").inputValue()) === "");
await w.screenshot({ path: SHOTS + "/converse-3.png" });
await w.keyboard.press("s"); await until(w, (s) => s.agent.status === "idle");
ok("skipping it leaves your code as it was", (await step(6)).code === mine && (await step(6)).status === "error" && !(await step(6)).tries.length);
await w.click(".fix-l"); await w.waitForSelector(".next"); await w.waitForTimeout(500); await w.keyboard.press("Enter"); await until(w, (s) => s.agent.status === "idle");
const six = await step(6); ok("running it corrects your step where it is", six.status === "done" && six.typed && six.by === "you" && (await steps()).length === 6 && /^\d\d\.\d$/.test(six.stdout.trim()));
ok("without a message you didn't write", (await L("state")).items.filter((i: any) => i.kind === "you").length === 2);
await w.waitForTimeout(300); await w.screenshot({ path: SHOTS + "/converse-4.png" });

// A figure stands for the table it was drawn from, which is one click away.
await L("settings", { ask: "never" });
await ask(py("Typical income by region", "by = survey.groupby('region').income.median().round(1).reset_index()\nprint(by)\nby.plot.bar(x='region', y='income'); plt.show()", { show: true }), { say: "They are close." });
const drawn = w.locator(".card.talk").last();
ok("a figure comes without its table", await drawn.locator(".inline-plot").count() === 1 && await drawn.locator(".rt-t, .out, .made").count() === 0);
await drawn.locator(".fig-f .add", { hasText: "Numbers" }).click();
ok("and shows it when asked", await drawn.locator(".rt-t:visible, .out:visible").count() >= 1);

await L("settings", { appearance: "dark" }); await w.setViewportSize({ width: 980, height: 640 }); await w.waitForTimeout(400);
await w.locator(".thread > .scroll").evaluate((e: Element) => (e.scrollTop = 0)); await w.waitForTimeout(300); await w.screenshot({ path: SHOTS + "/converse-5-small-dark.png" });
await app.close(); console.log(bad ? `${bad} FAILED` : "all good"); process.exit(bad ? 1 : 0);
