// Exercise the real network downloads in a fresh home without developer tools on PATH.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { APP, ELECTRON, MOD, S, _electron, until } from "../lib.ts";

mkdirSync(S, { recursive: true });
const home = mkdtempSync(path.join(S, "first-install-"));
const project = path.join(home, "analysis");
mkdirSync(project);
const env = { ...process.env, HOME: home, USERPROFILE: home, LOCALAPPDATA: home, PATH: home, SHELL: path.join(home,"no-shell"),
  LATHE_PROJECT: project, LATHE_USER_DATA: path.join(home, "profile"), UV_PYTHON_PREFERENCE: "only-managed",
  UV_PYTHON_INSTALL_DIR: path.join(home, "python"), UV_CACHE_DIR: path.join(home, "cache") };
for (const fresh of [true, false]) {
  const app = await _electron.launch({ executablePath: process.env.LATHE_BINARY || ELECTRON, args: process.env.LATHE_BINARY ? [] : [APP], env });
  try {
    const w = await app.firstWindow();
    if (fresh) {
      await w.getByRole("button", { name: "Set up Python" }).click();
      await until(w, s => s.kernels.python.status === "idle" || s.workspace.env.job?.status === "failed", 300000);
    } else await until(w, s => s.kernels.python.status === "idle");
    const s = await w.evaluate(() => (window as any).lathe.state());
    assert.equal(s.kernels.python.status, "idle", JSON.stringify(s.workspace.env.job?.log.slice(-5)));
    assert.equal(s.workspace.env.config.python.mode, "uv");
    assert.ok(existsSync(path.join(project, "uv.lock")));
    if (fresh && s.kernels.r.problem) await w.getByRole("button", { name: s.kernels.r.missing?.length ? "Install jsonlite" : "Get R" }).waitFor();
    const count = s.items.length;
    const message = w.getByRole("textbox", { name: "Message", exact: true });
    await message.fill("/py");
    await message.press("Tab");
    const code = w.getByRole("textbox", { name: "Python code", exact: true });
    await code.fill("import pandas, matplotlib, pyarrow, duckdb\nprint(duckdb.sql('select 6 * 7').fetchall()[0][0])");
    await code.press(MOD + "+Enter");
    await until(w, state => state.items.length > count && ["done", "error"].includes(state.steps[state.items.at(-1)?.id]?.status));
    const step = await w.evaluate(async () => { const state = await (window as any).lathe.state(); return state.steps[state.items.at(-1).id]; });
    assert.equal(step.stdout.trim(), "42", step.error);
    console.log("ok", fresh ? "fresh install" : "restart", s.kernels.python.version);
  } finally { await app.close(); }
}
rmSync(home, { recursive: true, force: true, maxRetries: 3 });
