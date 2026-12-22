// Markdown you write as it will read: marks are hidden except where the cursor is, and results, equations and tables
// are drawn in place. The file stays plain Markdown.
import { EditorState, StateEffect, StateField, type Range, type Extension } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, hoverTooltip, keymap, placeholder, type DecorationSet } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { ensureSyntaxTree } from "@codemirror/language";
import { autocompletion, type Completion, type CompletionContext } from "@codemirror/autocomplete";
import type { ArticleEdit, ArticlePart, ArticleSource } from "./types";
import { proseOnly, trace, type Num } from "./trace";
import { EMBED, differs, embed, plainCaption } from "./article";
import { blockHtml } from "./reportHtml";
import { response, told } from "./MathView";
import { prose } from "./paint";
import { fileUrl } from "./ui";

export type Known = { parts: Map<string, ArticlePart>; loaded: boolean; edits: ArticleEdit[]; focused: boolean };
export const know = StateEffect.define<Partial<Known>>();
const known = StateField.define<Known>({
  create: () => ({ parts: new Map(), loaded: false, edits: [], focused: false }),
  update: (v, tr) => tr.effects.reduce((o, e) => (e.is(know) ? { ...o, ...e.value } : o), v),
});

const el = (tag: string, cls = "", text = "") => { const x = document.createElement(tag); if (cls) x.className = cls; if (text) x.textContent = text; return x; };

/** A figure, table or model. Its caption is written right there. */
class Result extends WidgetType {
  constructor(readonly ref: string, readonly caption: string, readonly label: string, readonly part: ArticlePart | undefined, readonly loaded: boolean, readonly open: (p: ArticlePart) => void) { super(); }
  eq(o: Result) { return o.ref === this.ref && o.caption === this.caption && o.label === this.label && o.loaded === this.loaded && o.part?.file === this.part?.file && JSON.stringify(o.part?.block) === JSON.stringify(this.part?.block); }
  toDOM(view: EditorView) {
    const box = el("figure", "art-fig"), p = this.part;
    const line = () => view.state.doc.lineAt(view.posAtDOM(box));
    if (p?.file) { const img = document.createElement("img"); img.src = fileUrl(p.file); img.alt = this.caption || p.title; img.onload = () => view.requestMeasure(); box.append(img); }
    else if (p?.block) { const t = el("div", "art-t"); t.innerHTML = blockHtml(p.block); box.append(t); }
    else if (this.loaded) box.append(el("p", "art-lost", "This result isn’t in the project any more. Run its step again, or take it out."));
    const cap = el("figcaption"), text = document.createElement("textarea");
    cap.append(el("b", "", this.label));
    text.rows = 1; text.value = this.caption; text.placeholder = "Say what it shows"; text.setAttribute("aria-label", `Caption of ${this.label}`);
    let done = false; // saving it draws it again, which also takes the focus from here
    const keep = () => { const v = plainCaption(text.value); if (!done && box.isConnected && v !== this.caption) { done = true; const l = line(); view.dispatch({ changes: { from: l.from, to: l.to, insert: embed(this.ref, v) } }); } };
    text.onblur = keep;
    text.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); const at = line().to; keep(); const end = view.state.doc.lineAt(Math.min(at, view.state.doc.length)).to; view.focus(); view.dispatch({ selection: { anchor: Math.min(end + 1, view.state.doc.length) } }); } };
    cap.append(text); box.append(cap);
    const acts = el("div", "art-acts");
    const act = (name: string, run: () => void) => { const b = el("button", "", name) as HTMLButtonElement; b.type = "button"; b.onclick = run; acts.append(b); };
    if (p) act("Show its step", () => this.open(p));
    act("Take out", () => { const l = line(), doc = view.state.doc; view.dispatch({ changes: { from: l.from, to: Math.min(doc.length, l.to + 1) }, selection: { anchor: l.from } }); view.focus(); });
    box.append(acts);
    return box;
  }
  ignoreEvent() { return true; }
}
/** Something the Markdown stands for: an equation or a table. A click puts the cursor in it. */
class Drawn extends WidgetType {
  constructor(readonly html: string, readonly wide: boolean) { super(); }
  eq(o: Drawn) { return o.html === this.html; }
  toDOM() { const x = el(this.wide ? "div" : "span", this.wide ? "art-drawn say" : ""); x.innerHTML = this.html; return x; }
  ignoreEvent() { return false; }
}
class Bullet extends WidgetType { eq() { return true; } toDOM() { return el("span", "art-bullet", "•"); } ignoreEvent() { return false; } }
class Gone extends WidgetType {
  constructor(readonly text: string) { super(); }
  eq(o: Gone) { return o.text === this.text; }
  toDOM() { return el("del", "ai-old", this.text); }
}

