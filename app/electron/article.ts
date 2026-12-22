// The project's article.md on disk. You, the AI and other apps can all write to it, and nobody's words get lost.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Article as Shown, ArticleEdit } from "../src/types.js";
import { change } from "../src/article.js";

export class Article {
  private edits: ArticleEdit[] = []; // the AI's changes you haven't looked at yet
  private own = ""; // the file as Lathe last changed it by itself
  private n = 0;
  readonly file: string;
  constructor(private dir: string, private send: (a: Shown, edit?: ArticleEdit) => void) { this.file = path.join(dir, "article.md"); }

  get exists() { return existsSync(this.file); }
  read() { return this.exists ? readFileSync(this.file, "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n") : ""; }
  show(): Shown { return { dir: this.dir, text: this.read(), edits: this.edits }; }

  private write(text: string) { const tmp = this.file + ".tmp"; writeFileSync(tmp, text); renameSync(tmp, this.file); }

  /** Save what you typed. `base` is the file as the page last saw it: if someone else changed it since, their version is kept beside it. */
  save(text: string, base: string): { again?: boolean; copy?: string } {
    const now = this.read();
    if (now === text) return {};
    if (now !== base && now === this.own) return { again: true }; // our own change is on its way to the page, which puts it into your text
    let copy: string | undefined;
    if (now !== base && now.trim()) {
      for (let i = 2; !copy || existsSync(path.join(this.dir, copy)); i++) copy = `article-${i}.md`;
      writeFileSync(path.join(this.dir, copy), now);
    }
    this.write(text);
    return { copy };
  }

  /** Change a passage, or add to the end when `old` is empty. */
  change(old: string, next: string, by: ArticleEdit["by"]): { error?: string } {
    const before = this.read(), r = change(before, old, next, by === "ai" ? this.edits : []);
    if ("error" in r) return r;
    this.write(r.text); this.own = r.text;
    if (by === "ai") this.edits = [...this.edits.filter((e) => !r.into.includes(e)), { id: `e${++this.n}`, by, ...r.edit }];
    // What the page has to do is this change alone, not the earlier ones it was joined with.
    const alone = r.into.length ? change(before, old, next) : r;
    const edit: ArticleEdit = { id: `e${this.n}`, by, ...("edit" in alone ? alone.edit : r.edit) };
    this.send(this.show(), edit);
    return {};
  }

  /** You kept or undid these. */
  settle(ids: string[]) { this.edits = this.edits.filter((e) => !ids.includes(e.id)); this.send(this.show()); }
}
