// A dashboard from one question, a picture sent with a question, the panel over the whole window, and being told when an answer is ready.
import { APP, ELECTRON, FIX, S, SHOTS, _electron, until } from "../lib.ts";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const P = S + "/Household survey", U = S + "/ud-dashboard", LOG = S + "/dashboard.log", SCRIPT = S + "/dashboard.json";
for (const d of [P, U, LOG]) rmSync(d, { recursive: true, force: true }); mkdirSync(P + "/data", { recursive: true });
let seed = 11; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647, REGIONS = ["Andalusia", "Catalonia", "Galicia", "Madrid"], WORK = ["Employed", "Retired", "Self-employed", "Student"];
writeFileSync(P + "/data/households.csv", "year,region,work,age,income\n" + Array.from({ length: 4000 }, (_, i) => { const r = Math.floor(rand() * 4), k = Math.floor(rand() * 4), age = 20 + Math.floor(rand() * 60); return [2015 + i % 10, REGIONS[r], WORK[k], age, Math.round(17000 + r * 2600 + (i % 10) * 420 + (k === 3 ? -6000 : 0) + age * 60 + (rand() - .5) * 14000)].join(","); }).join("\n"));
writeFileSync(P + "/data/prices.csv", "year,index\n" + Array.from({ length: 10 }, (_, i) => `${2015 + i},${100 + i * 3}`).join("\n"));
const pin = (o: object) => ({ pin_chart: { source: "data/households.csv", ...o } });
const MAKE = "Make me a dashboard of incomes, so I can compare the regions";
writeFileSync(SCRIPT, JSON.stringify({
  [MAKE]: [{ say: "I'll pick the charts that answer the main questions about income here." }, pin({ kind: "trend", x: "year", y: "income", title: "Income by year" }), pin({ kind: "groups", x: "region", y: "income", agg: "median", title: "Typical income by region" }), pin({ kind: "groups", x: "work", y: "income", title: "Income by kind of work" }), pin({ kind: "hist", x: "income", title: "How incomes are spread" }),
    pin({ source: "data/prices.csv", kind: "trend", x: "year", y: "index", title: "Consumer prices" }), pin({ kind: "groups", x: "town", y: "income", title: "By town" }), pin({ source: "gone.csv", kind: "hist", x: "a", title: "Gone" }), pin({ kind: "trend", x: "year", y: "income", title: "Income over the years" }), pin({ kind: "trend", x: "year", y: "income", title: "Income over the years" }),
    { say: "Your dashboard is ready. Madrid has the highest typical income, and students earn the least in every region. Choose a region or a kind of work at the top to see all the charts for it." }],
  "What does this chart from the report show?": [{ say: "It shows **three bars** that rise from left to right." }],
  "Count the rows": [{ run_python: { title: "Count the rows", code: "print(len(pd.read_csv('data/households.csv')))", show: true } }, { say: "There are 4,000 households." }],
}));
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_CLAUDE_LOG: LOG, LATHE_CLAUDE_SCRIPT: SCRIPT, LATHE_CLAUDE_SAW: S + "/dashboard-saw.json", LATHE_NOTIFY: "1" } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 1000 }); w.setDefaultTimeout(20000);
w.on("pageerror", (e: Error) => ok("page error: " + e.message, false));
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/dashboard-${n}.png` }), L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
const ask = async (q: string) => { await w.fill(".composer textarea", q); await w.keyboard.press("Enter"); };
const idle = async () => { await w.waitForTimeout(150); await until(w, (s) => s.agent.status !== "working"); };
await until(w, (s) => s.kernels.python.status === "idle" && s.kernels.r.status === "idle"); await L("settings", { appearance: "light", ask: "never" });
await app.evaluate(({ Notification }) => { (globalThis as any).told = []; Notification.prototype.show = function (this: any) { (globalThis as any).told.push({ title: this.title, body: this.body }); (globalThis as any).last = this; }; });
const told = () => app.evaluate(() => (globalThis as any).told);
// The window may really be in front (it is on Windows) or hidden (on a Mac), so say which.
const inFront = (yes: boolean) => app.evaluate(({ BrowserWindow }, yes) => { BrowserWindow.getAllWindows()[0].isFocused = () => yes; }, yes);
await inFront(false);
try {
  await w.click('[aria-label="Search or run a command"]'); await w.fill(".palette input", "dashboard"); await w.keyboard.press("Enter"); await w.waitForSelector(".whole .board"); await shot("0-empty");
  await w.click('text="Ask for a dashboard"'); await w.waitForSelector(".results .board"); await w.waitForTimeout(100);
  ok("asking from the page goes to the thread, the page beside it, ready to send", await w.locator(".composer textarea").evaluate((e: HTMLTextAreaElement) => document.activeElement === e && e.value.startsWith("Make a dashboard")));
  await w.click(".tab-x"); await w.fill(".composer textarea", "");
  await ask(MAKE); await w.locator(".thread", { hasText: "Your dashboard is ready" }).waitFor(); await idle();
  const replies = readFileSync(LOG, "utf8").trim().split("\n");
  ok("the AI is told what a missing column, a missing file and a repeat are", /No column town/.test(replies[5]) && /Nothing called gone\.csv/.test(replies[6]) && /^.*Added/.test(replies[7]) && /there already/.test(replies[8]));
  ok("the thread says it once, in words", await w.locator(".thread", { hasText: "dded to the dashboard" }).count() === 1);
  await w.waitForTimeout(700); const one = await told();
  ok("told when the answer is ready, in plain text: " + JSON.stringify(one), one.length === 1 && one[0].body.startsWith("Your dashboard is ready"));
  await shot("1-thread");
  await w.locator(".thread").getByRole("button", { name: /dashboard/i }).first().click(); await w.waitForFunction(() => document.querySelectorAll(".board-grid svg[role=img], .board-grid .chart-card svg, .board-grid .chart-preview svg").length >= 5); await w.waitForTimeout(500);
  const cards = w.locator(".board-grid > article"); ok("five charts, five cards, and a new title replaces the old one", await cards.count() === 5 && (await cards.first().innerText()).includes("Income over the years")); await shot("2-beside");
  await w.click('[title="Use the whole window"]'); ok("the thread gives way", !(await w.locator("main.thread").isVisible())); await w.waitForTimeout(400); await shot("3-whole");
  ok("nothing spills sideways", await w.locator(".board").evaluate((e: HTMLElement) => e.scrollWidth <= e.clientWidth + 1));
  await w.selectOption('.board-by select[aria-label="region"]', "Galicia"); await w.locator(".board-grid .chart-foot", { hasText: /(9|1,0)\d\d rows/ }).nth(3).waitFor();
  ok("a chart without that column says it isn't filtered", (await cards.nth(4).innerText()).includes("Not filtered by region")); await w.waitForTimeout(300); await shot("4-filtered");
  await w.click('[title="Back beside the thread"]'); ok("and back", await w.locator("main.thread").isVisible());
  await w.locator(".page-i", { hasText: "Dashboard" }).click(); await w.locator(".whole .board-grid .chart-preview svg").nth(4).waitFor(); await w.waitForTimeout(400); await shot("4-page");
  ok("the sidebar opens it as a page of its own, with one chart across when they are odd", await w.locator(".results").count() === 0 && await w.locator(".crumb-now").innerText() === "Dashboard" && await w.locator(".board-grid > .wide").count() === 1);
  await w.locator(".thread-i").first().click(); ok("a thread is one click back, with the dashboard still beside it", await w.locator(".composer").isVisible() && await w.locator(".results .board").count() === 1);

  const png = await w.evaluate(() => { const c = document.createElement("canvas"); c.width = 2800; c.height = 1800; const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, 2800, 1800); g.fillStyle = "#2c6e5a"; [600, 1000, 1400].forEach((h, i) => g.fillRect(400 + i * 700, 1650 - h, 480, h)); return c.toDataURL("image/png").split(",")[1]; });
  const paste = () => w.locator(".composer textarea").evaluate((t: HTMLElement, b: string) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], "chart.png", { type: "image/png" })); t.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }, png);
  await paste(); await w.locator(".composer .pics img").waitFor(); await paste(); await w.locator(".composer .pics img").nth(1).waitFor();
  await w.click('[aria-label="Remove picture 2"]'); ok("one too many comes off", await w.locator(".composer .pics img").count() === 1);
  ok("the thumbnail is drawn", await w.locator(".composer .pics img").evaluate(async (i: HTMLImageElement) => { await i.decode(); return i.naturalWidth; }) === 1400);
  await w.fill(".composer textarea", "What does this chart from the report show?"); await w.waitForTimeout(200); await shot("5-picture");
  await w.keyboard.press("Enter"); await w.locator(".thread", { hasText: "three bars" }).waitFor(); await idle();
  const saw = JSON.parse(readFileSync(S + "/dashboard-saw.json", "utf8"));
  ok("the picture reaches the AI, with the words after it", saw.length === 2 && saw[0].type === "image" && saw[0].media === "image/png" && saw[0].size > 1000 && saw[1].text === "What does this chart from the report show?");
  ok("it stays with the question, and leaves the composer", await w.locator(".you-w .pics img").count() === 1 && await w.locator(".composer .pics").count() === 0);
  const kept = (await L("state")).items.findLast((i: any) => i.kind === "you").pictures[0]; ok("kept with the thread", existsSync(kept)); await w.waitForTimeout(200); await shot("6-answered");

  writeFileSync(S + "/elsewhere.png", Buffer.from(png, "base64")); await L("ask", "What does this chart from the report show?", [S + "/elsewhere.png"]); await idle();
  ok("a picture from outside the thread is never sent", JSON.parse(readFileSync(S + "/dashboard-saw.json", "utf8")).every((x: any) => x.type === "text"));
  await w.waitForTimeout(600); ok("no asterisks in a notification", (await told()).at(-1).body === "It shows three bars that rise from left to right.");
  const heard = (await told()).length; await inFront(true); await ask("What does this chart from the report show?"); await w.waitForTimeout(300); await idle(); await w.waitForTimeout(700); ok("quiet while you are looking", (await told()).length === heard); await inFront(false);
  await L("settings", { ask: "always" }); await ask("Count the rows"); await until(w, (s) => Object.values(s.steps).some((x: any) => x.status === "proposed")); await w.waitForTimeout(700);
  ok("told when a step waits: " + JSON.stringify((await told()).at(-1)), (await told()).at(-1).body === "Waiting for you: Count the rows");
  const n = (await told()).length, first = (await L("state")).workspace.active; await L("newThread");
  await app.evaluate(() => (globalThis as any).last.emit("click")); await until(w, (s) => s.workspace.active === first); ok("a click opens its thread", true);
  await L("settings", { ask: "never", notify: false }); await w.locator(".thread").getByRole("button", { name: /^Run/ }).first().click(); await w.locator(".thread", { hasText: "There are 4,000" }).waitFor(); await w.waitForTimeout(700); ok("off means off", (await told()).length === n);
} catch (e) { ok(String(e).slice(0, 700), false); await shot("failed"); }
await app.close();
const b = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs" } }), v = await b.firstWindow();
await until(v, (s) => s.workspace.board.length === 5).then(() => ok("the dashboard is there after a restart", true), (e: Error) => ok(e.message, false));
await b.close();
console.log(bad ? `\n${bad} FAILED` : "\nall passed"); process.exit(bad ? 1 : 0);
