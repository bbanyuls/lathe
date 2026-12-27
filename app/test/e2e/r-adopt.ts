import { APP, ELECTRON, S, _electron } from "../lib.ts";
// A project with its own R library copies in what a step loaded from another library, so r-packages.json lists everything the project uses.
import { rmSync, mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const P = S + "/r-adopt/project", U = S + "/r-adopt/userdata", O = S + "/r-adopt/outside", SRC = S + "/r-adopt/lathetiny";
rmSync(S + "/r-adopt", { recursive: true, force: true });
for (const d of [P, U, O, SRC + "/R"]) mkdirSync(d, { recursive: true });
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };

// A tiny package in a library outside the project, standing in for your personal R library.
writeFileSync(SRC + "/DESCRIPTION", "Package: lathetiny\nVersion: 0.1.0\nTitle: Test\nDescription: Test.\nLicense: MIT\nAuthor: x\nMaintainer: x <x@example.com>\n");
writeFileSync(SRC + "/NAMESPACE", "export(hi)\n");
writeFileSync(SRC + "/R/hi.R", "hi <- function() 'hi from outside'\n");
execFileSync("R", ["CMD", "INSTALL", "--no-test-load", "-l", O, SRC], { stdio: "ignore" });

const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], env: { ...process.env, LATHE_PROJECT: P, LATHE_USER_DATA: U, R_LIBS: O } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1240, height: 900 });
const L = (f: string, ...a: unknown[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a), [f, a]);
const run = async (code: string) => {
  const n = await w.locator(".card.done, .card.error").count();
  await L("runCode", "r", code);
  await w.waitForFunction((n: number) => document.querySelectorAll(".card.done, .card.error").length > n, n, { timeout: 120000 });
  const s: any = await L("state"); return s.steps[s.items.filter((i: any) => i.kind === "step").at(-1).id];
};
const idle = () => w.waitForFunction(() => document.querySelector(".app")?.getAttribute("data-r") === "idle", null, { timeout: 120000 });
try {
  await w.waitForSelector(".composer textarea");
  const s0: any = await L("state");
  await L("setEnv", "r", { mode: "project", path: s0.workspace.env.config.r.path }); await idle();

  let st = await run("lathetiny::hi()");
  ok("the step ran with the outside package: " + st.stdout.split("\n")[0], st.status === "done" && st.stdout.includes("hi from outside"));
  ok("and copied it into the project's R library", existsSync(P + "/.lathe/r-library/lathetiny/DESCRIPTION") && st.stdout.includes("Copied lathetiny"));
  ok("r-packages.json lists it", JSON.parse(readFileSync(P + "/r-packages.json", "utf8")).packages.lathetiny === "0.1.0");

  st = await run("lathetiny::hi()");
  ok("still loaded from outside, but not copied again", st.status === "done" && !st.stdout.includes("Copied"));

  st = await run("invisible(MASS::ginv(diag(2))); jsonlite::toJSON(1)");
  ok("packages that come with R, and Lathe's own, stay where they are", st.status === "done" && !st.stdout.includes("Copied") && !existsSync(P + "/.lathe/r-library/MASS") && !existsSync(P + "/.lathe/r-library/jsonlite"));

  await L("setEnv", "r", { mode: "shared", path: s0.workspace.env.config.r.path }); await idle();
  rmSync(P + "/.lathe/r-library/lathetiny", { recursive: true });
  st = await run("lathetiny::hi()");
  ok("with the shared library nothing is copied", st.status === "done" && !st.stdout.includes("Copied") && !existsSync(P + "/.lathe/r-library/lathetiny"));
} finally { await app.close(); }
console.log(bad ? `${bad} failed` : "all good");
process.exit(bad ? 1 : 0);
