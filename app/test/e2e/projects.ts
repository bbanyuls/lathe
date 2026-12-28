import { APP, DBS, ELECTRON, FIX, PACKAGED, S, SHOTS, _electron, MOD } from "../lib.ts";
// Projects in the sidebar, and the new database dialog.
import { cpSync, rmSync, mkdirSync, copyFileSync } from "node:fs";
const D = S + "/p3", U = S + "/p3-userdata", A = D + "/growth-panel", B = D + "/housing-2026";
rmSync(D, { recursive: true, force: true }); rmSync(U, { recursive: true, force: true });
cpSync(S + "/lathe-v2", A, { recursive: true }); mkdirSync(B, { recursive: true }); copyFileSync(APP + "/demo/gdp.csv", B + "/prices.csv");
const launch = () => _electron.launch({ executablePath: ELECTRON, args: [APP], env: { ...process.env, LATHE_PROJECT: A, LATHE_USER_DATA: U } });
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const shot = (w: any, n: string) => w.screenshot({ path: `${SHOTS}/p3-${n}.png` });

const app = await launch();
const w = await app.firstWindow(); await w.setViewportSize({ width: 1440, height: 900 });
try {
  await w.waitForSelector(".proj-i", { timeout: 60000 });
  // Open B, ask something there by running code, then come back to A through the tree.
  await w.evaluate((b: string) => (window as any).lathe.openProject(b), B);
  await w.waitForFunction(() => document.querySelector(".proj.here .proj-i")?.textContent?.includes("housing"), null, { timeout: 60000 });
  await w.evaluate(() => (window as any).lathe.runCode("sql", "-- Median price by year\nselect year, median(gdp) as price from 'prices.csv' group by year order by year", "prices"));
  await w.waitForSelector(".card.done", { timeout: 30000 });
  // Simulate choosing Stay here without showing a native alert during hidden tests.
  await app.evaluate(({ dialog }) => {
    (dialog as any).showMessageBoxSync = () => { (dialog as any).warned = true; return 0; };
  });
  const running = w.evaluate(() => (window as any).lathe.runCode("python", "__import__('time').sleep(0.7)"));
  await w.waitForSelector(".card.running", { timeout: 5000 });
  await w.evaluate((a: string) => (window as any).lathe.openProject(a), A);
  ok("switching during work can be canceled", await app.evaluate(({ dialog }) => (dialog as any).warned) &&
    (await w.locator(".crumb").innerText()).includes("housing"));
  await running;
  await w.waitForSelector(".card.running", { state: "detached" });
  const names = await w.locator(".proj-i").allInnerTexts();
  ok("both projects, alphabetical: " + names.map((x) => x.trim()).join(" | "), names.length === 2 && names[0].includes("growth") && names[1].includes("housing"));
  ok("thread in B named from its comment", (await w.locator(".proj.here .thread-i").first().innerText()).includes("Median price by year"));
  await w.locator(".proj-i", { hasText: "growth-panel" }).locator(".proj-fold").click();
  await w.waitForSelector(".proj:not(.here) .thread-o", { timeout: 5000 });
  const other = await w.locator(".proj:not(.here) .thread-o").allInnerTexts();
  ok("A's threads listed without opening it: " + other.length, other.length >= 2);
  await shot(w, "0-tree");
  const target = other[1].split("\n")[0].trim();
  ok("each project shows its own data: " + (await w.locator(".proj:not(.here) .part ~ .thread-o").allInnerTexts()).join(", ").replace(/\n/g, " "), (await w.locator(".proj:not(.here) .part ~ .thread-o").count()) > 0 && (await w.locator(".proj.here .part").allInnerTexts()).join() === "Threads,Data");
  await w.screenshot({ path: SHOTS + "/projects-data.png" });
  await w.locator(".proj:not(.here) .thread-o").nth(1).click();
  await w.waitForFunction(() => document.querySelector(".proj.here .proj-i")?.textContent?.includes("growth"), null, { timeout: 60000 });
  await w.waitForTimeout(300);
  ok(`opened "${target}" in growth-panel`, (await w.locator(".tb-thread").innerText()).trim() === target);
  ok("title bar names the project", (await w.locator(".titlebar").innerText()).toLowerCase().includes("growth-panel"));
  await shot(w, "1-switched");

  // + on the other project starts a new thread there.
  await w.waitForFunction(() => document.querySelectorAll(".item.db.ok").length === 2, null, { timeout: 30000 }); // the list moves as they connect
  await w.locator(".proj-i", { hasText: "housing" }).hover();
  await w.locator(".proj-i", { hasText: "housing" }).locator('[title^="New thread"]').click();
  await w.waitForFunction(() => document.querySelector(".proj.here .proj-i")?.textContent?.includes("housing"), null, { timeout: 60000 });
  await w.waitForSelector(".welcome", { timeout: 10000 });
  ok("new thread in housing-2026", (await w.locator(".tb-thread").innerText()).includes("New thread"));
  await w.locator(".composer textarea").fill("Unsent housing question");
  await w.locator('.composer input[type=file]').setInputFiles(APP + "/build/icon.png");
  await w.locator(".composer .pics img").waitFor();
  await w.locator(".proj-open", { hasText: "growth-panel" }).click();
  await w.waitForSelector(".proj.here >> text=growth-panel");
  ok("picture stays in housing", await w.locator(".composer .pics img").count() === 0);
  ok("draft stays in housing", await w.locator(".composer textarea").inputValue() === "");
  await w.keyboard.press(`${MOD}+Shift+p`);
  await w.waitForSelector(".switcher");
  await w.locator(".switcher").evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  await shot(w, "switch");
  ok("previous project selected", (await w.locator(".switcher .prow.on").innerText()).includes("housing"));
  await w.fill(".switcher input", "housing");
  await w.keyboard.press("Enter");
  await w.waitForSelector(".proj.here >> text=housing-2026");
  ok("return restores unsent picture", await w.locator(".composer .pics img").count() === 1);
  ok("return restores unsent question", await w.locator(".composer textarea").inputValue() === "Unsent housing question");
  await w.click(".crumb");
  await w.keyboard.press("Enter");

  // The database dialog: a file, checked as soon as it's chosen.

  await w.waitForFunction(() => document.querySelector(".proj.here .proj-i")?.textContent?.includes("growth"), null, { timeout: 60000 });
  await w.keyboard.press(`${MOD}+Shift+d`);
  await w.waitForSelector(".add-db");
  await shot(w, "2-db-empty");
  await app.evaluate(({ dialog }, p) => { (dialog as any).showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, DBS + "/growth.duckdb");
  await w.click("text=Choose file…");
  await w.waitForSelector(".db-test.ok", { timeout: 60000 }).catch(async (e) => {
    // Say what the dialog showed, and whether it settles later, before failing.
    await w.waitForSelector(".db-test.ok, .db-test.failed", { timeout: 30000 }).catch(() => {});
    console.log("     db test still says:", (await w.locator(".add-db").innerText()).replace(/\n/g, " | ").slice(0, 400));
    throw e;
  });
  const t = await w.locator(".db-test").innerText();
  ok("test lists tables: " + t.replace(/\n/g, " · "), t.includes("countries") && t.includes("gdp"));
  ok("suggested name avoids the one already connected: " + await w.locator("#db-name").getAttribute("placeholder"), (await w.locator("#db-name").getAttribute("placeholder")) !== "growth");
  await shot(w, "3-db-file");

  // A server: paste a URL, fields fill in, the test fails in plain words.
  await w.locator(".db-kinds button", { hasText: "PostgreSQL" }).click();
  await w.locator(".url input").fill("postgresql://analyst:s3cret@localhost:5999/warehouse");
  const vals = await w.locator(".grid-3 input").evaluateAll((xs: any[]) => xs.map((x) => x.value));
  ok("URL filled the fields: " + vals.slice(0, 4).join(", "), vals[0] === "localhost" && vals[1] === "5999" && vals[2] === "warehouse" && vals[3] === "analyst" && vals[4] === "s3cret");
  await w.click(".db-foot >> text=Test");
  await w.waitForSelector(".db-test.failed", { timeout: 60000 });
  console.log("     error:", await w.locator(".db-test.failed").innerText());
  ok("Connect is off after a failed test", await w.locator(".db-foot .btn.pri").isDisabled());
  await shot(w, "4-db-failed");
  await w.locator(".grid-3 input").nth(1).fill("5998");
  ok("editing clears the result", (await w.locator(".db-test").count()) === 0);
  await w.keyboard.press("Escape");
} catch (e) { bad++; console.log("FAIL", e); await shot(w, "fail"); }
await app.close();
console.log(bad ? `${bad} FAILED` : "all passed");
