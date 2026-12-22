import { APP, DBS, ELECTRON, FIX, PACKAGED, S, SHOTS, _electron, MOD } from "../lib.ts";
// Project data: files go to data/, a thread saves a table to the project, another thread uses it. Plus the nanoparquet button.
import { rmSync, mkdirSync, existsSync, readdirSync } from "node:fs";
const P = S + "/p4/survey", U = S + "/p4-userdata", L = S + "/p4-rlib";
for (const d of [S + "/p4", U, L]) rmSync(d, { recursive: true, force: true });
mkdirSync(P, { recursive: true }); mkdirSync(L, { recursive: true });
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const shot = (w: any, n: string) => w.screenshot({ path: `${SHOTS}/p4-${n}.png` });
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, R_LIBS: L } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
const run = async (lang: string, code: string, saveAs?: string) => {
  const n = await w.locator(".card.done, .card.error").count();
  await w.evaluate(([l, c, s]: any) => (window as any).lathe.runCode(l, c, s), [lang, code, saveAs]);
  await w.waitForFunction((n: number) => document.querySelectorAll(".card.done, .card.error").length > n, n, { timeout: 120000 });
  return w.locator(".card").last().innerText();
};
try {
  await w.waitForSelector(".welcome", { timeout: 15000 });
  const r = await w.evaluate((f: string) => (window as any).lathe.addFiles([f]), APP + "/demo/gdp.csv");
  ok("file copied into data/: " + r.added, r.added[0] === "data/gdp.csv" && existsSync(P + "/data/gdp.csv"));
  await w.waitForFunction(() => document.querySelector(".side")?.textContent?.includes("gdp.csv"));

  // Thread 1: clean in SQL, summarise in R, save the R table.
  await run("sql", "-- Countries with a full panel\nselect * from 'data/gdp.csv' where country in (select country from 'data/gdp.csv' group by country having count(*) = 34)", "clean");
  const c = await run("r", "# Average growth per country\ngrowth <- do.call(rbind, lapply(split(clean, clean$country), function(d) data.frame(country = d$country[1], g = mean(diff(log(d$gdp))))))\nnrow(growth)");
  ok("R step used the SQL table", c.includes("growth"));
  await w.locator(".tbl-i", { hasText: "growth" }).hover();
  await w.locator(".tbl-i", { hasText: "growth" }).locator(".row-x").click();
  await w.waitForSelector(".saved-i", { timeout: 20000 });
  ok("data/derived/growth.parquet written", existsSync(P + "/data/derived/growth.parquet"));
  ok("sidebar: saved, from this thread", (await w.locator(".saved-i").innerText()).includes("this thread"));
  ok("marked as kept in the thread list", await w.locator(".tbl-i", { hasText: "growth" }).locator(".kept").count() === 1);
  const work = readdirSync(P + "/.lathe/threads").map((t) => readdirSync(`${P}/.lathe/threads/${t}/tables`).join(",")).join(" ");
  ok("R table crossed as CSV (no nanoparquet yet): " + work, work.includes("growth.csv"));
  await shot(w, "0-saved");

  // Thread 2 reads it.
  await w.keyboard.press(`${MOD}+n`);
  await w.waitForSelector(".welcome", { timeout: 10000 });
  const q = await run("sql", "-- Fastest five, from the saved table\nselect country, round(g * 100, 2) as pct from 'data/derived/growth.parquet' order by g desc limit 5");
  ok("second thread reads the saved table: " + q.split("\n").slice(-6).join(" ").replace(/\s+/g, " ").slice(0, 120), /China|Korea|Botswana|Taiwan/.test(q));
  ok("sidebar names the thread that made it", (await w.locator(".saved-i").innerText()).includes("Countries with a full panel"));
  await shot(w, "1-other-thread");
  await w.locator(".saved-i").click();
  await w.waitForFunction(() => document.querySelector(".tb-thread")?.textContent?.includes("Countries with a full panel"), null, { timeout: 15000 });
  ok("clicking the saved table opens the thread that made it", true);

  // The speed-up hint, and the install it offers (into a scratch R library).
  await w.waitForSelector(".item.hint >> text=Make R tables faster", { timeout: 10000 });
  ok("hint shown: R has no nanoparquet", true);
  await shot(w, "2-hint");
  await w.locator(".item.hint >> text=Make R tables faster").click();
  // The hint hides while R is busy installing; wait for the install step itself.
  await w.waitForSelector(".card.done >> text=Install nanoparquet", { timeout: 240000 });
  await w.waitForTimeout(300);
  ok("hint gone after install", !(await w.locator(".item.hint >> text=Make R tables faster").count()));
  ok("installed; hint gone: " + readdirSync(L).join(","), readdirSync(L).includes("nanoparquet"));
  const t0 = Date.now();
  await run("r", "# Add a column in R\ngrowth$pct <- growth$g * 100");
  await run("python", "growth.pct.describe()");
  const work2 = readdirSync(P + "/.lathe/threads").map((t) => readdirSync(`${P}/.lathe/threads/${t}/tables`).join(",")).join(" ");
  ok("R → Python now crosses as Parquet: " + work2, work2.includes("growth.parquet"));
} catch (e) { bad++; console.log("FAIL", e); await shot(w, "fail"); }
await app.close();
console.log(bad ? `${bad} FAILED` : "all passed");
