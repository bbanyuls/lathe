// The table you look at: sorting, filtering and the sums below it reach every row, checked against the same sums done here.
import { APP, ELECTRON, S, SHOTS, _electron, DBS } from "../lib.ts";
import { rmSync, mkdirSync, writeFileSync } from "node:fs";
const M = S + "/lathe-table";
rmSync(M, { recursive: true, force: true }); rmSync(S + "/ud-table", { recursive: true, force: true }); mkdirSync(M);
// 5,000 people sorted by town. The highest income is far past the 200 rows the page holds, and one in 50 is NA, so the CSV column reads as text.
const people = Array.from({ length: 5000 }, (_, i) => ({ id: i + 1, town: ["Ávila", "Burgos", "Cádiz", "Lugo", "Soria"][Math.floor(i / 1000)], year: 1990 + (i % 30), income: i % 50 === 7 ? null : i === 4321 ? 98765 : 900 + ((i * 7919) % 9000) }));
writeFileSync(M + "/people.csv", "id,town,year,income\n" + people.map((p) => [p.id, p.town, p.year, p.income ?? "NA"].join(",")).join("\n"));
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: M, LATHE_USER_DATA: S + "/ud-table" } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
w.on("pageerror", (e: Error) => ok("page error: " + e.message, false));
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/table-${n}.png` });
await w.waitForFunction(() => !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 60000 });
await w.locator(".side .item", { hasText: "people.csv" }).first().click(); await w.waitForSelector(".dt tfoot .calc:not(.old) b");
const calc = (c: string) => w.locator(".calc", { has: w.getByLabel(`Calculate from ${c}`, { exact: true }) });
const settled = async () => { await w.waitForTimeout(300); await w.waitForSelector(".dt-wrap:not(.looking) .calc:not(.old)", { timeout: 15000 }); };
const reads = async (c: string) => (await calc(c).locator("b").innerText()).replace(/,/g, "");
const cell = (row: number, col: number) => w.locator(".dt tbody tr").nth(row).locator("td").nth(col + 1).innerText();
const known = (l: typeof people) => l.flatMap((p) => (p.income == null ? [] : [p.income])), mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

ok("numbers start on their average, from every row: " + await reads("income"), Math.abs(Number(await reads("income")) - mean(known(people))) <= 1);
ok("years on the first and last: " + await reads("year"), await reads("year") === "1990 to 2019");
ok("words and ids on how many there are", await reads("town") === "5" && await reads("id") === "5000");
await shot("sums");
await calc("income").locator("select").selectOption("missing"); await settled();
ok("NA counts as missing", await reads("income") === "100");
await calc("income").locator("select").selectOption("max"); await settled();
ok("the highest is the highest there is", await reads("income") === "98765");

const head = (c: string) => w.locator(".dt th button", { hasText: c });
await head("income").click(); await settled();
ok("sorted as numbers from the lowest: " + await cell(0, 3), Number(await cell(0, 3)) === Math.min(...known(people)));
await head("income").click(); await settled();
ok("and from the highest, past the first 200 rows", await cell(0, 3) === "98765" && await cell(0, 0) === "4322");
ok("says how many are shown: " + await w.innerText(".g-tools .dim"), /^200 of 5,000 rows$/.test(await w.innerText(".g-tools .dim")));
await shot("sorted");

await w.fill(".filter input", "soria"); await settled();
const soria = people.filter((p) => p.town === "Soria");
ok("a filter finds every match: " + await w.innerText(".g-tools .dim"), (await w.innerText(".g-tools .dim")).startsWith("1,000 match"));
await calc("income").locator("select").selectOption("avg"); await settled();
ok("and the sums follow it", Math.abs(Number(await reads("income")) - mean(known(soria))) <= 1);
await shot("filtered");
await w.fill(".filter input", "it's nowhere"); await settled();
ok("nothing found is said, not an error", (await w.innerText(".g-tools .dim")).startsWith("0 match") && await w.locator(".cut").count() === 0);
await w.fill(".filter input", "na"); await settled();
ok("NA is not a word to find", (await w.innerText(".g-tools .dim")).startsWith("0 match"));

await w.fill(".filter input", "soria"); await settled(); await w.click('text="Keep as a step"');
await w.waitForSelector('main.thread >> text="First 10 of 1,000 rows"', { timeout: 20000 });
ok("kept as a step, it has the same rows in the same order", /4,?322/.test(await w.locator("main.thread tbody tr").first().innerText()));

const crossed = await w.evaluate(async () => { const l = (window as any).lathe, r = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => l.tryCode("sql", `select ${n} as n`))); return r.map((x: any) => x.grid?.rows[0][0]).join(); });
ok("queries asked together each get their own answer: " + crossed, crossed === "1,2,3,4,5,6");

// A database can be large and far away: nothing is added up until you choose something.
await w.evaluate((p: string) => (window as any).lathe.addFiles([p]), DBS + "/growth.duckdb");
await w.locator(".item.sub", { hasText: "countries" }).click();
await w.waitForSelector(".calc.none"); await w.waitForTimeout(600);
ok("a database table is not added up unasked", await w.locator(".calc:not(.none)").count() === 0);
const first = w.locator(".calc").first(); await first.locator("select").selectOption("distinct"); await w.waitForFunction(() => /\d/.test(document.querySelector(".calc b")?.textContent ?? ""), null, { timeout: 15000 });
ok("and is when you choose: " + await first.locator("b").innerText(), true);
await shot("database");

await w.setViewportSize({ width: 980, height: 640 }); await w.waitForTimeout(300);
ok("the sums stay in view in the smallest window", await w.evaluate(() => { const f = document.querySelector(".dt tfoot td:nth-child(2)")?.getBoundingClientRect(); return !!f && f.bottom <= innerHeight + 1 && f.height > 20; }));
await w.emulateMedia({ colorScheme: "dark" }); await shot("small-dark");
console.log(bad ? `${bad} FAILED` : "all passed"); await app.close(); process.exit(bad ? 1 : 0);
