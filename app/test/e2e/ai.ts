import { APP, DBS, ELECTRON, FIX, PACKAGED, S, SHOTS, _electron } from "../lib.ts";
// One real question that needs the attached database.
import { rmSync, mkdirSync } from "node:fs";
import { execSync } from "node:child_process";
const P = S + "/lathe-ai2", U = S + "/ud-ai2";
rmSync(P, { recursive: true, force: true }); rmSync(U, { recursive: true, force: true }); mkdirSync(P);
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP],
  env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: process.env.LATHE_CLAUDE ?? execSync("which claude").toString().trim() } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
try {
  await w.waitForSelector(".welcome");
  await w.evaluate(() => (window as any).lathe.settings({ model: "claude-haiku-5-5", ask: "never", appearance: "dark", darkTheme: "graphite" }));
  await w.evaluate((p: string) => (window as any).lathe.addFiles([p]), DBS + "/growth.duckdb");
  await w.waitForSelector(".item.db.ok", { timeout: 30000 });
  await w.screenshot({ path: SHOTS + "/ai2-0.png" });
  const t0 = Date.now();
  await w.evaluate(() => (window as any).lathe.ask("Which three countries grew fastest from 1970 to 2003? Use the growth database. Keep it to one or two steps."));
  const s = await w.evaluate(() => (window as any).lathe.state());
  const steps = Object.values(s.steps) as any[];
  console.log(`${steps.length} steps in ${Math.round((Date.now() - t0) / 1000)} s:`, steps.map((x) => `${x.lang}:${x.status}`).join(", "));
  ok("a SQL step read the database", steps.some((x) => x.lang === "sql" && /growth\./.test(x.code) && x.status === "done"));
  const say = s.items.filter((i: any) => i.kind === "say").map((i: any) => i.text).join(" ");
  console.log("answer:", say.slice(0, 400));
  ok("answer names China", /China/.test(say));
  ok("thread titled from the question: " + s.workspace.threads[0].title, /fastest/i.test(s.workspace.threads[0].title));
  await w.waitForTimeout(400);
  await w.screenshot({ path: SHOTS + "/ai2-1.png" });
} finally { console.log(bad, "failures"); await app.close(); }
