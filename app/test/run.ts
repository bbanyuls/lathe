// Runs the end-to-end tests in order (some reuse the project an earlier one built).
// npm test                      the usual set
// npm test -- packaged          also the packaged Lathe.app (run `npm run package` first)
// npm test -- ai                also one real question to Claude through your Claude Code login (uses your plan)
import { spawnSync } from "node:child_process";
import path from "node:path";
const extra = process.argv.slice(2);
const order = ["quit", "workspace", "manual", "restore", "projects", "project-data", "zip", "links", "codex", "environment", "autonomy", "r-adopt", "show", "toast", "paper", "chat-paper", "insight", "checks", "holds", "trace", "try", "flow", "output", "propose", "converse", "live", "permissions", "needs-you", "notes", "panel", "home", "plots", "projectNotes", "told", "charts", "dashboard", "panes", "table", "share", "article", "setup", "github", "updates", ...extra];
let failed: string[] = [];
for (const name of order) {
  const t = Date.now();
  const r = spawnSync(process.execPath, [path.join(import.meta.dirname, "e2e", `${name}.ts`)], { encoding: "utf8", env: process.env });
  const out = (r.stdout + r.stderr).split("\n").filter((l) => !l.includes("ExperimentalWarning") && l.trim());
  const bad = r.status !== 0 || out.some((l) => l.startsWith("FAIL") || /\d+ FAILED/.test(l));
  console.log(`${bad ? "FAIL" : "ok  "} ${name.padEnd(14)} ${((Date.now() - t) / 1000).toFixed(0)} s`);
  if (bad) {
    failed.push(name);
    const fails = out.filter((l) => l.startsWith("FAIL"));
    // A suite that crashed before its first check has no FAIL lines: show how it ended instead.
    console.log((fails.length ? fails : out.slice(-12)).map((l) => "     " + l).join("\n"));
  }
}
console.log(failed.length ? `\n${failed.length} failed: ${failed.join(", ")}` : "\nall passed");
process.exit(failed.length ? 1 : 0);
