// Where a project's R and Python come from, and the packages in them.
// Python: a uv project (pyproject.toml + uv.lock + .venv, so `uv sync` rebuilds it anywhere) or a Python on this computer.
// R: a library inside the project (.lathe/r-library, versions noted in r-packages.json) or the shared one.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { EnvConfig, Interpreter, Pkg } from "../src/types.js";
import { IS_MAC, PYTHON, RSCRIPT, findOnPath, rCandidates, sourceOf as source, venvPython } from "./platform.js";
import { emptyStore, fromStore, storeSize, toStore } from "./rstore.js";
export { venvPython };

/** What Lathe's own Python kernel imports. A project environment always has these. */
export const KERNEL_PY = ["pandas", "duckdb", "matplotlib", "pyarrow"];
const CRAN = "https://cloud.r-project.org";

export type Runtime = { python: string; r: string; env: Record<string, string> };
export type Lang = "r" | "python";

const which = (cmd: string) => findOnPath(cmd) ?? cmd;
const real = (p: string) => { try { return realpathSync(p); } catch { return p; } };

export function defaultEnv(): EnvConfig {
  let python = findOnPath(PYTHON);
  // Avoid triggering the macOS developer tools prompt or the Microsoft Store.
  if (IS_MAC && python === "/usr/bin/python3" && spawnSync("/usr/bin/xcode-select", ["-p"]).status !== 0) python = null;
  return { python: { mode: "system", path: python ?? "" }, r: { mode: "shared", path: which(RSCRIPT) } };
}

export const rLibrary = (dir: string) => path.join(dir, ".lathe", "r-library");

/** The commands and environment a project's kernels start with. */
export function runtime(dir: string, c: EnvConfig): Runtime {
  const env: Record<string, string> = {};
  if (c.python.mode === "uv") env.VIRTUAL_ENV = path.join(dir, ".venv");
  if (c.r.mode === "project") {
    mkdirSync(rLibrary(dir), { recursive: true });
    env.R_LIBS = [rLibrary(dir), process.env.R_LIBS].filter(Boolean).join(path.delimiter);
  }
  return { python: c.python.mode === "uv" ? venvPython(dir) : c.python.path, r: c.r.path, env };
}

/** Run a command, passing each output line on as it comes. */
export function run(cmd: string, args: string[], opts: { cwd?: string; env?: Record<string, string> }, line: (l: string) => void = () => {}) {
  if (!cmd) return Promise.resolve({ code: 127, out: "Set up Python for this project first." });
  return new Promise<{ code: number; out: string }>((resolve) => {
    const p = spawn(cmd, args, { cwd: opts.cwd, env: { ...process.env, ...opts.env, NO_COLOR: "1" } });
    let out = "", rest = "";
    const take = (b: Buffer) => {
      const text = rest + b.toString(); out += b.toString();
      const lines = text.split(/\r?\n|\r/); rest = lines.pop() ?? "";
      for (const l of lines) if (l.trim()) line(l);
    };
    p.stdout.on("data", take); p.stderr.on("data", take);
    p.on("error", (e) => resolve({ code: 127, out: /ENOENT/.test(String(e)) ? `error: ${cmd === "uv" ? "This needs uv, which isn’t on this computer. Get it from docs.astral.sh/uv, then restart Lathe." : `${path.basename(cmd)} wasn’t found.`}` : String(e) }));
    p.on("close", (code) => { if (rest.trim()) line(rest); resolve({ code: code ?? 1, out }); });
  });
}

/* ---------------- what's on this computer ---------------- */


/** Pythons uv knows about: the ones installed, and the newest of each recent version it can download. */
export async function pythons(): Promise<Interpreter[]> {
  const r = await run("uv", ["python", "list", "--output-format", "json"], {});
  let list: any[] = [];
  try { list = JSON.parse(r.out); } catch { return []; }
  const seen = new Set<string>(), out: Interpreter[] = [], minors = new Set<string>();
  for (const x of list) {
    if (x.implementation !== "cpython" || x.variant !== "default" || /[a-z]/.test(x.version)) continue;
    const minor = x.version.split(".").slice(0, 2).join(".");
    if (x.path) {
      const key = real(x.path);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ version: x.version, path: x.path, installed: true, source: source(key) });
    } else if (!minors.has(minor) && +minor.split(".")[1] >= 10) {
      minors.add(minor);
      out.push({ version: x.version, path: null, installed: false, source: "download" });
    }
  }
  return out;
}