const hide = Decoration.replace({}), BOLD = Decoration.mark({ class: "art-b" }), ITALIC = Decoration.mark({ class: "art-i" }), CODE = Decoration.mark({ class: "art-c" }), LINK = Decoration.mark({ class: "art-l" });
const lineOf = (cls: string) => Decoration.line({ class: cls });
const MATH = /\$\$([\s\S]+?)\$\$|(?<![\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$(?![\d$])/g;

function draw(state: EditorState, open: (p: ArticlePart) => void): { all: DecorationSet; solid: DecorationSet } {
  const { parts, loaded, edits, focused } = state.field(known), doc = state.doc, out: Range<Decoration>[] = [], solid: Range<Decoration>[] = [];
  const near = (from: number, to: number) => focused && state.selection.ranges.some((r) => r.from <= to && r.to >= from);
  const nearLine = (at: number) => { const l = doc.lineAt(at); return near(l.from, l.to); };
  const put = (from: number, to: number, d: Decoration) => { if (to > from) out.push(d.range(from, to)); };
  const code: [number, number][] = [], taken: [number, number][] = [];
  let fig = 0, tab = 0;
  ensureSyntaxTree(state, doc.length, 200)?.iterate({ enter: (n) => {
    const { name, from, to } = n, heading = /^ATXHeading(\d)$/.exec(name);
    if (heading) out.push(lineOf(`art-h${Math.min(4, +heading[1])}`).range(doc.lineAt(from).from));
    else if (name === "HeaderMark") { if (!nearLine(from)) put(from, Math.min(doc.lineAt(from).to, to + 1), hide); }
    else if (name === "StrongEmphasis") put(from, to, BOLD);
    else if (name === "Emphasis") put(from, to, ITALIC);
    else if (name === "EmphasisMark" || (name === "CodeMark" && n.node.parent?.name === "InlineCode")) { const p = n.node.parent!; if (!near(p.from, p.to)) put(from, to, hide); }
    else if (name === "InlineCode") { code.push([from, to]); put(from, to, CODE); }
    else if (name === "FencedCode") { code.push([from, to]); for (let p = from; p <= to; p = doc.lineAt(p).to + 1) out.push(lineOf("art-code").range(doc.lineAt(p).from)); return false; }
    else if (name === "Blockquote") { for (let p = from; p <= to; p = doc.lineAt(p).to + 1) out.push(lineOf("art-q").range(doc.lineAt(p).from)); }
    else if (name === "QuoteMark") { if (!nearLine(from)) put(from, Math.min(doc.lineAt(from).to, to + 1), hide); }
    else if (name === "ListItem") out.push(lineOf("art-li").range(doc.lineAt(from).from));
    else if (name === "ListMark" && !nearLine(from) && !/\d/.test(state.sliceDoc(from, to))) put(from, to, Decoration.replace({ widget: new Bullet() }));
    else if (name === "Link") { put(from, to, LINK); if (!near(from, to)) for (const c of [...n.node.getChildren("LinkMark"), ...n.node.getChildren("URL")]) put(c.from, c.to, hide); }
    else if (name === "Table" && !near(from, to)) { const a = doc.lineAt(from).from, b = doc.lineAt(to).to; taken.push([a, b]); out.push(Decoration.replace({ block: true, widget: new Drawn(prose(state.sliceDoc(a, b)), true) }).range(a, b)); return false; }
  } });
  const inside = (list: [number, number][], from: number, to: number) => list.some(([a, b]) => from < b && to > a);
  for (let i = 1; i <= doc.lines; i++) {
    const l = doc.line(i), m = EMBED.exec(l.text);
    if (!m || inside(code, l.from, l.to)) continue;
    const p = parts.get(m[2]), label = (p ? p.file : /plot-\d+$/.test(m[2])) ? `Figure ${++fig}` : `Table ${++tab}`;
    const d = Decoration.replace({ block: true, widget: new Result(m[2], m[1], label, p, loaded, open) }).range(l.from, l.to);
    out.push(d); solid.push(d); taken.push([l.from, l.to]);
  }
  const text = doc.toString();
  for (const m of text.matchAll(MATH)) {
    const from = m.index, to = from + m[0].length;
    if (inside(code, from, to) || inside(taken, from, to) || near(from, to)) continue;
    const html = response(m[0], [], undefined, "htmlAndMathml").html.replace(/^<p>|<\/p>$/g, "");
    if (!html.includes("formula-link")) continue; // not math KaTeX can read: leave it as typed
    const block = !!m[1] && doc.lineAt(from).from === from && doc.lineAt(to).to === to;
    if (block || !m[0].includes("\n")) { out.push(Decoration.replace({ block, widget: new Drawn(html, block) }).range(from, to)); taken.push([from, to]); }
  }
  for (const e of edits) {
    const at = text.indexOf(e.text);
    if (at < 0) continue; // you changed it since: it's yours now
    const d = differs(e), skip = /^\s*/.exec(e.text.slice(d.from, d.to))![0].length, from = at + d.from + skip, to = at + d.to;
    if (d.gone.trim()) out.push(Decoration.widget({ widget: new Gone(d.gone.trim().split("\n").map((l) => EMBED.exec(l)?.[1] ?? l).join(" ").slice(0, 600)), side: -1 }).range(Math.min(from, to)));
    put(from, to, Decoration.mark({ class: "ai-new" }));
  }
  return { all: Decoration.set(out, true), solid: Decoration.set(solid, true) };
}

/** The numbers in the text, and the step each one comes from when there is one. Captions and links speak for themselves. */
export const numbersIn = (text: string, from: ArticleSource[]) => trace(proseOnly(text).split("\n").map((l) => (EMBED.test(l) ? " ".repeat(l.length) : l)).join("\n").replace(/\]\([^)\n]*\)|https?:\/\/\S+/g, (x) => " ".repeat(x.length)), from);
export const traced = StateEffect.define<Num[]>();
/** Traced numbers are marked a moment after you stop typing. Until then the marks move with the text. */
const sourced = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (v, tr) => tr.effects.reduce((o, e) => (e.is(traced) ? Decoration.set(e.value.filter((n) => n.source && n.end <= tr.newDoc.length).map((n) => Decoration.mark({ class: "nref", num: n }).range(n.start, n.end))) : o), v.map(tr.changes)),
  provide: (f) => EditorView.decorations.from(f),
});
const whence = (open: (at: { step: string; thread: string }) => void) => hoverTooltip((view, pos) => {
  let hit: { from: number; to: number; n: Num } | undefined;
  view.state.field(sourced).between(pos, pos, (from, to, d) => { hit = { from, to, n: d.spec.num }; });
  if (!hit) return null;
  const { from, to, n } = hit, s = n.source as ArticleSource;
  return { pos: from, end: to, above: true, create: () => {
    const dom = el("div", "num-tip"), show = el("button", "btn sm ghost", "Show its step");
    show.onclick = () => open(s);
    dom.append(el("span", "", told(n).replace(/^./, (c) => c.toUpperCase())), show);
    return { dom };
  } };
}, { hoverTime: 250 });

