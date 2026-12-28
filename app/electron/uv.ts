// Download uv only when someone asks Lathe to set up Python and has no uv.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { cacheDir, findOnPath, IS_MAC, IS_WIN } from "./platform.js";

// SHA-256 digests from the upstream 0.12.23 release.
const archives = {
  "uv-aarch64-apple-darwin.tar.gz": "50487ae565ccd96e499056b4674d438f4c53170202617b4c759defe0c6a1b544",
  "uv-x86_64-apple-darwin.tar.gz": "960da44cb4b73685206ddd250b19e0a117fa41095710c1038f081f5cb613efb4",
  "uv-x86_64-pc-windows-msvc.zip": "75d05de6762778c31ee183398de7dd15093fad0ed90b1f236d8205ea5ec00c90",
};
const bin = path.join(cacheDir(), "uv-0.12.23", process.arch);
const exe = IS_WIN ? "uv.exe" : "uv";
const target = path.join(bin, exe);

export function useCachedUv() {
  if (existsSync(target)) process.env.PATH = [bin, process.env.PATH].join(path.delimiter);
}

export async function ensureUv(log: (line: string) => void) {
  if (findOnPath("uv")) return;
  if (!IS_MAC && !IS_WIN) throw new Error("Install uv before setting up Python.");
  const name = IS_WIN ? "uv-x86_64-pc-windows-msvc.zip" :
    process.arch === "arm64" ? "uv-aarch64-apple-darwin.tar.gz" : "uv-x86_64-apple-darwin.tar.gz";
  log("Downloading uv from Astral…");
  const response = await fetch("https://github.com/astral-sh/uv/releases/download/0.12.23/" + name, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error("Could not download uv (HTTP " + response.status + ").");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== archives[name]) throw new Error("The uv download failed verification.");
  await mkdir(bin, { recursive: true });
  const dir = await mkdtemp(path.join(bin, "unpack-"));
  try {
    await writeFile(path.join(dir, name), bytes);
    const tar = IS_WIN ? path.join(process.env.SystemRoot!, "System32", "tar.exe") : "/usr/bin/tar";
    await promisify(execFile)(tar, ["-xf", name], { cwd: dir, windowsHide: true });
    await rename(path.join(dir, IS_WIN ? "" : name.replace(".tar.gz", ""), exe), target);
    useCachedUv();
  } finally { await rm(dir, { recursive: true, force: true }); }
}
