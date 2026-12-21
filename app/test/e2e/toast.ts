import { APP, DBS, ELECTRON, FIX, PACKAGED, S, SHOTS, _electron } from "../lib.ts";
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], env: { ...process.env, LATHE_PROJECT: S + "/lathe-v2", LATHE_USER_DATA: S + "/lathe-userdata" } });
const w = await app.firstWindow();
try {
  await w.waitForSelector(".card");
  await w.locator(".card-h").first().hover();
  await w.locator(".acts button[title='Copy code']").first().click();
  const t0 = Date.now();
  console.log("toasts right after:", await w.locator(".toast").count());
  await w.waitForFunction(() => document.querySelectorAll(".toast").length === 0, null, { timeout: 10000 });
  console.log("gone after", Date.now() - t0, "ms");
} finally { await app.close(); }
