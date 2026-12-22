// Closing the window ends the app at once, whatever R and Python are doing.
import { APP, ELECTRON, S, _electron } from "../lib.ts";
import { mkdirSync, rmSync } from "node:fs";
let bad = 0;
const P = S + "/quit", U = S + "/ud-quit";
for (const d of [P, U]) rmSync(d, { recursive: true, force: true });
mkdirSync(P);
for (const wait of [0, 60, 120, 200, 300, 450, 700, 1000]) {
  const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U } });
  let said = ""; app.process().stderr!.on("data", (d: Buffer) => (said += d));
  const w = await app.firstWindow(); await w.waitForTimeout(wait);
  const ended = new Promise<number | null>((r) => app.process().once("exit", r));
  await app.evaluate(({ BrowserWindow }: any) => { setTimeout(() => BrowserWindow.getAllWindows()[0].close()); });
  const code = await Promise.race([ended, new Promise((r) => setTimeout(() => r("still running"), 8000))]);
  const good = code === 0 && !said.includes("MAIN PROCESS ERROR");
  if (!good) { bad++; app.process().kill("SIGKILL"); }
  console.log(good ? "ok  " : "FAIL", `closing ${wait} ms after the window opens${good ? "" : `: ${code} ${said.slice(said.indexOf("MAIN"), said.indexOf("MAIN") + 300)}`}`);
}
console.log(bad ? `${bad} FAILED` : "all good"); process.exit(bad ? 1 : 0);
