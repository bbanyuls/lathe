// A new version, from a small server on this computer instead of GitHub: found, downloaded when asked, checked before it's trusted.
import { APP, ELECTRON, FIX, S, SHOTS, _electron, until } from "../lib.ts";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
const P = S + "/Updates", U = S + "/ud-updates", YML = S + "/updates.yml";
for (const d of [P, U]) rmSync(d, { recursive: true, force: true }); mkdirSync(P);
const file = randomBytes(3_000_000), good = createHash("sha512").update(file).digest("base64");
let version = JSON.parse(readFileSync(APP + "/package.json", "utf8")).version, hash = good, up = true, downloads = 0;
const name = process.platform === "win32" ? "Lathe-x64.exe" : "Lathe-arm64.zip";
const server = http.createServer(async (q, r) => {
  if (!up) { r.writeHead(500).end(); return; }
  if (q.url!.includes(".yml")) { r.end(`version: ${version}\nfiles:\n  - url: ${name}\n    sha512: ${hash}\n    size: ${file.length}\npath: ${name}\nsha512: ${hash}\nreleaseDate: '2026-12-22T10:00:00.000Z'\n`); return; }
  if (!q.url!.startsWith("/" + name) || q.url!.includes("blockmap")) { r.writeHead(404).end(); return; }
  downloads++; r.writeHead(200, { "content-length": file.length });
  for (let i = 0; i < file.length; i += 300_000) { r.write(file.subarray(i, i + 300_000)); await new Promise((d) => setTimeout(d, 220)); }
  r.end();
});
await new Promise<void>((d) => server.listen(0, "127.0.0.1", d));
writeFileSync(YML, `provider: generic\nurl: http://127.0.0.1:${(server.address() as any).port}\nupdaterCacheDirName: lathe-test-updates-${process.pid}\n`);
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const open = async (more = {}) => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs", LATHE_UPDATES: YML, ...more } });
  const w = await app.firstWindow(); await w.setViewportSize({ width: 1280, height: 900 }); w.setDefaultTimeout(20000);
  w.on("pageerror", (e: Error) => ok("page error: " + e.message, false));
  await until(w, (s) => s.kernels.python.status === "idle"); await w.evaluate(() => (window as any).lathe.settings({ appearance: "light" }));
  await app.evaluate(({ shell }) => { (globalThis as any).opened = []; shell.openExternal = async (u: string) => { (globalThis as any).opened.push(u); }; });
  return { app, w };
};
const about = async (w: any) => { await w.click('[title^="Settings"]'); await w.locator(".s-nav button", { hasText: "About" }).click(); };
const { app, w } = await open();
try {
  await about(w); await w.locator(".s-body", { hasText: "This is the newest version" }).waitFor();
  ok("nothing new: nothing in the sidebar", await w.locator(".update").count() === 0);
  up = false; await w.click("text=Look now"); await w.locator(".s-body", { hasText: "Couldn’t look" }).waitFor(); ok("no answer is said here only", await w.locator(".update").count() === 0);
  up = true; version = "1.1.0"; hash = createHash("sha512").update("something else").digest("base64");
  await w.click("text=Look now"); await w.locator(".s-body", { hasText: "Version 1.1.0 is out" }).waitFor(); ok("found, and not downloaded by itself", downloads === 0);
  await w.click(".modal-x"); await w.locator(".update").waitFor(); await w.waitForTimeout(400); await w.screenshot({ path: SHOTS + "/updates-1-out.png" });
  await w.locator(".update").getByText("What’s new").click(); ok("what's new is one click away", (await app.evaluate(() => (globalThis as any).opened)).at(-1)?.endsWith("/releases/tag/v1.1.0"));
  await w.locator(".update").getByRole("button", { name: "Download" }).click(); await w.locator(".toast", { hasText: "didn’t finish" }).waitFor();
  ok("a file that isn't the one announced is refused", /is out/.test(await w.locator(".update").innerText()));
  hash = good; await w.evaluate(() => (window as any).lathe.updateLook());
  await w.locator(".toast").first().waitFor({ state: "detached" }).catch(() => {});
  await w.locator(".update").getByRole("button", { name: "Download" }).click(); await w.waitForFunction(() => Number(document.querySelector(".update .meter")?.getAttribute("aria-valuenow")) > 25); await w.screenshot({ path: SHOTS + "/updates-2-downloading.png" });
  await w.locator(".update", { hasText: "Restart to get 1.1.0" }).waitFor(); await w.screenshot({ path: SHOTS + "/updates-3-ready.png" });
  const run = w.evaluate(() => (window as any).lathe.runCode("python", "import time; time.sleep(3)"));
  await w.waitForFunction(() => (document.querySelector(".update .btn") as HTMLButtonElement)?.disabled); ok("no restart in the middle of a step", /still working/.test(await w.evaluate(() => (window as any).lathe.updateRestart().catch((e: Error) => e.message))));
  await run; await w.waitForFunction(() => !(document.querySelector(".update .btn") as HTMLButtonElement)?.disabled); ok("and it comes back after", true);
} catch (e) { ok(String(e).slice(0, 600), false); await w.screenshot({ path: SHOTS + "/updates-failed.png" }); }
await app.close();
// A Mac app without a certificate can't replace itself.
const b = await open({ LATHE_UPDATES_BY_HAND: "1" }), before = downloads;
await b.w.locator(".update").getByRole("button", { name: "Download" }).click(); await b.w.waitForTimeout(300);
ok("when it can't replace itself, Download opens the release page", downloads === before && (await b.app.evaluate(() => (globalThis as any).opened)).at(-1)?.endsWith("/releases/tag/v1.1.0"));
await b.app.close(); server.close();
for (const base of [os.homedir() + "/Library/Caches", process.env.LOCALAPPDATA, os.homedir() + "/.cache"]) if (base) rmSync(`${base}/lathe-test-updates-${process.pid}`, { recursive: true, force: true });
console.log(bad ? `\n${bad} FAILED` : "\nall passed"); process.exit(bad ? 1 : 0);
