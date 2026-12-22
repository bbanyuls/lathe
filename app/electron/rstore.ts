// One copy of each R package on this computer, shared by every project's own library, as uv does for Python.
// A project gets clones of the files (or hard links where the disk can't clone), so they take almost no space, yet
// belong to the project: emptying the store breaks nothing. It also saves downloading and compiling a package twice.
import { constants, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { copyFile, link, mkdir, readdir, readlink, stat, symlink } from "node:fs/promises";
import path from "node:path";
import { cacheDir } from "./platform.js";

export const rStore = () => process.env.LATHE_R_STORE ?? path.join(cacheDir(), "r-packages");
const names = (dir: string) => { try { return readdirSync(dir).filter((n) => !n.startsWith(".")); } catch { return []; } };

/** A second copy of a folder that shares its space on the disk with the first. */
async function clone(from: string, to: string): Promise<void> {
  await mkdir(to, { recursive: true });
  for (const f of await readdir(from, { withFileTypes: true })) {
    const a = path.join(from, f.name), b = path.join(to, f.name);
    if (f.isDirectory()) await clone(a, b);
    else if (f.isSymbolicLink()) await symlink(await readlink(a), b);
    else await copyFile(a, b, constants.COPYFILE_FICLONE_FORCE).catch(() => link(a, b)).catch(() => copyFile(a, b));
  }
}

/** Put a copy in place in one move, so a half-written package is never taken for a whole one. */
async function place(from: string, to: string) {
  const part = path.join(path.dirname(to), `.part-${process.pid}-${path.basename(to)}`);
  rmSync(part, { recursive: true, force: true });
  await clone(from, part);
  rmSync(to, { recursive: true, force: true });
  renameSync(part, to);
}

/** An installed package's version, from its own DESCRIPTION. */
const versionOf = (pkg: string) => { try { return /^Version:\s*(\S+)/m.exec(readFileSync(path.join(pkg, "DESCRIPTION"), "utf8"))?.[1]; } catch { return undefined; } };

/** Packages the store has at the wanted version, put into a library. `r`: the R version and platform they were built for. */
export async function fromStore(lib: string, r: string, wanted: { name: string; version: string }[]): Promise<string[]> {
  const got: string[] = [];
  for (const { name, version } of wanted) {
    const kept = path.join(rStore(), r, name, version);
    if (!existsSync(path.join(kept, "DESCRIPTION"))) continue;
    if (versionOf(path.join(lib, name)) !== version) await place(kept, path.join(lib, name));
    got.push(name);
  }
  return got;
}

/** Keep what a library has and the store doesn't. A full disk or a folder that can't be written only means nothing is shared. */
export async function toStore(lib: string, r: string) {
  for (const name of names(lib)) {
    const version = versionOf(path.join(lib, name)), kept = version && path.join(rStore(), r, name, version);
    if (!kept || existsSync(kept)) continue;
    try { mkdirSync(path.dirname(kept), { recursive: true }); await place(path.join(lib, name), kept); } catch { return; }
  }
}

/** How much the store holds, in bytes. */
export async function storeSize(dir = rStore()): Promise<number> {
  let total = 0;
  for (const f of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, f.name);
    total += f.isDirectory() ? await storeSize(p) : (await stat(p).catch(() => ({ size: 0 }))).size;
  }
  return total;
}

export const emptyStore = () => rmSync(rStore(), { recursive: true, force: true });