/** Replace the text, touching only what differs, so the cursor and undo stay where they were. */
export function swap(view: EditorView, next: string) {
  const now = view.state.doc.toString();
  if (now === next) return;
  let i = 0; while (i < now.length && i < next.length && now[i] === next[i]) i++;
  let j = 0; while (j < now.length - i && j < next.length - i && now[now.length - 1 - j] === next[next.length - 1 - j]) j++;
  view.dispatch({ changes: { from: i, to: now.length - j, insert: next.slice(i, next.length - j) } });
}

/** Put blocks of their own at the cursor: with an empty line around them, and the cursor after. */
export function insertBlock(view: EditorView, text: string, from = view.state.selection.main.head, to = from) {
  const doc = view.state.doc, line = doc.lineAt(from), at = doc.sliceString(line.from, from).trim() || doc.sliceString(to, line.to).trim() ? { from: line.to, to: line.to } : { from: line.from, to: line.to };
  const above = doc.sliceString(Math.max(0, at.from - 2), at.from), below = doc.sliceString(at.to, at.to + 2);
  const lead = at.from === 0 ? "" : "\n".repeat(Math.max(0, 2 - (/\n*$/.exec(above)![0].length))), tail = "\n".repeat(Math.max(0, 2 - (/^\n*/.exec(below)![0].length)));
  view.dispatch({ changes: { ...at, insert: lead + text + tail }, selection: { anchor: at.from + lead.length + text.length + 2 }, scrollIntoView: true });
  view.focus();
}

