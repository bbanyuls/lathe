// A project's versions: the computer's own git and GitHub's gh, always in the project folder, only when you press something.
import { execFile } from "node:child_process";
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Change, Commit, Repo } from "../src/types.js";

type Out = { code: number; out: string; err: string };
function run(cmd: string, args: string[], cwd: string, ms = 120000): Promise<Out> {
  return new Promise((done) => {
    // No prompts: there is no terminal to answer them in, and git would wait forever.
    const p = execFile(cmd, args, { cwd, timeout: ms, maxBuffer: 64e6, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1", GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C", NO_COLOR: "1" } },
      (e, out, err) => done({ code: e ? (typeof e.code === "number" ? e.code : 127) : 0, out, err: err || (e?.killed ? "It took too long." : e && !out ? String(e.message) : "") }));
    p.stdin?.end();
  });
}
// A folder can bring its own git settings; this one would run a program just by looking.
const git = (dir: string, ...args: string[]) => run("git", ["-c", "core.fsmonitor=false", "--literal-pathspecs", ...args], dir);
const why = (r: Out) => { const l = (r.err || r.out).trim().split("\n").map((x) => x.trim()).filter(Boolean); return (l.find((x) => /^(fatal|error|GraphQL|remote: error)[: ]/i.test(x)) ?? l.at(-1) ?? "It didn’t work.").replace(/^(fatal|error|GraphQL|remote: error): */i, ""); };
const must = (r: Out) => { if (r.code !== 0) throw new Error(why(r)); return r.out; };

const IGNORE = [".lathe/", ".venv/", ".env", ".Renviron", ".Rhistory", ".RData", "__pycache__/", ".DS_Store"];
const MB = 1e6, MAX = 100 * MB; // GitHub refuses anything larger
const DATA = /(^|\/)data\/|\.(csv|tsv|parquet|xlsx?|duckdb|db|ddb|sqlite3?|rds|rdata|dta|sav|sas7bdat|feather)$/i;
const SECRET_NAME = /(^|\/)(\.env(\.(?!example$|sample$)[^/]*)?|\.Renviron|\.netrc|\.pgpass|id_(rsa|ed25519|ecdsa)|credentials(\.json)?|[^/]*\.(pem|key|p12|pfx))$/i;
const SECRET_TEXT = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-(ant-)?[A-Za-z0-9_-]{20,}|\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}|\bAKIA[0-9A-Z]{16}\b|\bxox[abprs]-[A-Za-z0-9-]{12,}|\b(postgres(ql)?|mysql):\/\/[^\s:/@]+:[^\s@]+@/;

function change(dir: string, code: string, file: string): Change {
  const kind = code === "??" || code.includes("A") ? "new" : code.includes("D") ? "deleted" : code.includes("U") ? "conflict" : "changed";
  let size = 0, warn: Change["warn"];
  if (kind !== "deleted") {
    const full = path.join(dir, file);
    try {
      size = statSync(full).size;
      if (size > MAX) warn = "big";
      else if (SECRET_NAME.test(file) || (size < MB && SECRET_TEXT.test(readFileSync(full, "utf8")))) warn = "secret";
      else if (kind === "new" && DATA.test(file)) warn = "data"; // once a file is in, its changes belong there too
    } catch { /* gone, or a link to nowhere */ }
  }
  return { path: file, kind, size, warn };
}

/** github.com/owner/name, without any password someone put in the address. */
const slug = (url: string) => url.trim().match(/^(?:https?:\/\/(?:[^@/]*@)?|(?:ssh:\/\/)?git@)github\.com[/:](.+?)(?:\.git)?\/?$/i)?.[1];

const address = async (dir: string, remote: string) => (await git(dir, "config", "--get", `remote.${remote}.url`)).out;

async function account(dir: string): Promise<Repo["gh"]> {
  const r = await run("gh", ["auth", "status", "--hostname", "github.com"], dir, 15000);
  if (r.code === 127) return { status: "missing" };
  return r.code === 0 ? { status: "ok", login: (r.out + r.err).match(/account (\S+)/)?.[1] } : { status: "out" };
}

