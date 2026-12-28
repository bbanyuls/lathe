// A conversation that doesn't make you wait: answers appear as they're written, messages wait their turn, and a thread
// opened again gets its tables back before the AI answers.
import { APP, ELECTRON, FIX, S, SHOTS, _electron, until } from "../lib.ts";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
await build({ entryPoints: [APP + "/src/settle.ts"], outfile: S + "/settle.mjs", bundle: true, format: "esm", logLevel: "error" });
const { settle } = await import(pathToFileURL(S + "/settle.mjs").href) as typeof import("../../src/settle");
for (const [half, want] of [["It is **about 3", "It is **about 3**"], ["It is **", "It is "], ["a **b** c", "a **b** c"], ["**b*", "**b**"], ["use `lm(y", "use `lm(y`"], ["so $\\beta_1", "so "], ["so $\\beta_1$ is", "so $\\beta_1$ is"], ["it costs $5 now", "it costs $5 now"], ["see $$y = x", "see "], ["```r\nx <- 1", "```r\nx <- 1\n```"], ["one **a\n\ntwo", "one **a\n\ntwo"]])
  ok("half-written text reads right: " + JSON.stringify(half), settle(half) === want || console.log("     got", JSON.stringify(settle(half))));

const P = S + "/Household income", U = S + "/ud-live", SCRIPT = S + "/live.json";
for (const d of [P, U]) rmSync(d, { recursive: true, force: true });
mkdirSync(P);
const py = (title: string, code: string, show = true) => ({ run_python: { title, code, show } });
const ANSWER = "The East earns the most, at **31.4** thousand a year, but the regions are close. The gap between the top and the bottom is smaller than the spread inside any one of them, so **where** someone lives says little about what they earn.";
const Q = { first: "Do incomes differ between regions?", then: "Does it hold for the median too?", third: "Write one sentence I can put in my report", slow: "Try every pair of variables", again: "Which region had the highest median?", risky: "Save the table as a file", last: "How many people are in it?" };
writeFileSync(SCRIPT, JSON.stringify({
  [Q.first]: [{ say: "I'll load the survey, then compare the regions." },
    py("Load the survey", "import numpy as np\nrng = np.random.default_rng(2)\nsurvey = pd.DataFrame({'region': rng.choice(['North', 'South', 'East'], 300), 'income': rng.normal(31, 6, 300).round(1)})", false),
    py("Mean income by region", "survey.groupby('region').income.mean().round(1).reset_index()"), { say: ANSWER }],
  [Q.then]: [py("Median income by region", "survey.groupby('region').income.median().reset_index()"), { say: "Yes, the medians tell the same story." }],
  [Q.third]: [{ say: "Average income is similar in the three regions." }],
  [Q.slow]: [{ say: "word ".repeat(400) }],
  [Q.again]: [py("Highest median", "survey.groupby('region').income.median().idxmax()"), { say: "That one." }],
  [Q.risky]: [py("Save the table", "survey.to_csv('survey.csv', index=False)"), { say: "Saved." }],
  [Q.last]: [{ say: "I need to load it again first." }],
}));
const start = async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_CLAUDE_SCRIPT: SCRIPT, LATHE_CLAUDE_PACE: "25" } });
  const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
  w.on("pageerror", (e: Error) => { bad++; console.log("FAIL page error", e.message); });
  await w.waitForFunction(() => !!document.querySelector('.app[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
  if (await app.evaluate(() => process.env.LATHE_CLAUDE) !== FIX + "/claude.mjs") { console.log("FAIL the stand-in for Claude Code isn't used"); await app.close(); process.exit(1); }
  return { app, w };
};
let { app, w } = await start();
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/live-${n}.png` });
const box = () => w.locator(".composer textarea"), send = async (t: string) => { await box().fill(t); await box().press("Enter"); };
const queued = async () => (await w.locator(".queued .ell").allInnerTexts()).join(" | ");
const queue = (want: string) => w.waitForFunction((x: string) => [...document.querySelectorAll<HTMLElement>(".queued .ell")].map((e) => e.innerText).join(" | ") === x, want, { timeout: 3000 }).then(() => true, () => false);
const said = async () => (await L("state")).items.filter((i: any) => i.kind === "you").map((i: any) => i.text);
const idle = () => until(w, (s) => s.agent.status === "idle" && !s.queue.length);
await L("settings", { appearance: "light", ask: "never" });

// Each paragraph of the thread, watched while it's written: it must only grow, and never be there twice.
await w.evaluate(() => { const seen: string[] = ((window as any).seen = []); const look = () => { const a = [...document.querySelectorAll<HTMLElement>(".thread .answer .say")].map((e) => e.innerText); const x = a.join("¶"); if (x !== seen.at(-1)) seen.push(x); requestAnimationFrame(look); }; look(); });
await send(Q.first);
await w.waitForFunction(() => /preparing|Mean income by region/.test(document.querySelector(".working")?.textContent ?? ""), null, { timeout: 20000 }).catch(() => {});
ok("the step it is preparing is named", /Mean income by region/.test(await w.locator(".working").innerText().catch(() => "")));
await w.waitForFunction(() => [...document.querySelectorAll<HTMLElement>(".answer[aria-busy] .say")].some((e) => e.innerText.length > 60), null, { timeout: 20000 });
ok("the answer shows while it's written", !(await L("state")).items.at(-1).text?.startsWith("The East"));
await send(Q.then); await send("Something I don't need"); await send(Q.third);
ok("messages written meanwhile wait, in order", await queue([Q.then, "Something I don't need", Q.third].join(" | ")) && (await said()).length === 1);
await w.locator('.queued [title="Move up"]').last().click();
ok("move up keeps the current answer running", await queue([Q.then, Q.third, "Something I don't need"].join(" | ")) && (await said()).length === 1);
await w.locator('.queued [title="Move down"]').nth(1).click();
ok("move down restores the order", await queue([Q.then, "Something I don't need", Q.third].join(" | ")));
await shot("1-writing-and-queue");
await w.locator(".queued", { hasText: "don't need" }).locator('[title="Remove"]').click(); await queue([Q.then, Q.third].join(" | "));
await box().press("ArrowUp"); ok("↑ takes the last one back to edit", await queue(Q.then) && (await box().inputValue()) === Q.third);
await box().press("Enter"); await idle();
ok("each goes when the one before is done", JSON.stringify(await said()) === JSON.stringify([Q.first, Q.then, Q.third]) && (await L("state")).items.at(-1).text === "Average income is similar in the three regions.");
const seen: string[] = await w.evaluate(() => (window as any).seen);
ok("nothing said shows twice or disappears", seen.every((x, i) => { const p = x.split("¶").filter(Boolean); return new Set(p.map((t) => t.slice(0, 24))).size === p.length && (!i || p.length >= seen[i - 1].split("¶").filter(Boolean).length); }));
ok("it was written bit by bit: " + seen.length, seen.length > 25);
await w.waitForTimeout(300); await shot("2-done");
await box().press("ArrowUp"); await box().press("ArrowUp");
ok("browse earlier questions", await box().inputValue() === Q.then);
await box().press("ArrowDown"); await box().press("ArrowDown");
ok("return to an empty composer", await box().inputValue() === "");
await box().fill("/");
await w.locator(".composer .link-menu").waitFor({ timeout: 3000 });
await shot("commands");
await box().press("Escape");
ok("dismiss commands without losing text", await box().inputValue() === "/" && !await w.locator(".composer .link-menu").count());
await box().fill("/se"); await box().press("Tab");
ok("complete a search without sending", await box().inputValue() === "/search " && (await said()).length === 3);
await box().press("Enter");
ok("an empty web search stays in the composer", await box().inputValue() === "/search " && (await said()).length === 3);
await box().fill("/py"); await box().press("Enter");
ok("switch to Python without running anything", await w.locator(".mode-off").innerText() === "Python" && await box().inputValue() === "");
await w.locator(".mode-off").click();

await send(Q.slow); await send(Q.third); await w.waitForFunction(() => document.querySelector(".answer[aria-busy]")); await w.keyboard.press("Escape");
await until(w, (s) => s.agent.status === "idle");
ok("what it had written stays", (await L("state")).items.at(-1).text?.startsWith("word word") && await w.locator(".answer .say", { hasText: "word word" }).count() === 1);
ok("after a stop, what was waiting isn't sent", (await queued()) === Q.third && (await w.locator(".queue p").innerText()).startsWith("Not sent")); await shot("3-stopped");
await w.waitForTimeout(600); await app.close(); ({ app, w } = await start());
ok("and is still there after closing the app", (await queued()) === Q.third);
await box().fill("Unrelated draft");
await w.getByRole("button", { name: "Edit this message" }).click();
ok("editing never combines two drafts", await box().inputValue() === "Unrelated draft" && await queued() === Q.third);
await w.locator('.queued [title="Remove"]').click({ timeout: 1500 });
await w.getByRole("button", { name: "Undo", exact: true }).click({ timeout: 3000 });
ok("undo restores the stopped message without sending it", await queue(Q.third) && await box().inputValue() === "Unrelated draft" && (await L("state")).agent.status === "idle");
await box().fill("");
await w.locator('.queued [title="Remove"]').click();

// The tables of a reopened thread.
ok("a reopened thread has no tables yet", !Object.keys((await L("state")).tables).length && await w.locator(".restored").count() === 1);
await send(Q.again); await w.waitForFunction(() => /Bringing back/.test(document.querySelector(".thread")!.textContent!) || (window as any).late, null, { timeout: 5000 }).catch(() => {}); await shot("4-bringing-back"); await idle();
const s = await L("state"), last = Object.values(s.steps).at(-1) as any;
ok("asking brings them back first, so the AI's code works", !!s.tables.survey && last.title === "Highest median" && last.status === "done" && !s.restored);
await send(Q.risky); await idle(); ok("a step wrote a file", existsSync(P + "/survey.csv")); rmSync(P + "/survey.csv");

await send(Q.slow); await send(Q.last); await w.waitForFunction(() => document.querySelector(".answer[aria-busy]"));
await w.locator(".queued .link-b").click(); await until(w, (x) => x.agent.status === "idle" && x.items.at(-1).text === "I need to load it again first.");
ok("Send now stops the AI and sends it", (await said()).at(-1) === Q.last);
await w.waitForTimeout(600); await app.close(); ({ app, w } = await start());
await send(Q.last); await idle();
ok("steps that wrote files don't run again on their own", !existsSync(P + "/survey.csv") && await w.locator(".restored").count() === 1);

// Part of a file must never pass for the whole of it.
writeFileSync(P + "/schools.csv", ["score", ...Array.from({ length: 240 }, (_, i) => i)].join("\n"));
await L("runCode", "sql", "select * from 'schools.csv' limit 5", "peek"); await L("runCode", "python", "copy = peek.copy()\nfor g, part in copy.groupby('score'): pass\ncopy.score.mean()"); await L("runCode", "sql", "select * from 'schools.csv' order by score desc limit 3", "best");
{ const { tables, steps } = await L("state"), l = Object.values(steps) as any[];
  ok("a table cut by LIMIT says how much it holds", tables.peek.of === 240 && await w.locator(".made .cut", { hasText: "5 of 240" }).count() === 2);
  ok("so do its copies, and what was worked out from them", tables.copy.of === 240 && l.at(-2).cut[0].of === 240 && await w.locator("p.cut").count() === 1);
  await L("runCode", "python", "few = pd.read_csv('schools.csv', nrows=5)\nfew.score.mean()"); await L("runCode", "r", "some <- read.csv('schools.csv', nrows = 7)\nall <- read.csv('schools.csv')");
  const now = (await L("state")).tables; ok("so do tables read in part by Python and R, and a whole file isn't marked", now.few.of === 240 && now.some.of === 240 && !now.all.of);
  ok("a top three is whole, and a loop's variable isn't a result", !tables.best.of && !tables.part); }

// Plots fill the conversation; small ones sit in the middle.
await L("runCode", "python", "import matplotlib.pyplot as plt\nplt.plot([1, 3, 2]); plt.show()"); await L("runCode", "python", "plt.figure(figsize=(2.5, 2)); plt.plot([1, 3, 2]); plt.show()"); await L("runCode", "r", "plot(cars)");
await w.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>(".inline-plot img")].slice(-3).every((i) => (i.scrollIntoView(), i.complete && i.style.maxWidth)), null, { timeout: 10000 }); await w.waitForTimeout(300);
{ const at = await w.locator(".inline-plot").evaluateAll((e: Element[]) => e.slice(-3).map((p) => { const a = p.getBoundingClientRect(), b = p.querySelector("img")!.getBoundingClientRect(); return { fill: b.width / a.width, off: Math.abs(a.left + a.right - b.left - b.right) }; }));
  ok("plots are as wide as the conversation, small ones centred " + JSON.stringify(at), at[0].fill > 0.98 && at[2].fill > 0.98 && at[1].fill < 0.7 && at.every((x: any) => x.off < 2)); }
await shot("8-plots");

// Words first, code for who wants it.
await L("settings", { ask: "always" }); await send(Q.again); await w.waitForSelector(".next"); await w.waitForTimeout(500);
ok("a step that only analyses is proposed in words", await w.locator(".next .code").count() === 0 && (await w.locator(".next").innerText()).includes("Only analyses data")); await shot("5-proposal");
await w.keyboard.press("v"); ok("V shows the code", await w.locator(".next .code").count() === 1); await shot("6-proposal-code");
await w.keyboard.press("v"); await w.keyboard.press("s"); await idle();
await send(Q.risky); await w.waitForSelector(".next"); ok("code that writes a file is always in view", await w.locator(".next .code").count() === 1 && await w.locator(".next .risk:not(.none)").count() === 1);
await send("Not now"); await idle();
await L("settings", { appearance: "dark", ask: "never", fontSize: 15 }); await w.setViewportSize({ width: 980, height: 640 });
await send(Q.slow); for (const t of ["Compare the North and the South, then the South and the East, controlling for age, education and household size", Q.then, Q.third, "Four", "Five", "Six"]) await send(t);
await w.waitForTimeout(400); await shot("7-small-dark");
ok("the thread stays at the end when the queue grows", await w.locator(".thread > .scroll").evaluate((e: Element) => e.scrollHeight - e.clientHeight - e.scrollTop < 8));
ok("a long queue leaves room for the thread", await w.locator(".thread > .scroll").evaluate((e: Element) => e.clientHeight > 200) && await w.locator(".queued").first().evaluate((e: Element) => e.scrollWidth <= e.clientWidth + 1));
await app.close(); console.log(bad ? `${bad} FAILED` : "all good"); process.exit(bad ? 1 : 0);