/** R installations: the usual install locations for this platform, and whatever is on the PATH. */
export async function rs(): Promise<Interpreter[]> {
  const found = new Set<string>([which(RSCRIPT), ...rCandidates()]);
  const seen = new Set<string>(), out: Interpreter[] = [];
  for (const p of found) {
    if (!existsSync(p) || seen.has(real(p))) continue;
    seen.add(real(p));
    const v = await run(p, ["-e", 'cat(paste(R.version$major, R.version$minor, sep = "."))'], {});
    if (v.code === 0) out.push({ version: v.out.trim(), path: p, installed: true, source: source(p) !== "other" ? source(p) : source(real(p)) });
  }
  return out;
}

/* ---------------- packages ---------------- */

// Run by the environment's own Python: every installed package, and whether anything else needs it.
const LIST_PY = `import importlib.metadata as m, json, re
ds = list(m.distributions()); have = {}; need = set()
norm = lambda n: re.sub(r"[-_.]+", "-", n).lower()
for d in ds:
    if d.metadata["Name"]: have[norm(d.metadata["Name"])] = (d.metadata["Name"], d.version)
    for r in d.requires or []:
        if "extra ==" not in r: need.add(norm(re.split(r"[ ;<>=!~\\[(]", r, 1)[0]))
print(json.dumps([{"name": n, "version": v, "direct": k not in need} for k, (n, v) in sorted(have.items())]))`;