/** `look`: also ask GitHub what is new there. */
export async function repo(dir: string, look: boolean): Promise<Repo> {
  const [v, gh] = await Promise.all([git(dir, "--version"), account(dir)]);
  const none: Repo = { git: v.code === 0, gh, started: false, changes: [], log: [], ahead: 0, behind: 0 };
  if (!none.git) return none;
  const top = await git(dir, "rev-parse", "--show-toplevel");
  if (top.code !== 0) return none;
  if (realpathSync(top.out.trim()) !== realpathSync(dir)) return { ...none, inside: path.basename(top.out.trim()) };
  const remote = (await git(dir, "remote")).out.split("\n").filter(Boolean).sort((a, b) => Number(b === "origin") - Number(a === "origin"))[0];
  const url = remote ? await address(dir, remote) : "", name = slug(url);
  let offline = false;
  if (look && remote) offline = (await git(dir, ...(await signedIn(url, gh)), "fetch", remote)).code !== 0;
  const [branch, status, log, count, seen] = await Promise.all([
    git(dir, "symbolic-ref", "--short", "HEAD"),
    git(dir, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames"),
    git(dir, "log", "-12", "--format=%h%x1f%s%x1f%an%x1f%at"),
    git(dir, "rev-list", "--left-right", "--count", "@{upstream}...HEAD"),
    name && gh.status === "ok" ? run("gh", ["repo", "view", name, "--json", "isPrivate"], dir, 15000) : undefined,
  ]);
  const commits: Commit[] = log.code === 0 ? log.out.split("\n").filter(Boolean).map((l) => { const [id, text, by, at] = l.split("\x1f"); return { id, text, by, at: Number(at) * 1000 }; }) : [];
  const [behind, ahead] = count.code === 0 ? count.out.trim().split(/\s+/).map(Number) : [0, remote && commits.length ? Number((await git(dir, "rev-list", "--count", "HEAD")).out) : 0];
  return { ...none, started: true, branch: branch.out.trim() || undefined, remote, name, offline, ahead, behind, log: commits,
    private: seen?.code === 0 ? !!JSON.parse(seen.out).isPrivate : undefined,
    changes: must(status).split("\0").filter(Boolean).map((l) => change(dir, l.slice(0, 2), l.slice(3))) };
}

/** Lets git use the account gh is signed in with, for this one command. */
async function signedIn(url: string, gh: Repo["gh"]) {
  const key = "credential.https://github.com.helper";
  return gh.status === "ok" && /^https:\/\/github\.com\//i.test(url.trim()) ? ["-c", `${key}=`, "-c", `${key}=!gh auth git-credential`] : [];
}

/** Start keeping versions. Lathe's own folder and anything private stay out from the first moment. */
export async function start(dir: string) {
  const file = path.join(dir, ".gitignore"), was = existsSync(file) ? readFileSync(file, "utf8") : "";
  const lines = was.split(/\r?\n/).map((l) => l.trim()), add = IGNORE.filter((x) => !lines.includes(x) && !lines.includes(x.replace(/\/$/, "")));
  must(await git(dir, "init", "-b", "main"));
  if (add.length) writeFileSync(file, was + (was && !was.endsWith("\n") ? "\n" : "") + add.join("\n") + "\n");
}

export async function commit(dir: string, files: string[], text: string) {
  if (!text.trim() || !files.length) throw new Error("Choose the files and say what changed.");
  const now = await repo(dir, false);
  if (!now.started) throw new Error("This project has no versions yet.");
  const chosen = now.changes.filter((c) => files.includes(c.path));
  if (chosen.length !== files.length) throw new Error("The files changed meanwhile. Look at the list again.");
  const big = chosen.find((c) => c.warn === "big"); if (big) throw new Error(`${big.path} is over 100 MB, which GitHub refuses.`);
  if (chosen.some((c) => c.kind === "conflict")) throw new Error("Some files have two versions to choose from. Settle that in a terminal first.");
  if ((await git(dir, "config", "user.email")).code !== 0) {
    // GitHub's own address for the account, so a real one never ends up in the history.
    const me = now.gh.status === "ok" ? await run("gh", ["api", "user", "--jq", "[.id, .login, (.name // .login)] | @tsv"], dir, 15000) : undefined;
    if (me?.code !== 0) throw new Error("Git doesn’t know your name yet. Sign in to GitHub first.");
    const [id, login, name] = me.out.trim().split("\t");
    must(await git(dir, "config", "--local", "user.name", name)); must(await git(dir, "config", "--local", "user.email", `${id}+${login}@users.noreply.github.com`));
  }
  must(await git(dir, "add", "-A", "--", ...files));
  must(await git(dir, "commit", "-m", text.trim(), "--only", "--", ...files)); // whatever else was staged stays as it was
}

export async function push(dir: string) {
  const r = await repo(dir, false); if (!r.remote) throw new Error("This project isn’t on GitHub yet.");
  if (!r.branch) throw new Error("No branch is open here. Switch to one in a terminal first.");
  const url = await address(dir, r.remote);
  const p = await git(dir, ...(await signedIn(url, r.gh)), "push", "-u", r.remote, r.branch);
  if (p.code !== 0) throw new Error(/rejected|fetch first|non-fast-forward/.test(p.err) ? "GitHub has newer versions. Get those first." : why(p));
}

/** Only ever moves forward: nothing of yours is merged or overwritten. */
export async function pull(dir: string) {
  const r = await repo(dir, true);
  if (r.offline) throw new Error("GitHub couldn’t be reached.");
  if (r.ahead && r.behind) throw new Error("You and GitHub both have new versions. Join them in a terminal with git pull, or in GitHub Desktop.");
  const p = await git(dir, "merge", "--ff-only", "@{upstream}");
  if (p.code !== 0) throw new Error(/overwritten/.test(p.err) ? "Files you changed are also newer on GitHub. Commit yours first." : why(p));
}

/** Always private. Making it public is for GitHub's own page, where it says what that means. */
export async function publish(dir: string, name: string) {
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(name)) throw new Error("Use letters, numbers, dots and dashes in the name.");
  const r = await repo(dir, false);
  if (r.remote) throw new Error("This project already has a remote.");
  if (!r.log.length) throw new Error("Commit something first.");
  must(await run("gh", ["repo", "create", name, "--private", "--source", ".", "--remote", "origin"], dir));
  await push(dir);
}

export async function diff(dir: string, file: string) {
  const r = await git(dir, "diff", "--no-color", "--no-ext-diff", "--no-textconv", "HEAD", "--", file);
  if (r.code !== 0) return "";
  const at = r.out.indexOf("\n@@"); // without git's own heading
  return at < 0 ? "" : r.out.slice(at + 1, at + 40000);
}
