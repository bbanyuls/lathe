import { useEffect, useRef, useState } from "react";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import type { Article, ArticleEdit, ArticlePart, ArticleSource, State } from "./types";
import { draftFrom, embed, pieces, titleIn, wordsIn } from "./article";
import { articleExtensions, insertBlock, know, numbersIn, swap, traced } from "./articleEditor";
import { articleHtml } from "./reportHtml";
import { printTheme } from "./Results";
import { Icon } from "./icons";
import { Menu, fileUrl, lathe, num, saved, toast } from "./ui";

const wrong = (e: unknown) => toast(String((e as Error).message ?? e).replace(/^Error invoking remote method '\w+': (Error: )?/, ""));

/** The project's article: a page you write on. The AI's changes arrive marked, until you keep or undo them. */
export function ArticleView({ s, onAsk, openPart }: { s: State; onAsk: (text: string) => void; openPart: (p: { step: string; thread: string }) => void }) {
  const host = useRef<HTMLDivElement>(null), view = useRef<EditorView | null>(null);
  const file = useRef<{ dir: string; base: string } | null>(null); // the file as we last saw it
  const [text, setText] = useState<string | null>(null);
  const [edits, setEdits] = useState<ArticleEdit[]>([]);
  const [parts, setParts] = useState<ArticlePart[]>([]);
  const [sources, setSources] = useState<ArticleSource[] | null>(null);
  const [lost, setLost] = useState<string[]>([]); // numbers no step produced
  const [status, setStatus] = useState<"saved" | "saving" | "failed">("saved");
  const [picked, setPicked] = useState<{ text: string; x: number; y: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined), line = useRef<Promise<void>>(Promise.resolve());
  const doc = () => view.current?.state.doc.toString() ?? "";
  const opener = useRef(openPart); opener.current = openPart;

  /** One save at a time, each with what you had typed by then. */
  const save = () => {
    clearTimeout(timer.current);
    const now = doc(), f = file.current;
    if (!f || now === f.base) return;
    const base = f.base;
    line.current = line.current.then(async () => {
      try {
        const r = await lathe.saveArticle(f.dir, now, f.base === base ? base : f.base);
        if (r.again) return; // the change on its way here saves again
        f.base = now;
        if (r.copy) toast(`article.md was changed outside Lathe. That version is kept as ${r.copy}.`);
        if (doc() === now || !view.current) setStatus("saved");
      } catch { setStatus("failed"); }
    });
  };
  const later = () => { setStatus("saving"); clearTimeout(timer.current); timer.current = setTimeout(save, 400); };

  useEffect(() => {
    let gone = false;
    const take = (a: Article, edit?: ArticleEdit) => {
      const f = file.current, v = view.current;
      if (gone || !v || (f && a.dir !== f.dir)) return;
      const mine = f && doc() !== f.base;
      file.current = { dir: a.dir, base: a.text };
      if (!mine) swap(v, a.text);
      else if (edit) { // you were typing: the change goes into your text, not over it
        const now = doc(), at = edit.old ? now.indexOf(edit.old) : now.trimEnd().length;
        if (at < 0) toast("A change to the passage you are writing was left out");
        else v.dispatch({ changes: { from: at, to: edit.old ? at + edit.old.length : now.length, insert: edit.text } });
        later();
      }
      v.dispatch({ effects: know.of({ edits: a.edits }) });
      setEdits(a.edits); setText(doc());
      if (edit) { const at = doc().indexOf(edit.text); if (at >= 0) v.dispatch({ effects: EditorView.scrollIntoView(at, { y: "center" }) }); }
    };
    const v = view.current = new EditorView({ parent: host.current!, state: EditorState.create({ extensions: articleExtensions({
      open: (p) => opener.current(p), left: () => { save(); setTimeout(() => { if (!host.current?.parentElement?.contains(document.activeElement)) setPicked(null); }); },
      changed: () => { setText(doc()); if (file.current && doc() !== file.current.base) later(); },
      selected: () => {
        const v = view.current, r = v?.state.selection.main;
        if (!v || !r || r.empty || !v.hasFocus) return setPicked(null);
        v.requestMeasure({ read: () => { const end = v.coordsAtPos(r.to, -1), box = host.current!.getBoundingClientRect(); return end && { x: Math.min(box.width - 160, Math.max(0, end.left - box.left - 60)), y: end.bottom - box.top + 6 }; },
          write: (at) => setPicked(at ? { ...at, text: v.state.sliceDoc(r.from, r.to) } : null) });
      },
    }) }) });
    const off = lathe.onArticle(take), look = () => { if (document.hasFocus()) void lathe.article().then((a) => { if (!file.current || a.text !== file.current.base) if (!file.current || doc() === file.current.base) take(a); }); };
    void lathe.article().then((a) => take(a));
    addEventListener("focus", look); // you may have written in it with another app
    return () => { gone = true; off(); removeEventListener("focus", look); save(); v.destroy(); view.current = null; };
  }, []);

  // Results change when steps run, so what the page shows is looked up again.
  const made = Object.values(s.steps).map((x) => `${x.id}${x.status}${x.kept}${x.plots.join()}`).join() + s.workspace.threads.map((t) => t.steps).join();
  useEffect(() => { let on = true; void lathe.articleSources().then((x) => on && setSources(x)); void lathe.articleParts().then((p) => { if (!on) return; setParts(p); view.current?.dispatch({ effects: know.of({ parts: new Map(p.map((x) => [x.ref, x])), loaded: true }) }); }); return () => { on = false; }; }, [made]);

  useEffect(() => {
    if (!sources) return;
    const t = setTimeout(() => { const v = view.current; if (!v) return; const nums = numbersIn(doc(), sources); v.dispatch({ effects: traced.of(nums) }); setLost(nums.filter((n) => !n.source).map((n) => n.text)); }, 350);
    return () => clearTimeout(t);
  }, [text, sources]);
  const looked = useRef(0);
  const showLost = () => {
    const v = view.current!, all = numbersIn(doc(), sources ?? []).filter((n) => !n.source), n = all[looked.current++ % (all.length || 1)];
    if (n) { v.focus(); v.dispatch({ selection: { anchor: n.start, head: n.end }, effects: EditorView.scrollIntoView(n.start, { y: "center" }) }); }
  };

  const there = text === null ? [] : edits.filter((e) => text.includes(e.text));
  const settle = (undo: boolean) => {
    const v = view.current!;
    if (undo) for (const e of [...there].reverse()) { const at = doc().indexOf(e.text); if (at >= 0) v.dispatch({ changes: { from: at, to: at + e.text.length, insert: e.old } }); }
    save();
    void line.current.then(() => lathe.settleArticle(edits.map((e) => e.id)));
  };
  const seen = useRef(0);
  const showNext = () => { const at = doc().indexOf(there[seen.current++ % there.length].text); view.current!.dispatch({ effects: EditorView.scrollIntoView(at, { y: "center" }) }); };

  const title = s.workspace.threads.find((t) => t.id === s.workspace.active)?.title ?? s.project.name;
  const usable = s.items.some((i) => i.kind === "say" || i.kind === "note" || i.kind === "step");
  const exportAs = async (kind: "pdf" | "html" | "tex") => {
    setBusy(true);
    try {
      save(); await line.current;
      const refs = pieces(doc()).flatMap((p) => ("ref" in p ? [p.ref] : [])), used = parts.filter((p) => refs.includes(p.ref));
      if (refs.some((r) => !used.some((p) => p.ref === r))) throw new Error("A result in the article isn’t in the project any more. Take it out or run its step again.");
      if (kind === "tex") { saved(await lathe.articleTex(printTheme(s))); return; }
      const drawn = await lathe.articlePrints(refs, printTheme(s)), name = titleIn(doc()) || s.project.name;
      saved(await lathe.exportReport(articleHtml(doc(), new Map(used.map((p) => [p.ref, p])), { title: name, colors: printTheme(s), image: (p) => fileUrl(drawn[p.ref] ?? p.file!) }), kind, name));
    } catch (e) { wrong(e); } finally { setBusy(false); }
  };

  const empty = text !== null && !text.trim();
  return <div className="article">
    <div className="paper-intro">
      <Menu button={(open, on) => <button className="btn sm" aria-expanded={on} onClick={open}><Icon.plus />Insert a result</button>}>{(close) => <Results parts={parts} pick={(p) => { close(); insertBlock(view.current!, embed(p.ref, p.title)); }} />}</Menu>
      <span className="grow" />
      {lost.length > 0 && <button className="art-state link-b" title="They may come from what you read. Click to see each one." onClick={showLost}>{lost.length === 1 ? "1 number isn’t" : `${lost.length} numbers aren’t`} from a step</button>}
      <span className={`art-state ${status === "failed" ? "bad" : ""}`} role="status">{status === "failed" ? <>Not saved <button className="link-b" onClick={save}>Try again</button></> : <>{num(wordsIn(text ?? ""))} {wordsIn(text ?? "") === 1 ? "word" : "words"}{status === "saving" ? " · Saving" : ""}</>}</span>
      <Menu align="right" button={(open, on) => <button className="btn sm pri" aria-expanded={on} disabled={busy || empty} onClick={open}>{busy ? <><span className="spin" />Exporting</> : <>Export<Icon.down /></>}</button>}>{(close) => <>
        <button className="m-i" onClick={() => { close(); void exportAs("pdf"); }}>PDF</button>
        <button className="m-i" onClick={() => { close(); void exportAs("html"); }}>Web page</button>
        <button className="m-i" onClick={() => { close(); void exportAs("tex"); }}>LaTeX and figures</button>
      </>}</Menu>
    </div>
    {there.length > 0 && <div className="art-ai" role="status">
      <span>The AI changed {there.length === 1 ? "one passage" : `${there.length} passages`}.</span>
      <button className="link-b" onClick={showNext}>{there.length === 1 ? "Show" : "Show next"}</button><span className="grow" />
      <button className="btn sm ghost" onClick={() => settle(true)}>Undo</button><button className="btn sm" onClick={() => settle(false)}>Keep</button>
    </div>}
    <div className="art-page">
      <div ref={host} />
      {picked && <button className="btn sm art-ask" style={{ left: picked.x, top: picked.y }} onMouseDown={(e) => e.preventDefault()} onClick={() => { save(); onAsk(`In the article, change this passage:\n${picked.text.split("\n").map((l) => "> " + l).join("\n")}\n\n`); setPicked(null); }}>Ask for a change</button>}
      {empty && <div className="art-start">
        {usable && <button onClick={() => { swap(view.current!, draftFrom(s.items, s.steps, s.workspace.active, title)); view.current!.contentDOM.blur(); }}><b>Start from this thread</b><small>Its answers, notes, figures and tables, ready to rewrite</small></button>}
        {usable && <button onClick={() => onAsk("Write a first draft of the article from this thread: the question, the data, what we found and what could be wrong with it. Place the main figures and tables.")}><b>Ask the AI for a draft</b><small>You see the request before it is sent</small></button>}
        <button onClick={() => { swap(view.current!, "# "); view.current!.dispatch({ selection: { anchor: 2 } }); view.current!.focus(); }}><b>Start with a title</b><small>Saved in this project as article.md</small></button>
      </div>}
    </div>
  </div>;
}

/** Every result in the project, to put in the article. */
function Results({ parts, pick }: { parts: ArticlePart[]; pick: (p: ArticlePart) => void }) {
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), found = parts.filter((p) => words.every((w) => `${p.title} ${p.from}`.toLowerCase().includes(w)));
  return <div className="art-pick">
    {parts.length > 6 && <label className="find"><Icon.search /><input autoFocus value={q} placeholder="Find a result" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && found[0]) pick(found[0]); }} /></label>}
    <div className="art-list">
      {found.slice(0, 80).map((p) => <button key={p.ref} className="m-i" onClick={() => pick(p)}>
        <span className="art-thumb">{p.file ? <img src={fileUrl(p.file)} alt="" loading="lazy" /> : p.block?.kind === "stats" ? <Icon.models /> : <Icon.table />}</span>
        <span className="art-name"><span className="ell">{p.title}</span><small className="ell">{p.file ? "Figure" : p.block?.kind === "stats" ? p.block.stats.title : "Table"} · {p.from}</small></span>
      </button>)}
      {!found.length && <p className="dim">{parts.length ? "No result matches." : "Figures, tables and models appear here once a step makes one."}</p>}
    </div>
  </div>;
}