/** Names listed in pyproject.toml's dependencies. */
function pyprojectDeps(dir: string) {
  try {
    const block = readFileSync(path.join(dir, "pyproject.toml"), "utf8").match(/dependencies\s*=\s*\[([\s\S]*?)\]/)?.[1] ?? "";
    return new Set([...block.matchAll(/"([A-Za-z0-9_.-]+)/g)].map((m) => m[1].toLowerCase().replace(/[-_.]+/g, "-")));
  } catch { return new Set<string>(); }
}

export async function listPackages(lang: Lang, dir: string, c: EnvConfig): Promise<Pkg[] | { error: string }> {
  const rt = runtime(dir, c);
  if (lang === "python") {
    const r = await run(rt.python, ["-c", LIST_PY], { env: rt.env });
    if (r.code !== 0) return { error: r.out.trim().split("\n").at(-1) || "Couldn't read the packages." };
    const all: Pkg[] = JSON.parse(r.out.trim().split("\n").at(-1)!);
    if (c.python.mode !== "uv") return all;
    const deps = pyprojectDeps(dir);
    return all.map((p) => ({ ...p, direct: deps.has(p.name.toLowerCase().replace(/[-_.]+/g, "-")) }));
  }
  const code = c.r.mode === "project"
    ? `ip <- installed.packages(lib.loc = .libPaths()[1])`
    : `ip <- installed.packages(); ip <- ip[is.na(ip[, "Priority"]), , drop = FALSE]`;
  const r = await run(rt.r, ["-e", `${code}; cat(paste(ip[, "Package"], ip[, "Version"], sep = "\\t"), sep = "\\n")`], { env: rt.env });
  if (r.code !== 0) return { error: r.out.trim().split("\n").at(-1) || "Couldn't read the packages." };
  const rows = r.out.split(/\r?\n/).filter((l) => l.includes("\t")).map((l) => l.split("\t"));
  const uniq = new Map(rows.map(([name, version]) => [name, { name, version, direct: true }]));
  return [...uniq.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

/** Install into the project's environment. Python goes through uv, so pyproject.toml and uv.lock stay true. */
export async function install(lang: Lang, dir: string, c: EnvConfig, names: string[], log: (l: string) => void) {
  const rt = runtime(dir, c);
  if (lang === "python") {
    if (!rt.python) return { ok: false, error: "Set up Python for this project first." };
    const r = c.python.mode === "uv" ? await run("uv", ["add", ...names], { cwd: dir }, log)
      : findOnPath("uv") ? await run("uv", ["pip", "install", "--python", rt.python, ...names], { cwd: dir }, log)
      : await run(rt.python, ["-m", "pip", "install", "--disable-pip-version-check", ...names], { cwd: dir }, log); // a computer without uv still has pip
    if (r.code === 0) return { ok: true };
    const managed = /externally.managed/i.test(r.out);
    return { ok: false, error: managed ? "This Python is managed by Homebrew or macOS and won't take new packages. Switch this project to its own environment (uv) and install there." : lastLine(r.out) };
  }
  const own = c.r.mode === "project" ? await planR(rt, names) : null;
  if (own) {
    const had = await fromStore(rLibrary(dir), own.r, own.wanted);
    if (had.length) log(`Already on this computer, so not downloaded: ${had.join(", ")}`);
    names = names.filter((n) => !had.includes(n));
    if (!names.length) { await lockR(dir, c); return { ok: true }; }
  }
  const vec = `c(${names.map((n) => JSON.stringify(n)).join(", ")})`;
  const r = await run(rt.r, ["-e", `options(Ncpus = ${Math.max(2, Math.min(8, (await import("node:os")).cpus().length))}); install.packages(${vec}, lib = .libPaths()[1], repos = "${CRAN}"); missing <- Filter(function(p) !requireNamespace(p, quietly = TRUE), ${vec}); if (length(missing)) { cat("Not installed:", missing, "\\n"); quit(status = 1) }`], { cwd: dir, env: rt.env }, log);
  if (own) await toStore(rLibrary(dir), own.r);
  if (c.r.mode === "project") await lockR(dir, c);
  // install.packages only warns when a package fails, so the check after it is what counts.
  return r.code === 0 ? { ok: true } : { ok: false, error: lastLine(r.out.split("\n").filter((l) => /Not installed|ERROR|error|unavailable/i.test(l)).join("\n") || r.out) };
}

/** What installing these packages needs, at the versions CRAN has now, and the R they are built for. Null if CRAN can't be asked. */
async function planR(rt: Runtime, names: string[]) {
  const vec = `c(${names.map((n) => JSON.stringify(n)).join(", ")})`;
  const r = await run(rt.r, ["-e", `ap <- available.packages(repos = "${CRAN}"); want <- ${vec}; need <- setdiff(unique(unlist(tools::package_dependencies(want, ap, recursive = TRUE))), rownames(installed.packages())); all <- intersect(c(need, want), rownames(ap)); cat("R", paste0(R.version$major, ".", strsplit(R.version$minor, "[.]")[[1]][1], "-", R.version$platform), sep = "\\t"); cat("", paste("P", all, ap[all, "Version"], sep = "\\t"), sep = "\\n")`], { env: rt.env });
  const rows = r.out.split(/\r?\n/).map((l) => l.split("\t")), built = rows.find((x) => x[0] === "R")?.[1];
  return r.code === 0 && built ? { r: built, wanted: rows.filter((x) => x[0] === "P").map(([, name, version]) => ({ name, version })) } : null;
}

/** Space the shared copies of packages take. Projects use them without taking it again. */
export async function cacheSizes(): Promise<{ python: number | null; r: number }> {
  const dir = (await run("uv", ["cache", "dir"], {}));
  return { python: dir.code === 0 ? await storeSize(dir.out.trim()) : null, r: await storeSize() };
}
/** Remove the shared copies: from uv only what nothing uses any more, from the R store everything. Projects keep their own files. */
export async function clearCache(lang: Lang) {
  if (lang === "r") { emptyStore(); return { ok: true }; }
  const r = await run("uv", ["cache", "prune"], {});
  return r.code === 0 ? { ok: true } : { ok: false, error: lastLine(r.out) };
}

/** Copy packages a project's R loaded from another library (yours, or the computer's) into the project's own, so r-packages.json lists all it uses.
 *  The same files, built for the same R: nothing is downloaded. A package the project already has is left alone. */
export async function adoptR(dir: string, c: EnvConfig, names: string[], log: (l: string) => void) {
  if (c.r.mode !== "project") return { ok: false, error: "This project uses the shared R library." };
  const rt = runtime(dir, c), vec = `c(${names.filter((n) => /^[A-Za-z0-9.]+$/.test(n)).map((n) => JSON.stringify(n)).join(", ")})`;
  const r = await run(rt.r, ["-e", `lib <- .libPaths()[1]; for (p in ${vec}) { src <- find.package(p, quiet = TRUE); if (length(src) && !dir.exists(file.path(lib, p))) cat(p, if (file.copy(src, lib, recursive = TRUE)) "copied from" else "couldn't be copied from", dirname(src), "\\n") }`], { env: rt.env }, log);
  await lockR(dir, c);
  return r.code === 0 && !/couldn't be copied/.test(r.out) ? { ok: true } : { ok: false, error: lastLine(r.out) };
}

export async function uninstall(lang: Lang, dir: string, c: EnvConfig, name: string, log: (l: string) => void) {
  const rt = runtime(dir, c);
  const r = lang === "python"
    ? c.python.mode === "uv" ? await run("uv", ["remove", name], { cwd: dir }, log) : await run("uv", ["pip", "uninstall", "--python", rt.python, name], { cwd: dir }, log)
    : await run(rt.r, ["-e", `remove.packages(${JSON.stringify(name)}, lib = .libPaths()[1])`], { cwd: dir, env: rt.env }, log);
  if (lang === "r" && c.r.mode === "project") await lockR(dir, c);
  return r.code === 0 ? { ok: true } : { ok: false, error: lastLine(r.out) };
}

/** The project library's packages and versions, so someone else can install the same ones. */
async function lockR(dir: string, c: EnvConfig) {
  const pkgs = await listPackages("r", dir, c);
  if (Array.isArray(pkgs)) writeFileSync(path.join(dir, "r-packages.json"), JSON.stringify({ repos: CRAN, packages: Object.fromEntries(pkgs.map((p) => [p.name, p.version])) }, null, 1));
}

/** Make or update the project's uv environment for a Python version, with what the kernel needs. */
export async function makeUvEnv(dir: string, version: string, log: (l: string) => void) {
  const name = path.basename(dir).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "analysis";
  if (!existsSync(path.join(dir, "pyproject.toml"))) {
    const r = await run("uv", ["init", "--bare", "--no-workspace", "--name", name, "--python", version], { cwd: dir }, log);
    if (r.code !== 0) return { ok: false, error: lastLine(r.out) };
  }
  // Choosing a version is a decision about this project, so requires-python follows it (up or down).
  const toml = path.join(dir, "pyproject.toml");
  writeFileSync(toml, readFileSync(toml, "utf8").replace(/requires-python\s*=\s*"[^"]*"/, `requires-python = ">=${version.split(".").slice(0, 2).join(".")}"`));
  const pin = await run("uv", ["python", "pin", version], { cwd: dir }, log);
  if (pin.code !== 0) return { ok: false, error: lastLine(pin.out) };
  const have = pyprojectDeps(dir);
  const missing = KERNEL_PY.filter((p) => !have.has(p));
  const r = missing.length ? await run("uv", ["add", ...missing], { cwd: dir }, log) : await run("uv", ["sync"], { cwd: dir }, log);
  return r.code === 0 ? { ok: true } : { ok: false, error: lastLine(r.out) };
}

function lastLine(out: string) {
  const lines = out.trim().split("\n").map((l) => l.trim()).filter(Boolean);
  return (lines.find((l) => /^error[:\s]/i.test(l)) ?? lines.at(-1) ?? "It didn't work.").replace(/^error:\s*/i, "");
}
