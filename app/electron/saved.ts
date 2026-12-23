// Reading a saved thread back from disk.
import { readFileSync } from "node:fs";
import path from "node:path";

/** Figures and pictures are saved with their full path, which is wrong once the project's folder is renamed or moved: find them from where the thread is now. */
export function readThread(file: string) {
  const threads = path.dirname(path.dirname(file));
  const here = (f: string) => path.join(threads, ...f.slice(f.search(/[\\/]\.lathe[\\/]threads[\\/]/)).split(/[\\/]/).slice(3));
  return JSON.parse(readFileSync(file, "utf8"), (key, value) => (key === "plots" || key === "pictures") && Array.isArray(value)
    ? value.map((f) => (/[\\/]\.lathe[\\/]threads[\\/]/.test(f) ? here(f) : f)) : value);
}
