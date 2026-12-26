// Small shared pieces: formatting, toasts, toggles, segmented controls, menus.
import { useEffect, useRef, useState } from "react";
import { codexId, type CodexModel } from "./providers";
import type { Api, StepLang } from "./types";
import { Icon } from "./icons";

export const lathe = (window as any).lathe as Api;
export const LANG: Record<StepLang, string> = { sql: "SQL", r: "R", python: "Python" };
export const MODELS = [["claude-opus-5-5", "Opus 5.5", "Best for hard analysis"], ["claude-sonnet-5-5", "Sonnet 5.5", "Fast and strong"], ["claude-haiku-5-5", "Haiku 5.5", "Quickest"], ["codex", "Codex", "Your Codex model"]] as const;
export function CodexOptions({ model }: { model: string }) {
  const [models, set] = useState<CodexModel[]>([]);
  useEffect(() => { void lathe.codexModels().then(set); }, []);
  return <>
    <option value="codex">Codex default</option>
    {codexId(model) && !models.some((m) => m.id === codexId(model)) && <option value={model}>{codexId(model)}</option>}
    {models.map((m) => <option key={m.id} value={"codex:" + m.id}>{m.name}</option>)}
  </>;
}
export const modelName = (id: string) => MODELS.find(([m]) => m === id)?.[1] ?? codexId(id) ?? id;
// Windows paths (D:\a\b.png) become file:///D:/a/b.png; the drive letter's colon must stay as it is.
export const fileUrl = (p: string) => "file://" + (/^[A-Za-z]:/.test(p) ? "/" : "") + p.replace(/\\/g, "/").split("/").map((x, i) => (i <= 1 && /^[A-Za-z]:$/.test(x) ? x : encodeURIComponent(x))).join("/");
export const num = (n: number) => n.toLocaleString("en-US");
export const home = (p: string) => p.replace(/^\/Users\/[^/]+/, "~");
export const bytes = (n: number) => (n > 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1e3)) + " kB");