const BLOCKS: [string, string, string, number][] = [ // name, what it is, Markdown, how far from its end the cursor goes
  ["Section", "Heading", "## ", 0], ["Subsection", "Smaller heading", "### ", 0], ["Equation", "LaTeX", "$$\n\n$$", 3], ["Bullet list", "", "- ", 0], ["Numbered list", "", "1. ", 0], ["Quote", "", "> ", 0], ["Empty table", "Markdown", "| Column | Column |\n| --- | --- |\n|  |  |", 0],
];
/** "/" on an empty line lists what can go there. */
function slash(c: CompletionContext) {
  const line = c.state.doc.lineAt(c.pos), typed = /^\/([^\n]*)$/.exec(line.text.slice(0, c.pos - line.from));
  if (!typed) return null;
  const { parts } = c.state.field(known);
  const options: Completion[] = [
    ...BLOCKS.map(([label, detail, text, back]) => ({ label: "/" + label, displayLabel: label, detail, section: { name: "Text", rank: 0 }, apply: (v: EditorView, _: Completion, from: number, to: number) => v.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length - back } }) })),
    ...[...parts.values()].slice(0, 200).map((p) => ({ label: "/" + p.title, displayLabel: p.title, detail: p.file ? "Figure" : p.block?.kind === "stats" ? "Model or test" : "Table", section: { name: "Results", rank: 1 },
      apply: (v: EditorView, _: Completion, from: number, to: number) => { v.dispatch({ changes: { from, to } }); insertBlock(v, embed(p.ref, p.title), from); } })),
  ];
  return { from: line.from, options, validFor: /^\/[^\n]*$/ };
}

export function articleExtensions(o: { open: (p: { step: string; thread: string }) => void; changed: () => void; selected: () => void; left: () => void }): Extension {
  const drawn = StateField.define<{ all: DecorationSet; solid: DecorationSet }>({
    create: (s) => draw(s, o.open),
    update: (v, tr) => (tr.docChanged || tr.selection || tr.effects.some((e) => e.is(know)) ? draw(tr.state, o.open) : v),
    provide: (f) => [EditorView.decorations.from(f, (v) => v.all), EditorView.atomicRanges.of((view) => view.state.field(f).solid)],
  });
  return [known, drawn, sourced, whence(o.open), history(), markdown({ base: markdownLanguage, addKeymap: true }), EditorView.lineWrapping,
    autocompletion({ override: [slash], icons: false, activateOnTyping: true, interactionDelay: 0, maxRenderedOptions: 60 }),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    placeholder("Write, or type / to add a section, equation, figure or table"),
    EditorView.contentAttributes.of({ "aria-label": "Article", spellcheck: "true" }),
    EditorView.focusChangeEffect.of((_, focused) => know.of({ focused })),
    EditorView.updateListener.of((u) => { if (u.docChanged) o.changed(); if (u.selectionSet || u.docChanged) o.selected(); if (u.focusChanged && !u.view.hasFocus) o.left(); }),
  ];
}
