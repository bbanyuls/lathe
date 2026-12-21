import { APP, DBS, ELECTRON, FIX, PACKAGED, S, SHOTS, _electron } from "../lib.ts";
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], env: { ...process.env, LATHE_PROJECT: S + "/lathe-manual", LATHE_USER_DATA: S + "/ud-manual" } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
try {
  await w.waitForSelector(".restored", { timeout: 15000 });
  ok("banner: " + await w.locator(".restored").innerText(), true);
  ok("old steps shown: " + await w.locator(".card").count(), await w.locator(".card").count() >= 4);
  ok("no tables before rebuild", (await w.locator(".side").innerText()).includes("Tables that steps make show up here"));
  await w.screenshot({ path: SHOTS + "/r0.png" });
  await w.click("text=Rerun the kept steps");
  await w.waitForFunction(() => /IN THIS THREAD\s*3/i.test(document.querySelector(".side")?.textContent ?? "") || document.querySelectorAll(".side .sec + button.item, .side button.item .mono").length >= 3, null, { timeout: 60000 });
  ok("tables back: " + (await w.locator(".side button.item").allInnerTexts()).join(", ").replace(/\n/g, " "), true);
  ok("banner gone", await w.locator(".restored").count() === 0);
  await w.screenshot({ path: SHOTS + "/r1.png" });
} finally { console.log(bad, "failures"); await app.close(); }