export function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`;
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/* ---------- toasts ---------- */

type ToastMsg = { id: number; text: string; action?: { label: string; run: () => void } };
const listeners = new Set<(t: ToastMsg) => void>();
let toastId = 0;
/** What went wrong, without Electron's wrapping. */
export const plain = (e: unknown) => String((e as Error).message ?? e).replace(/^Error invoking remote method '\w+': (Error: )?/, "");
export function toast(text: string, action?: ToastMsg["action"]) { const t = { id: ++toastId, text, action }; listeners.forEach((l) => l(t)); }
/** Add data and say what came of it. No paths: let the person choose. */
export async function addFiles(paths?: string[]) {
  if (paths?.some((p) => /\.zip$/i.test(p))) toast("Opening the zip…");
  const r = await lathe.addFiles(paths), all = [...r.added, ...r.databases];
  if (all.length) toast(`Added ${all.length > 3 ? `${all.length} files to the project` : all.join(", ")}`);
  if (r.notes.length) toast(r.notes.join(". "));
  if (paths && !all.length && !r.notes.length && !r.from.length) toast("Lathe reads CSV, TSV, Parquet, JSON, Excel, DuckDB and SQLite files, zips of them, and .Rmd, .qmd, .ipynb and .md notebooks");
  return r.from;
}

/** A table on the clipboard: cells in a spreadsheet, a table in a document, tabs in plain text. */
export function copyTable(header: string[], rows: string[][]) {
  const esc = (c: string) => (c ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;"), line = (r: string[], tag: string) => `<tr>${r.map((c) => `<${tag}>${esc(c)}</${tag}>`).join("")}</tr>`;
  const types = { "text/plain": [header, ...rows].map((r) => r.map((c) => (c ?? "").replace(/[\t\n]/g, " ")).join("\t")).join("\n"), "text/html": `<table>${line(header, "th")}${rows.map((r) => line(r, "td")).join("")}</table>` };
  void navigator.clipboard.write([new ClipboardItem(Object.fromEntries(Object.entries(types).map(([type, text]) => [type, new Blob([text], { type })])))])
    .then(() => toast(`Copied ${num(rows.length)} ${rows.length === 1 ? "row" : "rows"}`), () => toast("Couldn’t copy the table"));
}

export function Toasts() {
  const [list, setList] = useState<ToastMsg[]>([]);
  const [at, setAt] = useState<React.CSSProperties>({});
  useEffect(() => {
    const add = (t: ToastMsg) => {
      // Over the conversation, which is for reading, and not over the tabs and buttons beside it.
      const r = document.querySelector("main.thread")?.getBoundingClientRect();
      setAt(r ? { left: r.left + r.width / 2, maxWidth: r.width - 24 } : {});
      setList((l) => [...l.slice(-1), t]);
    };
    listeners.add(add);
    return () => { listeners.delete(add); };
  }, []);
  return (
    <div className="toasts" style={at} aria-live="polite">
      {list.map((t) => (
        <Toast key={t.id} t={t} gone={() => setList((l) => l.filter((x) => x.id !== t.id))} />
      ))}
    </div>
  );
}

/** One message. Its time stops while you point at it, focus it, or look at another window. */
function Toast({ t, gone }: { t: ToastMsg; gone: () => void }) {
  const [held, setHeld] = useState(false);
  const [away, setAway] = useState(!document.hasFocus());
  const left = useRef(t.action ? 6000 : 4000);
  useEffect(() => { const on = () => setAway(false), off = () => setAway(true); addEventListener("focus", on); addEventListener("blur", off); return () => { removeEventListener("focus", on); removeEventListener("blur", off); }; }, []);
  useEffect(() => {
    if (held || (away && document.hidden)) return;
    const from = Date.now(), timer = setTimeout(gone, left.current);
    return () => { clearTimeout(timer); left.current -= Date.now() - from; };
  }, [held, away]);
  return <div className="toast" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
    <Icon.check /><span>{t.text}</span>
    {t.action && <button onClick={() => { t.action!.run(); gone(); }}>{t.action.label}</button>}
  </div>;
}

/* ---------- controls ---------- */

export function Toggle({ on, set, label }: { on: boolean; set: (v: boolean) => void; label?: string }) {
  return <button role="switch" aria-checked={on} aria-label={label} className={`tog ${on ? "on" : ""}`} onClick={() => set(!on)}><span /></button>;
}

export function Seg<T extends string | number>({ value, options, set, wide }: { value: T; options: readonly (readonly [T, React.ReactNode])[]; set: (v: T) => void; wide?: boolean }) {
  return (
    <span className={`seg ${wide ? "wide" : ""}`} role="radiogroup">
      {options.map(([v, label]) => <button key={String(v)} role="radio" aria-checked={value === v} className={value === v ? "on" : ""} onClick={() => set(v)}>{label}</button>)}
    </span>
  );
}

export function Dot({ status }: { status: string }) {
  const c = status === "idle" || status === "ok" ? "green" : status === "busy" || status === "starting" || status === "connecting" || status === "working" ? "amber" : status === "waiting" ? "accent" : "red";
  return <span className={`dot ${c} ${status === "busy" || status === "working" || status === "connecting" ? "live" : ""}`} />;
}

export function Tag({ lang }: { lang: StepLang }) { return <span className={`tag ${lang}`}>{LANG[lang]}</span>; }

/** Shortcuts are written the Mac way (⌘ ⇧); elsewhere they read Ctrl and Shift. */
export const IS_MAC = navigator.userAgent.includes("Mac");
export const IS_WIN = navigator.userAgent.includes("Windows");
export const keys = (s: string) => IS_MAC ? s : s.replace(/⌘ ?⇧ ?/g, "Ctrl+Shift+").replace(/⌘ ?↵/g, "Ctrl+Enter").replace(/⌘ ?/g, "Ctrl+");
/** The modifier for app shortcuts: ⌘ on a Mac, Ctrl elsewhere. */
export const modKey = (e: { metaKey: boolean; ctrlKey: boolean }) => (IS_MAC ? e.metaKey : e.ctrlKey);

export function Kbd({ k }: { k: string }) { return <span className="kbds">{k.split(" ").map((x) => <kbd key={x}>{IS_MAC ? x : x === "⌘" ? "Ctrl" : x === "⇧" ? "Shift" : x}</kbd>)}</span>; }

export function Empty({ icon, title, text, children }: { icon?: React.ReactNode; title: string; text: string; children?: React.ReactNode }) {
  return <div className="empty">{icon && <div className="empty-i">{icon}</div>}<b>{title}</b><p>{text}</p>{children}</div>;
}

/** A popover anchored under its button; closes on outside click or Escape. */
/** A menu that would be cut off at the end of what scrolls opens upwards. */
const fit = (el: HTMLElement | null) => {
  const room = el?.closest(".scroll")?.getBoundingClientRect(), r = el?.getBoundingClientRect(), at = el?.parentElement?.getBoundingClientRect();
  if (el && room && r && at && r.bottom > room.bottom - 6 && at.top - r.height > room.top) el.classList.add("up");
};

export function Menu({ button, children, className = "", align = "left" }: { button: (open: () => void, isOpen: boolean) => React.ReactNode; children: (close: () => void) => React.ReactNode; className?: string; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } }; // closes the menu only, and doesn't stop the AI too
    addEventListener("mousedown", down); document.addEventListener("keydown", key, true);
    return () => { removeEventListener("mousedown", down); document.removeEventListener("keydown", key, true); };
  }, [open]);
  return (
    <div className="menu-anchor" ref={ref}>
      {button(() => setOpen((o) => !o), open)}
      {open && <div ref={fit} className={`menu ${align} ${className}`} role="menu">{children(() => setOpen(false))}</div>}
    </div>
  );
}

/** Keep a small preference in this window between launches (pane widths, folded sections). */
export function useLocal<T>(key: string, initial: T): [T, (v: T | ((old: T) => T)) => void] {
  const [v, setV] = useState<T>(() => { try { const s = localStorage.getItem(key); return s == null ? initial : JSON.parse(s); } catch { return initial; } });
  useEffect(() => { localStorage.setItem(key, JSON.stringify(v)); }, [key, v]);
  return [v, setV];
}

/** Open what this part of the thread is folded into, if anything. */
export function unfold(item: Element) {
  item.closest(".work")?.querySelector<HTMLElement>('.work-h[aria-expanded="false"]')?.click();
}

/** Reveal a result's origin without changing the open panel or moving the composer. */
export function revealInThread(id: string) {
  const item = document.getElementById(id);
  if (!item) return;
  unfold(item);
  requestAnimationFrame(() => item.scrollIntoView({ block: "center", behavior: "smooth" }));
  item.animate([{ backgroundColor: "color-mix(in srgb, var(--accent) 15%, transparent)" }, { backgroundColor: "transparent" }], { duration: 1300 });
}

/** Say where an export went, with a way to get to it. */
export const saved = (file: string | null) => { if (file) toast(`Saved ${file.split(/[\\/]/).slice(-2).join("/")}`, { label: "Show file", run: () => void lathe.reveal(file) }); };
