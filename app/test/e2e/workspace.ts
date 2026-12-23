import { APP, DBS, ELECTRON, FIX, PACKAGED, S, SHOTS, _electron, MOD } from "../lib.ts";
// Projects, threads, databases, themes. Starts from a copy of a version-1 project to check the migration.
import { cpSync, rmSync, readFileSync, existsSync } from "node:fs";
const P = S + "/lathe-v2", U = S + "/lathe-userdata";
if (!process.env.KEEP) { rmSync(P, { recursive: true, force: true }); rmSync(U, { recursive: true, force: true }); cpSync(FIX + "/v1-project", P, { recursive: true }); }
const launch = () => _electron.launch({ executablePath: ELECTRON, args: [APP], env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U } });
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const shot = (w: any, n: string) => w.screenshot({ path: `${SHOTS}/v2-${n}.png` });

let app = await launch();
let w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
try {
  await w.waitForSelector(".restored", { timeout: 15000 });
  const threads = await w.locator(".thread-i").allInnerTexts();
  ok("migrated thread listed: " + threads.join(" | ").replace(/\n/g, " "), threads.length === 1 && !threads[0].includes("New thread"));
  await w.waitForTimeout(400); ok("project.json written", existsSync(P + "/.lathe/project.json"));
  await shot(w, "0-migrated");

  // Databases: a DuckDB and a SQLite file, added the way a drop does it.
  const r = await w.evaluate((paths: string[]) => (window as any).lathe.addFiles(paths), [DBS + "/growth.duckdb", DBS + "/growth.sqlite"]);
  ok("databases added: " + r.databases.join(", "), r.databases.length === 2);
  await w.waitForFunction(() => document.querySelectorAll(".item.db.ok").length === 2, null, { timeout: 30000 });
  const side = await w.locator(".side").innerText();
  ok("schema in sidebar (countries, gdp)", side.includes("countries") && side.includes("gdp"));
  await w.locator(".item.sub", { hasText: "countries" }).click();
  await w.waitForSelector(".dt tbody tr", { timeout: 15000 });
  ok("db table preview rows: " + await w.locator(".dt tbody tr").count(), await w.locator(".dt tbody tr").count() > 100);
  const growth = w.locator(".dt th button", { hasText: "avg_growth_pct" });
  await growth.press("Enter"); await growth.press("Space");
  ok("keyboard sorting announces its direction", await w.locator(".dt th[aria-sort=descending]").count() === 1);
  ok("sorted desc, top = " + (await w.locator(".dt tbody tr").first().innerText()).split("\t")[0], (await w.locator(".dt tbody tr").first().innerText()).includes("China"));
  await shot(w, "1-db-preview");
  const tableNames = () => w.evaluate(async () => Object.keys((await (window as any).lathe.state()).tables).sort().join(","));
  const beforeChart = await tableNames();
  await w.click('.t-head >> text="Chart"');
  await w.waitForSelector(".chart-summary");
  ok("database chart without importing", await tableNames() === beforeChart);
  await w.click('.t-head >> text="Rows"');
  await w.click("text=Load into thread");
  await w.waitForSelector(".card.done >> text=Load countries", { timeout: 30000 });
  ok("loaded into thread as a table", (await w.locator(".side").innerText()).includes("countries"));

  // A second thread, with SQL against the database.
  await w.keyboard.press(`${MOD}+n`);
  await w.waitForSelector(".welcome", { timeout: 10000 });
  ok("a new thread offers the database to ask about", (await w.locator(".sources").innerText()).includes("growth"));
  await shot(w, "2-new-thread");
  await w.click(".compose-tools");
  await w.click('.compose-menu >> text="SQL"');
  await w.locator(".composer textarea").fill("select country, avg_growth_pct\nfrom growth.countries\norder by avg_growth_pct desc\nlimit 8");
  await w.keyboard.press(`${MOD}+Enter`);
  await w.waitForSelector(".card.done", { timeout: 30000 });
  ok("SQL on attached db: " + (await w.locator(".card .rt-t tbody tr").first().innerText()), (await w.locator(".card .rt-t").first().innerText()).includes("China"));
  await w.click(".compose-tools");
  await w.click('.compose-menu >> text="Python"');
  await w.locator(".composer textarea").fill("import matplotlib.pyplot as plt\ng = pd.read_csv('gdp.csv')\nmid = g.groupby('year').gdp.median()\nfig, ax = plt.subplots()\nax.plot(mid.index, mid.values, color='#6160ad', lw=2)\nax.set_title('Median GDP per capita, 152 countries')");
  await w.keyboard.press(`${MOD}+Enter`);
  await w.waitForSelector(".inline-plot img", { timeout: 30000 });
  await w.waitForTimeout(400);
  await shot(w, "3-second-thread");
  const titles = await w.locator(".thread-i").allInnerTexts();
  ok("two threads: " + titles.length, titles.length === 2);

  // Rename it from the title bar.
  await w.locator(".tb-thread").dblclick();
  await w.locator(".tb-rename").fill("Fastest growers");
  await w.keyboard.press("Enter");
  await w.waitForFunction(() => document.querySelector(".tb-thread")?.textContent === "Fastest growers");
  ok("renamed", true);

  // Back to the first thread: its kernels kept running, so its tables are still there.
  await w.locator(".thread-i").nth(1).click();
  await w.waitForFunction(() => document.querySelectorAll(".card").length >= 4, null, { timeout: 10000 });
  ok("first thread back with its tables", (await w.locator(".side").innerText()).includes("countries"));

  // Settings and themes.
  await w.keyboard.press(`${MOD}+,`);
  await w.waitForSelector(".settings");
  await shot(w, "4-settings");
  await w.locator(".theme-c", { hasText: "Sand" }).click();
  await w.waitForFunction(() => document.documentElement.dataset.mode === "light");
  await w.waitForTimeout(250);
  await shot(w, "5-settings-light");
  await w.keyboard.press("Escape");
  await w.waitForTimeout(250);
  await shot(w, "6-sand");
  await w.keyboard.press(`${MOD}+,`);
  await w.locator(".theme-c", { hasText: "Ink" }).click();
  await w.locator(".sw[title=Teal]").click();
  await w.keyboard.press("Escape");
  await w.waitForTimeout(250);
  ok("dark again", await w.evaluate(() => document.documentElement.dataset.mode) === "dark");
  await shot(w, "7-ink-teal");
  await w.keyboard.press(`${MOD}+k`);
  await w.keyboard.type("grow");
  await w.waitForTimeout(150);
  await shot(w, "8-palette");
  await w.keyboard.press("Escape");
  await w.keyboard.press(`${MOD}+Shift+d`);
  await w.locator(".db-kinds button", { hasText: "PostgreSQL" }).click();
  await w.waitForTimeout(150);
  await shot(w, "9-add-db");
  await w.keyboard.press("Escape");
  await w.locator(".crumb").click();
  await w.waitForTimeout(150);
  await shot(w, "10-projects");
  await w.keyboard.press("Escape");
  await w.evaluate(() => (window as any).lathe.settings({ darkTheme: "graphite", accent: "theme", appearance: "dark" }));
} finally { await app.close(); }

// Relaunch: threads, names and databases come back.
const meta = JSON.parse(readFileSync(P + "/.lathe/project.json", "utf8"));
ok(`saved ${meta.threads.length} threads, ${meta.connections.length} databases`, meta.threads.length === 2 && meta.connections.length === 2);
app = await launch();
w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
try {
  await w.waitForFunction(() => document.querySelectorAll(".item.db.ok").length === 2, null, { timeout: 30000 });
  const t = await w.locator(".thread-i").allInnerTexts();
  ok("after relaunch: " + t.join(" | ").replace(/\n/g, " "), t.some((x) => x.includes("Fastest growers")));
  await shot(w, "11-relaunch");
} finally { console.log(bad, "failures"); await app.close(); }
