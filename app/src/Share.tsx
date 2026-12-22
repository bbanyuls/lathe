// What to take with you from a result: copied into a document, a spreadsheet or a message, or saved as a file. The same under every table and figure.
import { useLayoutEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { PlotTheme } from "./types";
import { Icon } from "./icons";
import { Menu, copyTable, lathe, num, saved, toast } from "./ui";

/** `rows` hold every digit; `shown` is how the table reads on the page, for a picture of it. `whole`: the thread's table these are the first rows of. */
export type Taken = { title: string; header: string[]; rows: string[][]; shown: string[][]; numeric: boolean[]; whole?: { name: string; rows: number } };

const row = (r: string[], cell: (c: string) => string, by: string) => r.map((c) => cell(c ?? "")).join(by);
const FORMATS: [string, (t: Taken) => string][] = [
  ["Markdown", ({ header, rows, numeric }) => { const cell = (c: string) => c.replace(/\|/g, "\\|").replace(/\n/g, " "); return [header, numeric.map((n) => (n ? "--:" : "---")), ...rows].map((r) => `| ${row(r, cell, " | ")} |`).join("\n"); }],
  ["CSV", (t) => csv(t)],
  ["LaTeX", ({ header, shown, numeric }) => {
    const cell = (c: string) => c.replace(/\\/g, "\\textbackslash ").replace(/[&%$#_{}]/g, "\\$&").replace(/~/g, "\\textasciitilde ").replace(/\^/g, "\\textasciicircum ").replace(/[−–](?=\d)/g, "$-$");
    return ["% Needs \\usepackage{booktabs} in the preamble", `\\begin{tabular}{${numeric.map((n) => (n ? "r" : "l")).join("")}}`, "\\toprule", `${row(header, cell, " & ")} \\\\`, "\\midrule", ...shown.map((r) => `${row(r, cell, " & ")} \\\\`), "\\bottomrule", "\\end{tabular}"].join("\n");
  }],
];
const csv = ({ header, rows }: Taken) => [header, ...rows].map((r) => row(r, (c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c), ",")).join("\n") + "\n";

/** The table drawn on white, ready for a slide or a message. */
async function picture({ header, shown, numeric }: Taken): Promise<Blob> {
  const right = (j: number) => j > 0 && numeric[j];
  const by = 2, line = 27, gap = 26, edge = 18, most = 340, family = getComputedStyle(document.body).fontFamily;
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d")!;
  const font = (head: boolean) => { g.font = `${head ? 600 : 400} 13px ${family}`; };
  const fit = (t: string) => { if (g.measureText(t).width <= most) return t; while (t && g.measureText(t + "…").width > most) t = t.slice(0, -1); return t + "…"; };
  font(true); const head = header.map(fit), wide = head.map((h) => g.measureText(h).width);
  font(false); const body = shown.map((r) => r.map((c, j) => { const t = fit(c); wide[j] = Math.max(wide[j], g.measureText(t).width); return t; }));
  const W = wide.reduce((a, b) => a + b, 0) + gap * (wide.length - 1) + edge * 2, H = line * (body.length + 1) + edge * 2, scale = Math.min(by, 8000 / W, 8000 / H);
  canvas.width = Math.ceil(W * scale); canvas.height = Math.ceil(H * scale); g.scale(scale, scale);
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.textBaseline = "middle";
  [head, ...body].forEach((r, i) => {
    const y = edge + line * i; let x = edge;
    font(!i); g.fillStyle = "#1c1b19";
    r.forEach((t, j) => { g.textAlign = right(j) ? "right" : "left"; g.fillText(t, right(j) ? x + wide[j] : x, y + line / 2); x += wide[j] + gap; });
    g.fillStyle = i ? "#e6e4de" : "#8d8a83"; g.fillRect(edge, y + line - .5, W - edge * 2, i ? .5 : 1);
  });
  return new Promise((done, no) => canvas.toBlob((b) => (b ? done(b) : no(new Error("The table couldn’t be drawn"))), "image/png"));
}
const base64 = async (b: Blob) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const tell = (e: unknown) => toast(String((e as Error)?.message ?? e).replace(/^Error invoking remote method '\w+': (Error: )?/, ""));

const Take = ({ label, icon, busy, children }: { label: string; icon: React.ReactNode; busy?: boolean; children: (close: () => void) => React.ReactNode }) =>
  <Menu align="right" className="take" button={(open, on) => <button className="icon-b" title={label} aria-label={label} aria-expanded={on} disabled={busy} onClick={open}>{busy ? <span className="spin" /> : icon}</button>}>{children}</Menu>;

export function TableActions({ get, add }: { get: () => Taken; add?: () => void }) {
  const size = (n: number) => <small>{num(n)} {n === 1 ? "row" : "rows"}</small>;
  return <span className="rt-a">
    {add && <button className="add" onClick={add}>Add to article</button>}
    <Take label="Copy table" icon={<Icon.copy />}>{(close) => { const t = get(); return <>
      <button className="m-i" title="With every digit, to paste in a spreadsheet or a document" onClick={() => { close(); copyTable(t.header, t.rows); }}>Copy table{size(t.rows.length)}</button>
      <button className="m-i" onClick={() => { close(); navigator.clipboard.write([new ClipboardItem({ "image/png": picture(t) })]).then(() => toast("Copied as an image"), tell); }}>As an image</button>
      {FORMATS.map(([name, write]) => <button className="m-i" key={name} onClick={() => { close(); navigator.clipboard.writeText(write(t)).then(() => toast(`Copied as ${name}`), tell); }}>As {name}</button>)}
    </>; }}</Take>
    <Take label="Save table" icon={<Icon.upload className="down" />}>{(close) => { const t = get(); return <>
      <button className="m-i" onClick={async () => { close(); if (!t.whole) return void lathe.saveResult(t.title, "csv", csv(t)).then(saved, tell); const r = await lathe.exportTable(t.whole.name); r.file ? saved(r.file) : toast(r.error ?? "The table couldn’t be saved"); }}>CSV file{size(t.whole?.rows ?? t.rows.length)}</button>
      <button className="m-i" onClick={async () => { close(); try { saved(await lathe.saveResult(t.title, "png", await base64(await picture(t)))); } catch (e) { tell(e); } }}>Image{size(t.rows.length)}</button>
    </>; }}</Take>
  </span>;
}

export function FigureActions({ file, title, print }: { file: string; title: string; print: PlotTheme }) {
  const [drawing, setDrawing] = useState(false);
  return <>
    <button className="icon-b" title="Copy figure" aria-label="Copy figure" onClick={() => void lathe.copyPlot(file).then(() => toast("Copied the figure"), tell)}><Icon.copy /></button>
    <Take label={drawing ? "Drawing it for print" : "Save figure"} icon={<Icon.upload className="down" />} busy={drawing}>{(close) => <>
      <button className="m-i" onClick={() => { close(); void lathe.exportFigure(file, title).then(saved, tell); }}>Image, as shown<small>PNG</small></button>
      <button className="m-i" onClick={async () => { close(); setDrawing(true); try { saved(await lathe.exportFigure(file, title, { ...print, format: "pdf" })); } catch (e) { tell(e); } finally { setDrawing(false); } }}>Vector, for a journal<small>PDF on white</small></button>
    </>}</Take>
  </>;
}

/** The tables an answer is written with get the same actions. `framed` leaves a place for them in its HTML. */
export const framed = (html: string) => html.replace(/<table>[\s\S]*?<\/table>/g, (t) => `<div class="rt-s">${t}</div><div class="say-acts"></div>`);
const isNumber = (c: string) => /^[-−+]?[\d.,]+\s?%?$/.test(c);
export function AnswerTables({ within, html }: { within: RefObject<HTMLElement | null>; html: string }) {
  const [places, setPlaces] = useState<{ at: Element; table: Omit<Taken, "title"> }[]>([]);
  useLayoutEffect(() => setPlaces([...within.current?.querySelectorAll(".say-acts") ?? []].map((at) => {
    const trs = [...at.previousElementSibling!.querySelectorAll("tr")].map((r) => [...r.children]), [header, ...rows] = trs.map((r) => r.map((c) => c.textContent?.trim() ?? ""));
    const numeric = header.map((_, j) => rows.some((r) => r[j]) && rows.every((r) => !r[j] || isNumber(r[j])));
    for (const r of trs) r.forEach((c, j) => c.classList.toggle("num", numeric[j]));
    return { at, table: { header, rows, shown: rows, numeric } };
  })), [html]);
  return <>{places.map(({ at, table }, i) => createPortal(<TableActions get={() => ({ title: `Table ${i + 1} of an answer`, ...table })} />, at, String(i)))}</>;
}
