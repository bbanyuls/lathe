// What Lathe tells the AI about a project: each file's counts, so no step is spent on them, and later only what changed.
import { APP, ELECTRON, FIX, S, _electron } from "../lib.ts";
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const P = S + "/lathe-told", U = S + "/ud-told", TOLD = S + "/told.txt", SCRIPT = S + "/told-script.json";
for (const d of [P, U, TOLD]) rmSync(d, { recursive: true, force: true });
mkdirSync(P);
const row = (i: number) => `Person ${i},${i % 2 ? "North" : "South"},${1000 + i}`;
writeFileSync(P + "/people.csv", ["name,region,income", ...Array.from({ length: 120 }, (_, i) => row(i)), row(0)].join("\n") + "\n");
writeFileSync(SCRIPT, JSON.stringify({
  "How many people are there?": [{ say: "There are 121 rows, and one of them is repeated." }],
  "And now?": [{ run_python: { title: "Load the people", code: "people = pd.read_csv('people.csv')", show: false } }, { say: "The same." }],
  "Once more": [{ say: "Yes." }], "After the file changed": [{ say: "It has a new row." }], "In a new thread": [{ say: "Yes." }] }));
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_CLAUDE_PROMPT: TOLD, LATHE_CLAUDE_SCRIPT: SCRIPT } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 1000 });
w.on("pageerror", (e: Error) => { bad++; console.log("FAIL page error", e.message); });
await w.waitForSelector(".app"); // the first question comes before R and Python are ready
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
/** Asks, and gives the instructions and the message the AI got. */
const ask = async (q: string) => { await L("ask", q); const all = readFileSync(TOLD, "utf8"), at = all.lastIndexOf("\n<lathe>\n"); return at < 0 ? { rules: all, news: "" } : { rules: all.slice(0, at), news: all.slice(at, all.indexOf("</lathe>", at)) }; };
const rules = (all: string) => all.slice(all.indexOf("You are the analyst")).trim();
await L("settings", { ask: "never" });

const first = await ask("How many people are there?");
ok("the first question knows the packages, however soon it is asked", /Python: [^.]*pandas/.test(first.rules));
ok("the first question comes with what is in the file", /What is in people\.csv:\n121 rows, 1 of them repeated/.test(first.news) && /income \(\w+\): 0 missing, 120 distinct.*min 1000.*max 1119/.test(first.news));
ok("with the common values of a group", /region .*most common: South \(61\), North \(60\)/.test(first.news));
ok("but not the names of single people", first.news.includes("- name (") && !first.news.includes("Person"));
ok("the answer's number leads to the file", await w.locator(".traced", { hasText: "appears in the results above" }).count() === 1);
const second = await ask("And now?");
ok("nothing new, nothing repeated", second.news === "");
ok("the instructions stay the same, so what was read is kept", rules(second.rules.split("\nAnd now?")[0]) === rules(first.rules));
const third = await ask("Once more");
ok("then only the table a step made", /Tables in the session:\n- people: 121 × 3/.test(third.news) && !third.news.includes("What is in"));
appendFileSync(P + "/people.csv", row(500) + "\n");
const fourth = await ask("After the file changed");
ok("a file that changed is read again", /122 rows/.test(fourth.news) && !fourth.news.includes("Tables in the session"));
await L("settings", { shareRows: false }); await L("newThread");
const alone = await ask("In a new thread");
ok("without sample rows: names, types and the number of rows only", /122 rows\. Columns:\n- name \(\w+\)\n- region \(\w+\)\n- income \(\w+\)\n/.test(alone.news + "\n") && !/North|distinct|repeated|1119/.test(alone.news));
await app.close();
console.log(bad ? `${bad} failed` : "all good"); process.exit(bad ? 1 : 0);
