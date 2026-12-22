// A project's versions, from the first one to a private repository. "GitHub" is a folder on this computer and gh a stand-in: nothing is sent anywhere.
import { APP, ELECTRON, FIX, S, SHOTS, _electron, list, until } from "../lib.ts";
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os"; import path from "node:path";
if (process.platform === "win32") { console.log("ok   (the stand-in for gh is a shell script)"); process.exit(0); }
const T = realpathSync(mkdtempSync(path.join(os.tmpdir(), "lathe-gh-"))), P = T + "/World incomes", HUB = T + "/hub", BIN = T + "/bin", U = S + "/ud-github"; // outside Lathe's own repository
for (const d of [P, HUB + "/ana", BIN]) mkdirSync(d, { recursive: true });
rmSync(U, { recursive: true, force: true });
cpSync(APP + "/demo/gdp.csv", P + "/gdp.csv");
writeFileSync(P + "/analysis.R", "gdp <- read.csv('gdp.csv')\nsummary(gdp)\n"); writeFileSync(P + "/notes [draft].md", "# Notes\n\nIncome is per person, in 2003 dollars.\n"); writeFileSync(P + "/connect.py", `KEY = "${"sk-ant-" + "x".repeat(30)}"\n`); writeFileSync(P + "/.env", "PASSWORD=x\n");
writeFileSync(T + "/gitconfig", `[url "${HUB}/"]\n\tinsteadOf = https://github.com/\n`);
writeFileSync(BIN + "/gh", `#!/bin/sh
echo "$@" >> "${T}/gh.log"
case "$1 $2" in
  "auth status") [ -f "${T}/in" ] || { echo "not logged in" >&2; exit 1; }; echo "  ✓ Logged in to github.com account ana (keyring)";;
  "api user") printf '42\\tana\\tAna Ruiz\\n';;
  "repo view") echo '{"isPrivate":true}';;
  "repo create") git init -q --bare -b main "${HUB}/ana/$3.git"; git remote add origin "https://github.com/ana/$3.git";;
esac
`); chmodSync(BIN + "/gh", 0o755);
const env = { ...process.env, PATH: BIN + ":" + process.env.PATH, GIT_CONFIG_GLOBAL: T + "/gitconfig", GIT_CONFIG_NOSYSTEM: "1" };
const git = (dir: string, ...a: string[]) => execFileSync("git", a, { cwd: dir, env, encoding: "utf8" }).trim();
let bad = 0; const ok = (n: string, v: unknown) => { if (!v) bad++; console.log(v ? "ok  " : "FAIL", n); };
const app = await _electron.launch({ executablePath: ELECTRON, args: [APP], cwd: APP, env: { ...env, LATHE_PROJECT: P, LATHE_USER_DATA: U, LATHE_CLAUDE: FIX + "/claude.mjs" } });
const w = await app.firstWindow(); await w.setViewportSize({ width: 1280, height: 900 }); w.setDefaultTimeout(20000);
w.on("pageerror", (e: Error) => ok("page error: " + e.message, false));
const shot = async (n: string) => { await w.locator(".toast").first().waitFor({ state: "detached", timeout: 9000 }).catch(() => {}); await w.screenshot({ path: `${SHOTS}/github-${n}.png` }); };
const L = (f: string, ...a: any[]) => w.evaluate(([f, a]: any) => (window as any).lathe[f](...a).catch((e: Error) => "ERR " + e.message), [f, a]);
const pane = w.locator(".gh"), press = (name: string | RegExp) => pane.getByRole("button", { name }).click();
try {
  await until(w, (s) => s.kernels.python.status === "idle" && s.kernels.r.status === "idle");
  await L("settings", { appearance: "light", ask: "never" });
  await list(w); await w.locator(".tools button", { hasText: "GitHub" }).click();
  await press("Start keeping versions"); await pane.locator("ul li").first().waitFor();
  const row = (t: string) => pane.locator("ul li", { hasText: t }), box = (t: string) => row(t).locator("input");
  ok("Lathe's folder and .env never show up", !/\.lathe|\.env/.test(await pane.locator("ul").innerText()));
  ok("your work is ticked", await box("analysis.R").isChecked() && await box("notes [draft].md").isChecked());
  ok("data waits for you to add it", !(await box("gdp.csv").isChecked()) && /Data\. Left out/.test(await row("gdp.csv").innerText()));
  ok("a file with a key in it is held back, and says why", !(await box("connect.py").isChecked()) && /password or key/.test(await row("connect.py").innerText()));
  await pane.locator("textarea").fill("First look at incomes"); await shot("1-changes");
  await press("Commit 3 files"); await w.locator(".toast", { hasText: "Sign in to GitHub first" }).waitFor();
  ok("without a name git knows, it says what to do", git(P, "status", "--porcelain").startsWith("??"));
  ok("signed out: a way in", await pane.locator("textarea").inputValue() === "First look at incomes");
  writeFileSync(T + "/in", ""); await w.evaluate(() => window.dispatchEvent(new Event("focus")));
  await press("Commit 3 files"); await pane.locator("ol li").waitFor();
  ok("only the ticked files went in", git(P, "ls-tree", "-r", "--name-only", "HEAD").split("\n").sort().join() === ".gitignore,analysis.R,notes [draft].md");
  ok("under GitHub's own address, with nobody else credited", git(P, "log", "-1", "--format=%an <%ae>|%B") === "Ana Ruiz <42+ana@users.noreply.github.com>|First look at incomes");
  await shot("2-publish");
  await press("Publish privately"); await pane.locator(".g-sync", { hasText: "Everything is on GitHub" }).waitFor();
  ok("published as private", /repo create world-incomes --private/.test(readFileSync(T + "/gh.log", "utf8")) && /ana\/world-incomes[\s\S]*Private/.test(await pane.locator("header").innerText()));
  ok("and it is there", git(HUB + "/ana/world-incomes.git", "log", "--format=%s", "main") === "First look at incomes");

  writeFileSync(P + "/analysis.R", "gdp <- read.csv('gdp.csv')\nsummary(gdp$gdp)\nplot(gdp$year, gdp$gdp)\n"); await w.evaluate(() => window.dispatchEvent(new Event("focus")));
  await row("analysis.R").locator(".g-kind.changed").waitFor(); await row("analysis.R").locator(".g-file").click(); await pane.locator(".g-diff .plus").first().waitFor();
  ok("what changed, line by line", await pane.locator(".g-diff .plus").count() === 2 && await pane.locator(".g-diff .minus").count() === 1);
  await pane.locator("textarea").fill("Plot income over time"); await shot("3-diff");
  writeFileSync(P + "/other.R", "1\n"); git(P, "add", "other.R"); // staged by you, elsewhere
  await press("Commit 1 file"); await pane.locator(".g-sync", { hasText: "1 commit to send" }).waitFor();
  ok("what you staged elsewhere stays as it was", git(P, "show", "--name-only", "--format=", "HEAD") === "analysis.R" && git(P, "status", "--porcelain", "other.R") === "A  other.R");
  await press("Push"); await pane.locator(".g-sync", { hasText: "Everything is on GitHub" }).waitFor(); await shot("4-pushed");

  // Someone else pushes.
  const you = T + "/colleague"; git(T, "clone", "-q", "https://github.com/ana/world-incomes.git", you); writeFileSync(you + "/readme.md", "Hello\n"); git(you, "add", "readme.md"); git(you, "-c", "user.name=Luis", "-c", "user.email=l@example.com", "commit", "-qm", "Add a readme"); git(you, "push", "-q");
  await pane.getByTitle("Look again").click(); await pane.locator(".g-sync", { hasText: "1 new commit on GitHub" }).waitFor();
  await press("Get them"); await pane.locator("ol li", { hasText: "Add a readme" }).waitFor();
  ok("a colleague's commit arrives", readFileSync(P + "/readme.md", "utf8") === "Hello\n");
  // Both sides move: nothing is merged for you.
  writeFileSync(you + "/readme.md", "Hello again\n"); git(you, "-c", "user.name=Luis", "-c", "user.email=l@example.com", "commit", "-qam", "Edit"); git(you, "push", "-q");
  ok("commit through the app", !(await L("gitCommit", ["other.R"], "Mine")));
  const mine = git(P, "rev-parse", "HEAD");
  ok("pushing over a colleague is refused", /newer versions/.test(await L("gitPush"))); ok("both changed: said, and nothing touched", /both have new versions/.test(await L("gitPull")) && git(P, "rev-parse", "HEAD") === mine);
  ok("a second repository isn't made", /already has a remote/.test(await L("gitPublish", "again"))); ok("a file that isn't in the list is refused", /changed meanwhile/.test(await L("gitCommit", [".env"], "x")));
  ok("nothing overflows", await pane.evaluate((e: Element) => e.scrollWidth <= e.clientWidth));
  // A project inside someone else's repository.
  mkdirSync(P + "/inner"); await L("openProject", P + "/inner"); const r = await L("git", false) as any;
  ok("a folder of another repository is left alone: " + r.inside, r.inside === "World incomes" || typeof r === "string");
} catch (e) { ok(String(e).slice(0, 700), false); await w.screenshot({ path: SHOTS + "/github-failed.png" }); }
await app.close(); rmSync(T, { recursive: true, force: true });
console.log(bad ? `\n${bad} FAILED` : "\nall passed"); process.exit(bad ? 1 : 0);
