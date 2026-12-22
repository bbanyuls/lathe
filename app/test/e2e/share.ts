// A conversation in plain words, and what you can take from it: every table and figure copied or saved from where it is.
import { APP, ELECTRON, FIX, S, SHOTS, _electron } from "../lib.ts";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
const P = S + "/World incomes", U = S + "/ud-share", SCRIPT = S + "/share-script.json", TOLD = S + "/share-told.txt";
for (const d of [P, U]) rmSync(d, { recursive: true, force: true });
mkdirSync(P); cpSync(APP + "/demo/gdp.csv", P + "/gdp.csv");
const Q = ["Which countries grew the fastest since 1970?", "Show me how the top five got there", "Did poorer countries catch up with richer ones?"];
const PLOT = `import matplotlib.pyplot as plt
top = growth.head(5).country
fig, ax = plt.subplots(figsize=(9, 4.6))
for c in top:
    d = panel[panel.country == c]
    ax.plot(d.year, d.gdp / d.gdp.iloc[0], label=c)
ax.set_ylabel('Income, 1970 = 1'); ax.legend(frameon=False)
plt.show()`;
const GROW = `panel = pd.read_csv('gdp.csv').sort_values(['country', 'year'])
g = panel.groupby('country').gdp.agg(['first', 'last'])
years = panel.year.max() - panel.year.min()
growth = pd.DataFrame({'country': g.index, 'gdp_1970': g['first'].values, 'gdp_2003': g['last'].values, 'growth_pct': ((g['last'] / g['first']) ** (1 / years) - 1).values * 100}).sort_values('growth_pct', ascending=False).reset_index(drop=True)
growth`;
const FIT = `fit <- lm(growth_pct ~ log(gdp_1970), data = growth)
summary(fit)`;
const AGAIN = "Show me how the three slowest got there";
const write = (says: string[]) => writeFileSync(SCRIPT, JSON.stringify({
  [Q[0]]: [{ run_python: { title: "Yearly growth by country", code: GROW, show: true } }, { say: says[0] }],
  [Q[1]]: [{ run_python: { title: "Income of the five fastest, 1970 = 1", code: PLOT, show: true } }, { say: says[1] }],
  [AGAIN]: [{ run_python: { title: "Income of the three slowest, 1970 = 1", code: PLOT.replace("growth.head(5)", "growth.tail(3)"), show: true } }, { say: "All three ended poorer than they began." }],
  [Q[2]]: [{ run_r: { title: "Growth against income in 1970", code: FIT, show: true } }, { say: says[2] }],
}));
write(["These are the countries whose income per person grew fastest. The table is sorted by average yearly growth.", "All five multiplied their income, but at different times.", "Here is what the comparison says:\n\n| Question | Short answer |\n| --- | --- |\n| Do poorer countries grow faster? | See the slope on income in 1970 |\n| How much does it explain? | See R² under the table |\n| Is this enough to say why? | No, it compares countries without other controls |\n\nI would add investment and population growth next."]);
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_CLAUDE_SCRIPT: SCRIPT, LATHE_CLAUDE_PROMPT: TOLD } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1280, height: 900 });
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
w.on("pageerror", (e: Error) => ok("page error: " + e.message, false));
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/share-${n}.png` });
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
await w.waitForFunction(() => !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
await L("settings", { appearance: "light", ask: "never" });
if (await app.evaluate(() => process.env.LATHE_CLAUDE) !== FIX + "/claude.mjs") { console.log("FAIL the stand-in for Claude Code isn't used"); await app.close(); process.exit(1); }
const ask = async (q: string, n: number) => { await w.fill(".composer textarea", q); await w.press(".composer textarea", "Enter"); await w.waitForFunction((n: number) => document.querySelectorAll(".answer:not(.brief)").length === n && !document.querySelector(".working"), n, { timeout: 40000 }); await w.waitForTimeout(400); };
const was = await app.evaluate(({ clipboard }) => clipboard.readText()); // yours, put back at the end
const text = async () => (await app.evaluate(({ clipboard }) => clipboard.readText())).replace(/\r\n/g, "\n"); // Windows gives its own line ends
const pasted = () => w.evaluate(async () => (await navigator.clipboard.read())[0].types);
const pick = async (at: any, menu: string, item: string) => { await w.locator(".toast").first().waitFor({ state: "detached", timeout: 9000 }).catch(() => {}); await at.getByLabel(menu).click(); await at.locator(".m-i", { hasText: item }).click(); await w.waitForSelector(".toast"); };

await ask(Q[0], 1); await shot("1-table");
ok("what you asked reads as you wrote it", await w.locator(".you").innerText() === Q[0]);
const table = w.locator(".rt-w").first(), box = (s: string) => w.locator(s).first().evaluate((e: Element) => { const r = e.getBoundingClientRect(); return [r.left, r.right].map(Math.round); });
ok("a table is as wide as the conversation", String(await box(".rt-t")) === String(await box(".answer")));
await table.getByLabel("Copy table").click(); await shot("2-copy"); await w.keyboard.press("Escape");
await pick(table, "Copy table", "Markdown"); const md = await text();
ok("copies as Markdown", /^\| .*country \|.*\n\|.*--:/.test(md) && md.split("\n").length > 5);
await pick(table, "Copy table", "CSV"); ok("as CSV", /country,gdp_1970,gdp_2003,growth_pct\n/.test(await text()));
await pick(table, "Copy table", "LaTeX"); const tex = await text(); ok("as LaTeX, with its special characters safe", tex.includes("\\toprule") && tex.includes("gdp\\_1970"));
await pick(table, "Copy table", "image"); ok("as an image", (await pasted()).includes("image/png"));
const out = () => (existsSync(P + "/exports") ? readdirSync(P + "/exports") : []);
await pick(table, "Save table", "CSV file"); const file = out().find((f) => f.endsWith(".csv"))!;
ok("saves all of its rows, not the ones in view: " + file, readFileSync(P + "/exports/" + file, "utf8").trim().split("\n").length === 153);
await pick(table, "Save table", "Image"); const png = out().find((f) => f.endsWith(".png"))!;
ok("or a picture of it: " + png, readFileSync(P + "/exports/" + png).subarray(1, 4).toString() === "PNG"); cpSync(P + "/exports/" + png, SHOTS + "/share-table-image.png");

await ask(Q[1], 2); const fig = w.locator(".inline-plot").first();
await w.waitForTimeout(500); await shot("3-figure");
await fig.getByLabel("Copy figure").click(); await w.waitForSelector('.toast:has-text("Copied the figure")'); ok("a figure copies from the thread", (await pasted()).includes("image/png"));
const pngs = out().length; await pick(fig, "Save figure", "as shown"); await w.waitForTimeout(300); ok("and saves from it", out().length === pngs + 1);
await fig.getByLabel("Save figure").click(); await fig.locator(".m-i", { hasText: "journal" }).click();
for (let i = 0; i < 80 && !out().some((f) => f.endsWith(".pdf")); i++) await w.waitForTimeout(250);
ok("as a vector PDF too", out().some((f) => f.endsWith(".pdf")));

await ask(Q[2], 3); await shot("4-model");
ok("a model has them", await w.locator(".res").getByLabel("Copy table").count() === 1);
const said = w.locator(".answer").last(); ok("and a table in an answer", await said.getByLabel("Copy table").count() === 1);
await pick(said, "Copy table", "Markdown"); ok("its words come out right", (await text()).startsWith("| Question | Short answer |"));
await said.getByLabel("Copy table").click(); ok("the menu is not cut off", await said.locator(".menu").evaluate((m: Element) => { const r = m.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 20, r.bottom - 14); return !!hit && m.contains(hit); })); await shot("5-answer"); await w.keyboard.press("Escape");

await L("settings", { appearance: "dark" }); await w.setViewportSize({ width: 980, height: 640 }); await w.waitForTimeout(400); await fig.scrollIntoViewIfNeeded(); await shot("6-small-dark");
ok("nothing is wider than the conversation", await w.evaluate(() => { const c = document.querySelector(".thread .scroll")!; return c.scrollWidth <= c.clientWidth; }));

// Asked another way, from the middle
await L("settings", { appearance: "light" }); await w.setViewportSize({ width: 1280, height: 900 });
ok("what a loop leaves behind isn't offered as a result", !(await w.locator("main.thread").innerText()).includes("Check d for"));
const second = w.locator(".you-w").nth(1); await second.scrollIntoViewIfNeeded(); await second.hover(); await second.getByLabel("Edit and ask again").click();
await w.locator(".you-e textarea").fill(AGAIN); await shot("7-again"); await w.keyboard.press("Enter");
await w.waitForFunction((t: string) => [...document.querySelectorAll(".answer")].at(-1)?.textContent?.includes(t), "ended poorer", { timeout: 60000 }); await w.waitForTimeout(500); await shot("8-asked-again");
const st: any = await L("state"), asked = st.items.filter((i: any) => i.kind === "you").map((i: any) => i.text);
ok("a new thread goes on from before it", asked.join("|") === [Q[0], AGAIN].join("|"));
ok("with its tables back and correct", Object.values(st.steps).every((x: any) => x.status === "done") && st.tables.growth.rows === 152);
ok("the AI remembers up to there and no further", /--resume-session-at[= ]\S+/.test(readFileSync(TOLD, "utf8")) && readFileSync(TOLD, "utf8").includes("--fork-session"));
const old = st.workspace.threads.find((t: any) => t.id !== st.workspace.active && t.steps === 3); await L("openThread", old.id); await w.waitForTimeout(400);
ok("the first thread is as it was", (await w.locator(".you").allInnerTexts()).join("|") === Q.join("|"));
await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), was);
console.log(bad ? `${bad} FAILED` : "all passed"); await app.close(); process.exit(bad ? 1 : 0);
