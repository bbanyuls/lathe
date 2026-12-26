import { APP, ELECTRON, FIX, S, SHOTS, _electron } from "../lib.ts";
// A zip dropped on the window: its data comes out, also from zips inside it, and the AI hears of it with the next question.
// ZIP=/path/to/one.zip also adds a real one and lists what came out.
import { rmSync, mkdirSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const D = S + "/zip", P = D + "/survey", U = D + "/userdata", TOLD = D + "/told.txt", SCRIPT = D + "/script.json";
rmSync(D, { recursive: true, force: true }); mkdirSync(P, { recursive: true });
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
execFileSync(process.platform === "win32" ? "python" : "python3", ["-c", `
import duckdb, io, sqlite3, sys, zipfile
d = sys.argv[1]
duckdb.sql("COPY (SELECT i AS slot FROM range(100001) t(i)) TO 'diary.parquet' (FORMAT PARQUET)")
inner = io.BytesIO()
with zipfile.ZipFile(inner, "w") as z:
    z.writestr("CSV/people.csv", "id,age\\n1,30\\n2,40\\n"); z.writestr("SPSS/people.sav", "x"); z.writestr("Leeme.txt", "read me")
con = sqlite3.connect(d + "/shops.sqlite"); con.execute("create table shops as select 1 as id"); con.commit(); con.close()
with zipfile.ZipFile(d + "/all.zip", "w", zipfile.ZIP_DEFLATED) as z:
    z.write("diary.parquet", "diary.parquet")
    z.writestr("people.zip", inner.getvalue()); z.writestr("2023/visits.csv", "n\\n1\\n"); z.writestr("2024/visits.csv", "n\\n2\\n")
    z.writestr("../../escaped.csv", "n\\n3\\n"); z.writestr("__MACOSX/._people.csv", "junk"); z.writestr("package.json", "{}"); z.write(d + "/shops.sqlite", "shops.sqlite")
    z.writestr("broken.zip", "not a zip")
with zipfile.ZipFile(d + "/none.zip", "w") as z: z.writestr("people.sav", "x")
with zipfile.ZipFile(d + "/torn.zip", "w") as z: z.writestr("torn.csv", "n\\n" + "12345\\n" * 50)
b = bytearray(open(d + "/torn.zip", "rb").read()); b[60] ^= 1; open(d + "/torn.zip", "wb").write(b)
open(d + "/fake.zip", "w").write("not a zip")
`, D], { cwd: D });
const Q = "From this, how old are they?";
writeFileSync(SCRIPT, JSON.stringify({ [Q]: [{ say: "35 on average." }] }));
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_CLAUDE_PROMPT: TOLD, LATHE_CLAUDE_SCRIPT: SCRIPT } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
const L = (name: string, ...args: any[]) => w.evaluate(([n, a]: any) => (window as any).lathe[n](...a), [name, args]);
/** Drop a real file on the window, as the Finder does. */
const drop = async (file: string) => {
  await w.evaluate(() => { const i = Object.assign(document.createElement("input"), { type: "file", id: "t-file" }); document.body.append(i); });
  await w.setInputFiles("#t-file", file);
  await w.evaluate(() => {
    const i = document.querySelector("#t-file") as HTMLInputElement, data = new DataTransfer(); data.items.add(i.files![0]); i.remove();
    document.querySelector(".app")!.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }));
  });
};
const says = (text: string) => w.waitForFunction((t: string) => document.body.innerText.includes(t), text, { timeout: 20000 }).then(() => true, () => false);
try {
  await w.waitForSelector(".welcome", { timeout: 15000 });
  await drop(D + "/all.zip");
  ok("says what it added, and which zip inside couldn't be opened", await says("Added 6 files") && await says("broken.zip couldn't be opened"));
  ok("no message is cut off", await w.evaluate(() => [...document.querySelectorAll(".toast span")].every((e) => e.scrollWidth <= e.clientWidth + 1)));
  await w.screenshot({ path: `${SHOTS}/zip-0-added.png` });
  const got = readdirSync(P + "/data").sort().join();
  ok("data taken out, also from the zip inside; same names keep their folder: " + got, got === "2023-visits.csv,2024-visits.csv,diary.parquet,escaped.csv,people.csv,shops.sqlite");
  ok("nothing written outside data/", !existsSync(P + "/escaped.csv") && !existsSync(D + "/escaped.csv"));
  const s: any = await L("state");
  ok("listed in the project", s.project.files.some((f: any) => f.name === "data/people.csv"));
  ok("the database in it is connected", s.workspace.connections.some((c: any) => c.name === "shops" && c.status === "ok"));

  await drop(D + "/none.zip");
  ok("no data: says so, and what is in it", await says("none.zip has no data Lathe can read, only .sav files"));
  await drop(D + "/fake.zip");
  ok("not a zip: says so", await says("couldn’t open fake.zip"));
  await drop(D + "/torn.zip");
  ok("damaged file: says so and keeps no half of it", await says("torn.csv is damaged") && !existsSync(P + "/data/torn.csv"));

  if (process.env.ZIP) { await drop(process.env.ZIP); await says("Added 18 files"); console.log(readdirSync(P + "/data").join("\n")); await w.screenshot({ path: `${SHOTS}/zip-1-real.png` }); }

  await w.locator(".composer .files button").first().waitFor();
  while (await w.locator(".composer .files button").count()) await w.locator(".composer .files button").first().click();
  ok("taken off the message, it stays in the project", existsSync(P + "/data/people.csv"));
  await drop(D + "/all.zip"); await w.waitForSelector(".composer .files span");
  ok("the same zip again makes no copies", readdirSync(P + "/data").filter((f) => /-2\./.test(f)).length === 0);
  ok("and goes with the message", (await w.locator(".composer .files").innerText()).replace(/\s+/g, " ").trim() === "all.zip 6 files");
  await w.screenshot({ path: `${SHOTS}/zip-2-message.png` });
  await w.locator(".composer textarea").fill(Q);
  await w.keyboard.press("Enter");
  ok("answered", await says("35 on average."));
  const told = readFileSync(TOLD, "utf8");
  ok("the AI is told what came with the message", /Added with this message[^\n]*:\n- all\.zip: [^\n]*data\/people\.csv/.test(told));
  ok("the message shows it, and the next one starts without it", await w.locator(".you-w .files").count() === 1 && await w.locator(".composer .files").count() === 0);
  ok("a large Parquet table has its exact count and schema", /What is in data\/diary\.parquet:\n100001 rows\. Columns:\n- slot \(BIGINT\)/.test(told));
  ok("the AI is told of the file, its rows and its columns", told.includes("data/2024-visits.csv") && /What is in data\/people\.csv[\s\S]*2 rows[\s\S]*age/.test(told));
} catch (e) { bad++; console.log("FAIL", e); await w.screenshot({ path: `${SHOTS}/zip-fail.png` }); }
await app.close();
console.log(bad ? `${bad} FAILED` : "all passed");
