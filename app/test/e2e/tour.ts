// Screenshots of the main screens, for design review. Run after environment.ts (it uses that project's models).
// node test/e2e/tour.ts <round>   ->  test/.out/shots/tour-<round>-*.png
import { APP, ELECTRON, S, SHOTS, _electron, MOD } from "../lib.ts";
import { rmSync, cpSync } from "node:fs";
const round = process.argv[2] ?? "0";
const P = S + "/tour-project", U = S + "/tour-userdata";
rmSync(P, { recursive: true, force: true }); rmSync(U, { recursive: true, force: true });
cpSync(S + "/env-project", P, { recursive: true });
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
const shot = (n: string) => w.screenshot({ path: `${SHOTS}/tour-${round}-${n}.png` });
await w.waitForSelector(".card", { timeout: 20000 });
await w.evaluate(() => (window as any).lathe.settings({ appearance: "dark" }));
await w.waitForTimeout(400);
// Run the kept steps so tables and models are live.
const rebuild = w.locator("text=Rerun the kept steps");
if (await rebuild.count()) { await rebuild.click(); await w.waitForFunction(() => !document.querySelector(".restored"), null, { timeout: 120000 }).catch(() => {}); }
await w.waitForFunction(() => !document.querySelector(".card.running") && !!document.querySelector('.status[data-r="idle"][data-python="idle"]'), null, { timeout: 120000 });
await w.keyboard.press(`${MOD}+4`); await w.waitForTimeout(500);
await shot("1-models-dark");
await w.keyboard.press(`${MOD}+2`); await w.waitForTimeout(500);
await shot("2-table-dark");
await w.evaluate(() => (window as any).lathe.settings({ appearance: "light" }));
await w.waitForTimeout(500);
await w.keyboard.press(`${MOD}+4`); await w.waitForTimeout(300);
await shot("3-models-light");
await w.keyboard.press(`${MOD}+5`); await w.click('.exp-h >> text="Paper"');
await w.click('.paper .btn.pri'); await w.waitForSelector(".pdf-pages canvas", { timeout: 240000 }); await w.waitForTimeout(1500);
await shot("3b-paper-light");
await w.keyboard.press(`${MOD}+3`); await w.waitForTimeout(200);
await w.keyboard.press(`${MOD}+n`); await w.waitForSelector(".welcome"); await w.waitForTimeout(300);
await shot("4-welcome-light");
await w.locator(".item.kernel").first().click(); await w.waitForSelector(".env .pk-row", { timeout: 20000 }); await w.waitForTimeout(300);
await shot("5-environment");
await w.keyboard.press("Escape");
await w.keyboard.press(`${MOD}+k`); await w.keyboard.type("model"); await w.waitForTimeout(250);
await shot("6-palette");
await app.close();
console.log("shots in", SHOTS);
